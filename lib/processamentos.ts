// Processamento pelo app: cálculo trabalhista (agente PJe-Calc) -> Rivet da Dasa (1423) -> entrada no app.
// Porte de lib/disparos.ts do app da Verzani. Sem fila nem cron: o fluxo anda enquanto alguém da Enter está com a
// tela de processamentos (ou o caso) aberta, que consulta /api/processamentos a cada poucos segundos. Diferença
// de infraestrutura: o ingresso do Control Room corta respostas acima de ~5 s, então a consulta só DISPARA o avanço
// em segundo plano e responde na hora (na Verzani a requisição esperava o avanço).
// As decisões de cada etapa ficam em lib/processamento-regras.ts (puro, testado).
import { aidDb, mainDb, comTransacao, type ClienteBanco } from "./db";
import { customerId, isDemoMode } from "./config";
import * as api from "./enter-api";
import {
  INTERVALO_VERIFICACAO_MS, MAX_CALCULOS_SIMULTANEOS, calculoBom, camposDaAcao, decidirCalculo, decidirRivet,
  type AcaoErro, type Calculo, type Decisao, type Etapa, type Status,
} from "./processamento-regras";
import { buscarElegiveis, lerSaida, lerInfo, ErroSync } from "./sync";
import { importarCaso } from "./importar";
import type { UsuarioAtual } from "./auth";
import { ErroNegocio } from "./repo";
import type { Grupo } from "./types";

export interface Processamento {
  id: string;
  document_group_id: number;
  cnj: string;
  tipo: "novo" | "reprocessar";
  caso_id: string | null;
  etapa: Etapa;
  status: Status;
  erro: string | null;
  calculo_anterior_id: string | null;
  calculo_recente_anterior_id: string | null;
  calculo_novo_id: string | null;
  calculo_disparado_em: string | null;
  calculo_concluido_em: string | null;
  execution_id: number | null;
  execucao_disparada_em: string | null;
  execucao_concluida_em: string | null;
  solicitado_por: string | null;
  solicitado_por_nome?: string | null;
  criado_em: string;
  atualizado_em: string;
  verificado_em: string | null;
}

/** Erro de regra: a rota devolve 400 com a mensagem (lib/api.ts trata ErroNegocio). */
export class ErroProcessamento extends ErroNegocio {}

const minutosDesde = (iso: string | null) => (iso ? (Date.now() - new Date(iso).getTime()) / 60000 : 0);

// ---------- leitura da plataforma (só leitura; black_pearl e japi) ----------

/**
 * Cálculo que a Rivet leria agora (mesma ordem da consulta da Rivet 1423) e o mais recente por data.
 * Mesmos filtros de deleted_at da Rivet em japi.casos, japi.calculos_trabalhistas e japi.verbas.
 */
async function calculosDoCnj(cnj: string): Promise<{ escolhido: Calculo | null; recente: Calculo | null }> {
  const { rows } = await mainDb().query(
    `with ct as (
       select ct.id, ct.tipo_registro, ct.status, ct.created_at,
              (select count(*) from japi.verbas v where v.calculo_trabalhista_id = ct.id and v.deleted_at is null)::int as n_verbas
         from japi.calculos_trabalhistas ct
         join japi.casos c on c.id = ct.caso_id
        where c.numero_caso_cnj = $1 and c.deleted_at is null and ct.deleted_at is null
     )
     (select 'escolhido' as qual, id, tipo_registro, status, n_verbas from ct
       order by (tipo_registro = 'calculo_pje_calc' and status = 'completed' and n_verbas > 0) desc, created_at desc, id desc limit 1)
     union all
     (select 'recente' as qual, id, tipo_registro, status, n_verbas from ct order by created_at desc, id desc limit 1)`,
    [cnj]);
  const ler = (q: string): Calculo | null => {
    const r = rows.find((x: any) => x.qual === q);
    return r ? { id: String(r.id), tipo: String(r.tipo_registro ?? ""), status: String(r.status ?? ""), nVerbas: Number(r.n_verbas) } : null;
  };
  return { escolhido: ler("escolhido"), recente: ler("recente") };
}

