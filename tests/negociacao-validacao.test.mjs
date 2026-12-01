import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const fonte = readFileSync(new URL("../lib/repo.ts", import.meta.url), "utf8");
const corpo = /export function dataValida\(s: string\): boolean \{([\s\S]*?)\n\}/.exec(fonte)[1];
const dataValida = new Function("s", corpo);

test("data da negociação: só AAAA-MM-DD de calendário real", () => {
  assert.equal(dataValida("2026-11-14"), true);
  assert.equal(dataValida("2026-02-30"), false);
  assert.equal(dataValida("14/11/2026"), false);
  assert.equal(dataValida("abc"), false);
});

test("valor fechado não numérico é recusado (NaN passava)", () => {
  assert.match(fonte, /x\.valor_fechado == null \|\| !isFinite\(x\.valor_fechado\)/);
});

test("correção em branco mantém a correção anterior do campo", () => {
  assert.match(fonte, /e\.pc != null \? e\.pc : antes\.corrigido_pc/);
  assert.match(fonte, /e\.gd != null \? e\.gd : antes\.corrigido_gd/);
});
