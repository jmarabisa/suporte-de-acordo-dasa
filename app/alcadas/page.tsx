"use client";

import { useCallback, useEffect, useState } from "react";
import { Shell, chamar, qsAtual, type Eu } from "@/components/Shell";
import { brl, momentoBR, parseNumeroDigitado } from "@/lib/formato";
import { MENSAGEM_NAO_CONFIGURADA } from "@/lib/alcada-politica";

function Politica({ eu }: { eu: Eu }) {
  const [p, setP] = useState<any>(null);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [erro, setErro] = useState("");
  const carregar = useCallback(async () => {
    const r = await chamar("/api/alcada-parametros");
    if (r.ok) { setP(r.dados); setEdit({}); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  if (!p) return null;
  async function salvar(chave: string) {
    setErro("");
    const txt = (edit[chave] ?? "").trim();
    const lido = txt === "" ? null : parseNumeroDigitado(txt);
    if (txt !== "" && lido == null) return setErro("Número ilegível. Use 1.234,56 ou 1234,56.");
    const r = await chamar("/api/alcada-parametros", { metodo: "PUT", corpo: { chave, valor: lido } });
    if (!r.ok) return setErro(r.erro ?? "Erro");
    carregar();
  }
  return (
    <section className="cartao">
      <h2>Política de alçada</h2>
      {p.configurada ? <p>Política configurada. Valor acima de um parâmetro pede aprovação da Enter.</p> : <div className="aviso alerta"><strong>{MENSAGEM_NAO_CONFIGURADA}.</strong> A Dasa ainda não definiu os limites. Enquanto não existir parâmetro, a liberação vale sem limite e a auditoria registra isso.</div>}
      <table className="tab"><tbody>
        {p.definicoes.map((d: any) => (
          <tr key={d.chave}>
            <td>{d.rotulo}</td>
            <td className="num">{p.valores[d.chave] == null ? <span className="vazio">sem parâmetro</span> : d.unidade === "reais" ? brl(p.valores[d.chave]) : `${String(p.valores[d.chave]).replace(".", ",")}%`}</td>
            <td>{eu.permissoes.politica && (
              <div className="linha-acoes">
                <input className="campo" style={{ height: 30, width: 120, border: "1px solid var(--border-default)", borderRadius: 8, padding: "0 8px" }} placeholder="novo valor" value={edit[d.chave] ?? ""} onChange={(e) => setEdit({ ...edit, [d.chave]: e.target.value })} />
                <button className="btn mini" onClick={() => salvar(d.chave)}>{(edit[d.chave] ?? "").trim() === "" ? "Limpar" : "Salvar"}</button>
              </div>
            )}</td>
          </tr>
        ))}
      </tbody></table>
      {erro && <div className="aviso erro">{erro}</div>}
    </section>
  );
}

export default function AlcadasPage() {
  const [d, setD] = useState<any>(null);
  useEffect(() => { chamar("/api/alcadas").then((r) => r.ok && setD(r.dados)); }, []);
  return (
    <Shell ativa="alcadas">
      {(eu) => (
        <>
          <Politica eu={eu} />
          <section className="cartao">
            <h2>Alçadas dos casos</h2>
            {!d ? <div className="vazio">Carregando</div> : d.linhas.length === 0 ? <p className="vazio">Nenhuma alçada foi liberada ainda.</p> : (
              <>
                <p className="detalhe-linha">{d.resumo.casos} casos. Alçada somada {brl(d.resumo.alcadaSomada)}, contra risco de {brl(d.resumo.riscoPisoSomado)} no piso e {brl(d.resumo.riscoTetoSomado)} no teto.</p>
                <div className="rolagem"><table className="tab">
                  <thead><tr><th>Processo</th><th className="num">Alçada</th><th className="num">Risco no piso</th><th className="num">Risco no teto</th><th>Situação</th><th>Negociação</th><th>Liberada</th></tr></thead>
                  <tbody>{d.linhas.map((l: any) => (
                    <tr key={l.caso_id}>
                      <td><a className="mono" href={`/casos?caso=${l.caso_id}${qsAtual().replace("?", "&")}`}>{l.cnj}</a></td>
                      <td className="num">{brl(l.valor_liberado)}</td>
                      <td className="num">{brl(l.riscoPisoAtual)}</td><td className="num">{brl(l.riscoTetoAtual)}</td>
                      <td>{l.status === "liberada" ? <span className="selo ok">Liberada</span> : <span className="selo alerta">Aguardando aprovação</span>}</td>
                      <td>{l.negociacao ? ({ em_negociacao: "Em negociação", acordo_fechado: `Fechado por ${brl(l.negociacao.valor_fechado)}`, sem_acordo: "Sem acordo" } as any)[l.negociacao.desfecho] : <span className="vazio">sem contato</span>}</td>
                      <td className="vazio">{l.liberado_por_nome}, {momentoBR(l.liberado_em)}</td>
                    </tr>))}</tbody>
                </table></div>
              </>
            )}
          </section>
        </>
      )}
    </Shell>
  );
}
