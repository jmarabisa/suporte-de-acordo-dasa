import type { ClienteBanco } from "./db";
import type { UsuarioAtual } from "./auth";

export type AcaoEvento =
  | "caso_entrou" | "execucao_atualizada"
  | "correcao_pedido" | "correcao_desfeita"
  | "risco_liberado" | "devolvido" | "risco_revogado"
  | "alcada_liberada" | "alcada_aguardando_aprovacao" | "alcada_aprovada" | "alcada_recusada"
  | "alcada_desfeita" | "recusa_desfeita"
  | "negociacao" | "alcada_parametro"
  | "audiencia_corrigida" | "audiencia_correcao_removida";

export const ROTULO_ACAO: Record<AcaoEvento, string> = {
  caso_entrou: "Caso entrou no app",
  execucao_atualizada: "Pedidos atualizados por execução nova",
  correcao_pedido: "Correção da Enter num pedido",
  correcao_desfeita: "Correção desfeita",
  risco_liberado: "Risco validado e enviado à Dasa",
  devolvido: "Devolvido para correção",
  risco_revogado: "Liberação do risco revogada pela Enter",
  alcada_liberada: "Alçada liberada",
  alcada_aguardando_aprovacao: "Alçada aguardando aprovação da Enter",
  alcada_aprovada: "Alçada aprovada pela Enter",
  alcada_recusada: "Alçada recusada",
  alcada_desfeita: "Liberação da alçada desfeita",
  recusa_desfeita: "Recusa desfeita",
  negociacao: "Negociação atualizada",
  alcada_parametro: "Parâmetro da política de alçada alterado",
  audiencia_corrigida: "Audiência corrigida pela Enter",
  audiencia_correcao_removida: "Correção da audiência removida (volta a valer o monitoramento)",
};

export type AutorEvento = UsuarioAtual | null;

/** Registra na transação da própria ação: se o registro falhar, a ação também não acontece. */
export async function registrarEvento(
  c: ClienteBanco,
  d: { casoId?: string | null; cnj?: string | null; acao: AcaoEvento; motivo?: string | null; antes?: unknown; depois?: unknown; autor: AutorEvento }
): Promise<void> {
  const j = (v: unknown) => (v === undefined ? null : JSON.stringify(v));
  await c.query(
    `insert into ai_deployment.dasa_acordo_eventos (caso_id, cnj, acao, motivo, antes, depois, autor, autor_grupo, via_preview)
     values ($1, coalesce($2, (select cnj from ai_deployment.dasa_acordo_casos where id = $1)), $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9)`,
    [d.casoId ?? null, d.cnj ?? null, d.acao, d.motivo ?? null, j(d.antes), j(d.depois),
     d.autor?.id ?? null, d.autor?.grupoReal ?? "sistema", d.autor ? d.autor.grupo !== d.autor.grupoReal : false]
  );
  console.info(`[evento] ${d.acao} ${d.cnj ?? d.casoId ?? ""} por ${d.autor ? d.autor.email : "sistema"}`);
}
