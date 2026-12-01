/**
 * Chamadas à Core API da plataforma para disparar o cálculo trabalhista e a Rivet da Dasa
 * (lib/processamentos.ts). Porte de lib/enter-api.ts do app da Verzani, que usa estas rotas em produção desde
 * 02/10/2026:
 *   - POST /v1/document-groups/{dgid}/agents/pjecalc  {label: "calculo_pje_calc"} -> 204 (409 = já disparado). Exige internal_admin.
 *   - GET  /v1/document-groups/{dgid}/agents/pjecalc/state?subsidy_label=calculo_pje_calc -> {running}
 *   - POST /v1/executions {customer_id, template_id, document_group_id, inputs: []} -> 201 {id, status}
 *
 * Credencial: token fixo (ENTER_API_TOKEN, service account) ou refresh token do Cognito de uma pessoa da Enter
 * (ENTER_REFRESH_TOKEN + ENTER_COGNITO_DEVICE_KEY), trocado por um id token de 1 h quando precisa. Na Verzani o
 * refresh token cai com logout global ou depois de ~30 dias; aí os disparos param com "credencial expirada" na tela.
 * Valores só no Railway; nunca no código, no log ou na resposta.
 */
import { customerId, templateId } from "./config";

const API_URL = (process.env.ENTER_API_URL || "https://prod.service.app.talismanai.co").replace(/\/$/, "");
const COGNITO_CLIENT_ID = process.env.ENTER_COGNITO_CLIENT_ID || "5clnfjkkdjpurn0dcgvoiri90n";
const COGNITO_URL = "https://cognito-idp.us-east-1.amazonaws.com/";

export class ErroEnterApi extends Error {
  constructor(message: string, public status?: number) { super(message); }
}

/** Disparo pelo app só fica ligado com alguma credencial configurada. */
export function disparosHabilitados(): boolean {
  return Boolean(process.env.ENTER_API_TOKEN || process.env.ENTER_REFRESH_TOKEN);
}

const g = globalThis as unknown as {
  __raTokenCache?: { token: string; expiraEm: number } | null;
  __raCredSaude?: { ok: boolean; configurada: boolean; erro: string | null; verificadoEm: string; validoAte: number } | null;
};

function expDoJwt(token: string): number {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    return Number(payload.exp) * 1000;
  } catch {
    return Date.now() + 50 * 60 * 1000;
  }
}

function registrarFalhaCredencial(erro: string) {
  g.__raCredSaude = { ok: false, configurada: true, erro, verificadoEm: new Date().toISOString(), validoAte: Date.now() + 60_000 };
}

async function tokenAtual(): Promise<string> {
  if (process.env.ENTER_API_TOKEN) return process.env.ENTER_API_TOKEN;
  const c = g.__raTokenCache;
  if (c && c.expiraEm - Date.now() > 60_000) return c.token;
  const refresh = process.env.ENTER_REFRESH_TOKEN;
  if (!refresh) throw new ErroEnterApi("Credencial da plataforma não configurada (ENTER_REFRESH_TOKEN ou ENTER_API_TOKEN).");
  const r = await fetch(COGNITO_URL, {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    headers: { "content-type": "application/x-amz-json-1.1", "x-amz-target": "AWSCognitoIdentityProviderService.InitiateAuth" },
    body: JSON.stringify({
      AuthFlow: "REFRESH_TOKEN_AUTH",
      ClientId: COGNITO_CLIENT_ID,
      AuthParameters: {
        REFRESH_TOKEN: refresh,
        ...(process.env.ENTER_COGNITO_DEVICE_KEY ? { DEVICE_KEY: process.env.ENTER_COGNITO_DEVICE_KEY } : {}),
      },
    }),
  });
  const data: any = await r.json().catch(() => ({}));
  if (!r.ok || !data?.AuthenticationResult?.IdToken) {
    // Nunca registrar o corpo (tem o refresh token): só o tipo do erro do Cognito.
    const erro = `Credencial da plataforma expirada ou inválida (${data?.__type || r.status}). Gere um novo refresh token e atualize ENTER_REFRESH_TOKEN (e ENTER_COGNITO_DEVICE_KEY) no Railway.`;
    registrarFalhaCredencial(erro);
    throw new ErroEnterApi(erro, 401);
  }
  const token: string = data.AuthenticationResult.IdToken;
  g.__raTokenCache = { token, expiraEm: expDoJwt(token) };
  return token;
}

