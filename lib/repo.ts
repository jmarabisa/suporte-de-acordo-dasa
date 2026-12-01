import { aidDb, comTransacao } from "./db";
import type { UsuarioAtual } from "./auth";
import { registrarEvento } from "./eventos";
import { totaisDoCaso, valoresEfetivos, type LinhaCalculo } from "./totais";
import { avaliarAlcada, PARAMETROS_ALCADA, type ParametrosAlcada, type ChaveParametro } from "./alcada-politica";
import { emCentavos } from "./formato";
import { infoDoContexto } from "./info-gerais";
import { encargosEsperados, jurosEfetivo } from "./encargos";
import type { Alcada, Caso, Negociacao, Pedido, Estagio } from "./types";

const n = (v: any): number | null => (v == null || v === "" ? null : Number(v));
const iso = (v: any): string | null => (v == null ? null : v instanceof Date ? v.toISOString() : String(v));

export class ErroNegocio extends Error {}

function casoDe(r: any): Caso {
  return {
    id: r.id, document_group_id: n(r.document_group_id), cnj: r.cnj, customer_id: Number(r.customer_id),
    execution_id_referencia: n(r.execution_id_referencia), estagio: r.estagio, validado_por_nome: r.validado_por_nome ?? null,
    validado_em: iso(r.validado_em), rivet_total_risco_piso: n(r.rivet_total_risco_piso), rivet_total_risco_teto: n(r.rivet_total_risco_teto),
    rivet_cobertura_gd: r.rivet_cobertura_gd ?? "", rivet_versao_premissas: r.rivet_versao_premissas ?? "",
    rivet_premissas_as_of: r.rivet_premissas_as_of ?? "", rivet_alcada: typeof r.rivet_alcada === "string" ? JSON.parse(r.rivet_alcada) : r.rivet_alcada ?? null,
    contexto: typeof r.contexto === "string" ? JSON.parse(r.contexto) : r.contexto ?? {},
    rivet_encargos: typeof r.rivet_encargos === "string" ? JSON.parse(r.rivet_encargos) : r.rivet_encargos ?? null,
    criado_em: iso(r.criado_em)!, atualizado_em: iso(r.atualizado_em)!,
  };
}

function pedidoDe(r: any): Pedido {
  return {
    id: r.id, caso_id: r.caso_id, ordem: Number(r.ordem), categoria: r.categoria, slug: r.slug ?? null,
    valor_pedido: n(r.valor_pedido), valor_calculado: Number(r.valor_calculado) || 0, pc: n(r.pc), gd: n(r.gd),
    gd_faixa_piso: n(r.gd_faixa_piso), gd_faixa_teto: n(r.gd_faixa_teto), cobertura_gd: n(r.cobertura_gd),
    risco_piso: Number(r.risco_piso) || 0, risco_teto: Number(r.risco_teto) || 0, alavancas: r.alavancas ?? "",
    n_julgado: n(r.n_julgado), ic95_pp: r.ic95_pp ?? "", procedencia: r.procedencia ?? "",
    nao_precificada: Boolean(r.nao_precificada), motivo_nao_precificada: r.motivo_nao_precificada ?? null,
    corrigido_valor_calculado: n(r.corrigido_valor_calculado), corrigido_pc: n(r.corrigido_pc), corrigido_gd: n(r.corrigido_gd),
    corrigido_motivo: r.corrigido_motivo ?? null, corrigido_por_nome: r.corrigido_por_nome ?? null, corrigido_em: iso(r.corrigido_em),
    juros_calculado: n(r.juros_calculado),
    composicao: typeof r.composicao === "string" ? JSON.parse(r.composicao) : r.composicao ?? null,
  };
}

export const paraCalculo = (p: Pedido): LinhaCalculo => ({
  valorCalculado: p.valor_calculado, pc: p.pc, gd: p.gd, gdFaixaPiso: p.gd_faixa_piso, gdFaixaTeto: p.gd_faixa_teto,
  riscoPiso: p.risco_piso, riscoTeto: p.risco_teto, naoPrecificada: p.nao_precificada,
  corrigidoValorCalculado: p.corrigido_valor_calculado, corrigidoPc: p.corrigido_pc, corrigidoGd: p.corrigido_gd,
});

const SQL_CASO = `select c.*, u.nome as validado_por_nome from ai_deployment.dasa_acordo_casos c
  left join ai_deployment.dasa_acordo_usuarios u on u.id = c.validado_por`;

export async function buscarCaso(id: string): Promise<Caso | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { rows } = await aidDb().query(`${SQL_CASO} where c.id = $1`, [id]);
  return rows[0] ? casoDe(rows[0]) : null;
}

