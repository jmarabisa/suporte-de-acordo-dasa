import { rota, negar, corpo } from "@/lib/api";
import { casoVisivel } from "@/lib/acesso";
import { devolverParaValidacao } from "@/lib/repo";

export const dynamic = "force-dynamic";
// Dasa devolve para correção; a Enter revoga. Pipek não mexe depois do envio.
export const POST = rota(async (req, u, ctx) => {
  if (u.grupo === "pipek") return negar();
  await casoVisivel(u, ctx.params.id);
  const b = await corpo(req);
  await devolverParaValidacao(ctx.params.id, u, String(b.motivo ?? ""));
  return { ok: true };
});