/** Saúde da credencial, para a tela avisar antes de alguém disparar. Memo de 5 min se ok, 1 min se falhou. */
export async function verificarCredencial(): Promise<{ ok: boolean; configurada: boolean; erro: string | null; verificadoEm: string }> {
  const s = g.__raCredSaude;
  if (s && s.validoAte > Date.now()) { const { validoAte: _v, ...r } = s; return r; }
  const agora = new Date().toISOString();
  if (!disparosHabilitados()) {
    g.__raCredSaude = { ok: false, configurada: false, erro: "Credencial da plataforma não configurada.", verificadoEm: agora, validoAte: Date.now() + 60_000 };
  } else {
    try {
      await tokenAtual();
      g.__raCredSaude = { ok: true, configurada: true, erro: null, verificadoEm: agora, validoAte: Date.now() + 5 * 60_000 };
    } catch (e) {
      g.__raCredSaude = { ok: false, configurada: true, erro: (e as Error).message, verificadoEm: agora, validoAte: Date.now() + 60_000 };
    }
  }
  const { validoAte: _v, ...r } = g.__raCredSaude!;
  return r;
}

async function chamar(metodo: "GET" | "POST", caminho: string, corpo?: unknown): Promise<{ status: number; json: any }> {
  const token = await tokenAtual();
  const r = await fetch(`${API_URL}/v1${caminho}`, {
    method: metodo,
    signal: AbortSignal.timeout(20_000),
    headers: {
      authorization: `Bearer ${token}`,
      "x-customer-id": String(customerId()),
      ...(corpo !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
    cache: "no-store",
  });
  if (r.status === 401) {
    g.__raTokenCache = null;
    registrarFalhaCredencial("A plataforma recusou a credencial (HTTP 401).");
  }
  const texto = await r.text();
  let json: any = null;
  try { json = texto ? JSON.parse(texto) : null; } catch { json = { raw: texto.slice(0, 300) }; }
  return { status: r.status, json };
}

function detalheErro(status: number, json: any): string {
  const d = json?.detail ?? json?.message ?? json?.raw ?? json;
  const s = typeof d === "string" ? d : JSON.stringify(d);
  return `HTTP ${status}${s ? ": " + s.slice(0, 240) : ""}`;
}

/** Dispara o agente PJe-Calc. "disparado" (2xx) ou "ja_rodando" (409). */
export async function dispararCalculo(documentGroupId: number): Promise<"disparado" | "ja_rodando"> {
  const { status, json } = await chamar("POST", `/document-groups/${documentGroupId}/agents/pjecalc`, { label: "calculo_pje_calc" });
  if (status === 204 || status === 200 || status === 202) return "disparado";
  if (status === 409) return "ja_rodando";
  if (status === 403) throw new ErroEnterApi(`Sem permissão para disparar o cálculo (precisa de internal_admin). ${detalheErro(status, json)}`, status);
  throw new ErroEnterApi(`Falha ao disparar o cálculo trabalhista. ${detalheErro(status, json)}`, status);
}

export async function calculoRodando(documentGroupId: number): Promise<boolean> {
  const { status, json } = await chamar("GET", `/document-groups/${documentGroupId}/agents/pjecalc/state?subsidy_label=calculo_pje_calc`);
  if (status !== 200) throw new ErroEnterApi(`Falha ao consultar o andamento do cálculo. ${detalheErro(status, json)}`, status);
  return Boolean(json?.running);
}

export async function dispararRivet(documentGroupId: number): Promise<number> {
  const t = templateId();
  if (!t) throw new ErroEnterApi("DASA_TEMPLATE_ID inválido.");
  const { status, json } = await chamar("POST", `/executions`, {
    customer_id: customerId(), template_id: t, document_group_id: documentGroupId, inputs: [],
  });
  if ((status === 201 || status === 200) && json?.id != null) return Number(json.id);
  throw new ErroEnterApi(`Falha ao disparar a Rivet (template ${t}). ${detalheErro(status, json)}`, status);
}