async function statusSubsidioCalculo(documentGroupId: number): Promise<string | null> {
  const { rows } = await mainDb().query(
    `select processing_status from black_pearl.subsidies
      where document_group_id = $1 and label = 'calculo_pje_calc' and deleted_at is null
      order by greatest(created_at, updated_at) desc nulls last limit 1`, [documentGroupId]);
  return rows[0]?.processing_status ?? null;
}

async function statusExecucao(executionId: number): Promise<string | null> {
  const { rows } = await mainDb().query(`select status from black_pearl.execution where execution_id = $1`, [executionId]);
  return rows[0]?.status ?? null;
}

// ---------- criação ----------

export interface ResultadoLote { cnj: string; status: "processando" | "entra_direto" | "erro"; mensagem: string }

const INSERIR = `insert into ai_deployment.dasa_acordo_processamentos
    (document_group_id, cnj, tipo, caso_id, etapa, execution_id, solicitado_por)
  values ($1, $2, $3, $4, $5, $6, $7)
  on conflict (cnj) where status = 'andamento' do nothing
  returning id`;

/**
 * Adicionar casos (só a Enter). Cada CNJ: já tem execução 'done' da Rivet -> entra direto (etapa de entrada);
 * senão -> cálculo + Rivet, que exige credencial. Mesmo universo do sync: customer da Dasa, managed_by_us.
 * Tudo em poucas consultas em lote, para responder dentro dos 5 s do ingresso; o trabalho pesado fica no avanço.
 */
export async function adicionarCasos(cnjs: string[], autor: UsuarioAtual): Promise<ResultadoLote[]> {
  if (isDemoMode()) return adicionarCasosDemo(cnjs, autor);
  const aid = aidDb();
  const { rows: noApp } = await aid.query(`select cnj from ai_deployment.dasa_acordo_casos where cnj = any($1)`, [cnjs]);
  const { rows: ativos } = await aid.query(
    `select cnj from ai_deployment.dasa_acordo_processamentos where status = 'andamento' and cnj = any($1)`, [cnjs]);
  const { rows: dgs } = await mainDb().query(
    `select document_group_id, unique_identifier_value as cnj from black_pearl.document_group
      where customer_id = $1 and deleted_at is null and managed_by_us = true and unique_identifier_value = any($2)`,
    [customerId(), cnjs]);
  const dgsPorCnj = new Map<string, number[]>();
  for (const d of dgs) dgsPorCnj.set(d.cnj, [...(dgsPorCnj.get(d.cnj) ?? []), Number(d.document_group_id)]);
  const comDgUnico = cnjs.filter((c) => dgsPorCnj.get(c)?.length === 1);
  const execPorCnj = new Map<string, number>();
  if (comDgUnico.length) for (const e of await buscarElegiveis(comDgUnico)) execPorCnj.set(e.cnj, Number(e.execution_id));
  const setNoApp = new Set(noApp.map((r: any) => r.cnj)), setAtivos = new Set(ativos.map((r: any) => r.cnj));
  const credencial = api.disparosHabilitados() || isDemoMode();

  const out: ResultadoLote[] = [];
  const aInserir: { cnj: string; dg: number; exec: number | null }[] = [];
  for (const cnj of cnjs) {
    const lista = dgsPorCnj.get(cnj) ?? [];
    if (setNoApp.has(cnj)) { out.push({ cnj, status: "erro", mensagem: "Já está no app. Para refazer, use \"Atualizar caso\" no detalhe do caso." }); continue; }
    if (setAtivos.has(cnj)) { out.push({ cnj, status: "erro", mensagem: "Já tem um processamento em andamento." }); continue; }
    if (lista.length === 0) { out.push({ cnj, status: "erro", mensagem: "Não encontrado entre os processos da Dasa geridos pela Enter." }); continue; }
    if (lista.length > 1) { out.push({ cnj, status: "erro", mensagem: `O processo tem ${lista.length} cadastros ativos na plataforma (document_group ${lista.join(", ")}). Resolva na plataforma antes.` }); continue; }
    const exec = execPorCnj.get(cnj) ?? null;
    if (exec == null && !credencial) {
      out.push({ cnj, status: "erro", mensagem: "Sem execução da Rivet na plataforma, e o app ainda não tem credencial para disparar o cálculo." });
      continue;
    }
    aInserir.push({ cnj, dg: lista[0], exec });
    out.push(exec != null
      ? { cnj, status: "entra_direto", mensagem: `Já tem execução da Rivet (${exec}): entra no app sem recalcular.` }
      : { cnj, status: "processando", mensagem: "Na fila: cálculo trabalhista e depois a Rivet, enquanto a tela Processamentos estiver aberta." });
  }
  if (aInserir.length) {
    // Um insert só para o lote inteiro (cada ida ao banco passa pelo conector; o ingresso corta em ~5 s).
    const { rows } = await aid.query(
      `insert into ai_deployment.dasa_acordo_processamentos (document_group_id, cnj, tipo, etapa, execution_id, solicitado_por)
       select x.dg, x.cnj, 'novo', case when x.ex is null then 'calculo' else 'importacao' end, x.ex, $4::uuid
         from unnest($1::bigint[], $2::text[], $3::bigint[]) as x(dg, cnj, ex)
       on conflict (cnj) where status = 'andamento' do nothing
       returning cnj`,
      [aInserir.map((x) => x.dg), aInserir.map((x) => x.cnj), aInserir.map((x) => x.exec), autor.id]);
    const entraram = new Set(rows.map((r: any) => r.cnj));
    for (const r of out) {
      if (r.status !== "erro" && !entraram.has(r.cnj)) Object.assign(r, { status: "erro", mensagem: "Já tem um processamento em andamento." });
    }
  }
  avancarEmSegundoPlano();
  return out;
}

