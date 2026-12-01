import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { encargosEsperados, jurosEfetivo, lerEncargosRivet } from "../lib/encargos.ts";
import { lerListaDePedidos } from "../lib/rivet.ts";
import { pareamentoPorOrdem } from "../lib/composicao.ts";

// lista_de_pedidos e risco_encargos das execuções 1710990 e 1710989 (Core API, 16/11/2026).
const REAIS = JSON.parse(readFileSync(new URL("./fixtures/pedidos_execucoes_reais.json", import.meta.url), "utf8"));

function contaDoApp(exec) {
  const linhas = lerListaDePedidos(REAIS[exec].lista_de_pedidos);
  const enc = lerEncargosRivet(REAIS[exec].risco_encargos);
  // Risco de referência da Rivet = piso (gd_faixa_referencia).
  return { e: encargosEsperados(linhas.map((l) => ({ valorCalculado: l.valorCalculado, risco: l.riscoPiso, juros: l.jurosCalculado ?? 0 })), enc.honorarios_total, enc.custas_total), enc };
}

test("1710990: a conta do app bate ao centavo com a risco_encargos da Rivet", () => {
  const { e, enc } = contaDoApp("1710990");
  assert.equal(e.riscoVerbas, enc.risco_verbas);
  assert.equal(e.jurosEsperado, enc.juros_esperado);
  assert.equal(e.honorariosEsperado, enc.honorarios_esperado);
  assert.equal(e.custasEsperado, enc.custas_esperado);
  assert.equal(e.total, enc.risco_total);
});

test("1710989: diferença de no máximo 1 centavo (o app soma o risco das linhas em centavos)", () => {
  const { e, enc } = contaDoApp("1710989");
  assert.ok(Math.abs(e.riscoVerbas - enc.risco_verbas) <= 0.011);
  assert.equal(e.jurosEsperado, enc.juros_esperado);
  assert.equal(e.honorariosEsperado, enc.honorarios_esperado);
  assert.equal(e.custasEsperado, enc.custas_esperado);
  assert.ok(Math.abs(e.total - enc.risco_total) <= 0.011);
});

test("reflexos e juros saem da linha; o total de juros cheios bate com a Rivet", () => {
  for (const ex of ["1710990", "1710989"]) {
    const linhas = lerListaDePedidos(REAIS[ex].lista_de_pedidos);
    const juros = linhas.reduce((s, l) => s + Math.round((l.jurosCalculado ?? 0) * 100), 0) / 100;
    assert.equal(juros, REAIS[ex].risco_encargos.juros_total, ex);
    const comReflexo = linhas.find((l) => l.composicao?.reflexos.length);
    assert.ok(comReflexo, ex);
    assert.ok(comReflexo.composicao.reflexos.every((r) => r.descricao && r.valor != null));
  }
});

test("sem encargos (execução antiga): honorários e custas zerados, total = risco das verbas + juros", () => {
  const e = encargosEsperados([{ valorCalculado: 1000, risco: 500, juros: 100 }], 0, 0);
  assert.equal(e.jurosEsperado, 50);
  assert.equal(e.total, 550);
  assert.deepEqual(lerEncargosRivet(null), {});
});

test("juros acompanham a correção do valor na mesma proporção", () => {
  assert.equal(jurosEfetivo(100, 1000, 500), 50);
  assert.equal(jurosEfetivo(null, 1000, 500), 0);
  assert.equal(jurosEfetivo(100, 0, 500), 100);
});

test("pareamento para completar caso antigo: mesma quantidade, ordem 0..n e mesma categoria", () => {
  const ps = [{ ordem: 0, categoria: "A" }, { ordem: 1, categoria: "B" }];
  assert.equal(pareamentoPorOrdem(ps, ["A", "B"]), true);
  assert.equal(pareamentoPorOrdem(ps, ["B", "A"]), false);
  assert.equal(pareamentoPorOrdem(ps, ["A"]), false);
  assert.equal(pareamentoPorOrdem([{ ordem: 0, categoria: "A" }, { ordem: 2, categoria: "B" }], ["A", "B"]), false);
  assert.equal(pareamentoPorOrdem([], []), false);
});
