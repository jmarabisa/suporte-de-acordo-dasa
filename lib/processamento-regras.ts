// Regras do processamento pelo app (cálculo PJe-Calc -> Rivet 1423 -> entrada no app). Módulo puro, sem banco e sem
// rede: recebe o que foi observado na plataforma e devolve o que fazer. Porte de lib/disparos.ts do app da Verzani,
// com uma diferença: o "cálculo novo pronto" usa o mesmo critério da consulta da Rivet da Dasa
// (subgrafo do card, "SQL Query (edite aqui)", v34 da 1145): ela lê primeiro o cálculo PJe-Calc concluído e com
// verbas mais recente. Assim o app só dispara a Rivet quando ela de fato vai ler o cálculo novo.

export const PRAZO_CALCULO_MIN = 20;
export const PRAZO_RIVET_MIN = 30;
/** Logo depois do disparo a plataforma ainda pode dizer "não está rodando" (fila). Só conclui depois desta folga. */
export const FOLGA_INICIO_CALCULO_MIN = 3;
/** Intervalo mínimo entre duas verificações do mesmo processamento (várias abas abertas). */
export const INTERVALO_VERIFICACAO_MS = 4000;
/** Teto de cálculos PJe-Calc rodando ao mesmo tempo, como na Verzani: um lote grande não dispara tudo de uma vez. */
export const MAX_CALCULOS_SIMULTANEOS = 10;
export const MAX_POR_LOTE = 100;

export type Etapa = "calculo" | "rivet" | "importacao" | "concluido";
export type Status = "andamento" | "concluido" | "erro";

export interface Calculo { id: string; tipo: string; status: string; nVerbas: number }

/** O que a Rivet aceita como cálculo bom (primeiro critério da ordem da consulta dela). */
export const calculoBom = (c: Calculo | null): boolean =>
  Boolean(c && c.tipo === "calculo_pje_calc" && c.status === "completed" && c.nVerbas > 0);

export type Decisao =
  | { tipo: "esperar" }
  | { tipo: "consultar_plataforma" }
  | { tipo: "avancar"; calculoNovoId?: string }
  | { tipo: "falhar"; erro: string };

/**
 * Etapa de cálculo, depois do disparo. `rodando` e `subsidio` só são consultados na plataforma quando a decisão
 * precisa deles (undefined = ainda não consultado; a função pede com "consultar_plataforma").
 */
export function decidirCalculo(
  p: { anteriorId: string | null; recenteAnteriorId: string | null; minutos: number },
  obs: { escolhido: Calculo | null; recente: Calculo | null; rodando?: boolean; subsidio?: string | null },
): Decisao {
  if (obs.escolhido && obs.escolhido.id !== p.anteriorId && calculoBom(obs.escolhido)) {
    // O PJe-Calc gera vários cálculos em sequência (registrado no app da Verzani, 15/10/2026): só segue para a
    // Rivet quando o agente parou, senão ela pode ler um cálculo intermediário.
    if (obs.rodando === undefined) return { tipo: "consultar_plataforma" };
    if (!obs.rodando) return { tipo: "avancar", calculoNovoId: obs.escolhido.id };
    return p.minutos > PRAZO_CALCULO_MIN
      ? { tipo: "falhar", erro: `O cálculo trabalhista está rodando há mais de ${PRAZO_CALCULO_MIN} minutos.` }
      : { tipo: "esperar" };
  }
  if (p.minutos < FOLGA_INICIO_CALCULO_MIN) return { tipo: "esperar" };
  if (obs.rodando === undefined) return { tipo: "consultar_plataforma" };
  if (obs.rodando) {
    return p.minutos > PRAZO_CALCULO_MIN
      ? { tipo: "falhar", erro: `O cálculo trabalhista está rodando há mais de ${PRAZO_CALCULO_MIN} minutos.` }
      : { tipo: "esperar" };
  }
  if (obs.subsidio === "error") return { tipo: "falhar", erro: "O cálculo trabalhista (PJe-Calc) terminou com erro na plataforma." };
  const novo = obs.recente && obs.recente.id !== p.recenteAnteriorId ? obs.recente : null;
  if (novo && novo.status === "completed" && novo.nVerbas === 0) {
    return { tipo: "falhar", erro: "O cálculo trabalhista terminou, mas sem nenhuma verba. Confira o cálculo na plataforma antes de rodar a Rivet." };
  }
  if (p.minutos > PRAZO_CALCULO_MIN) {
    const visto = novo ? ` Apareceu um cálculo novo do tipo "${novo.tipo}" com status "${novo.status}" e ${novo.nVerbas} verbas, que a Rivet não usa.` : "";
    return { tipo: "falhar", erro: `O cálculo trabalhista terminou, mas nenhum cálculo PJe-Calc novo, concluído e com verbas apareceu para o caso.${visto}` };
  }
  return { tipo: "esperar" };
}

