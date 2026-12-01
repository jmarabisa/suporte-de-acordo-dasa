export function aplicarMigracoes(
  pool: any,
  opcoes: { diretorio: string; criarSchema?: boolean; log?: (...a: any[]) => void; erro?: (...a: any[]) => void }
): Promise<{ abortou: boolean; aplicadas: string[]; puladas: string[]; falhas: { arquivo: string; mensagem: string }[] }>;
