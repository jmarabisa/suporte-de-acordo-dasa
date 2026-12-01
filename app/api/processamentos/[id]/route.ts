import { rota, negar, corpo } from "@/lib/api";
import { podeProcessar } from "@/lib/grupos";
import { agirNoErro } from "@/lib/processamentos";
import type { AcaoErro } from "@/lib/processamento-regras";

export const dynamic = "force-dynamic";

const ACOES: AcaoErro[] = ["tentar_de_novo", "refazer_calculo", "pular_calculo"];

/** Ação num processamento com erro: { acao: "tentar_de_novo" | "refazer_calculo" | "pular_calculo" }. Só a Enter. */
export const POST = rota(async (req, u, ctx) => {
  if (!podeProcessar(u.grupo)) return negar();
  const b = await corpo(req);
  if (!ACOES.includes(b.acao)) return { ok: false, erro: "Ação inválida." };
  await agirNoErro(String(ctx.params.id), b.acao);
  return { ok: true };
});
