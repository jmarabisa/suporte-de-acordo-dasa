import { rota, negar, corpo } from "@/lib/api";
import { sincronizar } from "@/lib/sync";
import { podeSincronizar } from "@/lib/grupos";
import { isDemoMode } from "@/lib/config";

export const dynamic = "force-dynamic";

/**
 * O ingresso do Control Room corta respostas acima de ~5 s (503), e a sincronização leva mais que isso.
 * Por isso o POST só dispara e responde na hora; o GET devolve o andamento e o resultado da última rodada.
 * Estado em memória do processo (uma réplica). A trava de banco em sync.ts impede duas rodadas simultâneas.
 */
type Rodada = { status: "rodando" | "concluida" | "erro"; inicio: string; fim?: string; autor: string; resultado?: unknown; erro?: string };
const g = globalThis as unknown as { __raSync?: Rodada };

export const GET = rota(async (_req, u) => {
  if (!podeSincronizar(u.grupo)) return negar();
  return { ok: true, rodada: g.__raSync ?? null };
});

/** Corpo opcional: { cnjs: [...] }. Sem corpo, traz todas as execuções 'done' do template da Dasa. */
export const POST = rota(async (req, u) => {
  if (!podeSincronizar(u.grupo)) return negar();
  if (isDemoMode()) return { ok: false, erro: "Modo demo não lê a plataforma." };
  const b = await corpo(req);
  if (Array.isArray(b.cnjs) && b.cnjs.length > 500) return { ok: false, erro: "Até 500 CNJs por vez." };
  if (g.__raSync?.status === "rodando") return { ok: true, rodada: g.__raSync };
  const rodada: Rodada = { status: "rodando", inicio: new Date().toISOString(), autor: u.email };
  g.__raSync = rodada;
  sincronizar(u, Array.isArray(b.cnjs) ? b.cnjs.map(String) : undefined)
    .then((r) => { rodada.status = "concluida"; rodada.resultado = r; })
    .catch((e: any) => { console.error("[erro] sync", e); rodada.status = "erro"; rodada.erro = e?.message ?? String(e); })
    .finally(() => { rodada.fim = new Date().toISOString(); });
  return { ok: true, rodada };
});
