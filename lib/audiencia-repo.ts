import { aidDb, comTransacao, mainDb } from "./db";
import { isDemoMode, realmMonitoring } from "./config";
import { registrarEvento } from "./eventos";
import { ErroNegocio } from "./repo";
import type { UsuarioAtual } from "./auth";
import {
  audienciaValendo, formatarTipoAudiencia, novaAudienciaPendente, remarcacaoDaAlcada, ultimaRealizadaValendo,
  type AudienciaCorrigida, type AudienciaDoMonitoring, type AudienciaValendo, type NovaAudiencia, type Remarcacao,
} from "./audiencia";

/**
 * Audiência dos casos, lida do registro de eventos do monitoramento (`monitoring.updates`, type = 'audiencia', realm da
 * Dasa), na mesma reconstrução do app da Verzani (lib/caso-detalhes.ts de lá):
 *   1. colapsa por (CNJ, data e hora) ficando com o último status daquela data, porque reagendamentos em cascata
 *      (designa, cancela, designa outra) chegam em segundos;
 *   2. próxima = a menor data futura não cancelada (sem futura, a passada mais recente); realizada = a passada mais recente
 *      que não foi cancelada, redesignada, adiada nem remarcada.
 * Data sem fuso é horário de Brasília (um cast direto para timestamptz numa sessão em UTC desloca 3 horas em silêncio).
 * Uma consulta para vários CNJs: a fila lê todos de uma vez (62 CNJs em cerca de 1 s, medido em 16/11/2026).
 */
const SQL_AUDIENCIAS = `
with eventos as (
  select u.case_number as cnj,
         case when (u.data->'details'->>'data_hora') ~ '(\\+|-)\\d{2}:\\d{2}$' then (u.data->'details'->>'data_hora')::timestamptz
              else (u.data->'details'->>'data_hora')::timestamp at time zone 'America/Sao_Paulo' end as data_hora,
         nullif(trim(u.data->'details'->>'tipo_audiencia'), '') as tipo_audiencia,
         u.data->>'decision' as decisao, u.created_at
  from monitoring.updates u
  where u.case_number = any($1::text[]) and u.type = 'audiencia' and u.deleted_at is null
    and u.data->'details'->>'data_hora' is not null and u.realm_id = $2
),
ultimo_status_por_data as (
  select distinct on (cnj, data_hora) cnj, data_hora, decisao, created_at from eventos order by cnj, data_hora, created_at desc
),
-- Tipo: o último não vazio entre os eventos da data (o último evento costuma vir sem tipo).
tipo_por_data as (
  select cnj, data_hora, (array_agg(tipo_audiencia order by created_at desc) filter (where tipo_audiencia is not null))[1] as tipo_audiencia
  from eventos group by cnj, data_hora
),
proxima as (
  select distinct on (u.cnj) u.cnj, u.data_hora, t.tipo_audiencia, u.created_at as registrada_em
  from ultimo_status_por_data u join tipo_por_data t on t.cnj = u.cnj and t.data_hora = u.data_hora
  where u.decisao is distinct from 'cancelada'
  order by u.cnj, (u.data_hora >= now()) desc, case when u.data_hora >= now() then u.data_hora end asc, case when u.data_hora < now() then u.data_hora end desc
),
realizada as (
  select distinct on (u.cnj) u.cnj, u.data_hora, t.tipo_audiencia
  from ultimo_status_por_data u join tipo_por_data t on t.cnj = u.cnj and t.data_hora = u.data_hora
  where u.data_hora <= now() and coalesce(u.decisao, '') !~* '(cancel|redesign|adiad|remarc)'
  order by u.cnj, u.data_hora desc
)
select c.cnj,
       to_char(p.data_hora at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS') as proxima, p.tipo_audiencia as tipo_proxima, p.registrada_em,
       to_char(r.data_hora at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS') as realizada, r.tipo_audiencia as tipo_realizada
from unnest($1::text[]) as c(cnj)
left join proxima p on p.cnj = c.cnj
left join realizada r on r.cnj = c.cnj`;

export interface AudienciasDoCnj {
  proxima: AudienciaDoMonitoring;
  realizada: { dataAudiencia: string | null; tipoAudiencia: string | null };
}

