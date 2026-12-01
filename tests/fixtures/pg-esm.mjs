// Só para os testes que carregam lib/db.ts direto no Node: o pg é CommonJS e não tem export nomeado em ESM.
import { createRequire } from "node:module";
const pg = createRequire(import.meta.url)("pg");
export const Pool = pg.Pool;
export const types = pg.types;
export default pg;
