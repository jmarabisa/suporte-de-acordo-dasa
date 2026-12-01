// Gera data/caso_exemplo.json (modo demo e testes) a partir de uma execução real da Rivet da Dasa (template 1423).
// Entrada: o JSON de GET /executions/{id} do backoffice (salvo fora do repositório). Nome do reclamante e do advogado
// saem trocados por rótulos genéricos; o resto fica como a Rivet devolveu.
// Uso: node scripts/gerar-caso-exemplo.mjs /caminho/execucao.json 1802297
import { readFileSync, writeFileSync } from "fs";
// normalizarValor copiado do lib/sync.ts por texto (o módulo importa o banco), como em tests/sync-valor.test.mjs.
const fonteSync = readFileSync(new URL("../lib/sync.ts", import.meta.url), "utf8");
const normalizarValor = new Function("v", /export function normalizarValor\(v: unknown\): unknown \{([\s\S]*?)\n\}/.exec(fonteSync)[1]);
import { montarInfo } from "../lib/info-gerais.ts";

const [arq, idTxt] = process.argv.slice(2);
const d = JSON.parse(readFileSync(arq, "utf8"));
const execucao = Number(idTxt);
const o = {};
for (const s of d.template_outputs) o[s.section_tag] = normalizarValor(s.value);

const nomes = [o.nome_reclamante, o.metadata_plaintiff, o.advogado_reclamante, o.metadata_plaintiffs_lawyer]
  .filter((v) => typeof v === "string" && v.trim().length > 3).map((v) => v.trim());
const anonimo = (v) => {
  if (typeof v === "string") {
    let s = v;
    for (const n of nomes) s = s.split(n).join(n === o.advogado_reclamante?.trim() || n === o.metadata_plaintiffs_lawyer?.trim() ? "Advogado de exemplo" : "Reclamante de exemplo");
    return s;
  }
  if (Array.isArray(v)) return v.map(anonimo);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, anonimo(x)]));
  return v;
};

const CHAVES = ["lista_de_pedidos", "total_valor_pedido", "total_valor_calculado", "total_risco_ajustado", "total_risco_piso",
  "total_risco_teto", "total_probabilidade_de_deferimento", "total_grau_de_deferimento", "total_cobertura_do_gd",
  "risco_encargos", "versao_das_premissas", "premissas_as_of", "alcada"];
const rivet = Object.fromEntries(CHAVES.map((k) => [k, o[k] ?? null]));
const info = anonimo(montarInfo(o, execucao));
const saida = {
  fonte: `Saída real da Rivet de Suporte de Acordo da Dasa (template 1423), execução ${execucao}. Nome do reclamante e do advogado trocados por rótulos genéricos. Gerado por scripts/gerar-caso-exemplo.mjs.`,
  caso: { cnj: o.metadata_case_number, info },
  rivet: anonimo(rivet),
};
const texto = JSON.stringify(saida, null, 1);
for (const n of nomes) if (texto.includes(n)) throw new Error("nome real ainda no arquivo");
writeFileSync(new URL("../data/caso_exemplo.json", import.meta.url), texto + "\n");
console.log("ok:", saida.caso.cnj, rivet.lista_de_pedidos?.length, "pedidos,", rivet.total_risco_piso, "a", rivet.total_risco_teto);
