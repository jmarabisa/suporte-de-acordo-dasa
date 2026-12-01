import { headers } from "next/headers";
import { aidDb } from "./db";
import { dominiosPipek, dominiosDasa, isDemoMode } from "./config";
import { emailDaRequisicao, candidatosHeaderEmail } from "./identidade";
import { grupoPorEmail } from "./grupos";
import type { Grupo } from "./types";

export interface UsuarioAtual {
  id: string;
  email: string;
  nome: string;
  /** Grupo desta requisição (a Enter pode pré-visualizar outro com ?as_grupo=). */
  grupo: Grupo;
  /** Grupo do login. É o que decide a autoria da auditoria e o acesso de admin. */
  grupoReal: Grupo;
}

export class ErroAcesso extends Error {
  status: number;
  constructor(msg: string, status = 403) { super(msg); this.status = status; }
}

const nomeDoEmail = (e: string) =>
  e.split("@")[0].split(/[._-]+/).filter(Boolean).map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(" ");

/** Domínios de demonstração: só valem em modo demo. */
const DOMINIOS_DEMO = { pipek: ["pipek.demo"], dasa: ["dasa.demo"] };

function listas() {
  return isDemoMode()
    ? { pipek: [...dominiosPipek(), ...DOMINIOS_DEMO.pipek], dasa: [...dominiosDasa(), ...DOMINIOS_DEMO.dasa] }
    : { pipek: dominiosPipek(), dasa: dominiosDasa() };
}

export async function getUsuarioAtual(fallbackDaUrl?: string | null, overrideGrupo?: string | null): Promise<UsuarioAtual> {
  const h = headers();
  let email = emailDaRequisicao((n) => h.get(n), fallbackDaUrl);
  if (!email && isDemoMode()) email = "enter@getenter.ai";
  if (!email) {
    // Como na Verzani: registra só os NOMES dos headers recebidos (nunca valores), para achar o header do ingress.
    const nomes: string[] = [];
    h.forEach((_v, k) => nomes.push(k));
    console.warn(`[auth] nenhum header de e-mail; headers recebidos: ${nomes.sort().join(", ")}`);
    throw new ErroAcesso(`Não foi possível identificar o usuário (headers esperados: ${candidatosHeaderEmail().join(", ")}).`, 401);
  }
  const grupo = grupoPorEmail(email, listas());
  if (!grupo) throw new ErroAcesso(`O e-mail ${email} não pertence a nenhum grupo reconhecido. Acesso negado.`);

  const db = aidDb();
  const { rows: existente } = await db.query(`select id, email, nome from ai_deployment.dasa_acordo_usuarios where email = $1`, [email]);
  let id: string, nome: string;
  if (existente[0]) { id = existente[0].id; nome = existente[0].nome || nomeDoEmail(email); }
  else {
    // Primeiro acesso dispara /api/me e /api/casos juntos: o segundo insert cai no unique(email) sem o on conflict.
    const { rows } = await db.query(
      `insert into ai_deployment.dasa_acordo_usuarios (email, nome, grupo) values ($1, $2, $3)
       on conflict (email) do update set email = excluded.email returning id, nome`,
      [email, nomeDoEmail(email), grupo]
    );
    id = rows[0].id; nome = rows[0].nome;
  }
  const usuario: UsuarioAtual = { id, email, nome, grupo, grupoReal: grupo };
  if (overrideGrupo && grupo === "enter" && ["pipek", "enter", "dasa"].includes(overrideGrupo)) {
    return { ...usuario, grupo: overrideGrupo as Grupo };
  }
  return usuario;
}
