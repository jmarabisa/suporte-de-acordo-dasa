export type Grupo = "pipek" | "enter" | "dasa";
export const ROTULO_GRUPO: Record<Grupo, string> = { pipek: "Pipek", enter: "Enter", dasa: "Dasa" };

export type Estagio = "validacao" | "dasa";
export const ROTULO_ESTAGIO: Record<Estagio, string> = { validacao: "Em validação (Pipek e Enter)", dasa: "Com a Dasa" };

export interface Caso {
  id: string;
  document_group_id: number | null;
  cnj: string;
  customer_id: number;
  execution_id_referencia: number | null;
  estagio: Estagio;
  validado_por_nome: string | null;
  validado_em: string | null;
  rivet_total_risco_piso: number | null;
  rivet_total_risco_teto: number | null;
  rivet_cobertura_gd: string;
  rivet_versao_premissas: string;
  rivet_premissas_as_of: string;
  rivet_alcada: { status: string; falta: string[] } | null;
  /** Section risco_encargos lida ({} = execução sem encargos; null = ainda não lida). */
  rivet_encargos: Record<string, number> | null;
  contexto: Record<string, any>;
  criado_em: string;
  atualizado_em: string;
}

export interface Pedido {
  id: string;
  caso_id: string;
  ordem: number;
  categoria: string;
  slug: string | null;
  valor_pedido: number | null;
  valor_calculado: number;
  pc: number | null;
  gd: number | null;
  gd_faixa_piso: number | null;
  gd_faixa_teto: number | null;
  cobertura_gd: number | null;
  risco_piso: number;
  risco_teto: number;
  alavancas: string;
  n_julgado: number | null;
  ic95_pp: string;
  procedencia: string;
  nao_precificada: boolean;
  motivo_nao_precificada: string | null;
  corrigido_valor_calculado: number | null;
  corrigido_pc: number | null;
  corrigido_gd: number | null;
  corrigido_motivo: string | null;
  corrigido_por_nome: string | null;
  corrigido_em: string | null;
  /** Juros cheios do cálculo para a linha; null em caso ainda não completado pelo Sincronizar. */
  juros_calculado: number | null;
  composicao: { valorPrincipal: number | null; valorReflexos: number | null; reflexos: { descricao: string; valor: number | null }[] } | null;
}

export interface Alcada {
  caso_id: string;
  valor_liberado: number;
  status: "liberada" | "aguardando_aprovacao";
  estado_politica: "nao_configurada" | "dentro" | "aprovacao_necessaria";
  motivos: string[];
  risco_piso_na_liberacao: number | null;
  risco_teto_na_liberacao: number | null;
  observacao: string | null;
  liberado_por_nome: string | null;
  liberado_em: string;
  aprovado_por_nome: string | null;
  aprovado_em: string | null;
  motivo_aprovacao: string | null;
  /** Audiência a que a alçada se refere ("AAAA-MM-DDTHH:mm:ss", Brasília), guardada na liberação. */
  audiencia_em: string | null;
  audiencia_tipo: string | null;
}

export interface Negociacao {
  contato_em: string | null;
  primeira_proposta: number | null;
  contraproposta: number | null;
  contraproposta_em: string | null;
  desfecho: "em_negociacao" | "acordo_fechado" | "sem_acordo";
  valor_fechado: number | null;
  fechado_em: string | null;
  motivo: string | null;
  atualizado_por_nome: string | null;
  atualizado_em: string | null;
}