/** Demo: sem plataforma. Todo CNJ fora do app vira um processamento simulado (document_group 0). */
async function adicionarCasosDemo(cnjs: string[], autor: UsuarioAtual): Promise<ResultadoLote[]> {
  const out: ResultadoLote[] = [];
  for (const cnj of cnjs) {
    const { rows: noApp } = await aidDb().query(`select 1 from ai_deployment.dasa_acordo_casos where cnj = $1`, [cnj]);
    if (noApp.length) { out.push({ cnj, status: "erro", mensagem: "Já está no app. Para refazer, use \"Atualizar caso\" no detalhe do caso." }); continue; }
    const { rows } = await aidDb().query(INSERIR, [0, cnj, "novo", null, "calculo", null, autor.id]);
    out.push(rows.length ? { cnj, status: "processando", mensagem: "Modo demo: processamento simulado, sem plataforma." } : { cnj, status: "erro", mensagem: "Já tem um processamento em andamento." });
  }
  avancarEmSegundoPlano();
  return out;
}

/**
 * Atualizar um caso que está no app e ainda em validação (só a Enter). "completo" refaz o cálculo e a Rivet;
 * "so_rivet" roda só a Rivet com o cálculo que a plataforma já tem. No fim os pedidos são trocados pelos da
 * execução nova e as correções feitas nos pedidos se perdem (a tela avisa antes).
 */
export async function atualizarCaso(casoId: string, modo: "completo" | "so_rivet", autor: UsuarioAtual): Promise<{ id: string }> {
  const { rows } = await aidDb().query(
    `select id, cnj, estagio, document_group_id from ai_deployment.dasa_acordo_casos where id = $1`, [casoId]);
  const caso = rows[0];
  if (!caso) throw new ErroProcessamento("Caso não encontrado.");
  if (caso.estagio !== "validacao") throw new ErroProcessamento("O caso já foi enviado à Dasa. Para refazer, devolva para validação antes.");
  if (caso.document_group_id == null && !isDemoMode()) throw new ErroProcessamento("O caso não tem document_group da plataforma.");
  if (!api.disparosHabilitados() && !isDemoMode()) throw new ErroProcessamento("O app ainda não tem credencial da plataforma para disparar.");
  if (modo === "so_rivet" && !isDemoMode()) {
    const { escolhido } = await calculosDoCnj(caso.cnj);
    if (!calculoBom(escolhido)) {
      throw new ErroProcessamento("O caso não tem cálculo PJe-Calc concluído e com verbas. Rodar só a Rivet não adianta: refaça o cálculo e a Rivet.");
    }
  }
  const { rows: ins } = await aidDb().query(INSERIR, [
    Number(caso.document_group_id ?? 0), caso.cnj, "reprocessar", caso.id, modo === "so_rivet" ? "rivet" : "calculo", null, autor.id]);
  if (!ins.length) throw new ErroProcessamento("Esse caso já tem um processamento em andamento.");
  avancarEmSegundoPlano();
  return { id: ins[0].id };
}

