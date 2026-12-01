// Pareamento dos pedidos do app com as linhas da execução, para completar reflexos e juros de caso já importado.
// Módulo puro. A importação grava ordem = posição da linha na lista (lib/importar.ts), então o par é por posição,
// conferido pela categoria. Qualquer diferença (quantidade, ordem fora de sequência, categoria) = não pareia.
export function pareamentoPorOrdem(pedidos: { ordem: number; categoria: string }[], categoriasDaExecucao: string[]): boolean {
  if (pedidos.length === 0 || pedidos.length !== categoriasDaExecucao.length) return false;
  return pedidos.every((p, i) => Number(p.ordem) === i && p.categoria === categoriasDaExecucao[i]);
}
