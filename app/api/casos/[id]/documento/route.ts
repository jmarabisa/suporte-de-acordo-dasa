import { NextResponse } from "next/server";
import { rota } from "@/lib/api";
import { casoVisivel, detalheCaso } from "@/lib/acesso";
import { audienciaENovaDoCaso } from "@/lib/audiencia-repo";
import { infoDoContexto } from "@/lib/info-gerais";
import { temPedidoInsalubridade } from "@/lib/laudos";
import { momentoBR } from "@/lib/formato";
import { dataHoraAudiencia } from "@/lib/audiencia";
import { gerarPdfProposta } from "@/lib/pdf";

export const dynamic = "force-dynamic";

/** Proposta de acordo em PDF (porte da rota /documento da Verzani): os mesmos números da tela, com a alçada se houver. */
export const GET = rota(async (_req, u, ctx) => {
  await casoVisivel(u, ctx.params.id);
  const d = (await detalheCaso(ctx.params.id))!;
  const { audiencia } = await audienciaENovaDoCaso(d.caso, d.alcada);
  const info = infoDoContexto(d.caso.contexto);
  const v = audiencia.valendo;
  const pdf = await gerarPdfProposta({
    cnj: d.caso.cnj,
    info,
    audiencia: v.dataAudiencia ? { em: v.dataAudiencia, tipo: v.tipoAudiencia } : null,
    linhas: d.linhas.map((l: any) => ({
      texto: String(l.pedido.categoria ?? ""), valorPedido: l.pedido.valor_pedido, valorCalculado: l.efetivo.valorCalculado,
      pc: l.efetivo.pc, gd: l.efetivo.gd, gdFaixaPiso: l.efetivo.gdFaixaPiso, gdFaixaTeto: l.efetivo.gdFaixaTeto,
      riscoPiso: l.efetivo.riscoPiso, riscoTeto: l.efetivo.riscoTeto, naoPrecificada: l.efetivo.naoPrecificada, corrigida: l.efetivo.corrigida,
    })),
    totais: { valorPedido: d.valorPedido, valorCalculado: d.totais.valorCalculado, riscoPiso: d.totais.riscoPiso, riscoTeto: d.totais.riscoTeto },
    encargos: d.encargos,
    laudos: temPedidoInsalubridade(d.linhas.map((l: any) => String(l.pedido.categoria ?? ""))) ? info?.laudos ?? null : null,
    alcada: d.alcada ? {
      valor: d.alcada.valor_liberado, liberadoPor: d.alcada.liberado_por_nome ?? "—", liberadoEm: momentoBR(d.alcada.liberado_em).slice(0, 10),
      observacao: d.alcada.observacao, aguardandoAprovacao: d.alcada.status === "aguardando_aprovacao",
      audiencia: d.alcada.audiencia_em ? dataHoraAudiencia(d.alcada.audiencia_em) + (d.alcada.audiencia_tipo ? ` (${d.alcada.audiencia_tipo})` : "") : null,
    } : null,
  });
  return new NextResponse(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="Proposta ${d.caso.cnj}.pdf"`, "Cache-Control": "no-store" },
  });
});