const VAZIO: AudienciasDoCnj = { proxima: { dataAudiencia: null, tipoAudiencia: null, registradaEm: null }, realizada: { dataAudiencia: null, tipoAudiencia: null } };

/** Modo demo: uma audiência una daqui a três semanas, para a tela mostrar o campo. Nada é lido da plataforma. */
function audienciaDemo(): AudienciasDoCnj {
  const d = new Date(Date.now() + 21 * 86400_000).toISOString().slice(0, 10);
  return { proxima: { dataAudiencia: `${d}T09:30:00`, tipoAudiencia: "Una", registradaEm: null }, realizada: { dataAudiencia: null, tipoAudiencia: null } };
}

// A fila e o detalhe leem a mesma coisa em sequência: guarda 30 s por CNJ.
const cache = new Map<string, { em: number; v: AudienciasDoCnj }>();
const VALIDADE_MS = 30_000;

/**
 * Próxima e última audiência de cada CNJ, pelo monitoramento. Falha na leitura (sem permissão em `monitoring`, banco fora)
 * não derruba a tela: devolve `erro` e o caso fica sem audiência, como se o monitoramento não tivesse nada.
 */
export async function audienciasDoMonitoring(cnjs: string[]): Promise<{ porCnj: Map<string, AudienciasDoCnj>; erro: string | null }> {
  const porCnj = new Map<string, AudienciasDoCnj>();
  const unicos = Array.from(new Set(cnjs.filter(Boolean)));
  if (isDemoMode()) {
    for (const c of unicos) porCnj.set(c, audienciaDemo());
    return { porCnj, erro: null };
  }
  const agora = Date.now();
  const faltam = unicos.filter((c) => { const x = cache.get(c); if (x && agora - x.em < VALIDADE_MS) { porCnj.set(c, x.v); return false; } return true; });
  if (faltam.length === 0) return { porCnj, erro: null };
  try {
    const { rows } = await mainDb().query(SQL_AUDIENCIAS, [faltam, realmMonitoring()]);
    for (const c of faltam) porCnj.set(c, VAZIO);
    for (const r of rows) {
      const v: AudienciasDoCnj = {
        proxima: { dataAudiencia: r.proxima ?? null, tipoAudiencia: formatarTipoAudiencia(r.tipo_proxima), registradaEm: r.registrada_em ? new Date(r.registrada_em).toISOString() : null },
        realizada: { dataAudiencia: r.realizada ?? null, tipoAudiencia: formatarTipoAudiencia(r.tipo_realizada) },
      };
      porCnj.set(String(r.cnj), v);
      cache.set(String(r.cnj), { em: agora, v });
    }
    return { porCnj, erro: null };
  } catch (e) {
    console.warn(`[audiencia] leitura do monitoramento falhou: ${(e as Error)?.message ?? e}`);
    for (const c of faltam) porCnj.set(c, VAZIO);
    return { porCnj, erro: "Não deu para ler a audiência no monitoramento agora." };
  }
}

/* ------------------------------ correção pela Enter ------------------------------ */

export async function correcoesDeAudiencia(casoIds?: string[]): Promise<Map<string, AudienciaCorrigida>> {
  const { rows } = await aidDb().query(
    `select a.caso_id, a.audiencia_em, a.tipo, a.motivo, a.monitoring_antes_em, a.monitoring_antes_tipo, a.corrigido_em, u.nome as corrigido_por_nome
       from ai_deployment.dasa_acordo_audiencia_corrigida a
       left join ai_deployment.dasa_acordo_usuarios u on u.id = a.corrigido_por
      ${casoIds ? "where a.caso_id = any($1::uuid[])" : ""}`,
    casoIds ? [casoIds] : []
  );
  const m = new Map<string, AudienciaCorrigida>();
  for (const r of rows) {
    m.set(String(r.caso_id), {
      audienciaEm: String(r.audiencia_em), tipo: r.tipo ?? null, motivo: String(r.motivo ?? ""),
      corrigidoEm: new Date(r.corrigido_em).toISOString(), corrigidoPorNome: r.corrigido_por_nome ?? null,
      monitoringAntesEm: r.monitoring_antes_em ?? null, monitoringAntesTipo: r.monitoring_antes_tipo ?? null,
    });
  }
  return m;
}

