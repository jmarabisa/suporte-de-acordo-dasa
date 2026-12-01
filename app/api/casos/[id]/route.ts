import { rota } from "@/lib/api";
import { casoVisivel, detalheCaso } from "@/lib/acesso";
import { podeCorrigir, podeLiberarAlcada, podeValidar } from "@/lib/grupos";
import { audienciaENovaDoCaso } from "@/lib/audiencia-repo";

export const dynamic = "force-dynamic";
export const GET = rota(async (_req, u, ctx) => {
  await casoVisivel(u, ctx.params.id);
  const d = (await detalheCaso(ctx.params.id))!;
  // Audiência que vale (monitoramento com a correção da Enter), nova audiência pedindo nova alçada e remarcação da
  // audiência da alçada (só informa).
  const { audiencia, novaAudiencia, remarcacao } = await audienciaENovaDoCaso(d.caso, d.alcada);
  return {
    ...d, audiencia, novaAudiencia, remarcacao, grupo: u.grupo,
    podeCorrigir: podeCorrigir(u.grupo) && d.caso.estagio === "validacao", podeValidar: podeValidar(u.grupo), podeLiberarAlcada: podeLiberarAlcada(u.grupo),
  };
});
