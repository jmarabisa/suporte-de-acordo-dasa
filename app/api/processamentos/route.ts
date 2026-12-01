import { rota, negar, corpo } from "@/lib/api";
import { podeProcessar } from "@/lib/grupos";
import { adicionarCasos, avancarEmSegundoPlano, listarProcessamentos } from "@/lib/processamentos";
import { extrairCnjs, MAX_POR_LOTE } from "@/lib/processamento-regras";

export const dynamic = "force-dynamic";

/** Lista os processamentos e dispara o avanço dos que estão em andamento em segundo plano (responde na hora:
 * o ingresso corta em ~5 s). É a tela aberta que faz o fluxo andar, como na Verzani. */
export const GET = rota(async (_req, u) => {
  if (!podeProcessar(u.grupo)) return negar();
  avancarEmSegundoPlano();
  return { ok: true, itens: await listarProcessamentos() };
});

/** Adicionar casos: { cnjs: "texto colado" | string[] }. */
export const POST = rota(async (req, u) => {
  if (!podeProcessar(u.grupo)) return negar("Só a Enter adiciona casos.");
  const b = await corpo(req);
  const { validos, invalidos } = extrairCnjs(Array.isArray(b.cnjs) ? b.cnjs.join("\n") : String(b.cnjs ?? ""));
  if (validos.length === 0) return { ok: false, erro: "Nenhum número de processo válido." };
  if (validos.length > MAX_POR_LOTE) return { ok: false, erro: `No máximo ${MAX_POR_LOTE} processos por vez (vieram ${validos.length}).` };
  return { ok: true, resultados: await adicionarCasos(validos, u), invalidos };
});
