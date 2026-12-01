// Aplica migrations/*.sql: uma transação por arquivo, registro em dasa_acordo_schema_migrations.
// JS puro (ESM): roda com `node` (scripts/migrate.mjs) e dentro do app (modo demo).
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** @param pool objeto com query(texto, params) e connect() -> { query, release } */
export async function aplicarMigracoes(pool, { diretorio, criarSchema = false, log = () => {}, erro = () => {} }) {
  const resultado = { abortou: false, aplicadas: [], puladas: [], falhas: [] };
  if (criarSchema) await pool.query("create schema if not exists ai_deployment");
  try {
    await pool.query(`create table if not exists ai_deployment.dasa_acordo_schema_migrations (
      filename text primary key, applied_at timestamptz not null default now())`);
  } catch (e) {
    erro("Não foi possível criar dasa_acordo_schema_migrations:", e.message);
    resultado.abortou = true;
    return resultado;
  }
  const arquivos = readdirSync(diretorio).filter((f) => f.endsWith(".sql")).sort();
  const { rows } = await pool.query("select filename from ai_deployment.dasa_acordo_schema_migrations");
  const feitas = new Set(rows.map((r) => r.filename));
  for (const arquivo of arquivos) {
    if (feitas.has(arquivo)) { resultado.puladas.push(arquivo); continue; }
    log("Aplicando", arquivo);
    const sql = readFileSync(join(diretorio, arquivo), "utf-8");
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query(sql);
      await client.query("insert into ai_deployment.dasa_acordo_schema_migrations (filename) values ($1)", [arquivo]);
      await client.query("commit");
      resultado.aplicadas.push(arquivo);
    } catch (e) {
      await client.query("rollback").catch(() => undefined);
      erro(`Falha em ${arquivo}:`, e.message);
      resultado.falhas.push({ arquivo, mensagem: e.message });
      break; // a seguinte pode depender desta
    } finally {
      client.release();
    }
  }
  return resultado;
}
