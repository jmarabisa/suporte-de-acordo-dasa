import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { join } from "node:path";
import { readdirSync, readFileSync } from "node:fs";
import { aplicarMigracoes } from "../lib/migracoes.mjs";

const DIR = new URL("../migrations", import.meta.url).pathname;

function adaptar(pg) {
  const exec = async (t, p) => {
    if (!p || p.length === 0) { const r = await pg.exec(t); return { rows: r[r.length - 1]?.rows ?? [] }; }
    return pg.query(t, p);
  };
  return { query: exec, connect: async () => ({ query: exec, release() {} }) };
}

test("as migrations aplicam num Postgres limpo, uma vez só, e só criam tabelas dasa_acordo_", async () => {
  const pg = new PGlite();
  const db = adaptar(pg);
  const r = await aplicarMigracoes(db, { diretorio: DIR, criarSchema: true });
  assert.deepEqual(r.falhas, []);
  assert.equal(r.aplicadas.length, readdirSync(DIR).filter((f) => f.endsWith(".sql")).length);
  const again = await aplicarMigracoes(db, { diretorio: DIR });
  assert.equal(again.aplicadas.length, 0);
  const { rows } = await pg.query("select table_name from information_schema.tables where table_schema = 'ai_deployment' order by 1");
  const tabelas = rows.map((x) => x.table_name);
  assert.ok(tabelas.length >= 9, tabelas.join(","));
  assert.ok(tabelas.every((t) => t.startsWith("dasa_acordo_")), tabelas.join(","));
});

test("nenhuma migration cria objeto fora do prefixo dasa_acordo_", () => {
  for (const f of readdirSync(DIR)) {
    const sql = readFileSync(join(DIR, f), "utf8");
    for (const m of sql.matchAll(/create (?:table|type|index)(?: if not exists)? (?:\w+ on )?(?:ai_deployment\.)?(\w+)/gi)) {
      assert.ok(m[1].startsWith("dasa_acordo_"), `${f}: ${m[1]}`);
    }
  }
});