export async function listarPedidos(casoId: string): Promise<Pedido[]> {
  const { rows } = await aidDb().query(
    `select p.*, u.nome as corrigido_por_nome from ai_deployment.dasa_acordo_pedidos p
     left join ai_deployment.dasa_acordo_usuarios u on u.id = p.corrigido_por where p.caso_id = $1 order by p.ordem`, [casoId]);
  return rows.map(pedidoDe);
}

export interface ItemFila {
  id: string; cnj: string; estagio: Estagio; riscoPiso: number; riscoTeto: number;
  linhas: number; naoPrecificadas: number; atualizadoEm: string; alcadaStatus: "liberada" | "aguardando_aprovacao" | "recusada" | null;
  cargo: string | null;
  /** De contexto.info (lib/info-gerais.ts); null em caso que ainda não teve as informações lidas. */
  reclamante: string | null; vara: string | null; situacaoSaida: string | null; dataDemissao: string | null;
  validadoEm: string | null;
}

/** Fila de casos. `somenteEstagio` limita o que o grupo pode ver (Dasa só vê o que foi liberado para ela). */
export async function listarFila(somenteEstagio?: Estagio): Promise<ItemFila[]> {
  const db = aidDb();
  const { rows: cs } = await db.query(`${SQL_CASO} ${somenteEstagio ? "where c.estagio = $1" : ""} order by c.atualizado_em desc`, somenteEstagio ? [somenteEstagio] : []);
  const { rows: ps } = await db.query(`select p.* from ai_deployment.dasa_acordo_pedidos p order by p.ordem`);
  const { rows: al } = await db.query(`select caso_id, status from ai_deployment.dasa_acordo_alcadas`);
  const { rows: rec } = await db.query(`select caso_id from ai_deployment.dasa_acordo_recusas`);
  const porCaso = new Map<string, Pedido[]>();
  for (const r of ps) { const p = pedidoDe(r); (porCaso.get(p.caso_id) ?? porCaso.set(p.caso_id, []).get(p.caso_id)!).push(p); }
  const alc = new Map<string, string>(al.map((a: any) => [a.caso_id, a.status]));
  const recs = new Set<string>(rec.map((r: any) => r.caso_id));
  return cs.map((r: any) => {
    const caso = casoDe(r);
    const info = infoDoContexto(caso.contexto);
    const t = totaisDoCaso((porCaso.get(caso.id) ?? []).map(paraCalculo));
    return {
      id: caso.id, cnj: caso.cnj, estagio: caso.estagio, riscoPiso: t.riscoPiso, riscoTeto: t.riscoTeto, linhas: t.linhas,
      naoPrecificadas: t.naoPrecificadas, atualizadoEm: caso.atualizado_em, cargo: info?.funcao ?? caso.contexto?.cargo ?? null,
      reclamante: info?.reclamante ?? null, vara: info?.vara ?? null, situacaoSaida: info?.situacaoSaida ?? null,
      dataDemissao: info?.dataDemissao ?? null, validadoEm: caso.validado_em,
      alcadaStatus: (alc.get(caso.id) as any) ?? (recs.has(caso.id) ? "recusada" : null),
    };
  });
}

/* ------------------------------ correção da Enter ------------------------------ */

export interface CorrecaoEntrada { valorCalculado?: number | null; pc?: number | null; gd?: number | null; motivo: string }

function validarFracao(v: number | null | undefined, nome: string) {
  if (v == null) return;
  if (!isFinite(v) || v < 0 || v > 1) throw new ErroNegocio(`${nome} precisa estar entre 0% e 100%.`);
}

const LIMITE_TEXTO = 2000;
function textoCurto(v: string | null | undefined, nome: string): void {
  if (v && v.length > LIMITE_TEXTO) throw new ErroNegocio(`${nome} passa de ${LIMITE_TEXTO} caracteres.`);
}
/** Dinheiro gravado sempre em centavos inteiros. */
const centavos = (v: number): number => Math.round(v * 100) / 100;

