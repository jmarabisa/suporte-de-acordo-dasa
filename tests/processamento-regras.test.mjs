import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { aplicarMigracoes } from "../lib/migracoes.mjs";
import {
  calculoBom, decidirCalculo, decidirRivet, camposDaAcao, extrairCnjs,
  FOLGA_INICIO_CALCULO_MIN, PRAZO_CALCULO_MIN, PRAZO_RIVET_MIN,
} from "../lib/processamento-regras.ts";

const bom = (id) => ({ id, tipo: "calculo_pje_calc", status: "completed", nVerbas: 12 });
const ctx = (minutos, anteriorId = "A", recenteAnteriorId = "A") => ({ anteriorId, recenteAnteriorId, minutos });

test("cálculo bom = o primeiro critério da consulta da Rivet (PJe-Calc, completed, com verbas)", () => {
  assert.equal(calculoBom(bom("X")), true);
  assert.equal(calculoBom({ ...bom("X"), nVerbas: 0 }), false);
  assert.equal(calculoBom({ ...bom("X"), status: "processing" }), false);
  assert.equal(calculoBom({ ...bom("X"), tipo: "calculo_trabalhista_sentenca" }), false);
  assert.equal(calculoBom(null), false);
});

test("cálculo novo e bom: consulta se o PJe-Calc parou; parado avança (mesmo na folga), rodando espera", () => {
  assert.deepEqual(decidirCalculo(ctx(0.5), { escolhido: bom("B"), recente: bom("B") }), { tipo: "consultar_plataforma" });
  assert.deepEqual(decidirCalculo(ctx(0.5), { escolhido: bom("B"), recente: bom("B"), rodando: false }), { tipo: "avancar", calculoNovoId: "B" });
  // O PJe-Calc gera cálculos em sequência: o primeiro bom ainda não é o final.
  assert.deepEqual(decidirCalculo(ctx(5), { escolhido: bom("B"), recente: bom("B"), rodando: true }), { tipo: "esperar" });
  assert.equal(decidirCalculo(ctx(PRAZO_CALCULO_MIN + 1), { escolhido: bom("B"), recente: bom("B"), rodando: true }).tipo, "falhar");
});

test("caso sem cálculo nenhum antes: o primeiro cálculo bom já serve, com o agente parado", () => {
  const d = decidirCalculo(ctx(1, null, null), { escolhido: bom("B"), recente: bom("B"), rodando: false });
  assert.equal(d.tipo, "avancar");
});

test("a Rivet ainda leria o cálculo anterior: espera na folga e depois consulta a plataforma", () => {
  assert.deepEqual(decidirCalculo(ctx(1), { escolhido: bom("A"), recente: bom("A") }), { tipo: "esperar" });
  assert.deepEqual(decidirCalculo(ctx(FOLGA_INICIO_CALCULO_MIN + 1), { escolhido: bom("A"), recente: bom("A") }), { tipo: "consultar_plataforma" });
});

test("rodando: espera até o prazo e falha depois dele", () => {
  const obs = { escolhido: bom("A"), recente: bom("A"), rodando: true };
  assert.equal(decidirCalculo(ctx(10), obs).tipo, "esperar");
  assert.equal(decidirCalculo(ctx(PRAZO_CALCULO_MIN + 1), obs).tipo, "falhar");
});

test("parado com subsídio em erro: falha com o motivo da plataforma", () => {
  const d = decidirCalculo(ctx(5), { escolhido: bom("A"), recente: bom("A"), rodando: false, subsidio: "error" });
  assert.equal(d.tipo, "falhar");
  assert.match(d.erro, /terminou com erro/);
});

test("cálculo novo concluído sem verbas: falha (a Rivet seguiria lendo o anterior)", () => {
  const d = decidirCalculo(ctx(5), { escolhido: bom("A"), recente: { ...bom("B"), nVerbas: 0 }, rodando: false, subsidio: "done" });
  assert.equal(d.tipo, "falhar");
  assert.match(d.erro, /sem nenhuma verba/);
});

test("cálculo novo ainda não concluído e parado: espera, e no prazo falha dizendo o que apareceu", () => {
  const obs = { escolhido: bom("A"), recente: { ...bom("B"), status: "processing", nVerbas: 0 }, rodando: false, subsidio: null };
  assert.equal(decidirCalculo(ctx(5), obs).tipo, "esperar");
  const d = decidirCalculo(ctx(PRAZO_CALCULO_MIN + 1), obs);
  assert.equal(d.tipo, "falhar");
  assert.match(d.erro, /"processing"/);
});

test("Rivet: done avança, error falha, demora além do prazo falha, senão espera", () => {
  assert.equal(decidirRivet({ executionId: 9, minutos: 1, status: "done" }).tipo, "avancar");
  assert.equal(decidirRivet({ executionId: 9, minutos: 1, status: "error" }).tipo, "falhar");
  assert.equal(decidirRivet({ executionId: 9, minutos: 1, status: "running_models" }).tipo, "esperar");
  const d = decidirRivet({ executionId: 9, minutos: PRAZO_RIVET_MIN + 1, status: "running_models" });
  assert.match(d.erro, /execução 9 .*running_models/);
});

