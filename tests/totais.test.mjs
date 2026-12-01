import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { totaisDoCaso, valoresEfetivos } from "../lib/totais.ts";
import { lerListaDePedidos, somarRisco } from "../lib/rivet.ts";

const exemplo = JSON.parse(readFileSync(new URL("../data/caso_exemplo.json", import.meta.url), "utf8"));
const paraCalculo = (p) => ({
  valorCalculado: p.valorCalculado, pc: p.pc, gd: p.gd, gdFaixaPiso: p.gdFaixaPiso, gdFaixaTeto: p.gdFaixaTeto,
  riscoPiso: p.riscoPiso, riscoTeto: p.riscoTeto, naoPrecificada: p.naoPrecificada,
});

// Caso de exemplo: execução 1802297 da Rivet 1423 (Dasa), conferida linha a linha contra a conta feita à parte em 01/12/2026.
test("caso de exemplo da Dasa: totais piso e teto a partir das linhas da Rivet", () => {
  const linhas = lerListaDePedidos(exemplo.rivet.lista_de_pedidos);
  assert.equal(linhas.length, 15);
  const t = totaisDoCaso(linhas.map(paraCalculo));
  assert.equal(t.riscoPiso, 58157.33);
  assert.equal(t.riscoTeto, 92307.16);
  assert.equal(t.valorCalculado, 347506.64);
  assert.equal(t.naoPrecificadas, 7);
  assert.deepEqual(somarRisco(linhas), { piso: 58157.33, teto: 92307.16 });
});

test("a soma das linhas bate com o total que a Rivet devolveu (centavos inteiros)", () => {
  const linhas = lerListaDePedidos(exemplo.rivet.lista_de_pedidos);
  const t = totaisDoCaso(linhas.map(paraCalculo));
  assert.equal(`R$ ${t.riscoPiso.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`, exemplo.rivet.total_risco_piso);
  assert.equal(`R$ ${t.riscoTeto.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`, exemplo.rivet.total_risco_teto);
});

test("só as linhas de Gd em faixa têm piso diferente do teto", () => {
  const linhas = lerListaDePedidos(exemplo.rivet.lista_de_pedidos);
  const faixa = linhas.filter((l) => l.riscoPiso !== l.riscoTeto);
  assert.deepEqual(faixa.map((l) => [l.categoria, l.gdFaixaPiso, l.gdFaixaTeto]), [
    ["Horas extras 90% (apos OJ 394)", 0.56, 1], ["Horas extras 90% (ate OJ 394)", 0.56, 1],
    ["FGTS 8%", 0.812, 1], ["Multa normativa CCT", 0.73, 1],
  ]);
});

test("soma em centavos inteiros não acumula erro de ponto flutuante", () => {
  const l = (v) => ({ valorCalculado: v, pc: 1, gd: 1, gdFaixaPiso: null, gdFaixaTeto: null, riscoPiso: v, riscoTeto: v, naoPrecificada: false });
  const t = totaisDoCaso([l(0.1), l(0.2), l(0.3)]);
  assert.equal(t.riscoPiso, 0.6);
});

test("correção do Enter: Gd pontual substitui a faixa e Pc e valor entram na conta em centavos", () => {
  const linhas = lerListaDePedidos(exemplo.rivet.lista_de_pedidos).map(paraCalculo);
  const he = linhas.find((l) => l.gdFaixaPiso != null);
  const v = valoresEfetivos({ ...he, corrigidoGd: 0.8 });
  assert.equal(v.corrigida, true);
  assert.equal(v.gdFaixaPiso, null);
  assert.equal(v.riscoPiso, v.riscoTeto);
  assert.equal(he.valorCalculado, 125838.89);
  assert.equal(v.riscoPiso, Math.round(12583889 * he.pc * 0.8) / 100);
  // sem Gd corrigido, a faixa segue: corrigir só o valor mantém piso e teto distintos
  const so = valoresEfetivos({ ...he, corrigidoValorCalculado: 10000 });
  assert.ok(so.riscoPiso < so.riscoTeto);
  assert.equal(so.riscoTeto, Math.round(1000000 * he.pc * 1) / 100);
});

test("linha sem correção devolve exatamente os valores da Rivet", () => {
  const linhas = lerListaDePedidos(exemplo.rivet.lista_de_pedidos).map(paraCalculo);
  linhas.forEach((l) => {
    const v = valoresEfetivos(l);
    assert.equal(v.riscoPiso, l.riscoPiso);
    assert.equal(v.riscoTeto, l.riscoTeto);
    assert.equal(v.corrigida, false);
  });
});
