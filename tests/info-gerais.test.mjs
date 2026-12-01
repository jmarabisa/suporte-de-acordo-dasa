import test from "node:test";
import assert from "node:assert/strict";
import { montarInfo, tempoTrabalhado, infoDoContexto, TAGS_INFO } from "../lib/info-gerais.ts";

// Valores reais da execução 1710855 (caso 1001132-27.2026.5.02.0085, 14/11/2026), já sem as aspas do JSON.
const EXEC_1710855 = {
  nome_reclamante: "ROBERTA PENEIRAS GALITESI CABRAL",
  metadata_plaintiff: "ROBERTA PENEIRAS GALITESI CABRAL",
  data_de_admissao: "01/08/2016",
  data_de_demissao: "10/07/2026",
  meses_trabalhados: 119,
  regime_do_contrato: "Integral",
  situacao_de_saida: "rescisão indireta",
  ultimo_salario_base: "R$ 8.224,79",
  setor_reclamante: "",
  cargo_reclamante: "Técnica de Enfermagem; Enfermeira Júnior; Enfermeira I; Enfermeira II",
  insalubridade_grau_recebido: "",
  advogado_reclamante: "ALESSANDRA MARY DE ABREU XAVIER PEREIRA",
  metadata_court_division: "85ª Vara do Trabalho de Sao Paulo",
  metadata_court: "TRT2",
  resumo_do_caso: "A reclamante alega que a empregadora demorou mais de 100 dias para incluir seu filho.",
};

test("execução real: cada campo sai da sua tag, vazio vira null", () => {
  const i = montarInfo(EXEC_1710855, 1710855);
  assert.equal(i.reclamante, "ROBERTA PENEIRAS GALITESI CABRAL");
  assert.equal(i.dataAdmissao, "01/08/2016");
  assert.equal(i.dataDemissao, "10/07/2026");
  assert.equal(i.tempoTrabalhado, "9 anos e 11 meses");
  assert.equal(i.regimeJornada, "Integral");
  assert.equal(i.situacaoSaida, "Rescisão indireta");
  assert.equal(i.ultimoSalario, "R$ 8.224,79");
  assert.equal(i.ultimoSetor, null);
  assert.equal(i.funcao, "Técnica de Enfermagem; Enfermeira Júnior; Enfermeira I; Enfermeira II");
  assert.equal(i.grauInsalubridadeRecebido, null);
  assert.equal(i.advogadoParteAutora, "ALESSANDRA MARY DE ABREU XAVIER PEREIRA");
  assert.equal(i.vara, "85ª Vara do Trabalho de Sao Paulo · TRT2");
  assert.match(i.resumo, /^A reclamante alega/);
  assert.equal(i.execucao, 1710855);
});

test("nome vazio cai para metadata_plaintiff; sem os dois, null", () => {
  assert.equal(montarInfo({ nome_reclamante: "", metadata_plaintiff: "FULANA" }, null).reclamante, "FULANA");
  assert.equal(montarInfo({}, null).reclamante, null);
});

test("vara com uma parte só não inventa a outra", () => {
  assert.equal(montarInfo({ metadata_court_division: "1ª Vara" }, null).vara, "1ª Vara");
  assert.equal(montarInfo({ metadata_court: "TRT1" }, null).vara, "TRT1");
  assert.equal(montarInfo({}, null).vara, null);
});

test("tempo trabalhado: singular, plural, anos cheios e valor que não é inteiro", () => {
  assert.equal(tempoTrabalhado("1"), "1 mês");
  assert.equal(tempoTrabalhado("9"), "9 meses");
  assert.equal(tempoTrabalhado("12"), "1 ano");
  assert.equal(tempoTrabalhado("13"), "1 ano e 1 mês");
  assert.equal(tempoTrabalhado("24"), "2 anos");
  assert.equal(tempoTrabalhado(""), null);
  assert.equal(tempoTrabalhado("8,5"), null);
  assert.equal(tempoTrabalhado(null), null);
});

test("contexto antigo sem info devolve null; com info devolve o objeto", () => {
  assert.equal(infoDoContexto({}), null);
  assert.equal(infoDoContexto(null), null);
  const i = montarInfo(EXEC_1710855, 1);
  assert.deepEqual(infoDoContexto({ info: i }), i);
});

test("toda tag usada por montarInfo está na lista lida do banco", () => {
  for (const t of Object.keys(EXEC_1710855)) assert.ok(TAGS_INFO.includes(t), t);
});
