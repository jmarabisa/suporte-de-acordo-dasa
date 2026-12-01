"use client";

import { useState } from "react";
import { brl, pct, pctCobertura, parseNumeroDigitado, parsePercentualDigitado, SEM_LEITURA } from "@/lib/formato";
import type { Pedido } from "@/lib/types";
import type { ValoresEfetivos } from "@/lib/totais";
import type { Encargos } from "@/lib/encargos";
import { chamar } from "./Shell";
import { Dica } from "./Dica";

/**
 * Tabela de pedidos no formato do app da Verzani (app/casos/page.tsx e EncargosRisco.tsx de lá): pedido com reflexos,
 * valor pedido, calculado, Pc e Gd editáveis na linha, risco ajustado e, no rodapé, risco das verbas, juros, honorários,
 * custas e risco total com encargos. Diferenças nossas, mantidas: Gd em faixa (risco no piso e no teto) e a correção
 * pede motivo antes de salvar (vai para a auditoria).
 */
export const COLUNAS_PEDIDOS = "minmax(150px, 1fr) 96px 108px 64px 112px 112px";

/** "1.234,56" para o campo de valor (sem "R$"). */
const dinheiroCampo = (n: number) => brl(n).replace(/^R\$\s?/, "");
/** "60,7" para o campo de percentual. */
const pctCampo = (f: number | null) => (f == null ? "" : pct(f).replace("%", "").trim());
function gdCampo(v: ValoresEfetivos): string {
  if (v.gdFaixaPiso != null && v.gdFaixaTeto != null) return `${pctCampo(v.gdFaixaPiso)}–${pctCampo(v.gdFaixaTeto)}`;
  return pctCampo(v.gd);
}
const faixaOuValor = (piso: number, teto: number) => (Math.abs(piso - teto) < 0.005 ? brl(piso) : <>{brl(piso)}<br />a {brl(teto)}</>);

function Campo({ valor, aoMudar, prefixo, sufixo, editavel, titulo }: { valor: string; aoMudar: (v: string) => void; prefixo?: string; sufixo?: string; editavel: boolean; titulo?: string }) {
  if (!editavel) return <span className="mono" style={{ textAlign: "right", fontSize: 12 }}>{valor ? `${prefixo ? prefixo + " " : ""}${valor}${sufixo ? " " + sufixo : ""}` : "—"}</span>;
  return (
    <label className="campo-afixo" title={titulo}>
      {prefixo && <span>{prefixo}</span>}
      <input value={valor} onChange={(e) => aoMudar(e.target.value)} inputMode="decimal" />
      {sufixo && <span>{sufixo}</span>}
    </label>
  );
}

