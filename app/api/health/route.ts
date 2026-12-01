import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";

/**
 * Healthcheck do Railway (healthcheckPath) e conferência de qual versão está no ar. O Railway preenche
 * RAILWAY_GIT_COMMIT_SHA quando o deploy vem do GitHub; num upload da pasta local (`railway up`) ela não existe, e a
 * resposta diz isso. Não lê banco nem rede: precisa responder rápido para o healthcheck.
 */
export const GET = () => {
  const commit = process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7) || null;
  return NextResponse.json({ ok: true, commit, origem: commit ? "github" : "upload local, sem commit" });
};
