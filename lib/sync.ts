// Traz para o app as execuções 'done' da Rivet da Dasa (leitura da plataforma, black_pearl).
// Leitura e importação testadas em 13/11/2026 com a saída real da execução 1707568 (14 pedidos, R$ 8.314,95 a R$ 8.382,67).
// A consulta ao black_pearl só roda no deploy (ENTER_POSTGRES_MAIN_URL).
import { mainDb, aidDb, comTransacao } from "./db";
import { customerId, templateId } from "./config";
import { importarCaso, lerEncargosRivet, type SaidaRivet } from "./importar";
import { lerListaDePedidos } from "./rivet";
import { pareamentoPorOrdem } from "./composicao";
import type { UsuarioAtual } from "./auth";
import { TAGS_INFO, montarInfo, type InfoGerais } from "./info-gerais";

export class ErroSync extends Error {}

const SECOES_PLANAS = ["total_risco_piso", "total_risco_teto", "total_cobertura_do_gd", "versao_das_premissas", "premissas_as_of", "alcada"];

function exigirTemplate(): number {
  const t = templateId();
  if (!t) throw new ErroSync("DASA_TEMPLATE_ID inválido.");
  return t;
}

/**
 * Execução 'done' mais recente por document_group do customer, com a Rivet da Dasa.
 * Sem filtro de managed_by_us (diferente da Verzani): a Rivet 1423 só roda quando a Enter dispara, então a execução
 * já é o sinal. Os casos do QL vêm da captura do tribunal com managed_by_us = false (12 de 16 da lista de acordo, 02/12).
 */
export async function buscarElegiveis(cnjs?: string[]): Promise<{ document_group_id: number; cnj: string; execution_id: number }[]> {
  const t = exigirTemplate();
  const { rows } = await mainDb().query(
    `select distinct on (dg.unique_identifier_value) dg.document_group_id, dg.unique_identifier_value as cnj, ex.execution_id
       from black_pearl.document_group dg
       join black_pearl.execution ex on ex.document_group_id = dg.document_group_id
        and ex.template_id = $2 and ex.status = 'done' and ex.shadowed_execution_id is null
      where dg.customer_id = $1 and dg.deleted_at is null
        ${cnjs?.length ? "and dg.unique_identifier_value = any($3)" : ""}
      order by dg.unique_identifier_value, ex.created_at desc, ex.execution_id desc`,
    cnjs?.length ? [customerId(), t, cnjs] : [customerId(), t]);
  return rows;
}

/**
 * template_output.value guarda JSON serializado: listas e objetos, e também texto entre aspas
 * ("\"dasa_v1\"", "\"R$ 8.314,95\""). Sem o parse, a versão das premissas ia para o banco com aspas.
 */
