"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { momentoBR } from "@/lib/formato";
import { ROTULO_ETAPA, type Etapa } from "@/lib/processamento-regras";
import { chamar } from "./Shell";

const hora = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");

/** Onde o processamento está, em uma frase. */
export function andamento(p: any): string {
  if (p.status === "concluido") return "Concluído";
  if (p.status === "erro") return `Erro em: ${ROTULO_ETAPA[p.etapa as Etapa] ?? p.etapa}`;
  if (p.etapa === "calculo") return p.calculo_disparado_em ? `Calculando desde ${hora(p.calculo_disparado_em)}` : "Na fila do cálculo";
  if (p.etapa === "rivet") return p.execution_id ? `Rivet rodando (execução ${p.execution_id})` : "Disparando a Rivet";
  if (p.etapa === "importacao") return "Entrando no app";
  return ROTULO_ETAPA[p.etapa as Etapa] ?? p.etapa;
}

export function corDoStatus(p: any): string {
  return p.status === "erro" ? "erro" : p.status === "concluido" ? "ok" : "alerta";
}

/** Botões de um processamento com erro. */
export function AcoesErro({ p, aoAgir }: { p: any; aoAgir: (msg: string) => void }) {
  const [ocupado, setOcupado] = useState(false);
  if (p.status !== "erro") return null;
  async function agir(acao: string) {
    if (p.tipo === "reprocessar" && !window.confirm("No fim, os pedidos do caso são trocados pelos da execução nova e as correções feitas nos pedidos se perdem. Continuar?")) return;
    setOcupado(true);
    const r = await chamar(`/api/processamentos/${p.id}`, { metodo: "POST", corpo: { acao } });
    setOcupado(false);
    aoAgir(r.ok ? "" : r.erro ?? "Erro");
  }
  return (
    <div className="linha-acoes">
      <button className="btn mini" disabled={ocupado} onClick={() => agir("tentar_de_novo")}>Tentar de novo</button>
      {p.etapa !== "calculo" && <button className="btn mini" disabled={ocupado} onClick={() => agir("refazer_calculo")}>Refazer desde o cálculo</button>}
      {p.etapa === "calculo" && <button className="btn mini" disabled={ocupado} onClick={() => agir("pular_calculo")} title="Segue para a Rivet com o cálculo que a plataforma já tem">Pular o cálculo</button>}
    </div>
  );
}

/** Aviso de credencial da plataforma (só a Enter vê a tela). */
export function AvisoCredencial() {
  const [c, setC] = useState<any>(null);
  useEffect(() => { chamar("/api/processamentos/credencial").then((r) => setC(r.ok ? r.dados : { ok: false, configurada: true, erro: r.erro })); }, []);
  if (!c || c.ok) return null;
  return (
    <div className="aviso alerta">
      {c.configurada
        ? <>A credencial da plataforma falhou: {c.erro} Depois de trocar no Railway, use "Tentar de novo" nos processamentos com erro.</>
        : <>O app ainda não tem credencial da plataforma (ENTER_REFRESH_TOKEN com ENTER_COGNITO_DEVICE_KEY, ou ENTER_API_TOKEN, no serviço web do Railway). Sem ela, só entram casos que já têm execução da Rivet; cálculo e Rivet não são disparados.</>}
    </div>
  );
}

export type ModoAtualizar = "completo" | "so_rivet";

/**
 * Estado do último processamento do caso (andamento, erro) e o disparo de um novo. Consulta a cada 4 s enquanto
 * roda; quando termina com a tela aberta, chama aoConcluir para recarregar o caso com os pedidos novos.
 */
export function useAtualizacaoDoCaso(casoId: string, ativo: boolean, aoConcluir: () => void) {
  const [p, setP] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [disparando, setDisparando] = useState(false);
  const anterior = useRef<string | null>(null);
  // Em ref: a função muda a cada render do pai e não pode reiniciar a consulta.
  const concluir = useRef(aoConcluir);
  concluir.current = aoConcluir;

  const carregar = useCallback(async () => {
    const r = await chamar(`/api/casos/${casoId}/atualizar`);
    if (!r.ok) return setErro(r.erro ?? "Erro");
    const novo = r.dados.processamento;
    if (anterior.current === "andamento" && novo?.status === "concluido") concluir.current();
    anterior.current = novo?.status ?? null;
    setP(novo);
  }, [casoId]);

  useEffect(() => { if (ativo) carregar(); }, [ativo, carregar]);
  useEffect(() => {
    if (!ativo || p?.status !== "andamento") return;
    const t = setInterval(carregar, 4000);
    return () => clearInterval(t);
  }, [ativo, p?.status, carregar]);

  async function disparar(modo: ModoAtualizar) {
    setErro(""); setDisparando(true);
    const r = await chamar(`/api/casos/${casoId}/atualizar`, { metodo: "POST", corpo: { modo } });
    setDisparando(false);
    if (!r.ok) return setErro(r.erro ?? "Erro");
    anterior.current = "andamento";
    carregar();
  }

  return { p, erro, disparando, rodando: p?.status === "andamento", disparar, recarregar: carregar };
}