/** Etapa da Rivet: status da execução em black_pearl.execution. */
export function decidirRivet(p: { executionId: number; minutos: number; status: string | null }): Decisao {
  if (p.status === "done") return { tipo: "avancar" };
  if (p.status === "error") return { tipo: "falhar", erro: `A execução ${p.executionId} da Rivet terminou com erro na plataforma.` };
  if (p.minutos > PRAZO_RIVET_MIN) {
    return { tipo: "falhar", erro: `A execução ${p.executionId} da Rivet está há mais de ${PRAZO_RIVET_MIN} minutos sem terminar (status: ${p.status ?? "?"}).` };
  }
  return { tipo: "esperar" };
}

export type AcaoErro = "tentar_de_novo" | "refazer_calculo" | "pular_calculo";

/**
 * Campos a gravar quando a Enter mexe num processamento com erro. "tentar_de_novo" refaz a etapa que falhou;
 * "refazer_calculo" volta ao começo (serve quando a Rivet saiu sem pedidos porque o caso não tinha cálculo);
 * "pular_calculo" segue para a Rivet com o cálculo que a plataforma já tem (só quando o cálculo falhou).
 */
export function camposDaAcao(d: { etapa: Etapa; status: Status }, acao: AcaoErro): { ok: true; campos: Record<string, unknown> } | { ok: false; erro: string } {
  if (d.status !== "erro") return { ok: false, erro: "Esse processamento não está com erro." };
  const base = { status: "andamento", erro: null, verificado_em: null };
  const limpaCalculo = { calculo_disparado_em: null, calculo_anterior_id: null, calculo_recente_anterior_id: null, calculo_novo_id: null, calculo_concluido_em: null };
  const limpaRivet = { execution_id: null, execucao_disparada_em: null, execucao_concluida_em: null };
  if (acao === "refazer_calculo") return { ok: true, campos: { ...base, etapa: "calculo", ...limpaCalculo, ...limpaRivet } };
  if (acao === "pular_calculo") {
    if (d.etapa !== "calculo") return { ok: false, erro: "Só dá para pular o cálculo quando ele falhou." };
    return { ok: true, campos: { ...base, etapa: "rivet", ...limpaRivet } };
  }
  if (d.etapa === "calculo") return { ok: true, campos: { ...base, ...limpaCalculo } };
  if (d.etapa === "rivet") return { ok: true, campos: { ...base, ...limpaRivet } };
  return { ok: true, campos: base };
}

/** CNJs colados (com ou sem máscara, separados por qualquer coisa). Igual ao extrairCnjs da Verzani (lib/calc.ts). */
export function extrairCnjs(texto: string): { validos: string[]; repetidos: number; invalidos: string[] } {
  const validos: string[] = [];
  const vistos = new Set<string>();
  let repetidos = 0;
  const re = /(\d{7})-?(\d{2})\.?(\d{4})\.?(\d)\.?(\d{2})\.?(\d{4})/g;
  const restante = texto.replace(re, (_m, a, b, c, d, e, f) => {
    const cnj = `${a}-${b}.${c}.${d}.${e}.${f}`;
    if (vistos.has(cnj)) repetidos++;
    else { vistos.add(cnj); validos.push(cnj); }
    return " ";
  });
  const invalidos = restante.split(/[\s,;]+/).map((t) => t.trim()).filter((t) => /\d/.test(t));
  return { validos, repetidos, invalidos };
}

export const ROTULO_ETAPA: Record<Etapa, string> = {
  calculo: "Cálculo trabalhista",
  rivet: "Rivet da Dasa",
  importacao: "Entrada no app",
  concluido: "Concluído",
};
