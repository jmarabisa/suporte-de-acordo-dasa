import { rota, negar } from "@/lib/api";
import { podeProcessar } from "@/lib/grupos";
import { isDemoMode } from "@/lib/config";
import { verificarCredencial } from "@/lib/enter-api";

export const dynamic = "force-dynamic";

/** Saúde da credencial que dispara o cálculo e a Rivet. Só a Enter vê. Nunca devolve o valor da credencial. */
export const GET = rota(async (_req, u) => {
  if (!podeProcessar(u.grupo)) return negar();
  if (isDemoMode()) return { ok: true, configurada: true, erro: null, demo: true, verificadoEm: new Date().toISOString() };
  // O Cognito pode demorar mais que os ~5 s do ingresso: sem resposta em 4 s, a tela não avisa nada e a
  // verificação segue em segundo plano (memo em lib/enter-api.ts), pronta na próxima abertura.
  const r = await Promise.race([verificarCredencial(), new Promise<null>((ok) => setTimeout(() => ok(null), 4000))]);
  return r ?? { ok: true, configurada: true, erro: null, pendente: true };
});
