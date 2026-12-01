// Percorre o fluxo inteiro contra o servidor em modo demo (Postgres embutido, estado em memória).
// Uso: DEMO_MODE=true npx next start -p 3210  e depois  BASE=http://localhost:3210 node scripts/testar-fluxo-demo.mjs
// Grava no estado em memória: reinicie o servidor demo antes de rodar de novo.
const BASE = process.env.BASE || "http://localhost:3210";
// Dasa: por enquanto só a Enter valida (01/12/2026), então quem corrige e valida aqui é a Enter.
const ENTER = "enter@getenter.ai", VALIDA = ENTER, CLIENTE = "pessoa@dasa.demo", ESTRANHO = "alguem@exemplo.com";
let falhas = 0;
const ok = (rotulo, cond, det = "") => { console.log((cond ? "OK   " : "FALHA") + " " + rotulo + (det ? "  | " + det : "")); if (!cond) falhas++; };
async function api(como, caminho, metodo = "GET", corpo) {
  const sep = caminho.includes("?") ? "&" : "?";
  const r = await fetch(`${BASE}${caminho}${sep}as=${encodeURIComponent(como)}`, { method: metodo, headers: corpo ? { "Content-Type": "application/json" } : {}, body: corpo ? JSON.stringify(corpo) : undefined });
  return { status: r.status, dados: await r.json().catch(() => ({})) };
}

let r = await api(ESTRANHO, "/api/casos");
ok("e-mail de domínio desconhecido é negado", r.status === 403, r.dados.erro);

r = await api(CLIENTE, "/api/casos");
ok("Dasa não vê caso em validação", r.status === 200 && r.dados.casos.length === 0);

r = await api(VALIDA, "/api/casos");
const caso = r.dados.casos[0];
ok("Enter vê o caso de exemplo no piso e no teto", caso && caso.riscoPiso === 58157.33 && caso.riscoTeto === 92307.16, `${caso?.riscoPiso} a ${caso?.riscoTeto}`);
const id = caso.id;

r = await api(CLIENTE, `/api/casos/${id}`);
ok("Dasa não abre caso em validação", r.status === 400 || r.status === 404, r.dados.erro);

// correção: a Enter corrige o Gd da linha em faixa (horas extras) para 80% pontual
let d = (await api(VALIDA, `/api/casos/${id}`)).dados;
const he = d.linhas.find((l) => l.pedido.categoria.startsWith("Horas extras")).pedido;
r = await api(VALIDA, `/api/casos/${id}/pedidos/${he.id}`, "PUT", { gd: 0.8, motivo: "" });
ok("correção sem motivo é recusada", r.status === 400, r.dados.erro);
r = await api(VALIDA, `/api/casos/${id}/pedidos/${he.id}`, "PUT", { gd: 1.5, motivo: "teste" });
ok("Gd acima de 100% é recusado", r.status === 400, r.dados.erro);
r = await api(CLIENTE, `/api/casos/${id}/pedidos/${he.id}`, "PUT", { gd: 0.8, motivo: "teste" });
ok("Dasa não corrige", r.status >= 400);
r = await api(VALIDA, `/api/casos/${id}/pedidos/${he.id}`, "PUT", { gd: 0.8, motivo: "Gd conferido na sentença paradigma" });
ok("Enter corrige", r.status === 200, r.dados.erro);
d = (await api(VALIDA, `/api/casos/${id}`)).dados;
const l = d.linhas.find((x) => x.pedido.id === he.id).efetivo;
ok("linha corrigida: Gd pontual, piso igual ao teto", l.corrigida && l.riscoPiso === l.riscoTeto, `${l.riscoPiso}`);
ok("total reflete a correção (piso sobe, teto cai)", d.totais.riscoPiso > 58157.33 && d.totais.riscoTeto < 92307.16, `${d.totais.riscoPiso} a ${d.totais.riscoTeto}`);
r = await api(VALIDA, `/api/casos/${id}/pedidos/${he.id}`, "DELETE");
d = (await api(VALIDA, `/api/casos/${id}`)).dados;
ok("desfazer correção volta a 58.157,33 a 92.307,16", d.totais.riscoPiso === 58157.33 && d.totais.riscoTeto === 92307.16);

r = await api(CLIENTE, `/api/casos/${id}/alcada`, "POST", { acao: "liberar", valor: 10000 });
ok("alçada antes do envio é recusada", r.status >= 400, r.dados.erro);
r = await api(CLIENTE, `/api/casos/${id}/validar`, "POST");
ok("Dasa não valida", r.status >= 400);
r = await api(VALIDA, `/api/casos/${id}/validar`, "POST");
ok("Enter valida e envia", r.status === 200);
r = await api(VALIDA, `/api/casos/${id}/pedidos/${he.id}`, "PUT", { gd: 0.8, motivo: "tarde" });
ok("depois do envio a correção fica travada", r.status === 400, r.dados.erro);

