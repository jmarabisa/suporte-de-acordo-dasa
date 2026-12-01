import { rota, negar, corpo } from "@/lib/api";
import { casoVisivel } from "@/lib/acesso";
import { aprovarAlcada, buscarAlcada, desfazerAlcada, desfazerRecusa, ErroNegocio, liberarAlcada, recusarAlcada } from "@/lib/repo";
import { audienciaENovaDoCaso } from "@/lib/audiencia-repo";
import { podeAprovarAlcada, podeLiberarAlcada } from "@/lib/grupos";

export const dynamic = "force-dynamic";

/** Corpo: { acao: liberar | aprovar | desfazer | recusar | desfazer_recusa, valor?, observacao?, motivo?, nova_audiencia? } */
export const POST = rota(async (req, u, ctx) => {
  const caso = await casoVisivel(u, ctx.params.id);
  const b = await corpo(req);
  const id = ctx.params.id;
  switch (b.acao) {
    case "liberar": {
      if (!podeLiberarAlcada(u.grupo)) return negar();
      // A alçada fica sendo para a audiência que vale agora. "Liberar nova alçada" só passa se o servidor também vê a
      // nova audiência (o pedido da tela não basta).
      const { audiencia, novaAudiencia } = await audienciaENovaDoCaso(caso, await buscarAlcada(id));
      if (b.nova_audiencia && !novaAudiencia) throw new ErroNegocio("Não há nova audiência pedindo alçada neste caso.");
      const futura = audiencia.valendo.dataAudiencia && Date.parse(`${audiencia.valendo.dataAudiencia.slice(0, 19)}-03:00`) > Date.now();
      const r = await liberarAlcada(id, u, Number(b.valor), b.observacao ?? null, {
        audiencia: futura ? { em: audiencia.valendo.dataAudiencia!, tipo: audiencia.valendo.tipoAudiencia } : null,
        novaAudiencia: Boolean(b.nova_audiencia),
      });
      return { ok: true, ...r };
    }
    case "aprovar":
      if (!podeAprovarAlcada(u.grupo)) return negar("Só a Enter aprova alçada acima do parâmetro.");
      await aprovarAlcada(id, u, String(b.motivo ?? ""));
      return { ok: true };
    case "desfazer":
      if (!podeLiberarAlcada(u.grupo)) return negar();
      await desfazerAlcada(id, u, String(b.motivo ?? ""));
      return { ok: true };
    case "recusar":
      if (!podeLiberarAlcada(u.grupo)) return negar();
      await recusarAlcada(id, u, String(b.motivo ?? ""));
      return { ok: true };
    case "desfazer_recusa":
      if (!podeLiberarAlcada(u.grupo)) return negar();
      await desfazerRecusa(id, u);
      return { ok: true };
    default:
      return negar("Ação desconhecida.");
  }
});