const OPCOES_ATUALIZAR: { modo: ModoAtualizar; titulo: string; descricao: string; confirmacao: string }[] = [
  {
    modo: "so_rivet",
    titulo: "Refazer a análise de risco",
    descricao: "Roda a Rivet da Dasa (1423) de novo com o cálculo que já existe.",
    confirmacao: "Refazer a análise de risco (Rivet da Dasa, 1423) deste caso, sem refazer o cálculo trabalhista? Usa o cálculo que a plataforma já tem. Leva alguns minutos.",
  },
  {
    modo: "completo",
    titulo: "Refazer cálculo e análise",
    descricao: "Roda o cálculo trabalhista (PJe-Calc) e, depois, a análise de risco.",
    confirmacao: "Refazer o cálculo trabalhista (PJe-Calc) e, depois, a análise de risco deste caso? Leva alguns minutos.",
  },
];

/**
 * Menu "Atualizar caso" do cabeçalho do caso, como o MenuAtualizarCaso da Verzani: cada opção diz o que roda, e o
 * aviso do que se perde fica no rodapé do menu e, com número, na confirmação.
 */
export function MenuAtualizarCaso({ ocupado, correcoes, onEscolher }: { ocupado: boolean; correcoes: number; onEscolher: (m: ModoAtualizar) => void }) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", tecla); };
  }, [aberto]);

  const perda = correcoes === 1 ? "1 linha corrigida aqui se perde." : correcoes > 1 ? `${correcoes} linhas corrigidas aqui se perdem.` : "";
  function escolher(o: (typeof OPCOES_ATUALIZAR)[number]) {
    setAberto(false);
    const aviso = `No fim, a lista de pedidos é substituída pela da análise nova.${perda ? " " + perda : " Correções feitas aqui se perdem."}`;
    if (window.confirm(`${o.confirmacao}\n\n${aviso}`)) onEscolher(o.modo);
  }

  return (
    <div ref={raiz} className="menu-raiz">
      <button className="btn fantasma" disabled={ocupado} onClick={() => setAberto((v) => !v)}>
        {ocupado ? "Atualizando…" : "Atualizar caso"} <span aria-hidden>▾</span>
      </button>
      {aberto && (
        <div role="menu" className="menu-suspenso">
          {OPCOES_ATUALIZAR.map((o) => (
            <button key={o.modo} role="menuitem" className="menu-item" onClick={() => escolher(o)}>
              <span className="menu-item-titulo">{o.titulo}<span className="menu-item-tempo">alguns minutos</span></span>
              <span className="menu-item-desc">{o.descricao}</span>
            </button>
          ))}
          <div className="menu-rodape">
            Troca os pedidos pelos da análise nova. {perda ? <strong style={{ color: "#B54708", fontWeight: 600 }}>{perda}</strong> : "Correções feitas aqui se perdem."}
          </div>
        </div>
      )}
    </div>
  );
}

/** Linha de andamento da atualização do caso, logo abaixo do cabeçalho. Some quando não há o que mostrar. */
export function StatusAtualizacao({ p, erro, recarregar }: { p: any; erro: string; recarregar: () => void }) {
  const [erroAcao, setErroAcao] = useState("");
  if (erro) return <div className="aviso erro">{erro}</div>;
  if (!p || p.status === "concluido") return null;
  return (
    <div className={"aviso" + (p.status === "erro" ? " erro" : "")} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <span>
        {p.status === "erro" ? "A atualização do caso parou." : "Atualizando o caso."} {andamento(p)}. Pedida por {p.solicitado_por_nome ?? "—"} em {momentoBR(p.criado_em)}.
        {p.erro && <> {p.erro}</>}
      </span>
      <AcoesErro p={p} aoAgir={(m) => { setErroAcao(m); recarregar(); }} />
      {erroAcao && <span>{erroAcao}</span>}
    </div>
  );
}
