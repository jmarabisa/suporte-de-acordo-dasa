import { rota, negar, corpo } from "@/lib/api";
import { lerParametros, salvarParametro } from "@/lib/repo";
import { PARAMETROS_ALCADA, politicaConfigurada } from "@/lib/alcada-politica";
import { podeConfigurarPolitica } from "@/lib/grupos";

export const dynamic = "force-dynamic";
export const GET = rota(async () => {
  const valores = await lerParametros();
  return { definicoes: PARAMETROS_ALCADA, valores, configurada: politicaConfigurada(valores) };
});
/** Corpo: { chave, valor: número ou null para limpar }. */
export const PUT = rota(async (req, u) => {
  if (!podeConfigurarPolitica(u.grupo)) return negar("Só a Enter configura a política de alçada.");
  const b = await corpo(req);
  await salvarParametro(String(b.chave), b.valor === null || b.valor === "" || b.valor === undefined ? null : Number(b.valor), u);
  return { ok: true };
});
