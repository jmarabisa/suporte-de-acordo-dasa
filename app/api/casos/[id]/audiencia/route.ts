import { rota, negar, corpo } from "@/lib/api";
import { casoVisivel } from "@/lib/acesso";
import { podeCorrigirAudiencia } from "@/lib/grupos";
import { validarCorrecao } from "@/lib/audiencia";
import { corrigirAudiencia, removerCorrecaoDeAudiencia } from "@/lib/audiencia-repo";
import { ErroNegocio } from "@/lib/repo";

export const dynamic = "force-dynamic";

/** Corrige a audiência do caso quando o monitoramento erra (só a Enter). Corpo: { data: AAAA-MM-DD, hora: HH:mm, tipo, motivo }. */
export const POST = rota(async (req, u, ctx) => {
  if (!podeCorrigirAudiencia(u.grupo)) return negar("Só a Enter corrige a audiência.");
  await casoVisivel(u, ctx.params.id);
  const v = validarCorrecao(await corpo(req));
  if (!v.ok) throw new ErroNegocio(v.erro);
  await corrigirAudiencia(ctx.params.id, { audienciaEm: v.audienciaEm, tipo: v.tipo, motivo: v.motivo }, u);
  return { ok: true };
});

/** Tira a correção: volta a valer o monitoramento. */
export const DELETE = rota(async (_req, u, ctx) => {
  if (!podeCorrigirAudiencia(u.grupo)) return negar("Só a Enter corrige a audiência.");
  await casoVisivel(u, ctx.params.id);
  await removerCorrecaoDeAudiencia(ctx.params.id, u);
  return { ok: true };
});