// ---------- avanço ----------

async function salvar(db: ClienteBanco | { query: ClienteBanco["query"] }, id: string, campos: Record<string, unknown>) {
  const chaves = Object.keys(campos);
  if (!chaves.length) return;
  const sets = chaves.map((k, i) => `${k} = $${i + 2}`).join(", ");
  await db.query(`update ai_deployment.dasa_acordo_processamentos set ${sets}, atualizado_em = now() where id = $1`,
    [id, ...chaves.map((k) => campos[k])]);
}

/** Quem pediu, como autor da entrada do caso na auditoria. */
async function autorDoPedido(usuarioId: string | null): Promise<UsuarioAtual | null> {
  if (!usuarioId) return null;
  const { rows } = await aidDb().query(`select id, email, nome, grupo from ai_deployment.dasa_acordo_usuarios where id = $1`, [usuarioId]);
  const u = rows[0];
  return u ? { id: u.id, email: u.email, nome: u.nome ?? u.email, grupo: u.grupo as Grupo, grupoReal: u.grupo as Grupo } : null;
}

type Resultado = { campos?: Record<string, unknown>; erro?: string };

const aplicar = (d: Decisao, seAvancar: Record<string, unknown>): Resultado =>
  d.tipo === "falhar" ? { erro: d.erro } : d.tipo === "avancar" ? { campos: seAvancar } : {};

async function passoCalculo(db: ClienteBanco, p: Processamento): Promise<Resultado> {
  if (isDemoMode()) return { campos: { calculo_disparado_em: new Date().toISOString(), calculo_concluido_em: new Date().toISOString(), etapa: "rivet" } };
  if (!p.calculo_disparado_em) {
    const { rows } = await db.query(
      `select count(*)::int as n from ai_deployment.dasa_acordo_processamentos
        where status = 'andamento' and etapa = 'calculo' and calculo_disparado_em is not null`);
    if (rows[0].n >= MAX_CALCULOS_SIMULTANEOS) return {}; // na fila; tenta no próximo ciclo
    const antes = await calculosDoCnj(p.cnj);
    await api.dispararCalculo(p.document_group_id);
    return { campos: { calculo_anterior_id: antes.escolhido?.id ?? null, calculo_recente_anterior_id: antes.recente?.id ?? null, calculo_disparado_em: new Date().toISOString() } };
  }
  const ctx = { anteriorId: p.calculo_anterior_id, recenteAnteriorId: p.calculo_recente_anterior_id, minutos: minutosDesde(p.calculo_disparado_em) };
  const obs: Parameters<typeof decidirCalculo>[1] = await calculosDoCnj(p.cnj);
  let d = decidirCalculo(ctx, obs);
  if (d.tipo === "consultar_plataforma") {
    obs.rodando = await api.calculoRodando(p.document_group_id);
    obs.subsidio = obs.rodando ? null : await statusSubsidioCalculo(p.document_group_id);
    d = decidirCalculo(ctx, obs);
  }
  return aplicar(d, { calculo_novo_id: d.tipo === "avancar" ? d.calculoNovoId : null, calculo_concluido_em: new Date().toISOString(), etapa: "rivet" });
}

async function passoRivet(p: Processamento): Promise<Resultado> {
  // Demo: simula a Rivet terminando, sem número de execução (não existe execução de verdade).
  if (isDemoMode()) return { campos: { execucao_disparada_em: new Date().toISOString(), execucao_concluida_em: new Date().toISOString(), etapa: "importacao" } };
  if (!p.execution_id) {
    const executionId = await api.dispararRivet(p.document_group_id);
    return { campos: { execution_id: executionId, execucao_disparada_em: new Date().toISOString() } };
  }
  const d = decidirRivet({ executionId: p.execution_id, minutos: minutosDesde(p.execucao_disparada_em), status: await statusExecucao(p.execution_id) });
  return aplicar(d, { execucao_concluida_em: new Date().toISOString(), etapa: "importacao" });
}

