// Juros, honorários e custas esperados no risco. Porte de encargosEsperados (lib/calc.ts do app da Verzani, 1145 v35).
// Módulo puro. Conferido contra a section risco_encargos que a Rivet da Dasa grava: execução 1710990 bate ao
// centavo (R$ 8.056,53); a 1710989 sai R$ 254.439,68 contra R$ 254.439,67 da Rivet, porque o app soma o risco das
// linhas em centavos e a Rivet soma sem arredondar.
//  - juros esperados: juros cheios de cada linha x (risco / valor calculado) da linha, o mesmo Pc x Gd do risco;
//  - honorários e custas: valor cheio x condenação esperada (risco + juros esperados) / condenação cheia
//    (valor calculado + juros). O valor calculado de linha não precificada entra na condenação cheia, como na Rivet.
import { deCentavos, emCentavos } from "./formato.ts";

export interface LinhaEncargo { valorCalculado: number; risco: number; juros: number }

export interface Encargos {
  riscoVerbas: number;
  jurosEsperado: number;
  honorariosEsperado: number;
  custasEsperado: number;
  total: number;
}

const c = (v: number) => deCentavos(Math.round(emCentavos(v)));

export function encargosEsperados(linhas: LinhaEncargo[], honorarios: number, custas: number): Encargos {
  let riscoCent = 0, valorCalculado = 0, jurosCheio = 0, jurosEsperado = 0;
  for (const l of linhas) {
    riscoCent += emCentavos(l.risco);
    valorCalculado += l.valorCalculado;
    jurosCheio += l.juros;
    if (l.valorCalculado > 0) jurosEsperado += l.juros * (l.risco / l.valorCalculado);
  }
  const riscoVerbas = deCentavos(riscoCent);
  const baseCheia = valorCalculado + jurosCheio;
  const fator = baseCheia > 0 ? (riscoVerbas + jurosEsperado) / baseCheia : 0;
  const j = c(jurosEsperado), h = c((honorarios || 0) * fator), k = c((custas || 0) * fator);
  return { riscoVerbas, jurosEsperado: j, honorariosEsperado: h, custasEsperado: k, total: deCentavos(emCentavos(riscoVerbas) + emCentavos(j) + emCentavos(h) + emCentavos(k)) };
}

/** Juros da linha com o valor corrigido pela Enter: proporcional ao valor calculado (como na Verzani). */
export function jurosEfetivo(jurosOriginal: number | null, valorOriginal: number, valorEfetivo: number): number {
  const j = jurosOriginal ?? 0;
  return valorOriginal > 0 ? j * (valorEfetivo / valorOriginal) : j;
}

/** Encargos do caso como a Rivet gravou; {} quando a execução não trouxe (marca que já foi lido). */
export function lerEncargosRivet(v: any): Record<string, number> {
  if (!v || typeof v !== "object") return {};
  const out: Record<string, number> = {};
  for (const k of ["honorarios_total", "custas_total", "juros_total", "risco_verbas", "juros_esperado", "honorarios_esperado", "custas_esperado", "risco_total"]) {
    const n = Number(v[k]);
    if (v[k] != null && v[k] !== "" && isFinite(n)) out[k] = n;
  }
  return out;
}
