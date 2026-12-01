import { rota, negar, corpo } from "@/lib/api";
import { casoVisivel } from "@/lib/acesso";
import { buscarNegociacao, salvarNegociacao } from "@/lib/repo";
import { podeEditarNegociacao } from "@/lib/grupos";

export const dynamic = "force-dynamic";
export const GET = rota(async (_req, u, ctx) => {
  await casoVisivel(u, ctx.params.id);
  return { negociacao: await buscarNegociacao(ctx.params.id) };
});
export const PUT = rota(async (req, u, ctx) => {
  if (!podeEditarNegociacao(u.grupo)) return negar("Só a Enter registra a negociação.");
  await casoVisivel(u, ctx.params.id);
  await salvarNegociacao(ctx.params.id, u, await corpo(req));
  return { ok: true };
});