test("ações no erro: só com erro; pular só no cálculo; refazer volta ao começo limpando tudo", () => {
  assert.equal(camposDaAcao({ etapa: "rivet", status: "andamento" }, "tentar_de_novo").ok, false);
  assert.equal(camposDaAcao({ etapa: "rivet", status: "erro" }, "pular_calculo").ok, false);
  const pular = camposDaAcao({ etapa: "calculo", status: "erro" }, "pular_calculo");
  assert.equal(pular.campos.etapa, "rivet");
  const refazer = camposDaAcao({ etapa: "importacao", status: "erro" }, "refazer_calculo");
  assert.equal(refazer.campos.etapa, "calculo");
  assert.equal(refazer.campos.execution_id, null);
  assert.equal(refazer.campos.calculo_disparado_em, null);
  const tentarRivet = camposDaAcao({ etapa: "rivet", status: "erro" }, "tentar_de_novo");
  assert.equal(tentarRivet.campos.execution_id, null);
  assert.equal(tentarRivet.campos.etapa, undefined);
  const tentarEntrada = camposDaAcao({ etapa: "importacao", status: "erro" }, "tentar_de_novo");
  assert.deepEqual(Object.keys(tentarEntrada.campos).sort(), ["erro", "status", "verificado_em"]);
});

test("CNJs colados: com e sem máscara, repetidos contados, lixo separado", () => {
  const r = extrairCnjs("1001132-27.2026.5.02.0085\n10011322720265020085; 0012170-51.2025.5.02.0001 abc 123");
  assert.deepEqual(r.validos, ["1001132-27.2026.5.02.0085", "0012170-51.2025.5.02.0001"]);
  assert.equal(r.repetidos, 1);
  assert.deepEqual(r.invalidos, ["123"]);
});

test("banco: um processamento em andamento por processo; com erro, outro pode entrar", async () => {
  const pg = new PGlite();
  const exec = async (t, p) => (!p || !p.length ? { rows: (await pg.exec(t)).at(-1)?.rows ?? [] } : pg.query(t, p));
  const db = { query: exec, connect: async () => ({ query: exec, release() {} }) };
  const r = await aplicarMigracoes(db, { diretorio: new URL("../migrations", import.meta.url).pathname, criarSchema: true });
  assert.deepEqual(r.falhas, []);
  // Mesmo insert de lib/processamentos.ts (INSERIR).
  const INSERIR = `insert into ai_deployment.dasa_acordo_processamentos
      (document_group_id, cnj, tipo, caso_id, etapa, execution_id, solicitado_por)
    values ($1, $2, $3, $4, $5, $6, $7)
    on conflict (cnj) where status = 'andamento' do nothing returning id`;
  const a = await pg.query(INSERIR, [1, "X", "novo", null, "calculo", null, null]);
  assert.equal(a.rows.length, 1);
  const b = await pg.query(INSERIR, [1, "X", "novo", null, "importacao", 5, null]);
  assert.equal(b.rows.length, 0, "segundo em andamento do mesmo CNJ não entra");
  await pg.query(`update ai_deployment.dasa_acordo_processamentos set status = 'erro' where id = $1`, [a.rows[0].id]);
  const c = await pg.query(INSERIR, [1, "X", "novo", null, "calculo", null, null]);
  assert.equal(c.rows.length, 1);
  // Reativar o com erro enquanto outro roda bate no índice (agirNoErro traduz a mensagem).
  await assert.rejects(pg.query(`update ai_deployment.dasa_acordo_processamentos set status = 'andamento' where id = $1`, [a.rows[0].id]), /dasa_acordo_processamentos_um_ativo_idx/);
  await assert.rejects(pg.query(INSERIR, [1, "Y", "outro", null, "calculo", null, null]), /check/);
});

test("banco: insert do lote (o mesmo de adicionarCasos) põe etapa pela execução e pula CNJ já em andamento", async () => {
  const pg = new PGlite();
  const exec = async (t, p) => (!p || !p.length ? { rows: (await pg.exec(t)).at(-1)?.rows ?? [] } : pg.query(t, p));
  const db = { query: exec, connect: async () => ({ query: exec, release() {} }) };
  await aplicarMigracoes(db, { diretorio: new URL("../migrations", import.meta.url).pathname, criarSchema: true });
  const { rows: u } = await pg.query(`insert into ai_deployment.dasa_acordo_usuarios (email, grupo) values ('a@getenter.ai', 'enter') returning id`);
  await pg.query(`insert into ai_deployment.dasa_acordo_processamentos (document_group_id, cnj, tipo) values (9, 'C', 'novo')`);
  const LOTE = `insert into ai_deployment.dasa_acordo_processamentos (document_group_id, cnj, tipo, etapa, execution_id, solicitado_por)
       select x.dg, x.cnj, 'novo', case when x.ex is null then 'calculo' else 'importacao' end, x.ex, $4::uuid
         from unnest($1::bigint[], $2::text[], $3::bigint[]) as x(dg, cnj, ex)
       on conflict (cnj) where status = 'andamento' do nothing
       returning cnj`;
  const r = await pg.query(LOTE, [[1, 2, 3], ["A", "B", "C"], [null, 1710855, null], u[0].id]);
  assert.deepEqual(r.rows.map((x) => x.cnj).sort(), ["A", "B"]);
  const { rows } = await pg.query(`select cnj, etapa, execution_id, solicitado_por from ai_deployment.dasa_acordo_processamentos where cnj in ('A','B') order by cnj`);
  assert.deepEqual(rows.map((x) => [x.cnj, x.etapa, x.execution_id == null ? null : Number(x.execution_id)]), [["A", "calculo", null], ["B", "importacao", 1710855]]);
  assert.ok(rows.every((x) => x.solicitado_por === u[0].id));
});
