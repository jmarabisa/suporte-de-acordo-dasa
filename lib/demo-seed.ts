// Semente do modo demo: execução real 1802297 da Rivet 1423 (Dasa), com nome do reclamante e do advogado trocados.
// Para trocar o caso: scripts/gerar-caso-exemplo.mjs.
import exemplo from "../data/caso_exemplo.json";
import { aplicarSemente } from "./demo-seed-aplicar";
import type { Banco } from "./db";
import { customerId } from "./config";

export async function semearDemo(db: Banco): Promise<void> {
  await aplicarSemente(db, exemplo as any, customerId());
}
