"use client";

import { agruparLaudosPorGrau, efeitoDoLaudoProprio, type Laudos } from "@/lib/laudos";

const capitalizar = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * Cartão "Insalubridade: laudos" (porte do LaudosPorGrau da Verzani, sem o selo que lê documentos da plataforma).
 * `laudos` undefined = contexto gravado antes da leitura dos laudos; null = a execução não trouxe nada de laudo.
 */
export function LaudosInsalubridade({ laudos, execucao }: { laudos: Laudos | null | undefined; execucao: number | null }) {
  const origem = execucao ? `Sections insalubridade_* da execução ${execucao}` : undefined;
  if (laudos === undefined) {
    return (
      <section className="cartao">
        <span className="eyebrow">Insalubridade: laudos</span>
        <p className="detalhe-linha">Os laudos deste caso ainda não foram lidos da execução. A Enter traz com "Sincronizar com a plataforma".</p>
      </section>
    );
  }
  if (laudos === null) {
    return (
      <section className="cartao">
        <span className="eyebrow">Insalubridade: laudos</span>
        <p className="detalhe-linha">A execução {execucao ?? ""} não trouxe local de trabalho, laudo deste processo nem laudos de outros processos.</p>
      </section>
    );
  }
  const grupos = agruparLaudosPorGrau([laudos.favoraveisLista, laudos.desfavoraveisLista]);
  const total = grupos.reduce((s, g) => s + g.itens.length, 0);
  return (
    <section className="cartao painel" style={{ gap: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span className="eyebrow">Insalubridade: laudos</span>
        <span className="origem" title={origem}>Banco de laudos</span>
      </div>

      {laudos.laudoProprio && (
        <div className="destaque-valor" style={{ gap: 4, padding: 12, borderColor: "var(--text-brand)" }}>
          <span className="eyebrow" style={{ color: "var(--text-brand)" }}>Laudo deste processo</span>
          <span style={{ fontSize: 15, fontWeight: 500 }}>{capitalizar(laudos.laudoProprio)}</span>
          <span className="detalhe-linha" style={{ marginTop: 0 }}>{efeitoDoLaudoProprio(laudos.laudoProprio)} Os laudos de outros processos abaixo ficam só como referência.</span>
        </div>
      )}

      {laudos.localTrabalho && (
        <div>
          <span className="eyebrow">Local de trabalho identificado</span>
          <p style={{ margin: "3px 0 0", fontSize: 13 }}>{laudos.localTrabalho}</p>
        </div>
      )}

      {!laudos.bancoConsultado ? (
        <p className="detalhe-linha" style={{ marginTop: 0 }}>Banco de laudos não consultado nesta execução: ela é anterior à consulta ao banco na análise. Rodar a Rivet de novo traz os laudos do local.</p>
      ) : (
        <>
          <div className="laudos-grade" style={{ gridTemplateColumns: `repeat(${grupos.length}, minmax(0, 1fr))` }}>
            {grupos.map((g) => (
              <div key={g.chave} className="laudos-grupo">
                <span className="eyebrow">{g.rotulo}</span>
                <div style={{ display: "flex", alignItems: "baseline", gap: 6, margin: "2px 0 6px" }}>
                  <span className="mono" style={{ fontSize: 20 }}>{g.itens.length}</span>
                  <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>{g.itens.length === 1 ? "laudo" : "laudos"}</span>
                </div>
                <div className="laudos-itens">
                  {g.itens.map((it) => (
                    <div key={it.cnj} style={{ marginBottom: 4 }}>
                      <div className="mono" style={{ fontSize: 11, color: "var(--text-secondary)" }}>{it.cnj}</div>
                      {it.data && <div style={{ fontSize: 11, color: "var(--text-tertiary)" }}>{it.data}</div>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="detalhe-linha" style={{ marginTop: 0 }}>
            {total === 0 ? "Nenhum laudo de outro processo no mesmo local de trabalho. " : `${total} ${total === 1 ? "laudo" : "laudos"} de outros processos no mesmo local de trabalho (prova emprestada), pelo grau que o perito constatou. São referência: não afastam o pedido deste processo. `}
            Quando a análise usa esses laudos no Pc da insalubridade, a linha mostra a conta em "De onde vem o número".
          </p>
        </>
      )}
    </section>
  );
}
