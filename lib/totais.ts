// Totais de risco do caso a partir das linhas, com a correção da Enter por cima. Módulo puro.
import { deCentavos, emCentavos } from "./formato.ts";

export interface LinhaCalculo {
  /** Valores da Rivet. */
  valorCalculado: number;
  pc: number | null;
  gd: number | null;
  gdFaixaPiso: number | null;
  gdFaixaTeto: number | null;
  riscoPiso: number;
  riscoTeto: number;
  naoPrecificada: boolean;
  /** Correção da Enter (campos nulos não foram corrigidos). */
  corrigidoValorCalculado?: number | null;
  corrigidoPc?: number | null;
  corrigidoGd?: number | null;
}

export interface ValoresEfetivos {
  valorCalculado: number;
  pc: number | null;
  gd: number | null;
  gdFaixaPiso: number | null;
  gdFaixaTeto: number | null;
  riscoPiso: number;
  riscoTeto: number;
  naoPrecificada: boolean;
  corrigida: boolean;
}

export const temCorrecao = (l: LinhaCalculo): boolean =>
  l.corrigidoValorCalculado != null || l.corrigidoPc != null || l.corrigidoGd != null;

/**
 * Valores que valem na tela. Sem correção, valem os da Rivet ao centavo. Com correção da Enter:
 * valor x Pc x Gd, em centavos inteiros. Gd corrigido é pontual e substitui a faixa; sem Gd
 * corrigido, a faixa da Rivet segue (piso e teto). Linha não precificada só passa a ter risco
 * quando existirem Pc e Gd (da Rivet ou da correção): a correção nunca inventa o que falta.
 */
export function valoresEfetivos(l: LinhaCalculo): ValoresEfetivos {
  if (!temCorrecao(l)) {
    return {
      valorCalculado: l.valorCalculado, pc: l.pc, gd: l.gd, gdFaixaPiso: l.gdFaixaPiso, gdFaixaTeto: l.gdFaixaTeto,
      riscoPiso: l.naoPrecificada ? 0 : l.riscoPiso, riscoTeto: l.naoPrecificada ? 0 : l.riscoTeto,
      naoPrecificada: l.naoPrecificada, corrigida: false,
    };
  }
  const valor = l.corrigidoValorCalculado ?? l.valorCalculado;
  const pc = l.corrigidoPc ?? l.pc;
  const gdPontual = l.corrigidoGd ?? l.gd;
  const faixa = l.corrigidoGd != null ? null : l.gdFaixaPiso != null && l.gdFaixaTeto != null ? { piso: l.gdFaixaPiso, teto: l.gdFaixaTeto } : null;
  const naoPrec = pc == null || (gdPontual == null && faixa == null);
  let piso = 0, teto = 0;
  if (!naoPrec) {
    const base = emCentavos(valor);
    piso = deCentavos(Math.round(base * pc! * (faixa ? faixa.piso : gdPontual!)));
    teto = deCentavos(Math.round(base * pc! * (faixa ? faixa.teto : gdPontual!)));
  }
  return {
    valorCalculado: valor, pc, gd: gdPontual, gdFaixaPiso: faixa ? faixa.piso : null, gdFaixaTeto: faixa ? faixa.teto : null,
    riscoPiso: piso, riscoTeto: teto, naoPrecificada: naoPrec, corrigida: true,
  };
}

export interface TotaisCaso {
  riscoPiso: number;
  riscoTeto: number;
  valorCalculado: number;
  linhas: number;
  naoPrecificadas: number;
  /** Valor calculado das linhas não precificadas: fica fora do risco e aparece à parte. */
  valorNaoPrecificado: number;
}

export function totaisDoCaso(linhas: LinhaCalculo[]): TotaisCaso {
  let piso = 0, teto = 0, vc = 0, vnp = 0, np = 0;
  for (const l of linhas) {
    const v = valoresEfetivos(l);
    piso += emCentavos(v.riscoPiso);
    teto += emCentavos(v.riscoTeto);
    vc += emCentavos(v.valorCalculado);
    if (v.naoPrecificada) { np++; vnp += emCentavos(v.valorCalculado); }
  }
  return {
    riscoPiso: deCentavos(piso), riscoTeto: deCentavos(teto), valorCalculado: deCentavos(vc),
    linhas: linhas.length, naoPrecificadas: np, valorNaoPrecificado: deCentavos(vnp),
  };
}