async function passoImportacao(p: Processamento): Promise<Resultado> {
  if (isDemoMode()) return { erro: "Modo demo: a entrada no app lê a execução na plataforma, que o demo não acessa." };
  const { rows: caso } = await aidDb().query(`select id, estagio from ai_deployment.dasa_acordo_casos where cnj = $1`, [p.cnj]);
  if (p.tipo === "novo" && caso[0]) {
    // O caso entrou por outro caminho (Sincronizar) enquanto isto rodava: o objetivo foi cumprido.
    return { campos: { caso_id: caso[0].id, etapa: "concluido", status: "concluido" } };
  }
  if (p.tipo === "reprocessar" && !caso[0]) return { erro: "O caso não está mais no app." };
  if (p.tipo === "reprocessar" && caso[0].estagio !== "validacao") {
    return { erro: "O caso foi enviado à Dasa durante o processamento; os pedidos não foram trocados." };
  }
  // Execução 'done' mais recente da Rivet (a mesma escolha do Sincronizar). Se a Rivet foi rodada de novo depois,
  // é a nova que vale, como na Verzani.
  const el = (await buscarElegiveis([p.cnj]))[0];
  const executionId = el ? Number(el.execution_id) : p.execution_id;
  if (executionId == null) return { erro: "Nenhuma execução concluída da Rivet para este processo entre os casos geridos pela Enter." };
  let saida;
  try { saida = await lerSaida(executionId); } catch (e) {
    if (e instanceof ErroSync) return { erro: `${e.message}. Se faltou o cálculo, use "Refazer desde o cálculo".` };
    throw e;
  }
  const info = await lerInfo(executionId);
  const autor = await autorDoPedido(p.solicitado_por);
  const r = await comTransacao((c) => importarCaso(c, {
    cnj: p.cnj, documentGroupId: p.document_group_id, customerId: customerId(), executionId, saida, contexto: { info }, autor,
    soSeAtualizavel: true,
  }));
  if (r.ignorado) {
    // Revalidado com a linha travada: ou o caso saiu da validação, ou já está com esta mesma execução.
    const { rows: agora } = await aidDb().query(`select estagio from ai_deployment.dasa_acordo_casos where id = $1`, [r.casoId]);
    if (agora[0]?.estagio !== "validacao") return { erro: "O caso foi enviado à Dasa durante o processamento; os pedidos não foram trocados." };
  }
  return { campos: { caso_id: r.casoId, execution_id: executionId, etapa: "concluido", status: "concluido" } };
}

