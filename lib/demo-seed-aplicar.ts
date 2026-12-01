import type { Banco } from "./db";
import { importarCaso } from "./importar";

/** Importa o caso de exemplo. Fica separado para os testes usarem o mesmo caminho do demo. */
export async function aplicarSemente(db: Banco, exemplo: { caso: Record<string, any>; rivet: any }, customer = 176): Promise<string> {
  const c = await db.connect();
  try {
    await c.query("begin");
    const { cnj, ...contexto } = exemplo.caso;
    const r = await importarCaso(c, {
      cnj, documentGroupId: null, customerId: customer, executionId: null, saida: exemplo.rivet,
      contexto, autor: null,
    });
    await c.query("commit");
    return r.casoId;
  } catch (e) {
    await c.query("rollback").catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}
