"use client";

import Link from "next/link";
import { ESPERAS_MS, MENSAGEM_INDISPONIVEL, deveRepetir } from "@/lib/repeticao";
import { useEffect, useState, type ReactNode } from "react";
import { iconeDaAba } from "@/lib/icone-da-aba";
import { ROTULO_GRUPO, type Grupo } from "@/lib/types";

export interface Eu {
  email: string; nome: string; grupo: Grupo; grupoReal: Grupo; demo: boolean;
  permissoes: { validar: boolean; corrigir: boolean; liberarAlcada: boolean; aprovarAlcada: boolean; editarNegociacao: boolean; auditoria: boolean; politica: boolean; sincronizar: boolean; processar: boolean; corrigirAudiencia: boolean };
}

/** Querystring que acompanha todo link e toda chamada (simulação de login e de grupo no demo). */
export function qsAtual(): string {
  if (typeof window === "undefined") return "";
  const p = new URLSearchParams(window.location.search);
  const out = new URLSearchParams();
  for (const k of ["as", "as_grupo"]) if (p.get(k)) out.set(k, p.get(k)!);
  const s = out.toString();
  return s ? `?${s}` : "";
}

export async function chamar(caminho: string, opcoes?: { metodo?: string; corpo?: unknown }): Promise<{ ok: boolean; dados: any; erro?: string }> {
  const qs = qsAtual();
  const url = caminho + (qs ? (caminho.includes("?") ? "&" + qs.slice(1) : qs) : "");
  const metodo = opcoes?.metodo ?? "GET";
  // Leitura que falha por queda passageira do banco é repetida sozinha (lib/repeticao.ts); escrita nunca.
  for (let tentativa = 0; ; tentativa++) {
    let status: number | null = null;
    try {
      const r = await fetch(url, {
        method: metodo,
        headers: opcoes?.corpo ? { "Content-Type": "application/json" } : undefined,
        body: opcoes?.corpo ? JSON.stringify(opcoes.corpo) : undefined,
        cache: "no-store",
      });
      status = r.status;
      const dados = await r.json().catch(() => ({}));
      if (r.ok && dados?.ok !== false) return { ok: true, dados };
      if (!(deveRepetir(metodo, status) && tentativa < ESPERAS_MS.length)) {
        return { ok: false, dados, erro: dados?.erro ?? (status >= 500 ? MENSAGEM_INDISPONIVEL : `Erro ${status}`) };
      }
    } catch {
      if (!(deveRepetir(metodo, null) && tentativa < ESPERAS_MS.length)) return { ok: false, dados: {}, erro: "Sem conexão com o servidor." };
    }
    await new Promise((ok) => setTimeout(ok, ESPERAS_MS[tentativa]));
  }
}

export function useEu(): { eu: Eu | null; erro: string | null } {
  const [eu, setEu] = useState<Eu | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => { chamar("/api/me").then((r) => (r.ok ? setEu(r.dados) : setErro(r.erro ?? "Erro"))); }, []);
  return { eu, erro };
}

const ABAS = [
  { chave: "casos", rotulo: "Casos", href: "/casos" },
  { chave: "alcadas", rotulo: "Alçadas", href: "/alcadas" },
  { chave: "premissas", rotulo: "Premissas", href: "/premissas" },
  { chave: "processamentos", rotulo: "Processamentos", href: "/processamentos" },
  { chave: "auditoria", rotulo: "Auditoria", href: "/auditoria" },
];

export function Shell({ ativa, children, cheia }: { ativa: string; children: (eu: Eu) => ReactNode; cheia?: boolean }) {
  const { eu, erro } = useEu();
  const [qs, setQs] = useState("");
  useEffect(() => setQs(qsAtual()), []);
  // Ícone da aba: o HTML traz o do cliente; quem é da Enter troca para o preto (como no app da Verzani).
  useEffect(() => {
    if (!eu) return;
    const link = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
    const href = iconeDaAba(eu.grupoReal);
    if (link && link.getAttribute("href") !== href) link.setAttribute("href", href);
  }, [eu]);
  if (erro) return <div className="pagina"><div className="aviso erro">{erro}</div></div>;
  if (!eu) return <div className="pagina vazio">Carregando</div>;
  const admin = eu.grupoReal === "enter";
  return (
    <>
      <header className={"topo" + (admin ? " admin" : "")}>
        <img src="/assets/cover-logo.svg" alt="Enter" width={74} height={14} style={{ filter: admin ? "invert(1)" : undefined }} />
        <span className="topo-divisor" />
        {/* No cabeçalho escuro da Enter o roxo some no preto: o logo vai em branco. */}
        <img src="/assets/dasa-logo.png" alt="Dasa" height={22} style={{ width: "auto", filter: admin ? "brightness(0) invert(1)" : undefined }} />
        <span className="topo-divisor" />
        <span className="eyebrow" style={{ whiteSpace: "nowrap", color: admin ? "#ddd" : undefined }}>Suporte de acordo</span>
        {/* Etiqueta do grupo só quando a Enter simula outra visão (?as_grupo=), para não esquecer que está nela. */}
        {eu.grupo !== eu.grupoReal && <span className="etiqueta">Visão {ROTULO_GRUPO[eu.grupo]}</span>}
        <nav>
          {ABAS.filter((a) => (a.chave !== "auditoria" || eu.permissoes.auditoria) && (a.chave !== "processamentos" || eu.permissoes.processar)).map((a) => (
            <Link key={a.chave} href={a.href + qs} className={a.chave === ativa ? "ativo" : ""}>{a.rotulo}</Link>
          ))}
        </nav>
        <span style={{ marginLeft: "auto", fontSize: 13, opacity: 0.8, whiteSpace: "nowrap" }}>{eu.email}</span>
      </header>
      {eu.demo && <div className="faixa-demo">Modo demo: Postgres embutido com um caso de exemplo provisório (da Rede Américas, até a Rivet da Dasa fechar com valor) e as premissas reais da Dasa. Nada é gravado em banco de produção.</div>}
      <main className={cheia ? "pagina-cheia" : "pagina"}>{children(eu)}</main>
    </>
  );
}
