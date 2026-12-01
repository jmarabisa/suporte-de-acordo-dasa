/**
 * Ícone da aba do navegador por perfil, igual ao app da Verzani (lib/icone-da-aba.ts de lá, Eduardo, 2026-10-16):
 * quem é da Enter vê o símbolo da Enter em preto; Pipek e Dasa veem o mesmo símbolo em amarelo. Serve para
 * achar a aba certa quando há várias abertas. Função pura, sem imports, para rodar nos testes sem o Next.
 */

export const ICONE_ADMIN = "/icones/aba-admin.svg";
export const ICONE_CLIENTE = "/icones/aba-cliente.svg";

/** Sem grupo conhecido (ainda carregando, erro de acesso) vale o do cliente, o mesmo que o HTML já traz. */
export function iconeDaAba(grupoReal: string | null | undefined): string {
  return grupoReal === "enter" ? ICONE_ADMIN : ICONE_CLIENTE;
}