export async function corrigirPedido(casoId: string, pedidoId: string, e: CorrecaoEntrada, autor: UsuarioAtual): Promise<void> {
  if (!e.motivo?.trim()) throw new ErroNegocio("Informe o motivo da correção.");
  textoCurto(e.motivo, "O motivo");
  if (e.valorCalculado == null && e.pc == null && e.gd == null) throw new ErroNegocio("Informe ao menos um valor para corrigir.");
  if (e.valorCalculado != null && (!isFinite(e.valorCalculado) || e.valorCalculado < 0)) throw new ErroNegocio("Valor calculado inválido.");
  validarFracao(e.pc, "Pc"); validarFracao(e.gd, "Gd");
  await comTransacao(async (c) => {
    const { rows: cs } = await c.query(`select estagio, cnj from ai_deployment.dasa_acordo_casos where id = $1 for update`, [casoId]);
    if (!cs[0]) throw new ErroNegocio("Caso não encontrado.");
    if (cs[0].estagio !== "validacao") throw new ErroNegocio("O caso já foi enviado à Dasa. Revogue a liberação antes de corrigir.");
    const { rows } = await c.query(`select * from ai_deployment.dasa_acordo_pedidos where id = $1 and caso_id = $2 for update`, [pedidoId, casoId]);
    if (!rows[0]) throw new ErroNegocio("Pedido não encontrado.");
    const antes = pedidoDe(rows[0]);
    // Campo em branco mantém a correção que já existia (a tela diz "deixe em branco o que não muda");
    // para limpar, "Desfazer correção".
    const valorNovo = e.valorCalculado != null ? centavos(e.valorCalculado) : antes.corrigido_valor_calculado ?? null;
    const pcNovo = e.pc != null ? e.pc : antes.corrigido_pc ?? null;
    const gdNovo = e.gd != null ? e.gd : antes.corrigido_gd ?? null;
    await c.query(
      `update ai_deployment.dasa_acordo_pedidos set corrigido_valor_calculado = $3, corrigido_pc = $4, corrigido_gd = $5,
         corrigido_motivo = $6, corrigido_por = $7, corrigido_em = now() where id = $1 and caso_id = $2`,
      [pedidoId, casoId, valorNovo, pcNovo, gdNovo, e.motivo.trim(), autor.id]);
    const depois = { ...antes, corrigido_valor_calculado: valorNovo, corrigido_pc: pcNovo, corrigido_gd: gdNovo };
    const r = (p: Pedido) => { const v = valoresEfetivos(paraCalculo(p)); return { piso: v.riscoPiso, teto: v.riscoTeto, pc: v.pc, gd: v.gd, valor: v.valorCalculado }; };
    await registrarEvento(c, { casoId, cnj: cs[0].cnj, acao: "correcao_pedido", motivo: e.motivo.trim(), autor, antes: { pedido: antes.categoria, ...r(antes) }, depois: { pedido: antes.categoria, ...r(depois) } });
    await c.query(`update ai_deployment.dasa_acordo_casos set atualizado_em = now() where id = $1`, [casoId]);
  });
}

export async function desfazerCorrecao(casoId: string, pedidoId: string, autor: UsuarioAtual): Promise<void> {
  await comTransacao(async (c) => {
    const { rows: cs } = await c.query(`select estagio, cnj from ai_deployment.dasa_acordo_casos where id = $1 for update`, [casoId]);
    if (!cs[0]) throw new ErroNegocio("Caso não encontrado.");
    if (cs[0].estagio !== "validacao") throw new ErroNegocio("O caso já foi enviado à Dasa. Revogue a liberação antes de mexer nas correções.");
    const { rows } = await c.query(`select categoria, corrigido_valor_calculado, corrigido_pc, corrigido_gd from ai_deployment.dasa_acordo_pedidos where id = $1 and caso_id = $2`, [pedidoId, casoId]);
    if (!rows[0]) throw new ErroNegocio("Pedido não encontrado.");
    await c.query(`update ai_deployment.dasa_acordo_pedidos set corrigido_valor_calculado = null, corrigido_pc = null, corrigido_gd = null,
       corrigido_motivo = null, corrigido_por = null, corrigido_em = null where id = $1`, [pedidoId]);
    await registrarEvento(c, { casoId, cnj: cs[0].cnj, acao: "correcao_desfeita", autor,
      antes: { pedido: rows[0].categoria, valor_calculado: n(rows[0].corrigido_valor_calculado), pc: n(rows[0].corrigido_pc), gd: n(rows[0].corrigido_gd) } });
  });
}

/* ------------------------------ estágio ------------------------------ */

export async function validarEEnviar(casoId: string, autor: UsuarioAtual): Promise<void> {
  await comTransacao(async (c) => {
    const { rows } = await c.query(`select estagio, cnj from ai_deployment.dasa_acordo_casos where id = $1 for update`, [casoId]);
    if (!rows[0]) throw new ErroNegocio("Caso não encontrado.");
    if (rows[0].estagio !== "validacao") throw new ErroNegocio("O caso já está com a Dasa.");
    const { rows: ps } = await c.query(`select * from ai_deployment.dasa_acordo_pedidos where caso_id = $1`, [casoId]);
    if (ps.length === 0) throw new ErroNegocio("O caso não tem pedidos. Sincronize de novo antes de enviar.");
    const t = totaisDoCaso(ps.map(pedidoDe).map(paraCalculo));
    await c.query(`update ai_deployment.dasa_acordo_casos set estagio = 'dasa', validado_por = $2, validado_em = now(), atualizado_em = now() where id = $1`, [casoId, autor.id]);
    await registrarEvento(c, { casoId, cnj: rows[0].cnj, acao: "risco_liberado", autor, depois: { risco_piso: t.riscoPiso, risco_teto: t.riscoTeto, nao_precificadas: t.naoPrecificadas } });
  });
}

