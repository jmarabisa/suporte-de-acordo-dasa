// Política de alçada da Dasa. Os limites vivem em parâmetros (tabela dasa_acordo_alcada_parametros),
// editáveis na tela. Enquanto a Dasa não define a política, a migration 005 semeia um padrão provisório
// (até 100% do risco no teto sem aprovação). Módulo puro: sem parâmetro nenhum, "Alçada não configurada".

export const PARAMETROS_ALCADA = [
  { chave: "limite_valor_maximo", rotulo: "Valor máximo liberável sem aprovação (R$)", unidade: "reais" },
  { chave: "limite_percentual_do_risco_teto", rotulo: "Percentual máximo do risco no teto liberável sem aprovação (%)", unidade: "percentual" },
] as const;

export type ChaveParametro = (typeof PARAMETROS_ALCADA)[number]["chave"];

export type ParametrosAlcada = Partial<Record<ChaveParametro, number | null>>;

export type AvaliacaoAlcada =
  | { estado: "nao_configurada"; mensagem: string }
  | { estado: "dentro"; mensagem: string }
  | { estado: "aprovacao_necessaria"; mensagem: string; motivos: string[] };

const preenchido = (v: number | null | undefined): v is number => v != null && isFinite(Number(v));

export function politicaConfigurada(p: ParametrosAlcada): boolean {
  return PARAMETROS_ALCADA.some((d) => preenchido(p[d.chave]));
}

export const MENSAGEM_NAO_CONFIGURADA = "Alçada não configurada";

/**
 * Compara o valor que a Dasa quer liberar com os parâmetros que existem.
 * Sem nenhum parâmetro: "nao_configurada" (a tela avisa, nada é bloqueado e o evento registra o estado).
 * Com parâmetro e valor acima: "aprovacao_necessaria" (a liberação fica aguardando a Enter).
 */
export function avaliarAlcada(valor: number, riscoTeto: number, p: ParametrosAlcada): AvaliacaoAlcada {
  if (!politicaConfigurada(p)) return { estado: "nao_configurada", mensagem: MENSAGEM_NAO_CONFIGURADA };
  const motivos: string[] = [];
  const max = p.limite_valor_maximo;
  if (preenchido(max) && valor > Number(max) + 0.004) motivos.push("valor acima do máximo configurado");
  const pctMax = p.limite_percentual_do_risco_teto;
  if (preenchido(pctMax)) {
    if (!(riscoTeto > 0)) motivos.push("risco no teto sem leitura para comparar com o percentual configurado");
    else if (valor > (riscoTeto * Number(pctMax)) / 100 + 0.004) motivos.push("valor acima do percentual do risco no teto configurado");
  }
  return motivos.length
    ? { estado: "aprovacao_necessaria", mensagem: "Pede aprovação da Enter", motivos }
    : { estado: "dentro", mensagem: "Dentro da alçada configurada" };
}