/** Avança um processamento no máximo uma etapa, com a linha travada (duas abas não disparam a mesma coisa). */
export async function avancarProcessamento(id: string): Promise<void> {
  const client = await aidDb().connect();
  try {
    await client.query("begin");
    const { rows } = await client.query(
      `select * from ai_deployment.dasa_acordo_processamentos where id = $1 and status = 'andamento' for update skip locked`, [id]);
    const p: Processamento | undefined = rows[0];
    if (!p || (p.verificado_em && Date.now() - new Date(p.verificado_em).getTime() < INTERVALO_VERIFICACAO_MS)) {
      await client.query("commit");
      return;
    }
    await client.query(`update ai_deployment.dasa_acordo_processamentos set verificado_em = now() where id = $1`, [id]);
    let r: Resultado;
    try {
      r = p.etapa === "calculo" ? await passoCalculo(client, p)
        : p.etapa === "rivet" ? await passoRivet(p)
        : p.etapa === "importacao" ? await passoImportacao(p)
        : {};
    } catch (e) {
      const msg = e instanceof api.ErroEnterApi ? e.message : `Erro inesperado: ${(e as Error)?.message ?? e}`;
      console.error(`[processamento] ${p.cnj} (${p.etapa}):`, (e as Error)?.message ?? e);
      r = { erro: msg };
    }
    if (r.erro) await salvar(client, id, { status: "erro", erro: r.erro });
    else if (r.campos) await salvar(client, id, r.campos);
    await client.query("commit");
    if (r.erro || r.campos?.status) console.info(`[processamento] ${p.cnj}: ${r.erro ? "erro: " + r.erro : "concluído"}`);
  } catch (e) {
    await client.query("rollback").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Como na Verzani: processamento de caso novo que ficou com erro, mas cujo caso já entrou no app por outro caminho,
 * passa a concluído. `atualizado_em` não muda de propósito (a tela esconde concluídos antigos).
 */
async function encerrarErrosJaResolvidos(): Promise<void> {
  await aidDb().query(
    `update ai_deployment.dasa_acordo_processamentos p set status = 'concluido', etapa = 'concluido', caso_id = c.id
       from ai_deployment.dasa_acordo_casos c
      where c.cnj = p.cnj and p.tipo = 'novo' and p.status = 'erro'`);
}

const gp = globalThis as unknown as { __raProcDesde?: number | null };
/** Uma rodada de avanço que passa disto é considerada perdida e não impede a próxima. */
const RODADA_PERDIDA_MS = 10 * 60_000;

/** Avança todos os processamentos em andamento, em segundo plano e um por vez neste processo. */
export function avancarEmSegundoPlano(): void {
  if (gp.__raProcDesde && Date.now() - gp.__raProcDesde < RODADA_PERDIDA_MS) return;
  const desde = Date.now();
  gp.__raProcDesde = desde;
  (async () => {
    const { rows } = await aidDb().query(
      `select id from ai_deployment.dasa_acordo_processamentos where status = 'andamento' order by criado_em limit 60`);
    for (const r of rows) await avancarProcessamento(r.id).catch((e) => console.error("[processamento] avanço:", e?.message ?? e));
    await encerrarErrosJaResolvidos().catch(() => undefined);
  })()
    .catch((e) => console.error("[processamento] avanço:", e?.message ?? e))
    .finally(() => { if (gp.__raProcDesde === desde) gp.__raProcDesde = null; });
}

// ---------- tela ----------

/** Em andamento e os das últimas 24 h, mais recentes primeiro. */
export async function listarProcessamentos(): Promise<Processamento[]> {
  const { rows } = await aidDb().query(
    `select p.*, u.nome as solicitado_por_nome
       from ai_deployment.dasa_acordo_processamentos p
       left join ai_deployment.dasa_acordo_usuarios u on u.id = p.solicitado_por
      where p.status = 'andamento' or p.atualizado_em > now() - interval '24 hours'
      order by p.criado_em desc limit 150`);
  return rows;
}

/** Último processamento do processo (detalhe do caso). */
export async function ultimoDoCnj(cnj: string): Promise<Processamento | null> {
  const { rows } = await aidDb().query(
    `select p.*, u.nome as solicitado_por_nome from ai_deployment.dasa_acordo_processamentos p
       left join ai_deployment.dasa_acordo_usuarios u on u.id = p.solicitado_por
      where p.cnj = $1 order by p.criado_em desc limit 1`, [cnj]);
  return rows[0] ?? null;
}

export async function agirNoErro(id: string, acao: AcaoErro): Promise<void> {
  const { rows } = await aidDb().query(
    `select p.etapa, p.status, p.cnj, p.tipo, c.estagio from ai_deployment.dasa_acordo_processamentos p
       left join ai_deployment.dasa_acordo_casos c on c.cnj = p.cnj where p.id = $1`, [id]);
  if (!rows[0]) throw new ErroProcessamento("Processamento não encontrado.");
  if (rows[0].tipo === "reprocessar" && rows[0].estagio !== "validacao") {
    throw new ErroProcessamento("O caso não está em validação. Para refazer, devolva o caso para validação e use \"Atualizar caso\".");
  }
  const r = camposDaAcao(rows[0], acao);
  if (!r.ok) throw new ErroProcessamento(r.erro);
  if (acao !== "tentar_de_novo" || rows[0].etapa !== "importacao") {
    if (!api.disparosHabilitados() && !isDemoMode()) throw new ErroProcessamento("O app ainda não tem credencial da plataforma para disparar.");
  }
  try {
    await salvar(aidDb(), id, r.campos);
  } catch (e: any) {
    // Índice único: outro processamento do mesmo processo já está em andamento.
    if (String(e?.message ?? "").includes("dasa_acordo_processamentos_um_ativo_idx")) throw new ErroProcessamento("Esse processo já tem outro processamento em andamento.");
    throw e;
  }
  avancarEmSegundoPlano();
}
