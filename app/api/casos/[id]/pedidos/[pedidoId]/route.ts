import { rota, negar, corpo } from "@/lib/api";
import { casoVisivel } from "@/lib/acesso";
import { corrigirPedido, desfazerCorrecao } from "@/lib/repo";
import { podeCorrigir } from "@/lib/grupos";

export const dynamic = "force-dynamic";
const num = (v: any) => (v === null || v === undefined || v === "" ? null : Number(v));

/** Corpo: { valorCalculado?: reais, pc?: fração 0 a 1, gd?: fração 0 a 1, motivo }. */
export const PUT = rota(async (req, u, ctx) => {
  if (!podeCorrigir(u.grupo)) return negar();
  await casoVisivel(u, ctx.params.id);
  const b = await corpo(req);
  await corrigirPedido(ctx.params.id, ctx.params.pedidoId, { valorCalculado: num(b.valorCalculado), pc: num(b.pc), gd: num(b.gd), motivo: String(b.motivo ?? "") }, u);
  return { ok: true };
});

export const DELETE = rota(async (_req, u, ctx) => {
  if (!podeCorrigir(u.grupo)) return negar();
  await casoVisivel(u, ctx.params.id);
  await desfazerCorrecao(ctx.params.id, ctx.params.pedidoId, u);
  return { ok: true };
});
