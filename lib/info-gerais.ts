// "Informações gerais" e "Resumo do processo" do caso, lidos das sections que a Rivet da Dasa grava na
// execução (black_pearl.template_output, template 1423). Mesmas tags que o app da Verzani lê do 1145
// (lib/caso-detalhes.ts de lá): o 1423 tem as mesmas sections. Conferido na execução 1710855 (14/11/2026).
// Módulo puro: recebe as tags já lidas e devolve o que a tela mostra. Nada é deduzido além de formatar.
import { TAGS_LAUDOS, montarLaudos, type Laudos } from "./laudos.ts";

/** Tags lidas da execução. Valor vazio ou ausente vira null e a tela mostra "—". */
export const TAGS_INFO = [
  "nome_reclamante", "metadata_plaintiff",
  "data_de_admissao", "data_de_demissao", "meses_trabalhados", "regime_do_contrato",
  "situacao_de_saida", "ultimo_salario_base", "setor_reclamante", "cargo_reclamante",
  "insalubridade_grau_recebido", "advogado_reclamante",
  "metadata_court_division", "metadata_court",
  "resumo_do_caso",
  ...TAGS_LAUDOS,
] as const;

export interface InfoGerais {
  reclamante: string | null;
  dataAdmissao: string | null;
  dataDemissao: string | null;
  tempoTrabalhado: string | null;
  regimeJornada: string | null;
  situacaoSaida: string | null;
  ultimoSalario: string | null;
  ultimoSetor: string | null;
  funcao: string | null;
  grauInsalubridadeRecebido: string | null;
  advogadoParteAutora: string | null;
  vara: string | null;
  resumo: string | null;
  /** Banco de laudos de insalubridade (lib/laudos.ts). Ausente em contexto gravado antes de 16/11/2026. */
  laudos?: Laudos | null;
  /** Execução de onde as informações saíram (a mesma dos pedidos na tela). */
  execucao: number | null;
}

function texto(v: unknown): string | null {
  if (v == null) return null;
  const s = (typeof v === "string" ? v : typeof v === "number" ? String(v) : "").trim();
  return s === "" ? null : s;
}

/** "rescisão indireta" vira "Rescisão indireta". Só a primeira letra muda. */
function primeiraMaiuscula(s: string | null): string | null {
  return s ? s.charAt(0).toLocaleUpperCase("pt-BR") + s.slice(1) : null;
}

/** meses_trabalhados vem como número inteiro de meses ("119"). Sai "9 anos e 11 meses"; fora de inteiro, null. */
export function tempoTrabalhado(meses: unknown): string | null {
  const s = texto(meses);
  if (s == null || !/^\d+$/.test(s)) return null;
  const n = Number(s);
  const anos = Math.floor(n / 12), resto = n % 12;
  const m = (k: number) => `${k} ${k === 1 ? "mês" : "meses"}`;
  const a = (k: number) => `${k} ${k === 1 ? "ano" : "anos"}`;
  if (anos === 0) return m(resto);
  return resto === 0 ? a(anos) : `${a(anos)} e ${m(resto)}`;
}

/** Monta as informações a partir das tags da execução (valores já sem as aspas do JSON). */
export function montarInfo(tags: Record<string, unknown>, execucao: number | null): InfoGerais {
  const divisao = texto(tags.metadata_court_division), tribunal = texto(tags.metadata_court);
  return {
    reclamante: texto(tags.nome_reclamante) ?? texto(tags.metadata_plaintiff),
    dataAdmissao: texto(tags.data_de_admissao),
    dataDemissao: texto(tags.data_de_demissao),
    tempoTrabalhado: tempoTrabalhado(tags.meses_trabalhados),
    regimeJornada: texto(tags.regime_do_contrato),
    situacaoSaida: primeiraMaiuscula(texto(tags.situacao_de_saida)),
    ultimoSalario: texto(tags.ultimo_salario_base),
    ultimoSetor: texto(tags.setor_reclamante),
    funcao: texto(tags.cargo_reclamante),
    grauInsalubridadeRecebido: texto(tags.insalubridade_grau_recebido),
    advogadoParteAutora: texto(tags.advogado_reclamante),
    vara: divisao && tribunal ? `${divisao} · ${tribunal}` : divisao ?? tribunal,
    resumo: texto(tags.resumo_do_caso),
    laudos: montarLaudos(tags),
    execucao,
  };
}

/** Lê o que está gravado no contexto do caso; caso antigo (sem a chave) devolve null. */
export function infoDoContexto(contexto: unknown): InfoGerais | null {
  const i = (contexto as any)?.info;
  return i && typeof i === "object" ? (i as InfoGerais) : null;
}