export function normalizarValor(v: unknown): unknown {
  if (typeof v !== "string" || !/^\s*[\[{"]/.test(v)) return v;
  try { return JSON.parse(v); } catch { return v; }
}

/** Lê as sections da execução (lista_de_pedidos e as chaves planas do contrato). */
export async function lerSaida(executionId: number): Promise<SaidaRivet> {
  const { rows } = await mainDb().query(
    `select section_tag, value from black_pearl.template_output where execution_id = $1 and section_tag = any($2)`,
    [executionId, ["lista_de_pedidos", "bloqueio", "risco_encargos", ...SECOES_PLANAS]]);
  const saida: Record<string, any> = {};
  for (const r of rows) saida[r.section_tag] = normalizarValor(r.value);
  if (Array.isArray(saida.lista_de_pedidos) && saida.lista_de_pedidos.length === 0) {
    // Lista vazia apagaria os pedidos e as correções do caso (a Verzani também pula: lib/sync.ts de lá).
    throw new ErroSync(`Execução ${executionId} sem pedidos: ${typeof saida.bloqueio === "string" && saida.bloqueio.trim() ? saida.bloqueio.trim() : "lista de pedidos vazia"}`);
  }
  if (!Array.isArray(saida.lista_de_pedidos)) {
    // A Rivet grava em "bloqueio" por que não montou a lista; o caso mais comum é não haver cálculo do PJe-Calc
    // anexado (label calculo_pje_calc). Ex.: execução 1710836, caso 1001132-27.2026.5.02.0085, em 13/11/2026.
    const motivo = typeof saida.bloqueio === "string" && saida.bloqueio.trim() ? saida.bloqueio.trim() : "sem lista_de_pedidos";
    throw new ErroSync(`Execução ${executionId} sem pedidos: ${motivo}`);
  }
  return saida as SaidaRivet;
}

/**
 * Caso importado antes de 16/11 (sem reflexos, juros e encargos): completa com a MESMA execução dos pedidos na tela.
 * Só grava as colunas novas, e só se cada pedido do app casar com a linha da execução na mesma ordem e com a mesma
 * categoria (a importação grava ordem = posição na lista). Não toca em valor, Pc, Gd, risco, correção ou estágio.
 */
export async function completarComposicao(casoId: string, executionId: number): Promise<boolean> {
  const { rows } = await mainDb().query(
    `select section_tag, value from black_pearl.template_output where execution_id = $1 and parent_id is null and section_tag = any($2)`,
    [executionId, ["lista_de_pedidos", "risco_encargos"]]);
  const saida: Record<string, any> = {};
  for (const r of rows) saida[r.section_tag] = normalizarValor(r.value);
  const linhas = Array.isArray(saida.lista_de_pedidos) ? lerListaDePedidos(saida.lista_de_pedidos) : [];
  return comTransacao(async (c) => {
    const { rows: ps } = await c.query(
      `select id, ordem, categoria from ai_deployment.dasa_acordo_pedidos where caso_id = $1 order by ordem for update`, [casoId]);
    const par = pareamentoPorOrdem(ps, linhas.map((l) => l.categoria));
    if (!par) return false;
    for (const [i, p] of ps.entries()) {
      await c.query(`update ai_deployment.dasa_acordo_pedidos set juros_calculado = $2, composicao = $3::jsonb where id = $1`,
        [p.id, linhas[i].jurosCalculado, linhas[i].composicao ? JSON.stringify(linhas[i].composicao) : null]);
    }
    const { rows: up } = await c.query(
      `update ai_deployment.dasa_acordo_casos set rivet_encargos = $2::jsonb
        where id = $1 and rivet_encargos is null and execution_id_referencia = $3 returning id`,
      [casoId, JSON.stringify(lerEncargosRivet(saida.risco_encargos)), executionId]);
    if (!up.length) throw new ErroSync("O caso mudou durante o preenchimento; nada foi gravado.");
    return true;
  });
}

/** Informações gerais e resumo do processo da execução (lib/info-gerais.ts). */
export async function lerInfo(executionId: number): Promise<InfoGerais> {
  const { rows } = await mainDb().query(
    `select section_tag, value from black_pearl.template_output where execution_id = $1 and parent_id is null and section_tag = any($2)`,
    [executionId, [...TAGS_INFO]]);
  const tags: Record<string, unknown> = {};
  for (const r of rows) tags[r.section_tag] = normalizarValor(r.value);
  return montarInfo(tags, executionId);
}

/**
 * (Regra em lib/regra-sync.ts.) Decide se a execução encontrada entra no app. Mesma regra do app da Verzani (sincronizarCasosAutomaticos):
 * caso novo entra; caso existente só é atualizado enquanto está em validação e com execução diferente.
 * Caso já enviado à Dasa (ou com alçada) nunca é trocado pelo sync: a importação apaga pedidos e
 * correções, e a alçada foi liberada sobre o risco que está na tela.
 */
import { deveImportar } from "./regra-sync";
export { deveImportar };

export async function sincronizar(autor: UsuarioAtual, cnjs?: string[]): Promise<{ importados: number; atualizados: number; mantidos: number; informacoes: number; composicoes: number; falhas: { cnj: string; erro: string }[] }> {
  // Um sync por vez: o ingress corta a resposta em 5 s e a pessoa clica de novo; dois syncs em paralelo
  // importariam o mesmo caso duas vezes.
  const trava = await aidDb().connect();
  const { rows: tv } = await trava.query(`select pg_try_advisory_lock(hashtext('dasa_acordo_sync')) as ok`);
  if (!tv[0]?.ok) { trava.release(); throw new ErroSync("Já existe uma sincronização em andamento. Tente de novo em alguns minutos."); }
  try {
  const elegiveis = await buscarElegiveis(cnjs);
  let importados = 0, atualizados = 0, mantidos = 0, informacoes = 0, composicoes = 0;
  const falhas: { cnj: string; erro: string }[] = [];
  for (const el of elegiveis) {
    try {
      const { rows: ex } = await aidDb().query(
        `select id, estagio, execution_id_referencia, coalesce((contexto->'info') ? 'laudos', false) as tem_info, (rivet_encargos is not null) as tem_encargos from ai_deployment.dasa_acordo_casos where cnj = $1`, [el.cnj]);
      if (!deveImportar(ex[0] ?? null, el.execution_id)) {
        // Caso mantido que entrou antes das informações gerais (ou antes dos laudos, 16/11): preenche só o contexto, com
        // a MESMA execução dos pedidos na tela (execution_id_referencia), sem tocar em pedidos, correções, estágio ou alçada.
        if (ex[0] && !ex[0].tem_info && ex[0].execution_id_referencia != null) {
          const info = await lerInfo(Number(ex[0].execution_id_referencia));
          const { rows: up } = await aidDb().query(
            `update ai_deployment.dasa_acordo_casos set contexto = contexto || jsonb_build_object('info', $2::jsonb)
              where id = $1 and not coalesce((contexto->'info') ? 'laudos', false) returning id`, [ex[0].id, JSON.stringify(info)]);
          if (up.length) informacoes++;
        }
        if (ex[0] && !ex[0].tem_encargos && ex[0].execution_id_referencia != null) {
          if (await completarComposicao(ex[0].id, Number(ex[0].execution_id_referencia))) composicoes++;
          else falhas.push({ cnj: el.cnj, erro: "Reflexos e juros não preenchidos: os pedidos do app não batem com a execução na mesma ordem." });
        }
        mantidos++; continue;
      }
      const saida = await lerSaida(el.execution_id);
      const info = await lerInfo(el.execution_id);
      const r = await comTransacao((c) => importarCaso(c, {
        cnj: el.cnj, documentGroupId: el.document_group_id, customerId: customerId(), executionId: el.execution_id, saida, contexto: { info }, autor,
        soSeAtualizavel: true,
      }));
      if (r.ignorado) mantidos++; else if (r.novo) importados++; else atualizados++;
    } catch (e: any) {
      falhas.push({ cnj: el.cnj, erro: e.message });
    }
  }
  return { importados, atualizados, mantidos, informacoes, composicoes, falhas };
  } finally {
    await trava.query(`select pg_advisory_unlock(hashtext('dasa_acordo_sync'))`).catch(() => undefined);
    trava.release();
  }
}
