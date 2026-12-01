"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Ícone "i" com a explicação numa caixa. Abre com o mouse por cima (o `title` nativo demora e às vezes não aparece,
 * queixa do João em 16/11/2026) e também com clique/toque e teclado, para funcionar no celular. Esc ou clique fora fecha.
 */
export function Dica({ texto, titulo, alinhar = "direita" }: { texto: string; titulo?: string; alinhar?: "esquerda" | "direita" }) {
  const [hover, setHover] = useState(false);
  const [fixo, setFixo] = useState(false);
  const raiz = useRef<HTMLSpanElement>(null);
  const aberto = hover || fixo;

  useEffect(() => {
    if (!fixo) return;
    const fora = (e: MouseEvent | TouchEvent) => { if (raiz.current && !raiz.current.contains(e.target as Node)) setFixo(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setFixo(false); setHover(false); } };
    document.addEventListener("mousedown", fora);
    document.addEventListener("touchstart", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("touchstart", fora); document.removeEventListener("keydown", esc); };
  }, [fixo]);

  return (
    <span ref={raiz} className="dica" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <button type="button" className={"dica-botao" + (aberto ? " aberto" : "")} aria-label={titulo ? `O que é: ${titulo}` : "Explicação"} aria-expanded={aberto}
        onClick={() => setFixo((v) => !v)} onFocus={() => setHover(true)} onBlur={() => setHover(false)}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" />
        </svg>
      </button>
      {aberto && (
        <span role="tooltip" className={"dica-caixa " + alinhar}>
          {titulo && <strong>{titulo}</strong>}
          {texto}
        </span>
      )}
    </span>
  );
}
