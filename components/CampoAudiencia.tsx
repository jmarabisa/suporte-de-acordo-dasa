"use client";

import { useState } from "react";
import { momentoBR } from "@/lib/formato";
import { TIPOS_DE_AUDIENCIA, dataHoraAudiencia } from "@/lib/audiencia";
import { chamar } from "./Shell";

/**
 * Valor de "Audiência" nas Informações gerais (porte do CampoAudiencia da Verzani). Mostra a audiência que vale e, se a
 * Enter corrigiu, a etiqueta "corrigida pela Enter" (todos veem). A Enter tem "Corrigir" (data, hora, tipo e motivo) e
 * "Voltar ao monitoramento".
 */
export function CampoAudiencia({ audiencia, podeCorrigir, casoId, aoMudar }: {
  audiencia: { valendo: any; erro: string | null } | null | undefined;
  podeCorrigir: boolean;
  casoId: string;
  aoMudar: () => void;
}) {
  const [editando, setEditando] = useState(false);
  const [data, setData] = useState("");
  const [hora, setHora] = useState("");
  const [tipo, setTipo] = useState("");
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const v = audiencia?.valendo ?? null;
  const correcao = v?.correcao ?? null;
  const valendo = v?.fonte === "enter";

  function abrir() {
    const d = String(v?.dataAudiencia ?? "").replace(" ", "T");
    setData(d.slice(0, 10)); setHora(d.slice(11, 16));
    setTipo((TIPOS_DE_AUDIENCIA as readonly string[]).includes(v?.tipoAudiencia ?? "") ? String(v.tipoAudiencia) : "");
    setMotivo(""); setErro(""); setEditando(true);
  }

  async function enviar(metodo: "POST" | "DELETE") {
    if (salvando) return;
    setSalvando(true); setErro("");
    const r = await chamar(`/api/casos/${casoId}/audiencia`, { metodo, corpo: metodo === "POST" ? { data, hora, tipo, motivo } : undefined });
    setSalvando(false);
    if (!r.ok) return setErro(r.erro ?? "Não deu para salvar. Tente de novo.");
    setEditando(false);
    aoMudar();
  }

  const detalhe = correcao
    ? `${valendo ? "" : "Correção antiga: o monitoramento trouxe data nova depois dela. "}Corrigida por ${correcao.corrigidoPorNome ?? "Enter"} em ${momentoBR(correcao.corrigidoEm)}. ` +
      `O monitoramento dizia ${correcao.monitoringAntesEm ? dataHoraAudiencia(correcao.monitoringAntesEm) : "sem audiência"}${correcao.monitoringAntesTipo ? ` (${correcao.monitoringAntesTipo})` : ""}. Motivo: ${correcao.motivo}`
    : undefined;

  return (
    <span style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
      <span style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 8px" }}>
        <span>{v?.dataAudiencia ? `${dataHoraAudiencia(v.dataAudiencia)}${v.tipoAudiencia ? ` (${v.tipoAudiencia})` : ""}` : audiencia?.erro ? "sem leitura" : "—"}</span>
        {valendo && <span className="origem" title={detalhe}>corrigida pela Enter</span>}
        {podeCorrigir && !editando && <button className="btn mini fantasma" onClick={abrir}>Corrigir</button>}
      </span>
      {audiencia?.erro && <span style={{ fontSize: 11, fontWeight: 400, color: "var(--text-tertiary)" }}>{audiencia.erro}</span>}
      {podeCorrigir && correcao && !valendo && !editando && (
        <span style={{ fontSize: 11, fontWeight: 400, color: "var(--text-tertiary)" }}>O monitoramento trouxe data nova depois da sua correção: vale a dele.</span>
      )}
      {editando && (
        <span className="cartao" style={{ display: "flex", flexDirection: "column", gap: 6, padding: 10, fontWeight: 400 }}>
          <span style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 96px", gap: 6 }}>
            <input type="date" aria-label="Data da audiência" value={data} onChange={(e) => setData(e.target.value)} />
            <input type="time" aria-label="Hora da audiência" value={hora} onChange={(e) => setHora(e.target.value)} />
          </span>
          <select aria-label="Tipo da audiência" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="">Tipo da audiência</option>
            {TIPOS_DE_AUDIENCIA.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <input type="text" aria-label="Motivo" placeholder="Por que mudou? Ex.: vara remarcou" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} />
          {erro && <span style={{ fontSize: 12, color: "#B42318" }}>{erro}</span>}
          <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <button className="btn mini primario" disabled={salvando} onClick={() => enviar("POST")}>{salvando ? "Salvando" : "Salvar"}</button>
            <button className="btn mini fantasma" onClick={() => setEditando(false)}>Cancelar</button>
            {correcao && <button className="btn mini fantasma" style={{ marginLeft: "auto" }} onClick={() => enviar("DELETE")}>Voltar ao monitoramento</button>}
          </span>
        </span>
      )}
    </span>
  );
}
