// "Insalubridade: laudos" do caso, lido das sections que a Rivet da Dasa grava na execução (template 1423),
// as mesmas que o app da Verzani lê do 1145 (TAGS_LAUDOS em lib/caso-detalhes.ts de lá; cartão LaudosPorGrau).
// Módulo puro. Formato conferido nas execuções 1710989, 1710990 e 1710855 (14/11/2026):
//  - listas "CNJ (dd/mm/aaaa · grau máximo), CNJ (...)", sem o próprio processo (semProprioProcesso na Rivet);
//  - contagens "52" e "31", ou "não consultado" quando a execução é anterior ao banco de laudos embutido;
//  - laudo do próprio processo "grau máximo · 05/10/2026", "não constatada · ...", ou vazio.
// A contagem da Rivet inclui o laudo do próprio processo e a lista não (1710989: 52 contra 51 itens). Por isso a tela
// conta pela lista, como a Verzani.

export const TAGS_LAUDOS = [
  "insalubridade_local_de_trabalho",
  "insalubridade_laudos_favoraveis", "insalubridade_processos_favoraveis",
  "insalubridade_laudos_desfavoraveis", "insalubridade_processos_desfavoraveis",
  "insalubridade_laudo_proprio",
] as const;

export type ChaveGrau = "maximo" | "medio" | "minimo" | "nao_constatada" | "sem_grau";
export interface GrupoLaudos { chave: ChaveGrau; rotulo: string; itens: { cnj: string; data: string }[] }

export interface Laudos {
  localTrabalho: string | null;
  /** false quando a execução saiu com "não consultado" (antes do banco de laudos na Rivet). */
  bancoConsultado: boolean;
  favoraveisLista: string[];
  desfavoraveisLista: string[];
  /** "grau máximo · 05/10/2026", "não constatada · ...". */
  laudoProprio: string | null;
}

function texto(v: unknown): string | null {
  if (v == null) return null;
  const s = (typeof v === "string" ? v : typeof v === "number" ? String(v) : "").trim();
  return s === "" ? null : s;
}

/** Mesma separação da Rivet (semProprioProcesso): vírgula seguida de dígito. */
const lista = (v: unknown): string[] => (texto(v) ?? "").split(/,\s*(?=\d)/).map((x) => x.trim()).filter(Boolean);

/** Monta os laudos a partir das tags da execução. null quando a execução não traz nada de laudo. */
export function montarLaudos(tags: Record<string, unknown>): Laudos | null {
  const localTrabalho = texto(tags.insalubridade_local_de_trabalho);
  const laudoProprio = texto(tags.insalubridade_laudo_proprio);
  const favoraveisLista = lista(tags.insalubridade_processos_favoraveis);
  const desfavoraveisLista = lista(tags.insalubridade_processos_desfavoraveis);
  const contagens = [texto(tags.insalubridade_laudos_favoraveis), texto(tags.insalubridade_laudos_desfavoraveis)];
  // Contagem que não é número ("não consultado") = banco não consultado. Vazio também não prova consulta.
  const bancoConsultado = contagens.every((c) => c != null && /^\d+$/.test(c));
  if (!localTrabalho && !laudoProprio && !favoraveisLista.length && !desfavoraveisLista.length && !bancoConsultado) return null;
  return { localTrabalho, bancoConsultado, favoraveisLista, desfavoraveisLista, laudoProprio };
}

/**
 * Número de processo na máscara padrão. A base de laudos traz variações: "10003476120265020054" (sem máscara) e
 * "1002037 - 31. 2025. 5. 02. 0032" (com espaços), ambos na 1710989. Só mexe quando sobram exatamente os 20 dígitos
 * do CNJ e nada além de traço, ponto e espaço; o resto fica como veio.
 */
export function mascararCnj(s: string): string {
  const t = s.trim();
  if (!/^[\d\s.-]+$/.test(t)) return t;
  const m = /^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/.exec(t.replace(/\D/g, ""));
  return m ? `${m[1]}-${m[2]}.${m[3]}.${m[4]}.${m[5]}.${m[6]}` : t;
}

/**
 * Agrupa as duas listas pelo grau que o perito constatou (Verzani, agruparLaudosPorGrau em lib/calc.ts, decisão de
 * 02/10/2026): favorável e desfavorável são relativos ao grau pedido e confundem a leitura. Máximo, médio e não
 * constatada sempre aparecem; mínimo e "sem grau informado" só quando há laudo.
 */
export function agruparLaudosPorGrau(listas: string[][]): GrupoLaudos[] {
  const grupos: GrupoLaudos[] = [
    { chave: "maximo", rotulo: "Grau máximo", itens: [] },
    { chave: "medio", rotulo: "Grau médio", itens: [] },
    { chave: "minimo", rotulo: "Grau mínimo", itens: [] },
    { chave: "nao_constatada", rotulo: "Não constatada", itens: [] },
    { chave: "sem_grau", rotulo: "Sem grau informado", itens: [] },
  ];
  const porChave = new Map(grupos.map((g) => [g.chave, g]));
  for (const t of listas.flat()) {
    // "CNJ (data · grau)"; o CNJ pode vir com espaços (ver mascararCnj), então tudo antes do último parêntese.
    const m = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(t.trim());
    const cnj = mascararCnj(m ? m[1] : t.trim());
    const partes = m ? m[2].split("·").map((p) => p.trim()).filter(Boolean) : [];
    let chave: ChaveGrau = "sem_grau";
    const resto: string[] = [];
    for (const p of partes) {
      const n = p.toLowerCase();
      if (n === "grau máximo") chave = "maximo";
      else if (n === "grau médio") chave = "medio";
      else if (n === "grau mínimo") chave = "minimo";
      else if (n === "não constatada") chave = "nao_constatada";
      else resto.push(p);
    }
    porChave.get(chave)!.itens.push({ cnj, data: resto.join(" · ") });
  }
  return grupos.filter((g) => g.itens.length > 0 || ["maximo", "medio", "nao_constatada"].includes(g.chave));
}

/**
 * O que o laudo do próprio processo faz no risco, como está na Rivet 1423 (nó do deságio, regra v34 herdada da 1145):
 * não constatada = Pc 0%; constatada = Pc 100%, Gd 100% se o grau do laudo for igual ou maior que o pedido, senão
 * grau do laudo dividido pelo pedido.
 */
export function efeitoDoLaudoProprio(laudoProprio: string): string {
  return laudoProprio.toLowerCase().startsWith("não constatada")
    ? "A perícia deste processo não constatou insalubridade: a linha de insalubridade fica com Pc 0%."
    : "A perícia deste processo decide a linha de insalubridade: Pc 100%, e Gd 100% quando o grau do laudo é igual ou maior que o pedido (menor: grau do laudo dividido pelo grau pedido).";
}

/** O cartão só aparece quando o caso tem pedido de insalubridade (Verzani, filtrarLaudosPorPedidos). */
export const temPedidoInsalubridade = (categorias: string[]): boolean => categorias.some((c) => /insalubridade/i.test(c));