function Linha({ p, v, podeCorrigir, aoMudar }: { p: Pedido; v: ValoresEfetivos; podeCorrigir: boolean; aoMudar: () => void }) {
  const iniciais = { valor: dinheiroCampo(v.valorCalculado), pc: pctCampo(v.pc), gd: gdCampo(v) };
  const [campos, setCampos] = useState(iniciais);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [reflexos, setReflexos] = useState(false);
  const [origem, setOrigem] = useState(false);
  const [porQue, setPorQue] = useState(false);
  const mudou = campos.valor !== iniciais.valor || campos.pc !== iniciais.pc || campos.gd !== iniciais.gd;
  const np = v.naoPrecificada;
  const nReflexos = p.composicao?.reflexos.length ?? 0;

  async function salvar() {
    setErro("");
    const vv = campos.valor !== iniciais.valor ? parseNumeroDigitado(campos.valor) : null;
    const pp = campos.pc !== iniciais.pc ? parsePercentualDigitado(campos.pc) : null;
    const gg = campos.gd !== iniciais.gd ? parsePercentualDigitado(campos.gd) : null;
    if ((campos.valor !== iniciais.valor && vv == null) || (campos.pc !== iniciais.pc && pp == null) || (campos.gd !== iniciais.gd && gg == null)) {
      return setErro("Número ilegível. Use 1.234,56 no valor e 70 ou 70,5 no percentual. Gd em faixa vira um Gd só.");
    }
    const r = await chamar(`/api/casos/${p.caso_id}/pedidos/${p.id}`, { metodo: "PUT", corpo: { valorCalculado: vv, pc: pp, gd: gg, motivo } });
    if (!r.ok) return setErro(r.erro ?? "Erro");
    setMotivo(""); aoMudar();
  }
  function cancelar() { setCampos(iniciais); setMotivo(""); setErro(""); }
  async function desfazer() {
    const r = await chamar(`/api/casos/${p.caso_id}/pedidos/${p.id}`, { metodo: "DELETE" });
    if (!r.ok) return setErro(r.erro ?? "Erro");
    aoMudar();
  }

  return (
    <div className={"ped-linha" + (v.corrigida ? " corrigida" : "") + (np ? " nao-precificada" : "")}>
      <div className="ped-grade" style={{ gridTemplateColumns: COLUNAS_PEDIDOS }}>
        <div className="ped-nome">
          <span style={{ fontSize: 13 }}>{p.categoria}{np && <span className="ped-sem-preco">sem Pc ou Gd: fora do risco</span>}</span>
          <span className="ped-acoes">
            {nReflexos > 0 && <button onClick={() => setReflexos(!reflexos)}>{reflexos ? "⌄" : "›"} {nReflexos} {nReflexos === 1 ? "reflexo" : "reflexos"}</button>}
            {np && <button onClick={() => setPorQue(!porQue)}>{porQue ? "⌄" : "›"} por que sem preço</button>}
            {!np && (p.alavancas || p.procedencia || p.cobertura_gd != null) && <button onClick={() => setOrigem(!origem)}>{origem ? "⌄" : "›"} origem do número</button>}
          </span>
          {v.corrigida && (
            <span className="ped-editado">
              editado por {p.corrigido_por_nome ?? "Enter"}{p.corrigido_motivo ? `: ${p.corrigido_motivo}` : ""}
              {podeCorrigir && <button onClick={desfazer}>↺ desfazer</button>}
            </span>
          )}
        </div>
        <span className="mono ped-num">{p.valor_pedido != null ? brl(p.valor_pedido) : "—"}</span>
        <Campo valor={campos.valor} prefixo="R$" editavel={podeCorrigir} aoMudar={(x) => setCampos({ ...campos, valor: x })} />
        <Campo valor={campos.pc} sufixo="%" editavel={podeCorrigir} aoMudar={(x) => setCampos({ ...campos, pc: x })} />
        <Campo valor={campos.gd} sufixo="%" editavel={podeCorrigir} titulo={v.gdFaixaPiso != null ? "Gd em faixa (piso–teto). Digitar um número troca a faixa por um Gd só." : undefined} aoMudar={(x) => setCampos({ ...campos, gd: x })} />
        <span className="mono ped-num ped-risco">{np ? <span className="vazio">—</span> : faixaOuValor(v.riscoPiso, v.riscoTeto)}</span>
      </div>

      {mudou && podeCorrigir && (
        <div className="ped-extra">
          <div className="form-linha">
            <label className="campo" style={{ flex: 1, minWidth: 240 }}>Motivo da correção<input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Vai para a auditoria" /></label>
            <button className="btn primario mini" onClick={salvar}>Salvar correção</button>
            <button className="btn mini" onClick={cancelar}>Cancelar</button>
          </div>
        </div>
      )}
      {erro && <div className="ped-extra"><div className="aviso erro" style={{ margin: 0 }}>{erro}</div></div>}
      {np && porQue && <div className="ped-extra detalhe-linha" style={{ marginTop: 0 }}>{p.motivo_nao_precificada || SEM_LEITURA}</div>}
      {reflexos && p.composicao && (
        <div className="ped-extra">
          {p.composicao.valorPrincipal != null && (
            <div className="ped-grade ped-reflexo" style={{ gridTemplateColumns: COLUNAS_PEDIDOS }}>
              <span>Verba principal</span><span /><span className="mono ped-num">{brl(p.composicao.valorPrincipal)}</span><span /><span /><span />
            </div>
          )}
          {p.composicao.reflexos.map((r, i) => (
            <div key={i} className="ped-grade ped-reflexo" style={{ gridTemplateColumns: COLUNAS_PEDIDOS }}>
              <span>{r.descricao.charAt(0) + r.descricao.slice(1).toLowerCase()}</span><span /><span className="mono ped-num">{r.valor != null ? brl(r.valor) : "—"}</span><span /><span /><span />
            </div>
          ))}
        </div>
      )}
      {origem && (
        <div className="ped-extra detalhe-linha" style={{ marginTop: 0 }}>
          {p.alavancas && <div>Alavancas: {p.alavancas}</div>}
          {p.n_julgado != null && <div>Julgados no mérito: {p.n_julgado.toLocaleString("pt-BR")}{p.ic95_pp ? `, intervalo de 95% do Pc nacional: ${p.ic95_pp.replace(/-/g, " a ")} pontos` : ""}</div>}
          {p.cobertura_gd != null && <div>Cobertura do Gd: {pctCobertura(p.cobertura_gd)}</div>}
          {p.procedencia && <div>{p.procedencia}</div>}
        </div>
      )}
    </div>
  );
}