/** Dasa devolve para correção; a Enter revoga. Com alçada liberada, desfaça a alçada primeiro. */
export async function devolverParaValidacao(casoId: string, autor: UsuarioAtual, motivo: string): Promise<void> {
  if (!motivo?.trim()) throw new ErroNegocio("Informe o motivo.");
  textoCurto(motivo, "O motivo");
  await comTransacao(async (c) => {
    const { rows } = await c.query(`select estagio, cnj from ai_deployment.dasa_acordo_casos where id = $1 for update`, [casoId]);
    if (!rows[0]) throw new ErroNegocio("Caso não encontrado.");
    if (rows[0].estagio !== "dasa") throw new ErroNegocio("O caso já está em validação.");
    const { rows: al } = await c.query(`select 1 from ai_deployment.dasa_acordo_alcadas where caso_id = $1`, [casoId]);
    if (al[0]) throw new ErroNegocio("Há alçada liberada neste caso. Desfaça a alçada antes de devolver.");
    await c.query(`update ai_deployment.dasa_acordo_casos set estagio = 'validacao', validado_por = null, validado_em = null, atualizado_em = now() where id = $1`, [casoId]);
    await c.query(`delete from ai_deployment.dasa_acordo_recusas where caso_id = $1`, [casoId]);
    await registrarEvento(c, { casoId, cnj: rows[0].cnj, acao: autor.grupoReal === "enter" ? "risco_revogado" : "devolvido", motivo: motivo.trim(), autor });
  });
}

/* ------------------------------ alçada ------------------------------ */

export async function lerParametros(): Promise<ParametrosAlcada> {
  const { rows } = await aidDb().query(`select chave, valor_num from ai_deployment.dasa_acordo_alcada_parametros`);
  const p: ParametrosAlcada = {};
  for (const d of PARAMETROS_ALCADA) {
    const r = rows.find((x: any) => x.chave === d.chave);
    p[d.chave] = r ? n(r.valor_num) : null;
  }
  return p;
}

export async function salvarParametro(chave: string, valor: number | null, autor: UsuarioAtual): Promise<void> {
  if (!PARAMETROS_ALCADA.some((d) => d.chave === chave)) throw new ErroNegocio("Parâmetro desconhecido.");
  if (valor != null && (!isFinite(valor) || valor < 0)) throw new ErroNegocio("Valor inválido.");
  await comTransacao(async (c) => {
    const { rows } = await c.query(`select valor_num from ai_deployment.dasa_acordo_alcada_parametros where chave = $1 for update`, [chave]);
    const antes = rows[0] ? n(rows[0].valor_num) : null;
    await c.query(
      `insert into ai_deployment.dasa_acordo_alcada_parametros (chave, valor_num, atualizado_por, atualizado_em) values ($1, $2, $3, now())
       on conflict (chave) do update set valor_num = excluded.valor_num, atualizado_por = excluded.atualizado_por, atualizado_em = now()`,
      [chave, valor, autor.id]);
    await registrarEvento(c, { acao: "alcada_parametro", autor, antes: { [chave]: antes }, depois: { [chave]: valor } });
  });
}

function alcadaDe(r: any): Alcada {
  return {
    caso_id: r.caso_id, valor_liberado: Number(r.valor_liberado), status: r.status, estado_politica: r.estado_politica,
    motivos: typeof r.motivos === "string" ? JSON.parse(r.motivos) : r.motivos ?? [],
    risco_piso_na_liberacao: n(r.risco_piso_na_liberacao), risco_teto_na_liberacao: n(r.risco_teto_na_liberacao),
    observacao: r.observacao ?? null, liberado_por_nome: r.liberado_por_nome ?? null, liberado_em: iso(r.liberado_em)!,
    aprovado_por_nome: r.aprovado_por_nome ?? null, aprovado_em: iso(r.aprovado_em), motivo_aprovacao: r.motivo_aprovacao ?? null,
    audiencia_em: r.audiencia_em ?? null, audiencia_tipo: r.audiencia_tipo ?? null,
  };
}

const SQL_ALCADA = `select a.*, u.nome as liberado_por_nome, ua.nome as aprovado_por_nome from ai_deployment.dasa_acordo_alcadas a
  join ai_deployment.dasa_acordo_usuarios u on u.id = a.liberado_por left join ai_deployment.dasa_acordo_usuarios ua on ua.id = a.aprovado_por`;

export async function buscarAlcada(casoId: string): Promise<Alcada | null> {
  const { rows } = await aidDb().query(`${SQL_ALCADA} where a.caso_id = $1`, [casoId]);
  return rows[0] ? alcadaDe(rows[0]) : null;
}

