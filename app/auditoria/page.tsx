"use client";

import { useEffect, useState } from "react";
import { Shell, chamar } from "@/components/Shell";
import { momentoBR } from "@/lib/formato";

const json = (v: any) => (v == null ? "" : Object.entries(v).map(([k, x]) => `${k}: ${x == null ? "vazio" : typeof x === "object" ? JSON.stringify(x) : x}`).join(" · "));

export default function AuditoriaPage() {
  const [ev, setEv] = useState<any[] | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => { chamar("/api/auditoria").then((r) => (r.ok ? setEv(r.dados.eventos) : setErro(r.erro ?? "Erro"))); }, []);
  return (
    <Shell ativa="auditoria">
      {() => (
        <section className="cartao">
          <h2>Auditoria</h2>
          {erro && <div className="aviso erro">{erro}</div>}
          {ev === null && !erro ? <div className="vazio">Carregando</div> : (
            <div className="rolagem"><table className="tab">
              <thead><tr><th>Quando</th><th>Processo</th><th>Ação</th><th>Quem</th><th>Detalhe</th></tr></thead>
              <tbody>{(ev ?? []).map((e) => (
                <tr key={e.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{momentoBR(e.em)}</td>
                  <td className="mono">{e.cnj ?? ""}</td>
                  <td>{e.rotulo}</td>
                  <td>{e.autor_nome ?? "Sistema"} <span className="vazio">({e.autor_grupo}{e.via_preview ? ", em visão de outro grupo" : ""})</span></td>
                  <td className="detalhe-linha">{e.motivo ? `Motivo: ${e.motivo}. ` : ""}{e.antes ? `Antes: ${json(e.antes)}. ` : ""}{e.depois ? `Depois: ${json(e.depois)}` : ""}</td>
                </tr>))}</tbody>
            </table></div>
          )}
        </section>
      )}
    </Shell>
  );
}
