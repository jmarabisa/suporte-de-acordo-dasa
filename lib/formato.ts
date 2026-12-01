// Formatação pt-BR. Módulo puro, sem imports.

const nf = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf1 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const SEM_LEITURA = "sem leitura";

/** 28146.22 -> "R$ 28.146,22". Valor ausente vira "sem leitura", nunca "R$ 0,00" inventado. */
export function brl(n: number | null | undefined): string {
  if (n == null || !isFinite(Number(n))) return SEM_LEITURA;
  return "R$ " + nf.format(Number(n));
}

/** Fração 0 a 1 -> "92,4%". Ausente vira "sem leitura". */
export function pct(fracao: number | null | undefined): string {
  if (fracao == null || !isFinite(Number(fracao))) return SEM_LEITURA;
  return nf1.format(Math.round(Number(fracao) * 1000) / 10) + "%";
}

/** Cobertura do Gd: nula, vazia ou zero significa que ninguém leu o Gd. Nunca mostra "0,0%". */
export function pctCobertura(fracao: number | null | undefined): string {
  if (fracao == null || !isFinite(Number(fracao)) || Number(fracao) <= 0) return SEM_LEITURA;
  return pct(fracao);
}

/** "R$ 1.706,54" ou "1.706,54" -> 1706.54. Texto vazio ou ilegível -> null (nunca zero). */
export function parseMoeda(v: string | number | null | undefined): number | null {
  if (v == null) return null;
  if (typeof v === "number") return isFinite(v) ? v : null;
  const t = v.replace(/[^\d,.-]/g, "");
  if (!/\d/.test(t)) return null;
  const n = parseFloat(t.replace(/\./g, "").replace(",", "."));
  return isFinite(n) ? n : null;
}

/**
 * Número DIGITADO por uma pessoa (alçada, proposta, correção, parâmetro). Diferente de parseMoeda, que lê o texto
 * da Rivet (sempre "1.234,56"): aqui o ponto só é separador de milhar quando está na posição de milhar.
 *   "20.000,50" -> 20000.5   "20000,50" -> 20000.5   "20.000" -> 20000   "1.234.567" -> 1234567
 *   "20000.00" -> 20000      "0.8" -> 0.8            "8.5" -> 8.5        "R$ 1.500" -> 1500
 * Texto ilegível ("1,2,3", "abc", "12.34.5") -> null, nunca um número inventado.
 */
export function parseNumeroDigitado(v: string | number | null | undefined): number | null {
  if (v == null) return null;
  if (typeof v === "number") return isFinite(v) ? v : null;
  const t = v.replace(/\s|R\$|%/g, "").trim();
  if (!t || !/^-?[\d.,]+$/.test(t)) return null;
  let norm: string;
  if (t.includes(",")) {
    if ((t.match(/,/g) || []).length > 1) return null;
    const [int, dec] = t.split(",");
    if (int.includes(".") && !/^-?\d{1,3}(\.\d{3})+$/.test(int)) return null;
    norm = int.replace(/\./g, "") + "." + dec;
  } else if ((t.match(/\./g) || []).length > 1 || /^-?\d{1,3}\.\d{3}$/.test(t)) {
    if (!/^-?\d{1,3}(\.\d{3})+$/.test(t)) return null;
    norm = t.replace(/\./g, "");
  } else {
    norm = t;
  }
  const n = Number(norm);
  return isFinite(n) ? n : null;
}

/** Percentual digitado ("80", "80,5", "8.5") -> fração. */
export function parsePercentualDigitado(v: string | null | undefined): number | null {
  const n = parseNumeroDigitado(v);
  return n == null ? null : n / 100;
}

/** "92,4%" -> 0.924. Texto vazio ou ilegível -> null. */
export function parsePercentual(v: string | number | null | undefined): number | null {
  if (v == null || v === "") return null;
  if (typeof v === "number") return isFinite(v) ? v / 100 : null;
  const n = parseMoeda(v);
  return n == null ? null : n / 100;
}

/** Centavos inteiros: toda soma de dinheiro do app passa por aqui. */
export const emCentavos = (n: number): number => Math.round(n * 100);
export const deCentavos = (c: number): number => c / 100;

/** "AAAA-MM-DD" -> "DD/MM/AAAA", sem passar por Date (evita deslocamento de fuso). */
export function dataBR(iso: string | null | undefined): string {
  if (!iso) return "";
  const [a, m, d] = String(iso).slice(0, 10).split("-");
  return a && m && d ? `${d}/${m}/${a}` : String(iso);
}

/** Instante -> "DD/MM/AAAA HH:mm" no horário de Brasília. */
export function momentoBR(iso: string | Date | null | undefined): string {
  if (!iso) return "";
  const d = iso instanceof Date ? iso : new Date(iso);
  if (isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(d).replace(", ", " ");
}
