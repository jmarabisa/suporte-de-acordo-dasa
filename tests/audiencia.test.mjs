import test from "node:test";
import assert from "node:assert/strict";
import {
  audienciaValendo, ultimaRealizadaValendo, validarCorrecao, novaAudienciaPendente, remarcacaoDaAlcada, formatarTipoAudiencia, nomeDaNovaAudiencia, dataHoraAudiencia,
} from "../lib/audiencia.ts";

// Casos de teste copiados do app da Verzani (tests/audiencia-corrigida.test.mjs e tests/historico-alcadas.test.mjs).
const correcao = {
  audienciaEm: "2026-11-20T14:00:00", tipo: "Instrução", motivo: "Vara remarcou; monitoring não atualizou.",
  corrigidoEm: "2026-11-11T18:00:00Z", corrigidoPorNome: "Enter",
  monitoringAntesEm: "2026-12-05T10:00:00", monitoringAntesTipo: "Instrução",
};

test("sem correção, vale o monitoramento", () => {
  const v = audienciaValendo({ dataAudiencia: "2026-12-05T10:00:00", tipoAudiencia: "Instrução", registradaEm: "2026-10-01T00:00:00Z" }, null);
  assert.deepEqual([v.dataAudiencia, v.fonte, v.correcaoSuperada], ["2026-12-05T10:00:00", "monitoring", false]);
});

test("com correção, vale a da Enter, mesmo que o monitoramento repita a data errada depois", () => {
  const antes = audienciaValendo({ dataAudiencia: "2026-12-05T10:00:00", tipoAudiencia: "Instrução", registradaEm: "2026-10-01T00:00:00Z" }, correcao);
  assert.deepEqual([antes.dataAudiencia, antes.tipoAudiencia, antes.fonte], ["2026-11-20T14:00:00", "Instrução", "enter"]);
  const repetida = audienciaValendo({ dataAudiencia: "2026-12-05T10:00:00", tipoAudiencia: "Instrução", registradaEm: "2026-11-12T03:00:00Z" }, correcao);
  assert.equal(repetida.fonte, "enter");
  const igual = audienciaValendo({ dataAudiencia: "2026-11-20 14:00:00", tipoAudiencia: "Instrução", registradaEm: "2026-11-12T03:00:00Z" }, correcao);
  assert.equal(igual.fonte, "enter");
});

test("data nova no monitoramento depois da correção passa a valer e a correção fica como registro", () => {
  const v = audienciaValendo({ dataAudiencia: "2027-02-10T09:00:00", tipoAudiencia: "Instrução", registradaEm: "2026-11-25T03:00:00Z" }, correcao);
  assert.deepEqual([v.dataAudiencia, v.fonte, v.correcaoSuperada], ["2027-02-10T09:00:00", "monitoring", true]);
  assert.equal(v.correcao, correcao);
});

test("última realizada: a corrigida conta depois que passa, se for a mais recente", () => {
  const m = { dataAudiencia: "2026-10-02T10:00:00", tipoAudiencia: "Conciliação" };
  assert.deepEqual(ultimaRealizadaValendo(m, correcao, new Date("2026-11-15T12:00:00Z")), m);
  assert.deepEqual(ultimaRealizadaValendo(m, correcao, new Date("2026-11-21T12:00:00Z")), { dataAudiencia: "2026-11-20T14:00:00", tipoAudiencia: "Instrução" });
  assert.equal(ultimaRealizadaValendo({ dataAudiencia: "2026-11-25T10:00:00", tipoAudiencia: "Una" }, correcao, new Date("2026-11-26T12:00:00Z")).dataAudiencia, "2026-11-25T10:00:00");
});

test("valida o que a Enter digita", () => {
  assert.deepEqual(validarCorrecao({ data: "2026-11-20", hora: "14:00", tipo: "Instrução", motivo: "Vara remarcou" }), { ok: true, audienciaEm: "2026-11-20T14:00:00", tipo: "Instrução", motivo: "Vara remarcou" });
  assert.equal(validarCorrecao({ data: "2026-02-30", hora: "14:00", tipo: "Una", motivo: "xxxxx" }).ok, false);
  assert.equal(validarCorrecao({ data: "2026-11-20", hora: "25:00", tipo: "Una", motivo: "remarcada" }).ok, false);
  assert.equal(validarCorrecao({ data: "2026-11-20", hora: "14:00", tipo: "Perícia", motivo: "remarcada" }).ok, false);
  assert.equal(validarCorrecao({ data: "2026-11-20", hora: "14:00", tipo: "Una", motivo: "" }).ok, false);
  assert.equal(validarCorrecao({ data: "2026-11-20", tipo: "Una", motivo: "sem hora" }).audienciaEm, "2026-11-20T00:00:00");
});

const agora = new Date("2026-11-11T15:00:00Z");

test("nova audiência: a alçada foi usada numa audiência e há outra marcada", () => {
  assert.deepEqual(
    novaAudienciaPendente({ liberadoEm: "2026-10-30T21:09:29Z", audienciaDaAlcada: null, realizadas: ["2026-06-29", "2026-08-25", "2026-11-03"], proxima: "2027-02-26T09:00:00", tipoProxima: "Instrução", acordo: false, agora }),
    { proxima: "2027-02-26", tipoProxima: "Instrução", usadaEm: "2026-11-03" }
  );
});

