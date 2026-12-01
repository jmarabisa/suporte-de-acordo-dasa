// Leitura da saída da Rivet de Suporte de Acordo da Dasa (contrato em
// implementacao26-suporteacordo/README.md). Módulo puro.
import { emCentavos, deCentavos, parseMoeda, parsePercentual } from "./formato.ts";

/** Uma linha de ai_reasons.lista_de_pedidos, como a Rivet devolve (tudo texto formatado em pt-BR). */
export interface LinhaRivet {
  categoria?: string;
  verba?: string;
  slug?: string;
  valor_pedido?: string | number;
  valor_calculado?: string | number;
  risco_ajustado?: string | number;
  risco_piso?: string | number;
  risco_teto?: string | number;
  gd_faixa?: string;
  probabilidade_de_deferimento?: string | number;
  grau_de_deferimento?: string | number;
  cobertura_do_gd?: string | number;
  procedencia_do_numero?: string;
  ic95_pp?: string;
  n_julgado?: string | number;
  alavancas?: string;
  juros_calculado?: string | number;
  valor_principal?: string | number;
  valor_reflexos?: string | number;
  reflexos?: { descricao?: string; valor_calculado?: string | number }[];
}

/** Verba principal e reflexos do pedido, como estão no cálculo trabalhista (valores em R$, já lidos). */
export interface Composicao {
  valorPrincipal: number | null;
  valorReflexos: number | null;
  reflexos: { descricao: string; valor: number | null }[];
}

export interface PedidoLido {
  categoria: string;
  slug: string | null;
  valorPedido: number | null;
  valorCalculado: number;
  pc: number | null;
  gd: number | null;
  gdFaixaPiso: number | null;
  gdFaixaTeto: number | null;
  coberturaGd: number | null;
  riscoPiso: number;
  riscoTeto: number;
  alavancas: string;
  nJulgado: number | null;
  ic95Pp: string;
  procedencia: string;
  naoPrecificada: boolean;
  motivoNaoPrecificada: string | null;
  /** Juros cheios do cálculo para a linha (null se a execução não trouxe). */
  jurosCalculado: number | null;
  composicao: Composicao | null;
}

/** Reflexos com descrição; sem lista de reflexos na linha, null (execução sem composição). */
export function lerComposicao(l: LinhaRivet): Composicao | null {
  if (!Array.isArray(l.reflexos)) return null;
  return {
    valorPrincipal: parseMoeda(l.valor_principal ?? ""),
    valorReflexos: parseMoeda(l.valor_reflexos ?? ""),
    reflexos: l.reflexos.filter((r) => r && String(r.descricao ?? "").trim())
      .map((r) => ({ descricao: String(r.descricao).trim(), valor: parseMoeda(r.valor_calculado ?? "") })),
  };
}

/** "58,0% a 100,0%" -> { piso: 0.58, teto: 1 }. Vazio -> sem faixa. */
export function lerFaixaGd(texto: string | null | undefined): { piso: number; teto: number } | null {
  const m = /^\s*([\d.,]+)\s*%\s*a\s*([\d.,]+)\s*%\s*$/.exec(texto ?? "");
  if (!m) return null;
  const piso = parsePercentual(m[1]);
  const teto = parsePercentual(m[2]);
  return piso == null || teto == null ? null : { piso, teto };
}

/**
 * Regra da linha não precificada (contrato da Rivet): Pc ou Gd vazios. A Rivet devolve risco zero,
 * Pc e Gd em branco e o motivo em `procedencia_do_numero`. O app nunca preenche número no lugar.
 * Gd em faixa conta como Gd lido (a linha tem Pc e faixa).
 */
export function ehNaoPrecificada(pc: number | null, gd: number | null, faixa: { piso: number; teto: number } | null): boolean {
  if (pc == null) return true;
  return gd == null && faixa == null;
}

export function lerLinhaRivet(l: LinhaRivet): PedidoLido {
  const pc = parsePercentual(l.probabilidade_de_deferimento);
  const gd = parsePercentual(l.grau_de_deferimento);
  const faixa = lerFaixaGd(l.gd_faixa);
  const naoPrec = ehNaoPrecificada(pc, gd, faixa);
  const riscoRef = parseMoeda(l.risco_ajustado) ?? 0;
  const n = Number(l.n_julgado);
  return {
    categoria: String(l.categoria ?? l.verba ?? "").trim(),
    slug: l.slug ? String(l.slug) : null,
    valorPedido: parseMoeda(l.valor_pedido ?? ""),
    valorCalculado: parseMoeda(l.valor_calculado ?? "") ?? 0,
    pc,
    gd,
    gdFaixaPiso: faixa ? faixa.piso : null,
    gdFaixaTeto: faixa ? faixa.teto : null,
    coberturaGd: (() => { const c = parsePercentual(l.cobertura_do_gd); return c != null && c > 0 ? c : null; })(),
    riscoPiso: naoPrec ? 0 : parseMoeda(l.risco_piso ?? "") ?? riscoRef,
    riscoTeto: naoPrec ? 0 : parseMoeda(l.risco_teto ?? "") ?? riscoRef,
    alavancas: String(l.alavancas ?? ""),
    nJulgado: l.n_julgado === "" || l.n_julgado == null || !isFinite(n) ? null : n,
    ic95Pp: String(l.ic95_pp ?? ""),
    procedencia: String(l.procedencia_do_numero ?? ""),
    naoPrecificada: naoPrec,
    motivoNaoPrecificada: naoPrec
      ? String(l.procedencia_do_numero ?? "").trim() || "Sem Pc ou Gd lido para esta verba."
      : null,
    jurosCalculado: parseMoeda(l.juros_calculado ?? ""),
    composicao: lerComposicao(l),
  };
}

export function lerListaDePedidos(lista: LinhaRivet[] | null | undefined): PedidoLido[] {
  return (lista ?? []).map(lerLinhaRivet);
}

export interface AlcadaRivet {
  status: string;
  falta: string[];
}

export function lerAlcadaRivet(a: any): AlcadaRivet | null {
  if (!a || typeof a !== "object") return null;
  return { status: String(a.status ?? ""), falta: Array.isArray(a.falta) ? a.falta.map(String) : [] };
}

/** Soma em centavos inteiros do risco de uma lista de linhas (piso e teto). */
export function somarRisco(linhas: { riscoPiso: number; riscoTeto: number }[]): { piso: number; teto: number } {
  let p = 0, t = 0;
  for (const l of linhas) { p += emCentavos(l.riscoPiso); t += emCentavos(l.riscoTeto); }
  return { piso: deCentavos(p), teto: deCentavos(t) };
}
