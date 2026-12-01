"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Shell, chamar, type Eu } from "@/components/Shell";
import { DetalheCaso } from "@/components/DetalheCaso";
import { CopiarCnj } from "@/components/CopiarCnj";
import { brl } from "@/lib/formato";

/** Situação do caso na lista: estágio e, com a Dasa, a resposta da alçada. */
function situacao(c: any): { rotulo: string; cor: string } {
  if (c.estagio === "validacao") return { rotulo: "Em validação", cor: "var(--text-tertiary)" };
  if (c.novaAudiencia) return { rotulo: "Nova audiência: falta a alçada", cor: "#8A5B00" };
  if (c.alcadaStatus === "liberada") return { rotulo: "Alçada liberada", cor: "#1F6B3B" };
  if (c.alcadaStatus === "aguardando_aprovacao") return { rotulo: "Aguardando aprovação", cor: "#8A5B00" };
  if (c.alcadaStatus === "recusada") return { rotulo: "Alçada recusada", cor: "#B42318" };
  return { rotulo: "Aguardando alçada", cor: "var(--text-brand)" };
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function bateBusca(c: any, busca: string): boolean {
  const b = busca.trim();
  if (!b) return true;
  const digitos = b.replace(/\D/g, "");
  if (digitos.length >= 3 && String(c.cnj).replace(/\D/g, "").includes(digitos)) return true;
  return semAcento(String(c.reclamante ?? "")).includes(semAcento(b));
}

type Aba = { chave: string; rotulo: string; filtro: (c: any) => boolean };
function abasDoGrupo(eu: Eu): Aba[] {
  if (eu.grupo === "dasa") {
    return [
      // Nova audiência pede nova alçada: o caso volta para "Aguardando alçada" (como a fila da Verzani).
      { chave: "aguardando", rotulo: "Aguardando alçada", filtro: (c) => !c.alcadaStatus || Boolean(c.novaAudiencia) },
      { chave: "respondidos", rotulo: "Respondidos", filtro: (c) => Boolean(c.alcadaStatus) && !c.novaAudiencia },
    ];
  }
  return [
    { chave: "validacao", rotulo: "Em validação", filtro: (c) => c.estagio === "validacao" },
    { chave: "dasa", rotulo: "Dasa", filtro: (c) => c.estagio === "dasa" },
  ];
}

function BotaoSincronizar({ aoTerminar }: { aoTerminar: () => void }) {
  const [rodando, setRodando] = useState(false);
  const [msg, setMsg] = useState("");
  async function sincronizar() {
    setRodando(true); setMsg("");
    // O POST só dispara (o ingresso corta respostas acima de 5 s); o andamento vem do GET.
    let r = await chamar("/api/sync", { metodo: "POST", corpo: {} });
    for (let i = 0; i < 200 && r.ok && r.dados.rodada?.status === "rodando"; i++) {
      await new Promise((ok) => setTimeout(ok, 3000));
      r = await chamar("/api/sync");
    }
    setRodando(false);
    if (!r.ok) return setMsg(r.erro ?? "Erro na sincronização");
    const rodada = r.dados.rodada;
    if (rodada?.status === "erro") return setMsg(`Erro na sincronização: ${rodada.erro}`);
    if (rodada?.status !== "concluida") return setMsg("A sincronização segue rodando; recarregue em alguns minutos.");
    const d = rodada.resultado;
    const falhas = (d.falhas ?? []) as { cnj: string; erro: string }[];
    setMsg(`${d.importados} importados, ${d.atualizados} atualizados, ${d.mantidos} mantidos` +
      (d.informacoes ? `, ${d.informacoes} com informações gerais preenchidas` : "") +
      (falhas.length ? `, ${falhas.length} com erro: ` + falhas.map((x) => `${x.cnj} (${x.erro})`).join("; ") : ""));
    aoTerminar();
  }
  return (
    <div>
      <button className="btn mini" disabled={rodando} onClick={sincronizar}>{rodando ? "Sincronizando" : "Sincronizar com a plataforma"}</button>
      {msg && <div className="detalhe-linha">{msg}</div>}
    </div>
  );
}

function Fila({ eu }: { eu: Eu }) {
  const [casos, setCasos] = useState<any[] | null>(null);
  const [templateOk, setTemplateOk] = useState(true);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const abas = useMemo(() => abasDoGrupo(eu), [eu]);
  const [aba, setAba] = useState(abas[0].chave);
  const [sel, setSel] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const r = await chamar("/api/casos");
    if (!r.ok) return setErro(r.erro ?? "Erro");
    setErro(""); setCasos(r.dados.casos); setTemplateOk(r.dados.templateConfigurado);
  }, []);
  useEffect(() => {
    carregar();
    const id = new URLSearchParams(window.location.search).get("caso");
    if (id) setSel(id);
  }, [carregar]);

  function abrir(id: string | null) {
    setSel(id);
    const p = new URLSearchParams(window.location.search);
    if (id) p.set("caso", id); else p.delete("caso");
    window.history.replaceState(null, "", `/casos${p.toString() ? "?" + p : ""}`);
  }

  // Na primeira carga, abre a aba do caso do link (?caso=) ou a primeira aba que tem caso.
  const [abaInicial, setAbaInicial] = useState(false);
  useEffect(() => {
    if (abaInicial || !casos) return;
    setAbaInicial(true);
    const doLink = sel ? casos.find((c) => c.id === sel) : null;
    const alvo = doLink ? abas.find((a) => a.filtro(doLink)) : abas.find((a) => casos.some(a.filtro));
    if (alvo) setAba(alvo.chave);
  }, [casos, abaInicial, sel, abas]);

  const daAba = abas.find((a) => a.chave === aba) ?? abas[0];
  const visiveis = (casos ?? []).filter((c) => daAba.filtro(c) && bateBusca(c, busca));
  // Sem caso escolhido, abre o primeiro da lista visível (como no app da Verzani).
  useEffect(() => {
    if (!sel && visiveis.length) abrir(visiveis[0].id);
  }, [sel, visiveis.length]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="mestre">
      <aside className="lista">
        <div className="lista-topo">
          <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
            <h2>Casos</h2>
            <span className="mono vazio" style={{ fontSize: 12 }}>{casos ? `${visiveis.length} de ${casos.length}` : ""}</span>
          </div>
          <input placeholder="CNJ ou reclamante" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <div className="pilulas" role="tablist">
            {abas.map((a) => (
              <button key={a.chave} role="tab" aria-selected={a.chave === aba} className={a.chave === aba ? "ativa" : ""} onClick={() => setAba(a.chave)}>
                {a.rotulo} <span className="mono vazio" style={{ fontSize: 11 }}>{(casos ?? []).filter(a.filtro).length}</span>
              </button>
            ))}
          </div>
          {eu.permissoes.sincronizar && !eu.demo && <BotaoSincronizar aoTerminar={carregar} />}
          {!templateOk && eu.permissoes.sincronizar && !eu.demo && (
            <div className="aviso alerta" style={{ margin: 0 }}>DASA_TEMPLATE_ID não está configurado: nenhum caso entra pela sincronização.</div>
          )}
          {erro && <div className="aviso erro" style={{ margin: 0 }}>{erro}</div>}
        </div>
        <div className="lista-itens">
          {casos === null ? <p className="vazio" style={{ padding: 16 }}>Carregando</p> : visiveis.length === 0 ? (
            <p className="vazio" style={{ padding: 16 }}>{busca ? "Nenhum caso com essa busca." : eu.grupo === "dasa" && casos.length === 0 ? "Nenhum caso foi enviado à Dasa ainda." : "Nenhum caso nesta aba."}</p>
          ) : visiveis.map((c) => {
            const s = situacao(c);
            return (
              <button key={c.id} className={"item" + (c.id === sel ? " sel" : "")} onClick={() => abrir(c.id)}>
                <div className="linha">
                  <span className="mono" style={{ fontSize: 12 }}>{c.cnj}</span><CopiarCnj cnj={c.cnj} />
                  <span className="mono" style={{ marginLeft: "auto", fontSize: 12 }} title="Risco no teto">{brl(c.riscoTeto)}</span>
                </div>
                <span className="sub">{[c.reclamante, c.vara].filter(Boolean).join(" · ") || c.cargo || "Informações gerais não lidas"}</span>
                {c.situacaoSaida && (
                  <div className="linha">
                    <span className="selo alerta">{c.situacaoSaida}</span>
                    {c.dataDemissao && <span className="mono vazio" style={{ fontSize: 11 }}>em {c.dataDemissao}</span>}
                  </div>
                )}
                {c.proximaAudiencia && (
                  <span className="mono vazio" style={{ fontSize: 11 }}>
                    Audiência {String(c.proximaAudiencia).slice(8, 10)}/{String(c.proximaAudiencia).slice(5, 7)}/{String(c.proximaAudiencia).slice(0, 4)}{c.tipoProximaAudiencia ? ` · ${String(c.tipoProximaAudiencia).toLowerCase()}` : ""}
                  </span>
                )}
                <div className="linha">
                  {c.naoPrecificadas > 0 && <span className="vazio" style={{ fontSize: 11 }}>{c.naoPrecificadas} {c.naoPrecificadas === 1 ? "pedido não precificado" : "pedidos não precificados"}</span>}
                  <span className="mono" style={{ marginLeft: "auto", fontSize: 10, color: s.cor }}>{s.rotulo}</span>
                </div>
              </button>
            );
          })}
        </div>
      </aside>
      <section className="area-detalhe">
        {sel ? <DetalheCaso key={sel} id={sel} eu={eu} aoMudar={carregar} /> : <p className="vazio" style={{ padding: 24 }}>Escolha um caso na lista.</p>}
      </section>
    </div>
  );
}

export default function CasosPage() {
  return <Shell ativa="casos" cheia>{(eu) => <Fila eu={eu} />}</Shell>;
}