export async function buscarRecusa(casoId: string): Promise<{ motivo: string; recusado_em: string; recusado_por_nome: string | null } | null> {
  const { rows } = await aidDb().query(
    `select r.motivo, r.recusado_em, u.nome as recusado_por_nome from ai_deployment.dasa_acordo_recusas r
     left join ai_deployment.dasa_acordo_usuarios u on u.id = r.recusado_por where r.caso_id = $1`, [casoId]);
  return rows[0] ? { motivo: rows[0].motivo, recusado_em: iso(rows[0].recusado_em)!, recusado_por_nome: rows[0].recusado_por_nome ?? null } : null;
}

export interface ResultadoLiberacao { status: "liberada" | "aguardando_aprovacao"; estado: string; mensagem: string; motivos: string[] }

export interface OpcoesLiberacao {
  /** Audiência que vale na hora da liberação: a alçada fica sendo para ela. */
  audiencia?: { em: string; tipo: string | null } | null;
  /** Nova audiência pede nova alçada: a rota já conferiu que há nova audiência pendente; a alçada anterior é substituída. */
  novaAudiencia?: boolean;
}

/**
 * Libera a alçada: a política decide se vale na hora ou se espera a Enter. Sem política, vale e o evento registra "não
 * configurada". Com `novaAudiencia`, substitui a alçada anterior (que fica no "antes" do evento), como no app da Verzani.
 */
export async function liberarAlcada(casoId: string, autor: UsuarioAtual, valor: number, observacao: string | null, opcoes: OpcoesLiberacao = {}): Promise<ResultadoLiberacao> {
  if (!isFinite(valor) || centavos(valor) < 0.01) throw new ErroNegocio("Informe o valor da alçada.");
  valor = centavos(valor);
  textoCurto(observacao, "A observação");
  const params = await lerParametros();
  return comTransacao(async (c) => {
    const { rows } = await c.query(`select estagio, cnj from ai_deployment.dasa_acordo_casos where id = $1 for update`, [casoId]);
    if (!rows[0]) throw new ErroNegocio("Caso não encontrado.");
    if (rows[0].estagio !== "dasa") throw new ErroNegocio("A alçada só é liberada depois que o risco é validado e enviado à Dasa.");
    const { rows: ja } = await c.query(`select * from ai_deployment.dasa_acordo_alcadas where caso_id = $1 for update`, [casoId]);
    if (ja[0] && !opcoes.novaAudiencia) throw new ErroNegocio("Este caso já tem alçada. Desfaça a anterior para liberar outra.");
    if (!ja[0] && opcoes.novaAudiencia) throw new ErroNegocio("Este caso não tem alçada anterior.");
    const anterior = ja[0] ? { valor: Number(ja[0].valor_liberado), status: ja[0].status, liberado_em: iso(ja[0].liberado_em), audiencia_em: ja[0].audiencia_em ?? null, observacao: ja[0].observacao ?? null } : undefined;
    if (ja[0]) await c.query(`delete from ai_deployment.dasa_acordo_alcadas where caso_id = $1`, [casoId]);
    await c.query(`delete from ai_deployment.dasa_acordo_recusas where caso_id = $1`, [casoId]);
    const { rows: ps } = await c.query(`select * from ai_deployment.dasa_acordo_pedidos where caso_id = $1`, [casoId]);
    const t = totaisDoCaso(ps.map(pedidoDe).map(paraCalculo));
    const av = avaliarAlcada(valor, t.riscoTeto, params);
    const motivos = av.estado === "aprovacao_necessaria" ? av.motivos : [];
    const status = av.estado === "aprovacao_necessaria" ? "aguardando_aprovacao" : "liberada";
    await c.query(
      `insert into ai_deployment.dasa_acordo_alcadas (caso_id, valor_liberado, status, estado_politica, motivos, risco_piso_na_liberacao, risco_teto_na_liberacao, observacao, liberado_por, audiencia_em, audiencia_tipo)
       values ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10,$11)`,
      [casoId, valor, status, av.estado, JSON.stringify(motivos), t.riscoPiso, t.riscoTeto, observacao?.trim() || null, autor.id,
       opcoes.audiencia?.em ?? null, opcoes.audiencia?.tipo ?? null]);
    await registrarEvento(c, { casoId, cnj: rows[0].cnj, autor, acao: status === "liberada" ? "alcada_liberada" : "alcada_aguardando_aprovacao",
      antes: anterior,
      depois: { valor, estado_politica: av.estado, motivos, risco_piso: t.riscoPiso, risco_teto: t.riscoTeto,
        ...(opcoes.audiencia ? { audiencia_em: opcoes.audiencia.em, audiencia_tipo: opcoes.audiencia.tipo } : {}),
        ...(opcoes.novaAudiencia ? { nova_audiencia: true } : {}) } });
    return { status, estado: av.estado, mensagem: av.mensagem, motivos } as ResultadoLiberacao;
  });
}

