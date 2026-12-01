import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// normalizarValor é copiado do lib/sync.ts por texto: o módulo importa o banco e não carrega no node --test.
const fonte = readFileSync(new URL("../lib/sync.ts", import.meta.url), "utf8");
const corpo = /export function normalizarValor\(v: unknown\): unknown \{([\s\S]*?)\n\}/.exec(fonte)[1];
const normalizarValor = new Function("v", corpo);

test("texto JSON entre aspas sai sem aspas (formato real da execução 1707568)", () => {
  assert.equal(normalizarValor('"dasa_v1"'), "dasa_v1");
  assert.equal(normalizarValor('"2026-11-02"'), "2026-11-02");
  assert.equal(normalizarValor('"R$ 8.314,95"'), "R$ 8.314,95");
  assert.equal(normalizarValor('""'), "");
});

test("lista e objeto viram estrutura", () => {
  assert.deepEqual(normalizarValor('[{"categoria":"FGTS 8%"}]'), [{ categoria: "FGTS 8%" }]);
  assert.deepEqual(normalizarValor('{"status":"indisponivel"}'), { status: "indisponivel" });
});

test("texto solto e JSON quebrado passam intactos", () => {
  assert.equal(normalizarValor("R$ 8.314,95"), "R$ 8.314,95");
  assert.equal(normalizarValor('"sem fechar'), '"sem fechar');
  assert.equal(normalizarValor(null), null);
});
