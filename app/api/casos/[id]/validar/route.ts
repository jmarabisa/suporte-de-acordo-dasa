import { rota, negar } from "@/lib/api";
import { casoVisivel } from "@/lib/acesso";
import { validarEEnviar } from "@/lib/repo";
import { podeValidar } from "@/lib/grupos";

export const dynamic = "force-dynamic";
export const POST = rota(async (_req, u, ctx) => {
  if (!podeValidar(u.grupo)) return negar();
  await casoVisivel(u, ctx.params.id);
  await validarEEnviar(ctx.params.id, u);
  return { ok: true };
});