/** Grava (ou troca) a correção do caso, com o que o monitoramento dizia, e registra o evento. Só a Enter chama. */
export async function corrigirAudiencia(
  casoId: string, correcao: { audienciaEm: string; tipo: string; motivo: string }, autor: UsuarioAtual
): Promise<void> {
  const { rows: cs } = await aidDb().query(`select cnj from ai_deployment.dasa_acordo_casos where id = $1`, [casoId]);
  if (!cs[0]) throw new ErroNegocio("Caso não encontrado.");
  const { porCnj } = await audienciasDoMonitoring([cs[0].cnj]);
  const m = porCnj.get(cs[0].cnj)?.proxima ?? VAZIO.proxima;
  await comTransacao(async (c) => {
    const { rows: antes } = await c.query(`select audiencia_em, tipo, motivo from ai_deployment.dasa_acordo_audiencia_corrigida where caso_id = $1 for update`, [casoId]);
    await c.query(
      `insert into ai_deployment.dasa_acordo_audiencia_corrigida (caso_id, audiencia_em, tipo, motivo, monitoring_antes_em, monitoring_antes_tipo, corrigido_por, corrigido_em)
       values ($1, $2, $3, $4, $5, $6, $7, now())
       on conflict (caso_id) do update set audiencia_em = excluded.audiencia_em, tipo = excluded.tipo, motivo = excluded.motivo,
         monitoring_antes_em = excluded.monitoring_antes_em, monitoring_antes_tipo = excluded.monitoring_antes_tipo,
         corrigido_por = excluded.corrigido_por, corrigido_em = now()`,
      [casoId, correcao.audienciaEm, correcao.tipo, correcao.motivo, m.dataAudiencia, m.tipoAudiencia, autor.id]);
    await registrarEvento(c, {
      casoId, cnj: cs[0].cnj, acao: "audiencia_corrigida", motivo: correcao.motivo, autor,
      antes: antes[0] ?? { monitoramento_em: m.dataAudiencia, monitoramento_tipo: m.tipoAudiencia },
      depois: { audiencia_em: correcao.audienciaEm, tipo: correcao.tipo },
    });
  });
}

/** Tira a correção: volta a valer o monitoramento. */
export async function removerCorrecaoDeAudiencia(casoId: string, autor: UsuarioAtual): Promise<void> {
  await comTransacao(async (c) => {
    const { rows } = await c.query(
      `delete from ai_deployment.dasa_acordo_audiencia_corrigida where caso_id = $1 returning audiencia_em, tipo, motivo, corrigido_em`, [casoId]);
    if (!rows[0]) throw new ErroNegocio("Este caso não tem audiência corrigida.");
    await registrarEvento(c, { casoId, acao: "audiencia_correcao_removida", antes: rows[0], autor });
  });
}

/* ------------------------------ o que a tela e a liberação usam ------------------------------ */

export interface AudienciaDoCaso {
  valendo: AudienciaValendo;
  ultimaRealizada: { dataAudiencia: string | null; tipoAudiencia: string | null };
  erro: string | null;
}

export interface AlcadaParaAudiencia { caso_id: string; liberado_em: string; audiencia_em: string | null }

/** Audiência que vale para cada caso (monitoramento com a correção da Enter por cima). */
export async function audienciasDosCasos(casos: { id: string; cnj: string }[]): Promise<Map<string, AudienciaDoCaso>> {
  const [{ porCnj, erro }, correcoes] = await Promise.all([
    audienciasDoMonitoring(casos.map((c) => c.cnj)),
    correcoesDeAudiencia(casos.map((c) => c.id)),
  ]);
  const out = new Map<string, AudienciaDoCaso>();
  for (const c of casos) {
    const m = porCnj.get(c.cnj) ?? VAZIO;
    const corr = correcoes.get(c.id) ?? null;
    out.set(c.id, { valendo: audienciaValendo(m.proxima, corr), ultimaRealizada: ultimaRealizadaValendo(m.realizada, corr), erro });
  }
  return out;
}

