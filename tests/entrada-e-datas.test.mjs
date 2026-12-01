import test from "node:test";
import assert from "node:assert/strict";
import { parseNumeroDigitado, parsePercentualDigitado, parseMoeda } from "../lib/formato.ts";
import { deveImportar } from "../lib/regra-sync.ts";

test("valor digitado: formato brasileiro", () => {
  assert.equal(parseNumeroDigitado("20.000,50"), 20000.5);
  assert.equal(parseNumeroDigitado("20000,50"), 20000.5);
  assert.equal(parseNumeroDigitado("R$ 1.500"), 1500);
  assert.equal(parseNumeroDigitado("1.234.567"), 1234567);
});

test("valor digitado com ponto decimal não vira milhar (bug: 20000.00 virava R$ 2.000.000)", () => {
  assert.equal(parseNumeroDigitado("20000.00"), 20000);
  assert.equal(parseNumeroDigitado("12000.50"), 12000.5);
  assert.equal(parsePercentualDigitado("0.8"), 0.008);
  assert.equal(parsePercentualDigitado("8.5"), 0.085);
  assert.equal(parsePercentualDigitado("80"), 0.8);
  assert.equal(parsePercentualDigitado("82,6"), 0.826);
});

test("valor digitado ilegível sai null, nunca um número inventado", () => {
  for (const v of ["abc", "1,2,3", "12.34.5", "1.23,4.5", "", "  "]) assert.equal(parseNumeroDigitado(v), null, v);
});

test("o texto da Rivet continua no leitor de sempre", () => {
  assert.equal(parseMoeda("R$ 202.784,57"), 202784.57);
});

test("regra do sync pura (lib/regra-sync.ts)", () => {
  assert.equal(deveImportar(null, 1), true);
  assert.equal(deveImportar({ estagio: "dasa", execution_id_referencia: 1 }, 2), false);
  assert.equal(deveImportar({ estagio: "validacao", execution_id_referencia: "2" }, 2), false);
});