test("nova audiência: sem audiência depois da liberação, a alçada ainda é para a próxima", () => {
  assert.equal(novaAudienciaPendente({ liberadoEm: "2026-10-30T21:09:29Z", audienciaDaAlcada: null, realizadas: ["2026-08-25"], proxima: "2026-11-20T09:00:00", acordo: false, agora }), null);
});

test("alçada que guardou a audiência: realizada nela ou depois pede nova alçada", () => {
  const base = { liberadoEm: "2026-11-01T12:00:00Z", audienciaDaAlcada: "2026-11-05T09:00:00", proxima: "2027-01-20T09:00:00", tipoProxima: "Instrução", acordo: false, agora };
  const nova = { proxima: "2027-01-20", tipoProxima: "Instrução", usadaEm: "2026-11-05" };
  assert.deepEqual(novaAudienciaPendente({ ...base, realizadas: ["2026-11-05"] }), nova);
  assert.equal(remarcacaoDaAlcada({ ...base, realizadas: ["2026-11-05"] }), null, "aconteceu: é nova audiência, não remarcação");
  // A da alçada foi adiada, mas houve outra realizada depois dela e antes da próxima: a alçada foi usada nessa.
  assert.deepEqual(novaAudienciaPendente({ ...base, realizadas: ["2026-11-09"] }), { ...nova, usadaEm: "2026-11-09" });
  // Mesma data da próxima: a alçada é para ela.
  assert.equal(novaAudienciaPendente({ ...base, realizadas: [], audienciaDaAlcada: "2026-11-26T14:00:00", proxima: "2026-11-26T14:00:00" }), null);
});

test("remarcada antes de acontecer: a alçada segue valendo e a tela só informa", () => {
  const base = { liberadoEm: "2026-11-01T12:00:00Z", audienciaDaAlcada: "2026-11-26T14:00:00", realizadas: [], proxima: "2027-01-20T09:00:00", tipoProxima: "Una", acordo: false, agora };
  assert.equal(novaAudienciaPendente(base), null);
  assert.deepEqual(remarcacaoDaAlcada(base), { de: "2026-11-26", para: "2027-01-20", tipoPara: "Una" });
});

test("data da alçada passou sem audiência realizada (cancelada ou remarcada): remarcação, sem nova alçada", () => {
  // O monitoramento marcou a audiência de 05/11 como redesignada: a última realizada é anterior à alçada.
  const base = { liberadoEm: "2026-11-01T12:00:00Z", audienciaDaAlcada: "2026-11-05T09:00:00", realizadas: ["2026-08-25"], proxima: "2027-01-20T09:00:00", acordo: false, agora };
  assert.equal(novaAudienciaPendente(base), null);
  assert.deepEqual(remarcacaoDaAlcada(base), { de: "2026-11-05", para: "2027-01-20", tipoPara: null });
});

test("remarcação some com acordo fechado, sem audiência guardada, com a mesma data ou sem próxima", () => {
  const base = { liberadoEm: "2026-11-01T12:00:00Z", audienciaDaAlcada: "2026-11-26T14:00:00", realizadas: [], proxima: "2027-01-20T09:00:00", acordo: false, agora };
  assert.equal(remarcacaoDaAlcada({ ...base, acordo: true }), null);
  assert.equal(remarcacaoDaAlcada({ ...base, audienciaDaAlcada: null }), null);
  assert.equal(remarcacaoDaAlcada({ ...base, proxima: "2026-11-26T16:00:00" }), null);
  assert.equal(remarcacaoDaAlcada({ ...base, proxima: null }), null);
});

test("nova audiência: sem próxima marcada, próxima já passada, acordo fechado ou sem liberação, nada a pedir", () => {
  const base = { liberadoEm: "2026-10-30T21:09:29Z", audienciaDaAlcada: null, realizadas: ["2026-11-03"], agora };
  assert.equal(novaAudienciaPendente({ ...base, proxima: null, acordo: false }), null);
  assert.equal(novaAudienciaPendente({ ...base, proxima: "2026-11-05T09:00:00", acordo: false }), null);
  assert.equal(novaAudienciaPendente({ ...base, proxima: "2027-02-26T09:00:00", acordo: true }), null);
  assert.equal(novaAudienciaPendente({ ...base, liberadoEm: null, proxima: "2027-02-26T09:00:00", acordo: false }), null);
});

test("rótulos da audiência", () => {
  assert.equal(formatarTipoAudiencia("instrucao"), "Instrução");
  assert.equal(formatarTipoAudiencia("INICIAL"), "Inicial");
  assert.equal(formatarTipoAudiencia("Conciliação"), "Conciliação");
  assert.equal(formatarTipoAudiencia("  "), null);
  assert.equal(nomeDaNovaAudiencia("Inicial"), "Nova audiência inicial");
  assert.equal(nomeDaNovaAudiencia("Instrução"), "Nova audiência de instrução");
  assert.equal(nomeDaNovaAudiencia(null), "Nova audiência");
  assert.equal(dataHoraAudiencia("2026-11-17T09:30:00"), "17/11/2026 09:30");
  assert.equal(dataHoraAudiencia("2026-11-17T00:00:00"), "17/11/2026");
});
