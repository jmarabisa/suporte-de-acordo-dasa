// Aplica as migrations no banco do app (ENTER_POSTGRES_AID_URL). Nunca derruba o deploy: sempre sai com 0.
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import pg from "pg";
import { aplicarMigracoes } from "../lib/migracoes.mjs";

const url = process.env.ENTER_POSTGRES_AID_URL;
if (!url) {
  console.error("ENTER_POSTGRES_AID_URL não configurada: nada a migrar.");
  process.exit(0);
}
const db = new pg.Pool({ connectionString: url, max: 2 });
try {
  const r = await aplicarMigracoes(db, {
    diretorio: join(dirname(fileURLToPath(import.meta.url)), "..", "migrations"),
    log: (...a) => console.log(...a),
    erro: (...a) => console.error(...a),
  });
  console.log("Aplicadas:", r.aplicadas.join(", ") || "nenhuma", "| já existiam:", r.puladas.length);
} catch (e) {
  console.error("Erro na migração (seguindo mesmo assim):", e.message);
} finally {
  await db.end().catch(() => undefined);
  process.exit(0);
}
