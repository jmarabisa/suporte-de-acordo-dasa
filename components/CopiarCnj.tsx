"use client";

import { useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

/**
 * Ícone que copia o número do CNJ (porte do CopiarCnj da Verzani). É um <span role="button"> porque também aparece
 * dentro das linhas da lista, que já são <button>, e o clique no ícone não pode abrir o caso.
 */
export function CopiarCnj({ cnj, size = 13 }: { cnj: string; size?: number }) {
  const [copiado, setCopiado] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  async function copiar(e: React.SyntheticEvent) {
    e.stopPropagation();
    e.preventDefault();
    try {
      await navigator.clipboard.writeText(cnj);
    } catch {
      // Sem permissão de área de transferência: cai no método antigo.
      const ta = document.createElement("textarea");
      ta.value = cnj;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopiado(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopiado(false), 1500);
  }

  const Icone = copiado ? Check : Copy;
  return (
    <span role="button" tabIndex={0} className={"copiar-cnj" + (copiado ? " copiado" : "")}
      title={copiado ? "CNJ copiado" : "Copiar CNJ"} aria-label={copiado ? "CNJ copiado" : "Copiar CNJ"}
      onClick={copiar} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") copiar(e); }}>
      <Icone size={size} />
    </span>
  );
}