function entradaDaRegra(alcada: AlcadaParaAudiencia, a: AudienciaDoCaso, acordo: boolean, agora: Date) {
  return {
    liberadoEm: alcada.liberado_em,
    audienciaDaAlcada: alcada.audiencia_em,
    realizadas: a.ultimaRealizada.dataAudiencia ? [a.ultimaRealizada.dataAudiencia] : [],
    proxima: a.valendo.dataAudiencia,
    tipoProxima: a.valendo.tipoAudiencia,
    acordo,
    agora,
  };
}

/** Nova audiência pede nova alçada: aplica a regra pura sobre a alçada do caso, a audiência que vale e o acordo. */
export function novaAudienciaDoCaso(alcada: AlcadaParaAudiencia | null, a: AudienciaDoCaso | undefined, acordo: boolean, agora = new Date()): NovaAudiencia | null {
  return alcada && a ? novaAudienciaPendente(entradaDaRegra(alcada, a, acordo, agora)) : null;
}

/** Audiência da alçada remarcada sem ter acontecido: a alçada segue valendo e a tela só informa. */
export function remarcacaoDoCaso(alcada: AlcadaParaAudiencia | null, a: AudienciaDoCaso | undefined, acordo: boolean, agora = new Date()): Remarcacao | null {
  return alcada && a ? remarcacaoDaAlcada(entradaDaRegra(alcada, a, acordo, agora)) : null;
}

/** Casos com acordo fechado na negociação (tiram o aviso de nova audiência). */
export async function casosComAcordo(casoIds?: string[]): Promise<Set<string>> {
  const { rows } = await aidDb().query(
    `select caso_id from ai_deployment.dasa_acordo_negociacao where desfecho = 'acordo_fechado' ${casoIds ? "and caso_id = any($1::uuid[])" : ""}`,
    casoIds ? [casoIds] : []);
  return new Set(rows.map((r: any) => String(r.caso_id)));
}

/** Tudo de audiência de um caso para a tela e para a liberação da alçada. */
export async function audienciaENovaDoCaso(caso: { id: string; cnj: string }, alcada: AlcadaParaAudiencia | null) {
  const [mapa, acordos] = await Promise.all([audienciasDosCasos([caso]), casosComAcordo([caso.id])]);
  const a = mapa.get(caso.id)!;
  return { audiencia: a, novaAudiencia: novaAudienciaDoCaso(alcada, a, acordos.has(caso.id)), remarcacao: remarcacaoDoCaso(alcada, a, acordos.has(caso.id)) };
}

/**
 * Fila: próxima audiência de cada caso e, nos que têm alçada, se há nova audiência pedindo nova alçada. Caso com nova
 * audiência volta para "Aguardando alçada" na tela da Dasa (como a fila da Verzani, R-FIL-01).
 */
export async function audienciasDaFila<T extends { id: string; cnj: string }>(itens: T[]):
  Promise<(T & { proximaAudiencia: string | null; tipoProximaAudiencia: string | null; novaAudiencia: NovaAudiencia | null })[]> {
  if (itens.length === 0) return [];
  const [mapa, acordos, { rows: al }] = await Promise.all([
    audienciasDosCasos(itens),
    casosComAcordo(itens.map((i) => i.id)),
    aidDb().query(`select caso_id, liberado_em, audiencia_em from ai_deployment.dasa_acordo_alcadas where caso_id = any($1::uuid[])`, [itens.map((i) => i.id)]),
  ]);
  const alcadas = new Map<string, AlcadaParaAudiencia>(al.map((r: any) => [String(r.caso_id), {
    caso_id: String(r.caso_id), liberado_em: new Date(r.liberado_em).toISOString(), audiencia_em: r.audiencia_em ?? null,
  }]));
  const agora = new Date();
  return itens.map((i) => {
    const a = mapa.get(i.id);
    const futura = a?.valendo.dataAudiencia && Date.parse(`${a.valendo.dataAudiencia.slice(0, 19)}-03:00`) > agora.getTime() ? a.valendo : null;
    return {
      ...i,
      proximaAudiencia: futura?.dataAudiencia ?? null,
      tipoProximaAudiencia: futura?.tipoAudiencia ?? null,
      novaAudiencia: novaAudienciaDoCaso(alcadas.get(i.id) ?? null, a, acordos.has(i.id), agora),
    };
  });
}
