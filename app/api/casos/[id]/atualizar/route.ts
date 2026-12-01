import { rota, negar, corpo } from "@/lib/api";
import { podeProcessar } from "@/lib/grupos";
import { casoVisivel } from "@/lib/acesso";
import { atualizarCaso, avancarEmSegundoPlano, ultimoDoCnj } from "@/lib/processamentos";

export const dynamic = "force-dynamic";

/** Último processamento do caso (e avança os em andamento em segundo plano). Só a Enter. */
export const GET = rota(async (req, u, ctx) => {
  if (!podeProcessar(u.grupo)) return negar();
  const caso = await casoVisivel(u, String(ctx.params.id));
  avancarEmSegundoPlano();
  return { ok: true, processamento: await ultimoDoCnj(caso.cnj) };
});

/** { modo: "completo" | "so_rivet" }: refaz cálculo e Rivet, ou só a Rivet. Caso em validação, só a Enter. */
export const POST = rota(async (req, u, ctx) => {
  if (!podeProcessar(u.grupo)) return negar();
  const b = await corpo(req);
  if (b.modo !== "completo" && b.modo !== "so_rivet") return { ok: false, erro: "Modo inválido." };
  await casoVisivel(u, String(ctx.params.id));
  return { ok: true, ...(await atualizarCaso(String(ctx.params.id), b.modo, u)) };
});
