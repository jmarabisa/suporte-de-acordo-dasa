import test from "node:test";
import assert from "node:assert/strict";
import { brl, pct, pctCobertura, parseMoeda, parsePercentual, SEM_LEITURA, dataBR, emCentavos } from "../lib/formato.ts";

// O Intl do Node usa espaço comum ou espaço sem quebra conforme a versão: normaliza para comparar.
const n = (s) => s.replace(/ /g, " ");

test("brl em pt-BR, com milhar em ponto e vírgula decimal", () => {
  assert.equal(n(brl(28146.22)), "R$ 28.146,22");
  assert.equal(n(brl(30295.95)), "R$ 30.295,95");
  assert.equal(n(brl(0)), "R$ 0,00");
  assert.equal(n(brl(1234567.5)), "R$ 1.234.567,50");
});

test("brl de valor ausente vira 'sem leitura', nunca R$ 0,00", () => {
  assert.equal(brl(null), SEM_LEITURA);
  assert.equal(brl(undefined), SEM_LEITURA);
  assert.equal(brl(NaN), SEM_LEITURA);
});

test("percentual com vírgula e uma casa", () => {
  assert.equal(n(pct(0.924)), "92,4%");
  assert.equal(n(pct(0.826)), "82,6%");
  assert.equal(n(pct(1)), "100,0%");
  assert.equal(pct(null), SEM_LEITURA);
});

test("cobertura do Gd nula, vazia ou zero nunca mostra 0,0%", () => {
  for (const v of [null, undefined, 0, NaN, -1]) {
    assert.equal(pctCobertura(v), SEM_LEITURA);
    assert.ok(!/0,0%/.test(pctCobertura(v)));
  }
  assert.equal(n(pctCobertura(0.749)), "74,9%");
});

test("parseMoeda lê o texto da Rivet e devolve null (nunca zero) para vazio", () => {
  assert.equal(parseMoeda("R$ 28.146,22"), 28146.22);
  assert.equal(parseMoeda("R$ 0,00"), 0);
  assert.equal(parseMoeda(""), null);
  assert.equal(parseMoeda("sem leitura"), null);
  assert.equal(parseMoeda(null), null);
  assert.equal(parseMoeda(12.5), 12.5);
});

test("parsePercentual lê '92,4%' como fração", () => {
  assert.equal(parsePercentual("92,4%"), 0.924);
  assert.equal(parsePercentual(""), null);
  assert.equal(parsePercentual("100,0%"), 1);
});

test("data e centavos", () => {
  assert.equal(dataBR("2026-11-20"), "20/11/2026");
  assert.equal(dataBR(null), "");
  assert.equal(emCentavos(0.1 + 0.2), 30);
});
