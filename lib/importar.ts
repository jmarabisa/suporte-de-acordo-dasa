// Entrada de um caso no app a partir da saída da Rivet (ai_reasons). Usado pelo sync e pela semente do demo.
import type { ClienteBanco } from "./db";
import { registrarEvento, type AutorEvento } from "./eventos";
import { lerAlcadaRivet, lerListaDePedidos, type LinhaRivet } from "./rivet";
import { parseMoeda } from "./formato";
import { deveImportar } from "./regra-sync";
import { lerEncargosRivet } from "./encargos";
export { lerEncargosRivet };

export interface SaidaRivet {
  lista_de_pedidos?: LinhaRivet[];
  total_risco_piso?: string | number;
  total_risco_teto?: string | number;
  total_cobertura_do_gd?: string;
  versao_das_premissas?: string;
  premissas_as_of?: string;
  alcada?: any;
  /** Section risco_encargos (honorários e custas cheios do cálculo, e a conta da Rivet). */
  risco_encargos?: any;
}


export interface EntradaCaso {
  cnj: string;
  documentGroupId: number | null;
  customerId: number;
  executionId: number | null;
  saida: SaidaRivet;
  contexto?: Record<string, unknown>;
  autor: AutorEvento;
  /** Sync: confere de novo, com a linha travada, que o caso ainda pode ser trocado (estágio e execução). */
  soSeAtualizavel?: boolean;
}

export async function importarCaso(c: ClienteBanco, e: EntradaCaso): Promise<{ casoId: string; novo: boolean; correcoesPerdidas: number; ignorado?: boolean }> {
  const linhas = lerListaDePedidos(e.saida.lista_de_pedidos);
  const alcada = lerAlcadaRivet(e.saida.alcada);
  const campos = [
    e.documentGroupId, e.customerId, e.executionId,
    parseMoeda(e.saida.total_risco_piso ?? ""), parseMoeda(e.saida.total_risco_teto ?? ""),
    e.saida.total_cobertura_do_gd ?? "", e.saida.versao_das_premissas ?? "", e.saida.premissas_as_of ?? "",
    alcada ? JSON.stringify(alcada) : null, JSON.stringify(e.contexto ?? {}), JSON.stringify(lerEncargosRivet(e.saida.risco_encargos)),
  ];

  const { rows: ex } = await c.query(`select id, estagio, execution_id_referencia from ai_deployment.dasa_acordo_casos where cnj = $1 for update`, [e.cnj]);
  // Entre a leitura do sync e esta transação alguém pode ter validado e enviado o caso.
  if (ex[0] && e.soSeAtualizavel && e.executionId != null && !deveImportar(ex[0], e.executionId)) {
    return { casoId: ex[0].id, novo: false, correcoesPerdidas: 0, ignorado: true };
  }
  let casoId: string, novo = false, correcoesPerdidas = 0;
  if (ex[0]) {
    casoId = ex[0].id;
    const { rows: cp } = await c.query(
      `select count(*)::int as n from ai_deployment.dasa_acordo_pedidos where caso_id = $1
        and (corrigido_valor_calculado is not null or corrigido_pc is not null or corrigido_gd is not null)`, [casoId]);
    correcoesPerdidas = cp[0].n;
    await c.query(
      `update ai_deployment.dasa_acordo_casos set document_group_id = $2, customer_id = $3, execution_id_referencia = $4,
         rivet_total_risco_piso = $5, rivet_total_risco_teto = $6, rivet_cobertura_gd = $7, rivet_versao_premissas = $8,
         rivet_premissas_as_of = $9, rivet_alcada = $10::jsonb, contexto = $11::jsonb, rivet_encargos = $12::jsonb, atualizado_em = now() where id = $1`,
      [casoId, ...campos]
    );
    await c.query(`delete from ai_deployment.dasa_acordo_pedidos where caso_id = $1`, [casoId]);
  } else {
    novo = true;
    const { rows } = await c.query(
      `insert into ai_deployment.dasa_acordo_casos
         (cnj, document_group_id, customer_id, execution_id_referencia, rivet_total_risco_piso, rivet_total_risco_teto,
          rivet_cobertura_gd, rivet_versao_premissas, rivet_premissas_as_of, rivet_alcada, contexto, rivet_encargos)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12::jsonb) returning id`,
      [e.cnj, ...campos]
    );
    casoId = rows[0].id;
  }
  let ordem = 0;
  for (const l of linhas) {
    await c.query(
      `insert into ai_deployment.dasa_acordo_pedidos
         (caso_id, ordem, categoria, slug, valor_pedido, valor_calculado, pc, gd, gd_faixa_piso, gd_faixa_teto, cobertura_gd,
          risco_piso, risco_teto, alavancas, n_julgado, ic95_pp, procedencia, nao_precificada, motivo_nao_precificada,
          juros_calculado, composicao)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21::jsonb)`,
      [casoId, ordem++, l.categoria, l.slug, l.valorPedido, l.valorCalculado, l.pc, l.gd, l.gdFaixaPiso, l.gdFaixaTeto, l.coberturaGd,
       l.riscoPiso, l.riscoTeto, l.alavancas, l.nJulgado, l.ic95Pp, l.procedencia, l.naoPrecificada, l.motivoNaoPrecificada,
       l.jurosCalculado, l.composicao ? JSON.stringify(l.composicao) : null]
    );
  }
  await registrarEvento(c, {
    casoId, cnj: e.cnj, acao: novo ? "caso_entrou" : "execucao_atualizada", autor: e.autor,
    depois: { execucao: e.executionId, linhas: linhas.length, versao_das_premissas: e.saida.versao_das_premissas ?? "" },
    antes: novo ? undefined : { correcoes_perdidas: correcoesPerdidas },
  });
  return { casoId, novo, correcoesPerdidas };
}
