import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { montarLaudos, agruparLaudosPorGrau, mascararCnj, efeitoDoLaudoProprio, temPedidoInsalubridade, TAGS_LAUDOS } from "../lib/laudos.ts";
import { montarInfo, TAGS_INFO } from "../lib/info-gerais.ts";

// Sections insalubridade_* das execuções 1710989 (Nove de Julho, laudo próprio), 1710990 (Diadema, sem laudo próprio)
// e 1710855 (anterior ao banco de laudos), lidas pela Core API em 16/11/2026.
const REAIS = JSON.parse(readFileSync(new URL("./fixtures/laudos_execucoes_reais.json", import.meta.url), "utf8"));

test("1710989: banco consultado, listas sem o próprio processo, laudo próprio lido", () => {
  const l = montarLaudos(REAIS["1710989"]);
  assert.equal(l.bancoConsultado, true);
  assert.match(l.localTrabalho, /^Hospital Nove de Julho/);
  assert.equal(l.laudoProprio, "grau máximo · 05/10/2026");
  // A Rivet conta 52 favoráveis com o próprio processo; a lista traz 51 sem ele. A tela conta pela lista.
  assert.equal(REAIS["1710989"].insalubridade_laudos_favoraveis, "52");
  assert.equal(l.favoraveisLista.length, 51);
  assert.equal(l.desfavoraveisLista.length, 31);
});

test("agrupamento por grau: nenhum laudo some, e o grau de cada grupo é o do próprio item", () => {
  const l = montarLaudos(REAIS["1710989"]);
  const grupos = agruparLaudosPorGrau([l.favoraveisLista, l.desfavoraveisLista]);
  assert.equal(grupos.reduce((s, g) => s + g.itens.length, 0), 51 + 31);
  const todos = [...l.favoraveisLista, ...l.desfavoraveisLista];
  const conta = (g) => todos.filter((t) => t.includes(`· ${g})`)).length;
  assert.equal(grupos.find((g) => g.chave === "maximo").itens.length, conta("grau máximo"));
  assert.equal(grupos.find((g) => g.chave === "medio").itens.length, conta("grau médio"));
  assert.equal(grupos.find((g) => g.chave === "nao_constatada").itens.length, conta("não constatada"));
  for (const g of grupos) for (const it of g.itens) assert.match(it.cnj, /^\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}$/, it.cnj);
  assert.ok(grupos.every((g) => g.itens.every((it) => /^\d{2}\/\d{2}\/\d{4}$/.test(it.data))));
});

test("CNJ sem máscara ou com espaços (vieram assim na 1710989) ganha a máscara; o resto fica como veio", () => {
  assert.equal(mascararCnj("10003476120265020054"), "1000347-61.2026.5.02.0054");
  assert.equal(mascararCnj("1000347-61.2026.5.02.0054"), "1000347-61.2026.5.02.0054");
  assert.equal(mascararCnj("abc"), "abc");
  assert.equal(mascararCnj("1002037 - 31. 2025. 5. 02. 0032"), "1002037-31.2025.5.02.0032");
  assert.equal(mascararCnj("123"), "123");
});

test("1710990: sem laudo próprio", () => {
  const l = montarLaudos(REAIS["1710990"]);
  assert.equal(l.laudoProprio, null);
  assert.equal(l.bancoConsultado, true);
  assert.equal(l.favoraveisLista.length, 13);
  assert.equal(l.desfavoraveisLista.length, 24);
});

test("1710855: 'não consultado' não vira zero laudos", () => {
  const l = montarLaudos(REAIS["1710855"]);
  assert.equal(l.bancoConsultado, false);
  assert.deepEqual(l.favoraveisLista, []);
  assert.equal(l.laudoProprio, "grau máximo · 05/10/2026");
});

test("execução sem nada de laudo devolve null; contagem vazia não prova consulta", () => {
  assert.equal(montarLaudos({}), null);
  assert.equal(montarLaudos({ insalubridade_laudos_favoraveis: "", insalubridade_laudos_desfavoraveis: "" }), null);
  assert.equal(montarLaudos({ insalubridade_laudos_favoraveis: "0", insalubridade_laudos_desfavoraveis: "0" }).bancoConsultado, true);
});

test("efeito do laudo próprio segue a regra da Rivet (Pc 0% se não constatada; senão Pc 100%)", () => {
  assert.match(efeitoDoLaudoProprio("não constatada · 01/02/2026"), /Pc 0%/);
  assert.match(efeitoDoLaudoProprio("grau médio · 01/02/2026"), /Pc 100%/);
});

test("cartão só com pedido de insalubridade", () => {
  assert.equal(temPedidoInsalubridade(["Adicional de insalubridade 40%", "FGTS 8%"]), true);
  assert.equal(temPedidoInsalubridade(["Horas extras 50%"]), false);
});

test("informações gerais leem as tags de laudo e sempre gravam a chave laudos (o preenchimento não repete)", () => {
  for (const t of TAGS_LAUDOS) assert.ok(TAGS_INFO.includes(t), t);
  assert.ok("laudos" in montarInfo({}, 1));
  assert.equal(montarInfo({}, 1).laudos, null);
  assert.equal(montarInfo(REAIS["1710990"], 1710990).laudos.favoraveisLista.length, 13);
});

test("banco: o preenchimento (lib/sync.ts) completa caso sem info ou sem laudos e não mexe no resto", async () => {
  const pg = new PGlite();
  await pg.exec(`create table c (id int primary key, contexto jsonb not null default '{}'::jsonb)`);
  await pg.exec(`insert into c values (1, '{}'), (2, '{"info":{"reclamante":"A"}}'), (3, '{"info":{"reclamante":"B","laudos":null}}'), (4, '{"outra":1}')`);
  const { rows: tem } = await pg.query(`select id, coalesce((contexto->'info') ? 'laudos', false) as tem_info from c order by id`);
  assert.deepEqual(tem.map((r) => r.tem_info), [false, false, true, false]);
  const UPD = `update c set contexto = contexto || jsonb_build_object('info', $2::jsonb)
              where id = $1 and not coalesce((contexto->'info') ? 'laudos', false) returning id`;
  const novo = JSON.stringify({ reclamante: "X", laudos: null });
  const feitos = [];
  for (const id of [1, 2, 3, 4]) feitos.push((await pg.query(UPD, [id, novo])).rows.length);
  assert.deepEqual(feitos, [1, 1, 0, 1]);
  const { rows } = await pg.query(`select contexto from c where id = 4`);
  assert.equal(rows[0].contexto.outra, 1, "outras chaves do contexto ficam");
});
