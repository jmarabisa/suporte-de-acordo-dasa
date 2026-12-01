import { Pool, types } from "pg";
import { join } from "node:path";
import { isDemoMode } from "./config";

// numeric e bigint vêm como string do node-postgres; as somas em JS exigem número. date vira texto AAAA-MM-DD.
types.setTypeParser(1700, (v) => parseFloat(v));
types.setTypeParser(20, (v) => parseInt(v, 10));
types.setTypeParser(1082, (v) => v);

export interface ClienteBanco {
  query(texto: string, params?: any[]): Promise<{ rows: any[] }>;
  release(): void;
}
export interface Banco {
  query(texto: string, params?: any[]): Promise<{ rows: any[] }>;
  connect(): Promise<ClienteBanco>;
}

const g = globalThis as unknown as {
  __raPool?: Pool;
  __raMain?: Pool;
  __raDemo?: Banco;
  /** Injeção para testes. */
  __raAidOverride?: Banco;
};

/**
 * Pool com o mesmo ajuste do app da Verzani (lib/db.ts de lá): sem o ouvinte de "error", uma conexão ociosa que o
 * conector derruba vira exceção sem tratamento e derruba o processo inteiro.
 */
function criarPool(nome: string, url: string, max: number): Pool {
  const pool = new Pool({ connectionString: url, max, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 4_000, keepAlive: true,
    // Consulta pendurada não segura conexão nem o avanço dos processamentos para sempre.
    query_timeout: 60_000 });
  pool.on("error", (e) => console.warn(`[db] ${nome}: conexão ociosa caiu (o pool abre outra): ${e?.message ?? e}`));
  return pool;
}

/** Banco do app (schema ai_deployment). Em modo demo é um Postgres embutido (PGlite), sem credencial nenhuma. */
export function aidDb(): Banco {
  if (g.__raAidOverride) return g.__raAidOverride;
  if (isDemoMode()) return (g.__raDemo ??= criarBancoDemo());
  const url = process.env.ENTER_POSTGRES_AID_URL;
  if (!url) throw new Error("ENTER_POSTGRES_AID_URL não configurada (use DEMO_MODE=true para navegar sem banco).");
  return (g.__raPool ??= criarPool("aid", url, 5)) as unknown as Banco;
}

/** Plataforma (black_pearl), só leitura. */
export function mainDb(): Pool {
  if (isDemoMode()) throw new Error("Modo demo não lê a plataforma.");
  const url = process.env.ENTER_POSTGRES_MAIN_URL;
  if (!url) throw new Error("ENTER_POSTGRES_MAIN_URL não configurada.");
  return (g.__raMain ??= criarPool("main", url, 3));
}

export async function comTransacao<T>(fn: (c: ClienteBanco) => Promise<T>): Promise<T> {
  const c = await aidDb().connect();
  try {
    await c.query("begin");
    const r = await fn(c);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback").catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}

/** Postgres embutido do modo demo: migra e semeia com o caso de exemplo na primeira chamada. */
function criarBancoDemo(): Banco {
  let pronto: Promise<any> | null = null;
  let fila: Promise<void> = Promise.resolve();

  const iniciar = () =>
    (pronto ??= (async () => {
      const { PGlite } = await import("@electric-sql/pglite");
      const { aplicarMigracoes } = await import("./migracoes.mjs");
      const { semearDemo } = await import("./demo-seed");
      const pg = new PGlite({ parsers: { 1700: (v: string) => parseFloat(v), 20: (v: string) => parseInt(v, 10), 1082: (v: string) => v } });
      const adaptador = adaptarPglite(pg);
      const r = await aplicarMigracoes(adaptador, { diretorio: join(process.cwd(), "migrations"), criarSchema: true, erro: console.error });
      if (r.falhas.length) throw new Error("Migração do demo falhou: " + r.falhas[0].mensagem);
      await semearDemo(adaptador);
      return pg;
    })());

  // PGlite tem uma conexão só: serializa tudo (chamada avulsa ou transação inteira).
  const comLock = async <T>(fn: (pg: any) => Promise<T>): Promise<T> => {
    const pg = await iniciar();
    const anterior = fila;
    let soltar!: () => void;
    fila = new Promise<void>((r) => (soltar = r));
    await anterior;
    try { return await fn(pg); } finally { soltar(); }
  };

  return {
    query: (t, p) => comLock((pg) => pg.query(t, p)),
    async connect() {
      const pg = await iniciar();
      const anterior = fila;
      let soltar!: () => void;
      fila = new Promise<void>((r) => (soltar = r));
      await anterior;
      return { query: (t, p) => pg.query(t, p), release: () => soltar() };
    },
  };
}

/** Faz um PGlite parecer um Pool (query e connect), para as migrações e a semente. */
export function adaptarPglite(pg: any): Banco {
  const exec = async (t: string, p?: any[]) => {
    // pg.query não aceita várias instruções com parâmetros; sem parâmetros usa exec (migrations têm várias).
    if (!p || p.length === 0) {
      const r = await pg.exec(t);
      const ultimo = r[r.length - 1];
      return { rows: ultimo?.rows ?? [] };
    }
    return pg.query(t, p);
  };
  return { query: exec, connect: async () => ({ query: exec, release: () => undefined }) };
}
