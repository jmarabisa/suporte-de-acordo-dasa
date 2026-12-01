"use client";

import { useState } from "react";
import { brl, dataBR, parseNumeroDigitado } from "@/lib/formato";
import { chamar } from "./Shell";

const DESFECHO = { em_negociacao: "Em negociação", acordo_fechado: "Acordo fechado", sem_acordo: "Sem acordo" } as const;
const MOTIVO = { valor_muito_alto: "Valor muito alto", advogado_nao_responde: "Advogado não responde", sem_interesse: "Sem interesse", outro: "Outro" } as const;

export function Negociacao({ casoId, negociacao: n, valorLiberado, podeEditar, aoSalvar }: { casoId: string; negociacao: any; valorLiberado: number; podeEditar: boolean; aoSalvar: () => void }) {
  const [f, setF] = useState({
    contato_em: n?.contato_em ?? "", primeira_proposta: n?.primeira_proposta != null ? String(n.primeira_proposta).replace(".", ",") : "",
    contraproposta: n?.contraproposta != null ? String(n.contraproposta).replace(".", ",") : "", contraproposta_em: n?.contraproposta_em ?? "",
    desfecho: n?.desfecho ?? "em_negociacao", valor_fechado: n?.valor_fechado != null ? String(n.valor_fechado).replace(".", ",") : "",
    fechado_em: n?.fechado_em ?? "", motivo: n?.motivo ?? "",
  });
  const [erro, setErro] = useState("");
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));

  async function salvar() {
    setErro("");
    const r = await chamar(`/api/casos/${casoId}/negociacao`, { metodo: "PUT", corpo: {
      contato_em: f.contato_em || null, primeira_proposta: parseNumeroDigitado(f.primeira_proposta), contraproposta: parseNumeroDigitado(f.contraproposta),
      contraproposta_em: f.contraproposta_em || null, desfecho: f.desfecho, valor_fechado: parseNumeroDigitado(f.valor_fechado), fechado_em: f.fechado_em || null, motivo: f.motivo || null,
    } });
    if (!r.ok) return setErro(r.erro ?? "Erro");
    aoSalvar();
  }

  return (
    <section className="cartao">
      <h2>Negociação</h2>
      {!podeEditar ? (
        n ? (
          <p>
            <span className="selo">{DESFECHO[n.desfecho as keyof typeof DESFECHO]}</span>{" "}
            {n.contato_em && <>Contato em {dataBR(n.contato_em)}. </>}
            {n.primeira_proposta != null && <>Primeira proposta {brl(n.primeira_proposta)}. </>}
            {n.contraproposta != null && <>Contraproposta {brl(n.contraproposta)}. </>}
            {n.desfecho === "acordo_fechado" && <>Fechado por {brl(n.valor_fechado)} em {dataBR(n.fechado_em)}. </>}
            {n.desfecho === "sem_acordo" && n.motivo && <>Motivo: {MOTIVO[n.motivo as keyof typeof MOTIVO] ?? n.motivo}.</>}
          </p>
        ) : <p className="vazio">A Enter ainda não registrou contato.</p>
      ) : (
        <>
          <div className="form-linha">
            <label className="campo">Contato em<input type="date" value={f.contato_em} onChange={(e) => set("contato_em", e.target.value)} /></label>
            <label className="campo">Primeira proposta (R$)<input value={f.primeira_proposta} onChange={(e) => set("primeira_proposta", e.target.value)} /></label>
            <label className="campo">Contraproposta (R$)<input value={f.contraproposta} onChange={(e) => set("contraproposta", e.target.value)} /></label>
            <label className="campo">Contraproposta em<input type="date" value={f.contraproposta_em} onChange={(e) => set("contraproposta_em", e.target.value)} /></label>
          </div>
          <div className="form-linha" style={{ marginTop: 12 }}>
            <label className="campo">Desfecho
              <select value={f.desfecho} onChange={(e) => set("desfecho", e.target.value)}>{Object.entries(DESFECHO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            {f.desfecho === "acordo_fechado" && <>
              <label className="campo">Valor fechado (R$)<input value={f.valor_fechado} onChange={(e) => set("valor_fechado", e.target.value)} /></label>
              <label className="campo">Fechado em<input type="date" value={f.fechado_em} onChange={(e) => set("fechado_em", e.target.value)} /></label>
            </>}
            {f.desfecho === "sem_acordo" && (
              <label className="campo">Motivo
                <select value={f.motivo} onChange={(e) => set("motivo", e.target.value)}><option value="">Escolha</option>{Object.entries(MOTIVO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              </label>
            )}
            <button className="btn primario" onClick={salvar}>Salvar negociação</button>
          </div>
          <p className="detalhe-linha">O valor fechado não passa da alçada liberada ({brl(valorLiberado)}).</p>
          {erro && <div className="aviso erro">{erro}</div>}
        </>
      )}
    </section>
  );
}
