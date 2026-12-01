// Semente do modo demo. PROVISÓRIO: ainda o caso de exemplo da Rede Américas (saída real da Rivet 1343); trocar pela saída da 1423 (README, Porte para a Dasa).
import exemplo from "../data/caso_exemplo.json";
import { aplicarSemente } from "./demo-seed-aplicar";
import type { Banco } from "./db";
import { customerId } from "./config";

export async function semearDemo(db: Banco): Promise<void> {
  await aplicarSemente(db, exemplo as any, customerId());
}