r = await api(CLIENTE, "/api/casos");
ok("Dasa passa a ver o caso", r.dados.casos.length === 1);
r = await api(CLIENTE, "/api/auditoria");
ok("Dasa não vê a auditoria", r.status === 403);

// alçada com o padrão provisório (migration 005: até 100% do risco no teto sem aprovação)
r = await api(CLIENTE, `/api/casos/${id}/alcada`, "POST", { acao: "liberar", valor: 20000, observacao: "parcelado em 3x" });
ok("padrão provisório: valor dentro do risco no teto libera direto", r.status === 200 && r.dados.status === "liberada" && r.dados.estado === "dentro", JSON.stringify(r.dados));
r = await api(CLIENTE, `/api/casos/${id}/alcada`, "POST", { acao: "desfazer", motivo: "refazer com política" });
ok("desfazer alçada", r.status === 200);

// política: só a Enter configura
r = await api(CLIENTE, "/api/alcada-parametros", "PUT", { chave: "limite_valor_maximo", valor: 15000 });
ok("Dasa não configura política", r.status === 403);
r = await api(ENTER, "/api/alcada-parametros", "PUT", { chave: "limite_valor_maximo", valor: 15000 });
ok("Enter configura o parâmetro (valor de teste, não é política real)", r.status === 200);
r = await api(CLIENTE, `/api/casos/${id}/alcada`, "POST", { acao: "liberar", valor: 20000 });
ok("acima do parâmetro: aguarda aprovação da Enter", r.dados.status === "aguardando_aprovacao" && r.dados.motivos.length === 1, JSON.stringify(r.dados));
r = await api(CLIENTE, `/api/casos/${id}/alcada`, "POST", { acao: "aprovar", motivo: "x" });
ok("Dasa não aprova a própria alçada", r.status === 403);
r = await api(ENTER, `/api/casos/${id}/negociacao`, "PUT", { desfecho: "em_negociacao" });
ok("negociação não abre antes da aprovação", r.status === 400, r.dados.erro);
r = await api(ENTER, `/api/casos/${id}/alcada`, "POST", { acao: "aprovar", motivo: "Aprovado pela diretoria" });
ok("Enter aprova", r.status === 200);

// negociação
r = await api(CLIENTE, `/api/casos/${id}/negociacao`, "PUT", { desfecho: "em_negociacao" });
ok("Dasa não registra negociação", r.status === 403);
r = await api(ENTER, `/api/casos/${id}/negociacao`, "PUT", { contato_em: "2026-11-12", primeira_proposta: 12000, desfecho: "em_negociacao" });
ok("Enter registra contato e proposta", r.status === 200, r.dados.erro);
r = await api(ENTER, `/api/casos/${id}/negociacao`, "PUT", { desfecho: "acordo_fechado", valor_fechado: 25000, fechado_em: "2026-11-20" });
ok("valor fechado acima da alçada é recusado", r.status === 400, r.dados.erro);
r = await api(ENTER, `/api/casos/${id}/negociacao`, "PUT", { desfecho: "acordo_fechado", valor_fechado: 18000, fechado_em: "2026-11-20" });
ok("acordo fechado dentro da alçada", r.status === 200, r.dados.erro);
r = await api(CLIENTE, `/api/casos/${id}/alcada`, "POST", { acao: "desfazer", motivo: "x" });
ok("com acordo fechado não desfaz a alçada", r.status === 400, r.dados.erro);

r = await api(CLIENTE, "/api/alcadas");
ok("lista de alçadas com risco no piso e no teto", r.dados.linhas.length === 1 && r.dados.linhas[0].riscoPisoAtual === 58157.33 && r.dados.linhas[0].riscoTetoAtual === 92307.16);
r = await api(ENTER, "/api/auditoria");
const acoes = r.dados.eventos.map((e) => e.acao);
for (const a of ["caso_entrou", "correcao_pedido", "correcao_desfeita", "risco_liberado", "alcada_liberada", "alcada_desfeita", "alcada_parametro", "alcada_aguardando_aprovacao", "alcada_aprovada", "negociacao"]) ok(`auditoria registra ${a}`, acoes.includes(a));
r = await api(ENTER, "/api/sync", "POST", {});
ok("sync no demo não toca a plataforma", r.dados.ok === false && /demo/i.test(r.dados.erro || ""));

console.log(falhas === 0 ? "\nFLUXO OK" : `\n${falhas} FALHA(S)`);
process.exit(falhas ? 1 : 0);
