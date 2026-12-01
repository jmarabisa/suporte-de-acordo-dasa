/**
 * Decide se uma execução da plataforma entra no app. Mesma regra do app da Verzani
 * (sincronizarCasosAutomaticos): caso novo entra; caso existente só é atualizado enquanto está em validação e
 * com execução diferente. Caso já enviado à Dasa (ou com alçada) nunca é trocado: a importação apaga
 * pedidos e correções, e a alçada foi liberada sobre o risco que está na tela. Módulo puro (sem imports).
 */
export function deveImportar(existente: { estagio: string; execution_id_referencia: number | string | null } | null, executionId: number): boolean {
  if (!existente) return true;
  if (existente.estagio !== "validacao") return false;
  return Number(existente.execution_id_referencia) !== Number(executionId);
}
