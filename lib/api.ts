import { NextResponse } from "next/server";
import { ErroAcesso, getUsuarioAtual, type UsuarioAtual } from "./auth";
import { ErroNegocio } from "./repo";
import { ErroSync } from "./sync";

export const lerParamsDaUrl = (req: Request) => {
  const u = new URL(req.url);
  return { as: u.searchParams.get("as"), asGrupo: u.searchParams.get("as_grupo") };
};

/** Envolve a rota: identifica o usuário e traduz erros de acesso e de regra em JSON com mensagem em português. */
export function rota(fn: (req: Request, usuario: UsuarioAtual, ctx: any) => Promise<Response | object>) {
  return async (req: Request, ctx: any) => {
    try {
      const p = lerParamsDaUrl(req);
      const usuario = await getUsuarioAtual(p.as, p.asGrupo);
      const r = await fn(req, usuario, ctx);
      return r instanceof Response ? r : NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
    } catch (e: any) {
      if (e instanceof ErroAcesso) return NextResponse.json({ ok: false, erro: e.message }, { status: e.status });
      if (e instanceof ErroNegocio || e instanceof ErroSync) return NextResponse.json({ ok: false, erro: e.message }, { status: 400 });
      console.error("[erro]", e);
      return NextResponse.json({ ok: false, erro: "Erro interno. Tente de novo." }, { status: 500 });
    }
  };
}

export const negar = (msg = "Seu grupo não pode fazer esta ação.") => NextResponse.json({ ok: false, erro: msg }, { status: 403 });

export async function corpo(req: Request): Promise<any> {
  try { return await req.json(); } catch { return {}; }
}
