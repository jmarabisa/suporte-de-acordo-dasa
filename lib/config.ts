/** Configuração por variável de ambiente. Nada de valor fixo de cliente além do customer padrão (176). */
export const isDemoMode = (): boolean => process.env.DEMO_MODE === "true";

export const customerId = (): number => Number(process.env.DASA_CUSTOMER_ID || 176);

/** Template da Rivet da Dasa na plataforma: 1423 ("Suporte de Acordo - Dasa"). DASA_TEMPLATE_ID sobrescreve. */
export const templateId = (): number | null => {
  const n = Number(process.env.DASA_TEMPLATE_ID || 1423);
  return isFinite(n) && n > 0 ? n : null;
};

/**
 * Realm da Dasa em `monitoring.updates`, de onde vem a audiência (conferido em 16/11/2026: 59 dos 62 casos do
 * app têm eventos de audiência nele). Outros realms trazem alguns dos mesmos CNJs, inclusive o da Verzani: não usar.
 */
export const realmMonitoring = (): string => process.env.DASA_REALM_MONITORING || "019e8dbc-7155-7372-aaf6-d05cbf42f338";

export { NOME_APP } from "./config-cliente";

const lista = (v: string | undefined): string[] =>
  (v ?? "").split(",").map((s) => s.trim().toLowerCase().replace(/^@/, "")).filter(Boolean);

export const dominiosPipek = (): string[] => lista(process.env.DASA_DOMINIOS_PIPEK);
export const dominiosDasa = (): string[] => lista(process.env.DASA_DOMINIOS_DASA);
