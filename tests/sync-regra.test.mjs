import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deveImportar } from "../lib/regra-sync.ts";

const sync = readFileSync(new URL("../lib/sync.ts", import.meta.url), "utf8");
const importar = readFileSync(new URL("../lib/importar.ts", import.meta.url), "utf8");

test("caso novo entra", () => assert.equal(deveImportar(null, 10), true));
test("caso em validação com execução nova é atualizado", () =>
  assert.equal(deveImportar({ estagio: "validacao", execution_id_referencia: 9 }, 10), true));
test("caso em validação na mesma execução fica (não apaga correção à toa)", () =>
  assert.equal(deveImportar({ estagio: "validacao", execution_id_referencia: 10 }, 10), false));
test("caso já com a Dasa nunca é trocado pelo sync", () =>
  assert.equal(deveImportar({ estagio: "dasa", execution_id_referencia: 9 }, 10), false));
test("o sync busca todo caso da Dasa com a Rivet, gerido pela Enter ou não (QL vem da captura), um por CNJ", () => {
  assert.doesNotMatch(sync, /dg\.managed_by_us = true/);
  assert.match(sync, /dg\.customer_id = \$1/);
  assert.match(sync, /distinct on \(dg\.unique_identifier_value\)/);
});
test("a regra vale de novo dentro da transação, com a linha travada", () => {
  assert.match(importar, /for update/);
  assert.match(importar, /soSeAtualizavel && e\.executionId != null && !deveImportar/);
});
test("lista de pedidos vazia é falha, não importação", () => assert.match(sync, /lista_de_pedidos\.length === 0/));
test("um sync por vez", () => assert.match(sync, /pg_try_advisory_lock/));
