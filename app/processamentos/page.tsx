"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Shell, chamar, qsAtual, type Eu } from "@/components/Shell";
import { AcoesErro, AvisoCredencial, andamento, corDoStatus } from "@/components/Processamentos";
import { momentoBR } from "@/lib/formato";
import { MAX_POR_LOTE } from "@/lib/processamento-regras";

const ROTULO_RESULTADO: Record<string, string> = { processando: "Processando", entra_direto: "Entra direto", erro: "Não entrou" };

function Tela({ eu }: { eu: Eu }) {
  const [itens, setItens] = useState<any[] | null>(null);
  const [erro, setErro] = useState("");
  const [erroAcao, setErroAcao] = useState("");
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [resultados, setResultados] = useState<any[] | null>(null);
  const [invalidos, setInvalidos] = useState<string[]>([]);

  const carregar = useCallback(async () => {
    const r = await chamar("/api/processamentos");
    if (!r.ok) return setErro(r.erro ?? "Erro");
    setErro(""); setItens(r.dados.itens);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  // Enquanto houver processamento em andamento, a consulta faz o fluxo andar (como na Verzani).
  const algumRodando = (itens ?? []).some((p) => p.status === "andamento");
  useEffect(() => {
    if (!algumRodando) return;
    const t = setInterval(carregar, 4000);
    return () => clearInterval(t);
  }, [algumRodando, carregar]);

  async function adicionar() {
    setEnviando(true); setErroAcao(""); setResultados(null);
    const r = await chamar("/api/processamentos", { metodo: "POST", corpo: { cnjs: texto } });
    setEnviando(false);
    if (!r.ok) return setErroAcao(r.erro ?? "Erro");
    setResultados(r.dados.resultados); setInvalidos(r.dados.invalidos ?? []);
    if (r.dados.resultados.every((x: any) => x.status !== "erro")) setTexto("");
    carregar();
  }

  const qs = qsAtual();
  return (
    <>
      <AvisoCredencial />
      <section className="cartao">
        <h2>Adicionar casos</h2>
        <p className="detalhe-linha" style={{ marginTop: 0, marginBottom: 10 }}>
          Cole os números dos processos (até {MAX_POR_LOTE}). Processo que já tem execução da Rivet entra direto. Os outros passam pelo cálculo trabalhista e depois pela Rivet, e entram no app sozinhos no fim. Só processos da Dasa geridos pela Enter.
        </p>
        <label className="campo">Números dos processos
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} style={{ height: 96 }} placeholder={"0000000-00.0000.0.00.0000\n0000000-00.0000.0.00.0000"} />
        </label>
        <div className="linha-acoes" style={{ marginTop: 10 }}>
          <button className="btn primario" disabled={enviando || !texto.trim()} onClick={adicionar}>{enviando ? "Adicionando" : "Adicionar"}</button>
        </div>
        {erroAcao && <div className="aviso erro" style={{ marginTop: 10 }}>{erroAcao}</div>}
        {invalidos.length > 0 && <div className="aviso alerta" style={{ marginTop: 10 }}>Ignorados por não parecerem número de processo: {invalidos.join(", ")}</div>}
        {resultados && (
          <div className="rolagem" style={{ marginTop: 10 }}><table className="tab">
            <thead><tr><th>Processo</th><th>Resultado</th><th>Detalhe</th></tr></thead>
            <tbody>{resultados.map((x) => (
              <tr key={x.cnj}><td className="mono">{x.cnj}</td><td><span className={"selo " + (x.status === "erro" ? "erro" : "ok")}>{ROTULO_RESULTADO[x.status]}</span></td><td className="detalhe-linha">{x.mensagem}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>

      <section className="cartao">
        <h2>Processamentos</h2>
        {erroAcao && !resultados && <div className="aviso erro">{erroAcao}</div>}
        <p className="detalhe-linha" style={{ marginTop: 0, marginBottom: 10 }}>
          Em andamento e os das últimas 24 horas. O fluxo anda enquanto esta tela (ou o caso) está aberta. Cálculo: até 20 minutos. Rivet: até 30 minutos.
        </p>
        {erro && <div className="aviso erro">{erro}</div>}
        {itens === null && !erro ? <div className="vazio">Carregando</div> : (itens ?? []).length === 0 ? <div className="vazio">Nenhum processamento nas últimas 24 horas.</div> : (
          <div className="rolagem"><table className="tab">
            <thead><tr><th>Processo</th><th>Tipo</th><th>Andamento</th><th>Pedido por</th><th></th></tr></thead>
            <tbody>{(itens ?? []).map((p) => (
              <tr key={p.id}>
                <td className="mono" style={{ whiteSpace: "nowrap" }}>{p.caso_id ? <Link href={`/casos${qs ? qs + "&" : "?"}caso=${p.caso_id}`}>{p.cnj}</Link> : p.cnj}</td>
                <td>{p.tipo === "novo" ? "Caso novo" : "Atualização"}</td>
                <td>
                  <span className={"selo " + corDoStatus(p)}>{andamento(p)}</span>
                  {p.erro && <div className="detalhe-linha" style={{ color: "#B42318" }}>{p.erro}</div>}
                </td>
                <td className="detalhe-linha" style={{ whiteSpace: "nowrap" }}>{p.solicitado_por_nome ?? "—"}<br />{momentoBR(p.criado_em)}</td>
                <td><AcoesErro p={p} aoAgir={(m) => { setErroAcao(m); carregar(); }} /></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
      {eu.demo && <p className="vazio" style={{ fontSize: 12 }}>Modo demo: cálculo e Rivet são simulados e a entrada no app termina com erro, porque o demo não lê a plataforma.</p>}
    </>
  );
}

export default function ProcessamentosPage() {
  return <Shell ativa="processamentos">{(eu) => eu.permissoes.processar ? <Tela eu={eu} /> : <div className="aviso erro">Só a Enter vê os processamentos.</div>}</Shell>;
}
