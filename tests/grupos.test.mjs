import test from "node:test";
import assert from "node:assert/strict";
import { grupoPorEmail, podeValidar, podeLiberarAlcada, podeAprovarAlcada, podeEditarNegociacao, podeVerAuditoria, veEstagioValidacao } from "../lib/grupos.ts";

const L = { pipek: ["pipek.exemplo"], dasa: ["cliente.exemplo"] };

test("negar por padrão: domínio desconhecido não vira grupo nenhum", () => {
  assert.equal(grupoPorEmail("a@gmail.com", L), null);
  assert.equal(grupoPorEmail("sem-arroba", L), null);
  assert.equal(grupoPorEmail("a@getenter.ai.evil.com", L), null);
  assert.equal(grupoPorEmail("a@talismanai.co.evil.com", L), null);
  assert.equal(grupoPorEmail("a@talismanai.com", L), null);
});

test("três grupos por domínio", () => {
  assert.equal(grupoPorEmail("a@getenter.ai", L), "enter");
  assert.equal(grupoPorEmail("Luccas.Castanheira@TalismanAI.co", L), "enter");
  assert.equal(grupoPorEmail("A@Pipek.Exemplo", L), "pipek");
  assert.equal(grupoPorEmail("a@cliente.exemplo", L), "dasa");
  assert.equal(grupoPorEmail("a@pipek.exemplo", { pipek: [], dasa: [] }), null);
});

test("permissões por grupo", () => {
  assert.deepEqual(["pipek", "enter", "dasa"].map(podeValidar), [true, true, false]);
  assert.deepEqual(["pipek", "enter", "dasa"].map(podeLiberarAlcada), [false, true, true]);
  assert.deepEqual(["pipek", "enter", "dasa"].map(podeAprovarAlcada), [false, true, false]);
  assert.deepEqual(["pipek", "enter", "dasa"].map(podeEditarNegociacao), [false, true, false]);
  assert.deepEqual(["pipek", "enter", "dasa"].map(podeVerAuditoria), [false, true, false]);
  assert.deepEqual(["pipek", "enter", "dasa"].map(veEstagioValidacao), [true, true, false]);
});
