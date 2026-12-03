// Regras de grupo e permissão. Módulo puro (sem banco).
import type { Grupo } from "./types.ts";

export interface ListasDominio { pipek: string[]; dasa: string[] }

/** Domínios da Enter, fixos: o nome comercial e o da Talisman (e-mails antigos do time, como o do Luccas). */
const DOMINIOS_ENTER = ["getenter.ai", "talismanai.co"];

/** Negar por padrão: só domínio reconhecido vira grupo. Domínio da Enter é fixo. */
export function grupoPorEmail(email: string, listas: ListasDominio): Grupo | null {
  const dominio = (email.split("@")[1] || "").toLowerCase();
  if (!dominio) return null;
  if (DOMINIOS_ENTER.includes(dominio)) return "enter";
  if (listas.pipek.includes(dominio)) return "pipek";
  if (listas.dasa.includes(dominio)) return "dasa";
  return null;
}

export const podeValidar = (g: Grupo) => g === "pipek" || g === "enter";
export const podeCorrigir = (g: Grupo) => g === "pipek" || g === "enter";
export const podeLiberarAlcada = (g: Grupo) => g === "dasa" || g === "enter";
export const podeAprovarAlcada = (g: Grupo) => g === "enter";
export const podeEditarNegociacao = (g: Grupo) => g === "enter";
export const podeVerAuditoria = (g: Grupo) => g === "enter";
export const podeConfigurarPolitica = (g: Grupo) => g === "enter";
/** Corrigir a data da audiência quando o monitoramento erra (como na Verzani, só a Enter). */
export const podeCorrigirAudiencia = (g: Grupo) => g === "enter";
export const podeSincronizar = (g: Grupo) => g === "enter";
/** Disparar cálculo e Rivet pelo app (como na Verzani: só a Enter adiciona e refaz casos). */
export const podeProcessar = (g: Grupo) => g === "enter";

/** Casos que o grupo enxerga na fila: a Dasa só vê o que já foi liberado para ela. */
export const veEstagioValidacao = (g: Grupo) => g !== "dasa";
