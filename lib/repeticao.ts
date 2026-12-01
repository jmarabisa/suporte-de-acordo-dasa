/**
 * Quando a tela repete uma chamada à API sozinha. Módulo puro (tests/repeticao.test.mjs).
 *
 * Por quê (16/11/2026): o conector de banco da plataforma (connector.railway.internal) devolve "AllServersDown" na
 * primeira conexão depois de alguns minutos sem uso e volta em uns 10 a 15 segundos. O ingresso corta em 5 s e a tela
 * mostrava "Erro 503". Medido nos logs: 23:09:01, :08 e :12 com 503, :14 normal.
 *
 * Só leitura (GET) é repetida: um POST cortado pelo ingresso pode ter sido gravado, e repetir gravaria duas vezes.
 */
export const ESPERAS_MS = [3000, 5000] as const;

export function deveRepetir(metodo: string, status: number | null): boolean {
  if (metodo.toUpperCase() !== "GET") return false;
  // null = a requisição nem chegou a ter resposta (rede caiu no meio).
  return status == null || status >= 500;
}

export const MENSAGEM_INDISPONIVEL = "O banco da plataforma não respondeu agora. Tente de novo em alguns segundos.";
