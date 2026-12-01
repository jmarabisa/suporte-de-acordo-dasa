import { CalendarClock } from "lucide-react";
import { nomeDaNovaAudiencia } from "@/lib/audiencia";

const dataBR = (aaaaMmDd: string) => aaaaMmDd.split("-").reverse().join("/");
const dataCurta = (aaaaMmDd: string) => `${aaaaMmDd.slice(8, 10)}/${aaaaMmDd.slice(5, 7)}`;
const reaisInteiros = (v: number) => `R$ ${Math.round(v).toLocaleString("pt-BR")}`;

/**
 * Aviso de nova audiência (porte do AvisoNovaAudiencia da Verzani): a alçada liberada já foi usada numa audiência e há outra
 * marcada. O cálculo segue validado; falta só a alçada nova. Quem libera alçada vê o botão; os outros só leem.
 */
export function AvisoNovaAudiencia({ nova, alcadaAtual, podeLiberar, onLiberar }: {
  nova: { proxima: string; tipoProxima: string | null; usadaEm: string } | null | undefined;
  alcadaAtual: number | null;
  podeLiberar: boolean;
  onLiberar?: () => void;
}) {
  if (!nova) return null;
  const usada = alcadaAtual != null
    ? `A alçada de ${reaisInteiros(alcadaAtual)} foi usada na audiência de ${dataCurta(nova.usadaEm)}.`
    : `A alçada atual foi usada na audiência de ${dataCurta(nova.usadaEm)}.`;
  return (
    <div role="note" className="aviso-audiencia">
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <CalendarClock size={15} aria-hidden style={{ flexShrink: 0, color: "#8A5B00" }} />
        <span style={{ fontWeight: 600, flex: 1 }}>{nomeDaNovaAudiencia(nova.tipoProxima)} em {dataBR(nova.proxima)}</span>
      </div>
      <span>
        {usada}{" "}
        {podeLiberar ? "O cálculo continua validado: falta só a nova alçada." : "O caso voltou para a fila da Dasa, com o cálculo já validado: falta só a nova alçada."}
      </span>
      {podeLiberar && onLiberar && <button className="btn primario" onClick={onLiberar}>Liberar nova alçada</button>}
    </div>
  );
}

/**
 * Audiência da alçada remarcada sem ter acontecido (João, 16/11/2026): a alçada segue valendo para a data nova. Só
 * informa, sem botão e sem devolver o caso à fila. Quem quiser rever a alçada desfaz e libera de novo.
 */
export function NotaRemarcacao({ r }: { r: { de: string; para: string; tipoPara: string | null } | null | undefined }) {
  if (!r) return null;
  return (
    <div role="note" className="aviso" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, display: "flex", gap: 8, alignItems: "flex-start" }}>
      <CalendarClock size={15} aria-hidden style={{ flexShrink: 0, marginTop: 2, color: "var(--text-secondary)" }} />
      <span>Audiência remarcada de {dataBR(r.de)} para {dataBR(r.para)}{r.tipoPara ? ` (${r.tipoPara.toLowerCase()})` : ""}. A alçada segue valendo para a nova data.</span>
    </div>
  );
}
