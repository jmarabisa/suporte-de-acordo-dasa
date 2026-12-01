import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { PGlite } from "@electric-sql/pglite";

// Os módulos de banco importam "./db" sem extensão (resolução do Next) e `{ Pool } from "pg"` (CommonJS). Só neste
// teste: tenta ".ts" quando falta a extensão e entrega o pg por tests/fixtures/pg-esm.mjs.
const pgShim = new URL("./fixtures/pg-esm.mjs", import.meta.url).href;
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "pg" && ctx.parentURL !== pgShim) return { url: pgShim, shortCircuit: true };
    try { return next(spec, ctx); } catch (e) {
      if (spec.startsWith(".") && !spec.endsWith(".ts") && !spec.endsWith(".mjs")) return next(spec + ".ts", ctx);
      throw e;
    }
  },
});

const { adaptarPglite } = await import("../lib/db.ts");
const { aplicarMigracoes } = await import("../lib/migracoes.mjs");
const { aplicarSemente } = await import("../lib/demo-seed-aplicar.ts");
const { readFileSync } = await import("node:fs");
const exemplo = JSON.parse(readFileSync(new URL("../data/caso_exemplo.json", import.meta.url), "utf8"));
const repo = await import("../lib/repo.ts");
const audRepo = await import("../lib/audiencia-repo.ts");

const dia = (n) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);

async function montar() {
  const pg = new PGlite({ parsers: { 1700: (v) => parseFloat(v), 20: (v) => parseInt(v, 10), 1082: (v) => v } });
  const db = adaptarPglite(pg);
  const r = await aplicarMigracoes(db, { diretorio: new URL("../migrations", import.meta.url).pathname, criarSchema: true });
  assert.equal(r.falhas.length, 0);
  await aplicarSemente(db, exemplo, 176);
  globalThis.__raAidOverride = db;
  const { rows: [caso] } = await pg.query(`update ai_deployment.dasa_acordo_casos set estagio = 'dasa' returning id, cnj`);
  const { rows: [u] } = await pg.query(`insert into ai_deployment.dasa_acordo_usuarios (email, grupo, nome) values ('juridico@dasa.exemplo', 'dasa', 'Pessoa Dasa') returning id`);
  const autor = { id: u.id, email: "juridico@dasa.exemplo", nome: "Pessoa Dasa", grupo: "dasa", grupoReal: "dasa" };
  return { pg, caso, autor };
}

test("liberação guarda a audiência; nova audiência substitui a alçada e deixa a anterior no evento", async () => {
  const { pg, caso, autor } = await montar();
  const passada = `${dia(-6)}T09:00:00`;
  const futura = `${dia(30)}T10:30:00`;

  await repo.liberarAlcada(caso.id, autor, 5000, "Pagamento em 45 dias", { audiencia: { em: passada, tipo: "Una" } });
  let a = await repo.buscarAlcada(caso.id);
  assert.equal(a.valor_liberado, 5000);
  assert.equal(a.audiencia_em, passada);

  await assert.rejects(() => repo.liberarAlcada(caso.id, autor, 6000, null), /já tem alçada/);

  // A audiência da alçada já passou e há outra marcada: falta a nova alçada.
  const audiencia = { valendo: { dataAudiencia: futura, tipoAudiencia: "Instrução", fonte: "monitoring", correcao: null, correcaoSuperada: false }, ultimaRealizada: { dataAudiencia: passada, tipoAudiencia: "Una" }, erro: null };
  const nova = audRepo.novaAudienciaDoCaso({ caso_id: caso.id, liberado_em: a.liberado_em, audiencia_em: a.audiencia_em }, audiencia, false);
  assert.deepEqual(nova, { proxima: futura.slice(0, 10), tipoProxima: "Instrução", usadaEm: passada.slice(0, 10) });
  assert.equal(audRepo.novaAudienciaDoCaso({ caso_id: caso.id, liberado_em: a.liberado_em, audiencia_em: a.audiencia_em }, audiencia, true), null, "acordo fechado tira o aviso");

  await repo.liberarAlcada(caso.id, autor, 7000, "Nova rodada", { audiencia: { em: futura, tipo: "Instrução" }, novaAudiencia: true });
  a = await repo.buscarAlcada(caso.id);
  assert.equal(a.valor_liberado, 7000);
  assert.equal(a.audiencia_em, futura);
  assert.equal(audRepo.novaAudienciaDoCaso({ caso_id: caso.id, liberado_em: a.liberado_em, audiencia_em: a.audiencia_em }, audiencia, false), null, "depois da nova alçada, o aviso some");

  const { rows: ev } = await pg.query(`select acao, antes, depois from ai_deployment.dasa_acordo_eventos where caso_id = $1 and acao like 'alcada_%' order by em`, [caso.id]);
  const ultimo = ev[ev.length - 1];
  assert.equal(ultimo.antes.valor, 5000);
  assert.equal(ultimo.antes.audiencia_em, passada);
  assert.equal(ultimo.depois.nova_audiencia, true);
  assert.equal(ultimo.depois.audiencia_em, futura);
});

test("nova alçada sem alçada anterior é recusada", async () => {
  const { caso, autor } = await montar();
  await assert.rejects(() => repo.liberarAlcada(caso.id, autor, 5000, null, { novaAudiencia: true }), /não tem alçada anterior/);
});

test("correção da audiência pela Enter vale sobre o monitoramento e volta atrás", async () => {
  const { pg, caso, autor } = await montar();
  const enter = { ...autor, grupo: "enter", grupoReal: "enter" };
  // Sem acesso ao monitoramento no teste: a leitura falha, o caso fica sem audiência e a tela recebe o erro.
  let m = (await audRepo.audienciasDosCasos([caso])).get(caso.id);
  assert.equal(m.valendo.dataAudiencia, null);
  assert.ok(m.erro);

  await audRepo.corrigirAudiencia(caso.id, { audienciaEm: `${dia(40)}T14:00:00`, tipo: "Instrução", motivo: "Vara remarcou" }, enter);
  m = (await audRepo.audienciasDosCasos([caso])).get(caso.id);
  assert.equal(m.valendo.fonte, "enter");
  assert.equal(m.valendo.dataAudiencia, `${dia(40)}T14:00:00`);

  await audRepo.removerCorrecaoDeAudiencia(caso.id, enter);
  m = (await audRepo.audienciasDosCasos([caso])).get(caso.id);
  assert.equal(m.valendo.fonte, "monitoring");
  await assert.rejects(() => audRepo.removerCorrecaoDeAudiencia(caso.id, enter), /não tem audiência corrigida/);
  const { rows } = await pg.query(`select acao from ai_deployment.dasa_acordo_eventos where acao like 'audiencia_%' order by em`);
  assert.deepEqual(rows.map((r) => r.acao), ["audiencia_corrigida", "audiencia_correcao_removida"]);
});
