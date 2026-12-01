import { rota, negar } from "@/lib/api";
import { listarEventos } from "@/lib/repo";
import { podeVerAuditoria } from "@/lib/grupos";
import { ROTULO_ACAO } from "@/lib/eventos";

export const dynamic = "force-dynamic";
export const GET = rota(async (req, u) => {
  if (!podeVerAuditoria(u.grupo)) return negar("Só a Enter consulta a auditoria.");
  const caso = new URL(req.url).searchParams.get("caso") || undefined;
  const eventos = await listarEventos(caso);
  return { eventos: eventos.map((e: any) => ({ ...e, rotulo: (ROTULO_ACAO as any)[e.acao] ?? e.acao })) };
});
