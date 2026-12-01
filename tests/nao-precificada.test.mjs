import test from "node:test";
import assert from "node:assert/strict";
import { lerLinhaRivet, ehNaoPrecificada, lerFaixaGd } from "../lib/rivet.ts";
import { totaisDoCaso, valoresEfetivos } from "../lib/totais.ts";
import { pct, pctCobertura, SEM_LEITURA } from "../lib/formato.ts";

// Formato real devolvido pela Rivet (nó principal) para verba com Pc medido e sem Gd lido.
const SEGURO = {
  categoria: "Seguro desemprego", slug: "seguro_desemprego", valor_pedido: "R$ 3.000,00", valor_calculado: "R$ 3.000,00",
  risco_ajustado: "R$ 0,00", risco_piso: "R$ 0,00", risco_teto: "R$ 0,00", gd_faixa: "", probabilidade_de_deferimento: "",
  grau_de_deferimento: "", cobertura_do_gd: "",
  procedencia_do_numero: "Verba do calculo com Pc medido de 32,2% (matriz, slug seguro_desemprego), mas sem Gd lido nas sentencas e sem Gd de referencia do cliente -- Pc/Gd NAO calculados, risco R$ 0,00.",
};
const REINTEGRACAO = { ...SEGURO, categoria: "Reintegracao", slug: "indenizacao_estabilidade", valor_calculado: "R$ 5.000,00", valor_pedido: "R$ 5.000,00",
  procedencia_do_numero: "Verba do calculo sem linha na matriz (card 17141) para o slug indenizacao_estabilidade -- Pc/Gd NAO calculados, risco R$ 0,00." };
const PRECIFICADA = { categoria: "Intervalo intrajornada", valor_calculado: "R$ 16.845,18", risco_ajustado: "R$ 9.321,99", risco_piso: "R$ 9.321,99", risco_teto: "R$ 9.321,99",
  gd_faixa: "", probabilidade_de_deferimento: "67,8%", grau_de_deferimento: "81,6%", cobertura_do_gd: "71,7%", procedencia_do_numero: "Pc e Gd medidos" };

test("Pc e Gd vazios: linha não precificada, risco zero e motivo da Rivet", () => {
  const l = lerLinhaRivet(SEGURO);
  assert.equal(l.naoPrecificada, true);
  assert.equal(l.pc, null);
  assert.equal(l.gd, null);
  assert.equal(l.riscoPiso, 0);
  assert.equal(l.riscoTeto, 0);
  assert.match(l.motivoNaoPrecificada, /sem Gd lido/);
  assert.equal(l.valorCalculado, 3000);
});

test("verba fora da matriz também é não precificada, com o motivo escrito", () => {
  const l = lerLinhaRivet(REINTEGRACAO);
  assert.equal(l.naoPrecificada, true);
  assert.match(l.motivoNaoPrecificada, /sem linha na matriz/);
});

test("sem texto de motivo, o app escreve um motivo padrão em vez de deixar vazio", () => {
  const l = lerLinhaRivet({ ...SEGURO, procedencia_do_numero: "" });
  assert.equal(l.naoPrecificada, true);
  assert.ok(l.motivoNaoPrecificada.length > 10);
});

test("Gd em faixa conta como Gd lido: linha precificada com faixa", () => {
  const l = lerLinhaRivet({ ...PRECIFICADA, probabilidade_de_deferimento: "60,8%", grau_de_deferimento: "58,0%", gd_faixa: "58,0% a 100,0%", risco_piso: "R$ 2.968,68", risco_teto: "R$ 5.118,41", risco_ajustado: "R$ 2.968,68" });
  assert.equal(l.naoPrecificada, false);
  assert.equal(l.riscoTeto, 5118.41);
  assert.deepEqual(lerFaixaGd("58,0% a 100,0%"), { piso: 0.58, teto: 1 });
  assert.equal(lerFaixaGd(""), null);
});

test("ehNaoPrecificada: só com Pc e (Gd ou faixa) a linha tem preço", () => {
  assert.equal(ehNaoPrecificada(null, 0.8, null), true);
  assert.equal(ehNaoPrecificada(0.5, null, null), true);
  assert.equal(ehNaoPrecificada(0.5, null, { piso: 0.5, teto: 1 }), false);
  assert.equal(ehNaoPrecificada(0.5, 0.8, null), false);
});

test("a linha não precificada fica fora do risco e aparece contada à parte", () => {
  const linhas = [PRECIFICADA, SEGURO, REINTEGRACAO].map(lerLinhaRivet).map((p) => ({
    valorCalculado: p.valorCalculado, pc: p.pc, gd: p.gd, gdFaixaPiso: p.gdFaixaPiso, gdFaixaTeto: p.gdFaixaTeto,
    riscoPiso: p.riscoPiso, riscoTeto: p.riscoTeto, naoPrecificada: p.naoPrecificada }));
  const t = totaisDoCaso(linhas);
  assert.equal(t.riscoPiso, 9321.99);
  assert.equal(t.riscoTeto, 9321.99);
  assert.equal(t.naoPrecificadas, 2);
  assert.equal(t.valorNaoPrecificado, 8000);
  assert.equal(t.valorCalculado, 24845.18);
});

test("nunca inventa número: corrigir só o Pc não precifica a linha sem Gd", () => {
  const p = lerLinhaRivet(SEGURO);
  const base = { valorCalculado: p.valorCalculado, pc: p.pc, gd: p.gd, gdFaixaPiso: null, gdFaixaTeto: null, riscoPiso: 0, riscoTeto: 0, naoPrecificada: true };
  const so = valoresEfetivos({ ...base, corrigidoPc: 0.322 });
  assert.equal(so.naoPrecificada, true);
  assert.equal(so.riscoPiso, 0);
  const completa = valoresEfetivos({ ...base, corrigidoPc: 0.322, corrigidoGd: 0.7 });
  assert.equal(completa.naoPrecificada, false);
  assert.equal(completa.riscoPiso, 676.2);
});

test("Pc e Gd ausentes aparecem como 'sem leitura', nunca 0,0%", () => {
  const l = lerLinhaRivet(SEGURO);
  assert.equal(pct(l.pc), SEM_LEITURA);
  assert.equal(pct(l.gd), SEM_LEITURA);
  assert.equal(pctCobertura(l.coberturaGd), SEM_LEITURA);
});

test("cobertura '0,0%' vinda da Rivet vira nulo", () => {
  assert.equal(lerLinhaRivet({ ...PRECIFICADA, cobertura_do_gd: "0,0%" }).coberturaGd, null);
});