export function TabelaPedidos({ linhas, podeCorrigir, aoMudar, totais, valorPedido, encargos, encargosLidos }: {
  linhas: { pedido: Pedido; efetivo: ValoresEfetivos }[];
  podeCorrigir: boolean;
  aoMudar: () => void;
  totais: { riscoPiso: number; riscoTeto: number; valorCalculado: number };
  valorPedido: number | null;
  encargos: { piso: Encargos; teto: Encargos } | null;
  encargosLidos: boolean;
}) {
  const sub = (rotulo: string, piso: number, teto: number, dica?: string, forte?: boolean) => (
    <div className={"ped-grade ped-rodape" + (forte ? " forte" : "")} style={{ gridTemplateColumns: COLUNAS_PEDIDOS }} title={dica}>
      <span style={{ gridColumn: "1 / -2" }}>{rotulo}</span>
      <span className="mono ped-num">{faixaOuValor(piso, teto)}</span>
    </div>
  );
  return (
    <section className="cartao sem-padding">
      <div className="secao" style={{ paddingBottom: 10 }}><span className="eyebrow">Pedidos</span></div>
      <div className="rolagem">
        <div style={{ minWidth: 640 }}>
          <div className="ped-grade ped-cabeca eyebrow" style={{ gridTemplateColumns: COLUNAS_PEDIDOS }}>
            <span>Pedido</span><span className="ped-num">Valor pedido</span><span className="ped-num">Calculado</span>
            <span className="ped-num ped-cab-dica">Pc %<Dica titulo="Probabilidade de deferimento" texto="De cada 100 vezes que esse tipo de pedido foi julgado, em quantas o juiz decidiu a favor do reclamante (total ou parcialmente)." /></span>
            <span className="ped-num ped-cab-dica">Gd %<Dica titulo="Grau de deferimento" texto="Quando o pedido é julgado procedente, qual fração do valor o juiz concede. Em faixa: piso a teto." /></span>
            <span className="ped-num">Risco ajustado</span>
          </div>
          {linhas.map((l) => <Linha key={`${l.pedido.id}:${l.pedido.corrigido_em ?? ""}`} p={l.pedido} v={l.efetivo} podeCorrigir={podeCorrigir} aoMudar={aoMudar} />)}
          {linhas.length === 0 && <div className="ped-extra vazio">A execução não trouxe pedidos.</div>}
          {encargos && (
            <>
              {sub("Risco das verbas", encargos.piso.riscoVerbas, encargos.teto.riscoVerbas, undefined, true)}
              {sub("Juros sobre o risco", encargos.piso.jurosEsperado, encargos.teto.jurosEsperado, "Juros do cálculo de cada pedido × o mesmo Pc × Gd do pedido.")}
              {sub("Honorários de sucumbência", encargos.piso.honorariosEsperado, encargos.teto.honorariosEsperado, "Honorários do cálculo × condenação esperada / condenação cheia.")}
              {sub("Custas judiciais", encargos.piso.custasEsperado, encargos.teto.custasEsperado, "Custas do cálculo × condenação esperada / condenação cheia.")}
            </>
          )}
          <div className="ped-grade ped-total" style={{ gridTemplateColumns: COLUNAS_PEDIDOS }}>
            <span>{encargos ? "Risco total (com encargos)" : "Risco ajustado total"}</span>
            <span className="mono ped-num">{valorPedido != null ? brl(valorPedido) : ""}</span>
            <span className="mono ped-num">{brl(totais.valorCalculado)}</span>
            <span /><span />
            <span className="mono ped-num ped-destaque">{encargos ? faixaOuValor(encargos.piso.total, encargos.teto.total) : faixaOuValor(totais.riscoPiso, totais.riscoTeto)}</span>
          </div>
          {!encargosLidos && <div className="ped-extra detalhe-linha" style={{ marginTop: 0 }}>Reflexos, juros, honorários e custas deste caso aparecem depois de "Sincronizar com a plataforma".</div>}
        </div>
      </div>
    </section>
  );
}
