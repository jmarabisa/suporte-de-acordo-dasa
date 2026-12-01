import test from "node:test";
import assert from "node:assert/strict";
import { deveRepetir, ESPERAS_MS } from "../lib/repeticao.ts";

test("leitura com erro do servidor ou sem resposta é repetida; escrita nunca", () => {
  assert.equal(deveRepetir("GET", 503), true);
  assert.equal(deveRepetir("get", 500), true);
  assert.equal(deveRepetir("GET", null), true);
  assert.equal(deveRepetir("GET", 400), false, "erro de regra (400) é resposta de verdade");
  assert.equal(deveRepetir("GET", 403), false);
  assert.equal(deveRepetir("POST", 503), false, "POST cortado pode ter gravado");
  assert.equal(deveRepetir("DELETE", null), false);
});

test("duas novas tentativas cobrem a queda medida (uns 13 s)", () => {
  // Cada tentativa que falha leva até 5 s (corte do ingresso) e depois espera: 5 + 3 + 5 + 5 + 5 = 23 s no pior caso.
  assert.deepEqual([...ESPERAS_MS], [3000, 5000]);
});
