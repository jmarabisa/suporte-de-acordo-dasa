import { rota } from "@/lib/api";
import { listarAlcadas, listarFila, buscarNegociacao } from "@/lib/repo";
import { emCentavos, deCentavos } from "@/lib/formato";

export const dynamic = "force-dynamic";
export const GET = rota(async (_req, u) => {
  let linhas = await listarAlcadas();
  const casosVisiveis = new Set((await listarFila(u.grupo === "dasa" ? "dasa" : undefined)).map((c) => c.id));
  linhas = linhas.filter((l) => casosVisiveis.has(l.caso_id));
  const comNeg = await Promise.all(linhas.map(async (l) => ({ ...l, negociacao: await buscarNegociacao(l.caso_id) })));
  const soma = (f: (l: (typeof linhas)[number]) => number) => deCentavos(linhas.reduce((s, l) => s + emCentavos(f(l)), 0));
  return {
    linhas: comNeg,
    resumo: { casos: linhas.length, alcadaSomada: soma((l) => l.valor_liberado), riscoPisoSomado: soma((l) => l.riscoPisoAtual), riscoTetoSomado: soma((l) => l.riscoTetoAtual) },
  };
});