export async function aprovarAlcada(casoId: string, autor: UsuarioAtual, motivo: string): Promise<void> {
  if (!motivo?.trim()) throw new ErroNegocio("Informe o motivo da aprovação.");
  await comTransacao(async (c) => {
    const { rows } = await c.query(`select a.status, a.valor_liberado, k.cnj from ai_deployment.dasa_acordo_alcadas a join ai_deployment.dasa_acordo_casos k on k.id = a.caso_id where a.caso_id = $1 for update of a`, [casoId]);
    if (!rows[0]) throw new ErroNegocio("Este caso não tem alçada.");
    if (rows[0].status !== "aguardando_aprovacao") throw new ErroNegocio("A alçada não está aguardando aprovação.");
    await c.query(`update ai_deployment.dasa_acordo_alcadas set status = 'liberada', aprovado_por = $2, aprovado_em = now(), motivo_aprovacao = $3 where caso_id = $1`, [casoId, autor.id, motivo.trim()]);
    await registrarEvento(c, { casoId, cnj: rows[0].cnj, acao: "alcada_aprovada", motivo: motivo.trim(), autor, depois: { valor: Number(rows[0].valor_liberado) } });
  });
}

export async function desfazerAlcada(casoId: string, autor: UsuarioAtual, motivo: string): Promise<void> {
  if (!motivo?.trim()) throw new ErroNegocio("Informe o motivo.");
  textoCurto(motivo, "O motivo");
  await comTransacao(async (c) => {
    await c.query(`select 1 from ai_deployment.dasa_acordo_casos where id = $1 for update`, [casoId]);
    const { rows } = await c.query(`select a.valor_liberado, a.status, k.cnj from ai_deployment.dasa_acordo_alcadas a join ai_deployment.dasa_acordo_casos k on k.id = a.caso_id where a.caso_id = $1 for update of a`, [casoId]);
    if (!rows[0]) throw new ErroNegocio("Este caso não tem alçada.");
    const { rows: neg } = await c.query(`select desfecho from ai_deployment.dasa_acordo_negociacao where caso_id = $1`, [casoId]);
    if (neg[0]?.desfecho === "acordo_fechado") throw new ErroNegocio("Há acordo fechado neste caso. Não dá para desfazer a alçada.");
    await c.query(`delete from ai_deployment.dasa_acordo_alcadas where caso_id = $1`, [casoId]);
    await registrarEvento(c, { casoId, cnj: rows[0].cnj, acao: "alcada_desfeita", motivo: motivo.trim(), autor, antes: { valor: Number(rows[0].valor_liberado), status: rows[0].status } });
  });
}

export async function recusarAlcada(casoId: string, autor: UsuarioAtual, motivo: string): Promise<void> {
  if (!motivo?.trim()) throw new ErroNegocio("Informe o motivo da recusa.");
  await comTransacao(async (c) => {
    const { rows } = await c.query(`select estagio, cnj from ai_deployment.dasa_acordo_casos where id = $1 for update`, [casoId]);
    if (!rows[0]) throw new ErroNegocio("Caso não encontrado.");
    if (rows[0].estagio !== "dasa") throw new ErroNegocio("O caso ainda não está com a Dasa.");
    const { rows: al } = await c.query(`select 1 from ai_deployment.dasa_acordo_alcadas where caso_id = $1`, [casoId]);
    if (al[0]) throw new ErroNegocio("Este caso tem alçada. Desfaça a alçada antes de recusar.");
    await c.query(
      `insert into ai_deployment.dasa_acordo_recusas (caso_id, motivo, recusado_por) values ($1,$2,$3)
       on conflict (caso_id) do update set motivo = excluded.motivo, recusado_por = excluded.recusado_por, recusado_em = now()`,
      [casoId, motivo.trim(), autor.id]);
    await registrarEvento(c, { casoId, cnj: rows[0].cnj, acao: "alcada_recusada", motivo: motivo.trim(), autor });
  });
}

export async function desfazerRecusa(casoId: string, autor: UsuarioAtual): Promise<void> {
  await comTransacao(async (c) => {
    const { rows } = await c.query(`delete from ai_deployment.dasa_acordo_recusas where caso_id = $1 returning motivo`, [casoId]);
    if (!rows[0]) throw new ErroNegocio("Este caso não está recusado.");
    await registrarEvento(c, { casoId, acao: "recusa_desfeita", autor, antes: { motivo: rows[0].motivo } });
  });
}

