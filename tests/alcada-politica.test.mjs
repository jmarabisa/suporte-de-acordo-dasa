import test from "node:test";
import assert from "node:assert/strict";
import { avaliarAlcada, politicaConfigurada, MENSAGEM_NAO_CONFIGURADA, PARAMETROS_ALCADA } from "../lib/alcada-politica.ts";

test("sem nenhum parâmetro: 'Alçada não configurada', sem faixa embutida", () => {
  const a = avaliarAlcada(1_000_000, 30000, {});
  assert.equal(a.estado, "nao_configurada");
  assert.equal(a.mensagem, MENSAGEM_NAO_CONFIGURADA);
  assert.equal(politicaConfigurada({ limite_valor_maximo: null, limite_percentual_do_risco_teto: null }), false);
});

test("parâmetros definidos pelo código: só dois, ambos vazios por padrão", () => {
  assert.deepEqual(PARAMETROS_ALCADA.map((p) => p.chave), ["limite_valor_maximo", "limite_percentual_do_risco_teto"]);
});

test("valor acima do máximo configurado pede aprovação", () => {
  const a = avaliarAlcada(20000, 30000, { limite_valor_maximo: 15000 });
  assert.equal(a.estado, "aprovacao_necessaria");
  assert.equal(a.motivos.length, 1);
  assert.equal(avaliarAlcada(15000, 30000, { limite_valor_maximo: 15000 }).estado, "dentro");
});

test("percentual do risco no teto", () => {
  assert.equal(avaliarAlcada(16000, 30295.95, { limite_percentual_do_risco_teto: 50 }).estado, "aprovacao_necessaria");
  assert.equal(avaliarAlcada(15000, 30295.95, { limite_percentual_do_risco_teto: 50 }).estado, "dentro");
});

test("percentual sem risco no teto para comparar pede aprovação, nunca passa em silêncio", () => {
  const a = avaliarAlcada(100, 0, { limite_percentual_do_risco_teto: 50 });
  assert.equal(a.estado, "aprovacao_necessaria");
});

test("os dois parâmetros somam os motivos", () => {
  const a = avaliarAlcada(40000, 30000, { limite_valor_maximo: 10000, limite_percentual_do_risco_teto: 50 });
  assert.equal(a.motivos.length, 2);
});

test("parâmetro zero é parâmetro (não confundir com ausente)", () => {
  assert.equal(politicaConfigurada({ limite_valor_maximo: 0 }), true);
  assert.equal(avaliarAlcada(1, 100, { limite_valor_maximo: 0 }).estado, "aprovacao_necessaria");
});
