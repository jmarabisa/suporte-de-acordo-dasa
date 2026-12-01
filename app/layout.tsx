import type { Metadata } from "next";
import "@/styles/globals.css";
import { ICONE_CLIENTE } from "@/lib/icone-da-aba";

export const metadata: Metadata = {
  title: "Suporte de Acordo · Dasa",
  description: "Pipek e Enter validam o cálculo de risco; a Dasa libera a alçada de acordo por caso.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        {/* Ícone do cliente no HTML; quem é da Enter troca para o preto no Shell. Fica aqui e não em metadata.icons
            para o Next não devolver o padrão ao trocar de tela (mesma escolha do app da Verzani). */}
        <link rel="icon" type="image/svg+xml" href={ICONE_CLIENTE} />
      </head>
      <body>{children}</body>
    </html>
  );
}