export async function listarAlcadas(): Promise<(Alcada & { cnj: string; riscoPisoAtual: number; riscoTetoAtual: number })[]> {
  const { rows } = await aidDb().query(`${SQL_ALCADA} order by a.liberado_em desc`);
  const { rows: cs } = await aidDb().query(`select id, cnj from ai_deployment.dasa_acordo_casos`);
  const cnj = new Map<string, string>(cs.map((r: any) => [r.id, r.cnj]));
  const out = [];
  for (const r of rows) {
    const a = alcadaDe(r);
    const t = totaisDoCaso((await listarPedidos(a.caso_id)).map(paraCalculo));
    out.push({ ...a, cnj: cnj.get(a.caso_id) ?? "", riscoPisoAtual: t.riscoPiso, riscoTetoAtual: t.riscoTeto });
  }
  return out;
}

/* ------------------------------ negociação ------------------------------ */

const NEG_CAMPOS = ["contato_em", "primeira_proposta", "contraproposta", "contraproposta_em", "desfecho", "valor_fechado", "fechado_em", "motivo"] as const;
export const MOTIVOS_SEM_ACORDO = ["valor_muito_alto", "advogado_nao_responde", "sem_interesse", "outro"];
export const DESFECHOS = ["em_negociacao", "acordo_fechado", "sem_acordo"];
/** AAAA-MM-DD de calendário real (2026-02-30 não passa). */
export function dataValida(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

function negDe(r: any): Negociacao {
  const d = (v: any) => (v == null || v === "" ? null : String(v).slice(0, 10));
  return {
    contato_em: d(r.contato_em), primeira_proposta: n(r.primeira_proposta), contraproposta: n(r.contraproposta), contraproposta_em: d(r.contraproposta_em),
    desfecho: r.desfecho ?? "em_negociacao", valor_fechado: n(r.valor_fechado), fechado_em: d(r.fechado_em), motivo: r.motivo || null,
    atualizado_por_nome: r.atualizado_por_nome ?? null, atualizado_em: iso(r.atualizado_em),
  };
}

export async function buscarNegociacao(casoId: string): Promise<Negociacao | null> {
  const { rows } = await aidDb().query(
    `select n.*, n.contato_em::text as contato_em, n.contraproposta_em::text as contraproposta_em, n.fechado_em::text as fechado_em, u.nome as atualizado_por_nome
     from ai_deployment.dasa_acordo_negociacao n left join ai_deployment.dasa_acordo_usuarios u on u.id = n.atualizado_por where n.caso_id = $1`, [casoId]);
  return rows[0] ? negDe(rows[0]) : null;
}

export function validarNegociacao(x: Negociacao, valorLiberado: number): string | null {
  if (x.desfecho === "acordo_fechado") {
    if (x.valor_fechado == null || !isFinite(x.valor_fechado) || x.valor_fechado <= 0) return "Informe o valor fechado.";
    if (!x.fechado_em) return "Informe a data do fechamento.";
    if (emCentavos(x.valor_fechado) > emCentavos(valorLiberado)) return "O valor fechado passa da alçada liberada.";
  }
  if (!DESFECHOS.includes(x.desfecho)) return "Desfecho inválido.";
  if (x.desfecho === "sem_acordo" && (!x.motivo || !MOTIVOS_SEM_ACORDO.includes(x.motivo))) return "Informe o motivo do sem acordo.";
  for (const [k, d] of [["contato", x.contato_em], ["contraproposta", x.contraproposta_em], ["fechamento", x.fechado_em]] as const) {
    if (d != null && d !== "" && !dataValida(String(d))) return `Data inválida em ${k} (use AAAA-MM-DD).`;
  }
  for (const [k, v] of [["primeira proposta", x.primeira_proposta], ["contraproposta", x.contraproposta]] as const) {
    if (v != null && (!isFinite(v) || v < 0)) return `Valor inválido em ${k}.`;
  }
  return null;
}

export async function salvarNegociacao(casoId: string, autor: UsuarioAtual, entrada: Partial<Negociacao>): Promise<void> {
  const nova = negDe({ ...entrada, desfecho: entrada.desfecho ?? "em_negociacao" });
  if (nova.desfecho !== "acordo_fechado") { nova.valor_fechado = null; nova.fechado_em = null; }
  if (nova.desfecho !== "sem_acordo") nova.motivo = null;
  for (const k of ["primeira_proposta", "contraproposta", "valor_fechado"] as const) {
    const v = (nova as any)[k];
    if (v != null && isFinite(v)) (nova as any)[k] = centavos(v);
  }
  await comTransacao(async (c) => {
    // Trava o caso, como as ações de alçada: negociação e desfazer/liberar alçada não correm em paralelo.
    await c.query(`select 1 from ai_deployment.dasa_acordo_casos where id = $1 for update`, [casoId]);
    const { rows: al } = await c.query(`select a.valor_liberado, a.status, k.cnj from ai_deployment.dasa_acordo_alcadas a join ai_deployment.dasa_acordo_casos k on k.id = a.caso_id where a.caso_id = $1 for update of a`, [casoId]);
    if (!al[0] || al[0].status !== "liberada") throw new ErroNegocio("A negociação só abre com a alçada liberada.");
    const erro = validarNegociacao(nova, Number(al[0].valor_liberado));
    if (erro) throw new ErroNegocio(erro);
    const { rows: at } = await c.query(`select *, contato_em::text as contato_em, contraproposta_em::text as contraproposta_em, fechado_em::text as fechado_em from ai_deployment.dasa_acordo_negociacao where caso_id = $1 for update`, [casoId]);
    const antes = negDe(at[0] ?? {});
    await c.query(
      `insert into ai_deployment.dasa_acordo_negociacao (caso_id, ${NEG_CAMPOS.join(", ")}, atualizado_por, atualizado_em)
       values ($1, ${NEG_CAMPOS.map((_, i) => `$${i + 2}`).join(", ")}, $${NEG_CAMPOS.length + 2}, now())
       on conflict (caso_id) do update set ${NEG_CAMPOS.map((k) => `${k} = excluded.${k}`).join(", ")}, atualizado_por = excluded.atualizado_por, atualizado_em = now()`,
      [casoId, ...NEG_CAMPOS.map((k) => (nova as any)[k]), autor.id]);
    const mudou: Record<string, [unknown, unknown]> = {};
    for (const k of NEG_CAMPOS) if (String((antes as any)[k] ?? "") !== String((nova as any)[k] ?? "")) mudou[k] = [(antes as any)[k], (nova as any)[k]];
    if (Object.keys(mudou).length) {
      await registrarEvento(c, { casoId, cnj: al[0].cnj, acao: "negociacao", autor,
        antes: Object.fromEntries(Object.entries(mudou).map(([k, v]) => [k, v[0]])), depois: Object.fromEntries(Object.entries(mudou).map(([k, v]) => [k, v[1]])) });
    }
  });
}

/* ------------------------------ auditoria ------------------------------ */

export async function listarEventos(casoId?: string, limite = 300) {
  const { rows } = await aidDb().query(
    `select e.id, e.caso_id, e.cnj, e.acao, e.motivo, e.antes, e.depois, e.autor_grupo, e.via_preview, e.em, u.nome as autor_nome
     from ai_deployment.dasa_acordo_eventos e left join ai_deployment.dasa_acordo_usuarios u on u.id = e.autor
     ${casoId ? "where e.caso_id = $2" : ""} order by e.em desc limit $1`, casoId ? [limite, casoId] : [limite]);
  return rows.map((r: any) => ({ ...r, em: iso(r.em), antes: typeof r.antes === "string" ? JSON.parse(r.antes) : r.antes, depois: typeof r.depois === "string" ? JSON.parse(r.depois) : r.depois }));
}

/** Estado completo para a tela do caso. */
export async function detalheCaso(casoId: string) {
  const caso = await buscarCaso(casoId);
  if (!caso) return null;
  const pedidos = await listarPedidos(casoId);
  const linhas = pedidos.map((p) => ({ pedido: p, efetivo: valoresEfetivos(paraCalculo(p)) }));
  const totais = totaisDoCaso(pedidos.map(paraCalculo));
  const valorPedido = pedidos.some((p) => p.valor_pedido != null)
    ? pedidos.reduce((s, p) => s + emCentavos(p.valor_pedido ?? 0), 0) / 100 : null;
  // Encargos (juros, honorários, custas) como na Verzani, com a correção da Enter por cima. Caso ainda sem a leitura
  // da risco_encargos (rivet_encargos null) fica sem encargos até o Sincronizar completar.
  const enc = caso.rivet_encargos;
  const temJuros = pedidos.some((p) => (p.juros_calculado ?? 0) > 0);
  const encargos = enc && (temJuros || enc.honorarios_total || enc.custas_total)
    ? (["piso", "teto"] as const).reduce((o, q) => ({ ...o, [q]: encargosEsperados(linhas.map((l) => ({
        valorCalculado: l.efetivo.valorCalculado,
        risco: q === "piso" ? l.efetivo.riscoPiso : l.efetivo.riscoTeto,
        juros: jurosEfetivo(l.pedido.juros_calculado, l.pedido.valor_calculado, l.efetivo.valorCalculado),
      })), enc.honorarios_total ?? 0, enc.custas_total ?? 0) }), {} as Record<"piso" | "teto", ReturnType<typeof encargosEsperados>>)
    : null;
  const [alcada, recusa, negociacao, parametros] = await Promise.all([buscarAlcada(casoId), buscarRecusa(casoId), buscarNegociacao(casoId), lerParametros()]);
  return { caso, linhas, totais, valorPedido, encargos, encargosLidos: enc != null, alcada, recusa, negociacao, parametros };
}

export type { ChaveParametro };
