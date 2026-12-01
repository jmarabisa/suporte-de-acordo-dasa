import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import { brl, pct } from "./formato";
import { agruparLaudosPorGrau, efeitoDoLaudoProprio, type Laudos } from "./laudos";
import { dataHoraAudiencia } from "./audiencia";
import type { InfoGerais } from "./info-gerais";

/**
 * Proposta de acordo em PDF. Porte do lib/pdf.ts do app da Verzani (pdfkit, puro JS, sem binário externo), com o layout
 * dela: cabeçalho com o logo, informações gerais em grade, resumo do processo, cartões do resumo financeiro, memória de
 * cálculo com zebra, laudos de insalubridade, cartão da alçada e rodapé com paginação.
 * Diferenças da Dasa: o risco é faixa (piso a teto, Gd em faixa) e a alçada guarda a audiência a que se refere.
 *
 * Achado da Verzani (24/09/2026): depois de posicionar texto com x e y explícitos, o pdfkit deixa `doc.x` preso na última
 * posição e o próximo `.text()` sem x herda o x errado. Toda chamada de texto aqui passa x e y, e o layout avança um
 * cursor próprio (`y`) pela altura real (`heightOfString`).
 */

export interface LinhaProposta {
  texto: string;
  valorPedido: number | null;
  valorCalculado: number;
  pc: number | null;
  gd: number | null;
  gdFaixaPiso: number | null;
  gdFaixaTeto: number | null;
  riscoPiso: number;
  riscoTeto: number;
  naoPrecificada: boolean;
  corrigida: boolean;
}

interface Encargos { riscoVerbas: number; jurosEsperado: number; honorariosEsperado: number; custasEsperado: number; total: number }

export interface DadosProposta {
  cnj: string;
  info: InfoGerais | null;
  audiencia: { em: string; tipo: string | null } | null;
  linhas: LinhaProposta[];
  totais: { valorPedido: number | null; valorCalculado: number; riscoPiso: number; riscoTeto: number };
  encargos: { piso: Encargos; teto: Encargos } | null;
  laudos: Laudos | null;
  alcada: { valor: number; liberadoPor: string; liberadoEm: string; observacao: string | null; audiencia: string | null; aguardandoAprovacao: boolean } | null;
}

const COR = {
  texto: "#171717", secundario: "#525252", terciario: "#8A8A8A", borda: "#E5E5E5", fundo: "#FAFAFA", fundo2: "#F5F5F5",
  marca: "#E38D1F", marcaFundo: "#FDF4E8", marcaTexto: "#B8690C",
};
const MARGEM = 48;
const RAIO = 6;

/** Geist, embarcada de assets/fonts (licença OFL). Sem os arquivos no deploy, cai para Helvetica em vez de quebrar. */
function registrarFontes(doc: PDFKit.PDFDocument) {
  const dir = path.join(process.cwd(), "assets", "fonts");
  const arquivos = { regular: "Geist-Regular.ttf", semibold: "Geist-SemiBold.ttf", bold: "Geist-Bold.ttf", mono: "GeistMono-Regular.ttf" };
  try {
    for (const [nome, arq] of Object.entries(arquivos)) doc.registerFont(nome, fs.readFileSync(path.join(dir, arq)));
    return { regular: "regular", semibold: "semibold", bold: "bold", mono: "mono" };
  } catch {
    return { regular: "Helvetica", semibold: "Helvetica-Bold", bold: "Helvetica-Bold", mono: "Courier" };
  }
}

let logoPaths: { d: string; regra: "nonzero" | "even-odd" }[] | null = null;
function carregarLogo() {
  if (logoPaths) return logoPaths;
  try {
    const svg = fs.readFileSync(path.join(process.cwd(), "public", "assets", "cover-logo.svg"), "utf8");
    logoPaths = Array.from(svg.matchAll(/<path\b[^>]*>/g)).flatMap((m) => {
      const d = /\sd="([^"]+)"/.exec(m[0])?.[1];
      return d ? [{ d, regra: /fill-rule="evenodd"/.test(m[0]) ? ("even-odd" as const) : ("nonzero" as const) }] : [];
    });
  } catch {
    logoPaths = [];
  }
  return logoPaths;
}

const faixa = (piso: number, teto: number) => (Math.abs(teto - piso) < 0.005 ? brl(piso) : `${brl(piso)}\na ${brl(teto)}`);
const faixaUmaLinha = (piso: number, teto: number) => (Math.abs(teto - piso) < 0.005 ? brl(piso) : `${brl(piso)} a ${brl(teto)}`);
const pctCurto = (f: number) => pct(f).replace(/\s/g, "");

export async function gerarPdfProposta(dados: DadosProposta): Promise<Buffer> {
  const { cnj, info, audiencia, linhas, totais, encargos, laudos, alcada } = dados;

  const doc = new PDFDocument({ size: "A4", margins: { top: MARGEM, bottom: MARGEM, left: MARGEM, right: MARGEM }, bufferPages: true });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const pronto = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));

  const F = registrarFontes(doc);
  const largura = doc.page.width - MARGEM * 2;
  const TOPO_CONTEUDO = MARGEM + 34;
  const FUNDO = doc.page.height - MARGEM - 16;
  let y = TOPO_CONTEUDO;

  type OpcTexto = { fonte?: string; tamanho?: number; cor?: string; align?: "left" | "right" | "center"; espaco?: number; lineGap?: number };
  function alturaTexto(t: string, w: number, o: OpcTexto = {}) {
    doc.font(o.fonte ?? F.regular).fontSize(o.tamanho ?? 10);
    return doc.heightOfString(t, { width: w, align: o.align ?? "left", characterSpacing: o.espaco ?? 0, lineGap: o.lineGap ?? 0 });
  }
  function texto(t: string, x: number, yy: number, w: number, o: OpcTexto = {}) {
    const h = alturaTexto(t, w, o);
    doc.font(o.fonte ?? F.regular).fontSize(o.tamanho ?? 10).fillColor(o.cor ?? COR.texto)
      .text(t, x, yy, { width: w, align: o.align ?? "left", characterSpacing: o.espaco ?? 0, lineGap: o.lineGap ?? 0 });
    doc.x = MARGEM;
    return h;
  }
  function rotulo(t: string, x: number, yy: number, w: number, cor = COR.terciario) {
    return texto(t.toUpperCase(), x, yy, w, { fonte: F.mono, tamanho: 6.5, cor, espaco: 0.6 });
  }
  function cabecalho() {
    const logo = carregarLogo();
    if (logo.length > 0) {
      doc.save(); doc.translate(MARGEM, MARGEM - 4); doc.scale(11 / 48);
      for (const p of logo) doc.path(p.d).fill(COR.texto, p.regra);
      doc.restore();
    } else {
      texto("ENTER", MARGEM, MARGEM - 5, 80, { fonte: F.bold, tamanho: 11 });
    }
    rotulo("Suporte de acordo · Dasa", MARGEM + 80, MARGEM - 1, 260);
    texto("PROPOSTA DE ACORDO", MARGEM + largura - 160, MARGEM - 1, 160, { fonte: F.mono, tamanho: 6.5, cor: COR.terciario, espaco: 0.6, align: "right" });
    doc.moveTo(MARGEM, MARGEM + 16).lineTo(MARGEM + largura, MARGEM + 16).lineWidth(0.5).strokeColor(COR.borda).stroke();
  }
  function novaPagina() { doc.addPage(); cabecalho(); y = TOPO_CONTEUDO; }
  function garantir(h: number) { if (y + h > FUNDO) novaPagina(); }
  function secao(numero: string, titulo: string, proximo = 40) {
    garantir(42 + proximo);
    y += 14;
    texto(numero, MARGEM, y + 1.5, 20, { fonte: F.semibold, tamanho: 8.5, cor: COR.marca });
    texto(titulo, MARGEM + 20, y, largura - 20, { fonte: F.semibold, tamanho: 11 });
    y += 18;
    doc.moveTo(MARGEM, y).lineTo(MARGEM + largura, y).lineWidth(0.5).strokeColor(COR.borda).stroke();
    y += 10;
  }
  function caixa(x: number, yy: number, w: number, h: number, fundo: string, borda: string) {
    doc.roundedRect(x, yy, w, h, RAIO).lineWidth(0.6).fillAndStroke(fundo, borda);
  }

  // Título
  cabecalho();
  y += 4;
  y += texto(info?.reclamante ?? cnj, MARGEM, y, largura, { fonte: F.bold, tamanho: 20 }) + 4;
  // Sem reclamante lido, o título já é o CNJ: a linha de baixo fica só com a vara.
  const sub = [info?.reclamante ? cnj : null, info?.vara].filter(Boolean).join("   ·   ");
  if (sub) y += texto(sub, MARGEM, y, largura, { fonte: F.mono, tamanho: 8.5, cor: COR.secundario }) + 4;

  // 01 Informações gerais
  secao("01", "Informações gerais");
  {
    const campos: [string, string][] = [
      ["Data de admissão", info?.dataAdmissao ?? "—"],
      ["Data de demissão", info?.dataDemissao ?? "—"],
      ["Tempo trabalhado", info?.tempoTrabalhado ?? "—"],
      ["Regime de jornada", info?.regimeJornada ?? "—"],
      ["Último salário base", info?.ultimoSalario ?? "—"],
      ["Último setor", info?.ultimoSetor ?? "—"],
      ["Função", info?.funcao ?? "—"],
      ["Grau de insalubridade recebido", info?.grauInsalubridadeRecebido || "—"],
      ["Tipo de rescisão", info?.situacaoSaida ?? "—"],
      ["Advogado da parte autora", info?.advogadoParteAutora ?? "—"],
      ["Audiência", audiencia ? dataHoraAudiencia(audiencia.em) + (audiencia.tipo ? ` (${audiencia.tipo})` : "") : "—"],
    ];
    const colunas = 3, gap = 16;
    const wCol = (largura - gap * (colunas - 1)) / colunas;
    for (let i = 0; i < campos.length; i += colunas) {
      const linha = campos.slice(i, i + colunas);
      const h = Math.max(...linha.map(([, v]) => alturaTexto(v, wCol, { tamanho: 10 }))) + 12;
      garantir(h + 10);
      linha.forEach(([r, v], j) => {
        const x = MARGEM + j * (wCol + gap);
        rotulo(r, x, y, wCol);
        texto(v, x, y + 11, wCol, { tamanho: 10 });
      });
      y += h + 10;
    }
  }

  // 02 Resumo do processo
  secao("02", "Resumo do processo");
  {
    const pad = 12;
    const t = info?.resumo ?? "—";
    const h = alturaTexto(t, largura - pad * 2, { tamanho: 9.5, lineGap: 2.5 }) + pad * 2;
    garantir(h);
    caixa(MARGEM, y, largura, h, COR.fundo, COR.borda);
    doc.rect(MARGEM, y + RAIO, 2, h - RAIO * 2).fill(COR.marca);
    texto(t, MARGEM + pad, y + pad, largura - pad * 2, { tamanho: 9.5, cor: COR.secundario, lineGap: 2.5 });
    y += h;
  }

  // 03 Resumo financeiro
  const riscoTotalPiso = encargos ? encargos.piso.total : totais.riscoPiso;
  const riscoTotalTeto = encargos ? encargos.teto.total : totais.riscoTeto;
  secao("03", "Resumo financeiro");
  {
    const gap = 10, w = (largura - gap * 2) / 3, h = 62;
    garantir(h);
    const cartoes: [string, string, boolean][] = [
      ["Total valor pedido", totais.valorPedido != null ? brl(totais.valorPedido) : "—", false],
      ["Total valor calculado", brl(totais.valorCalculado), false],
      [encargos ? "Risco total (com encargos)" : "Total risco ajustado", faixaUmaLinha(riscoTotalPiso, riscoTotalTeto), true],
    ];
    cartoes.forEach(([r, v, destaque], i) => {
      const x = MARGEM + i * (w + gap);
      caixa(x, y, w, h, destaque ? COR.marcaFundo : "#FFFFFF", destaque ? COR.marca : COR.borda);
      rotulo(r, x + 12, y + 12, w - 24, destaque ? COR.marcaTexto : COR.terciario);
      let t = 15;
      while (t > 9 && doc.font(F.semibold).fontSize(t).widthOfString(v) > w - 24) t -= 0.5;
      texto(v, x + 12, y + 25, w - 24, { fonte: F.semibold, tamanho: t, cor: destaque ? COR.marcaTexto : COR.texto });
    });
    y += h;
  }

  // 04 Memória de cálculo
  {
    const estimada = 60 + linhas.reduce((s, l) => s + alturaTexto(l.texto, 165 - 12, { tamanho: 9 }) + 24, 0) + 120;
    if (y + estimada > FUNDO && estimada < FUNDO - TOPO_CONTEUDO) novaPagina();
  }
  secao("04", "Memória de cálculo");
  {
    const cols = [
      { titulo: "Pedido", w: 150, align: "left" as const },
      { titulo: "Valor pedido", w: 74, align: "right" as const },
      { titulo: "Calculado", w: 76, align: "right" as const },
      { titulo: "Pc", w: 42, align: "right" as const },
      { titulo: "Gd", w: 62, align: "right" as const },
      { titulo: "Risco ajustado", w: largura - 150 - 74 - 76 - 42 - 62, align: "right" as const },
    ];
    const xs: number[] = [];
    cols.reduce((x, c) => (xs.push(x), x + c.w), MARGEM);
    const padX = 6, padY = 6;
    const cabecalhoTabela = () => {
      doc.roundedRect(MARGEM, y, largura, 20, 4).fill(COR.fundo2);
      cols.forEach((c, i) => texto(c.titulo.toUpperCase(), xs[i] + padX, y + 7, c.w - padX * 2, { fonte: F.mono, tamanho: 6.5, cor: COR.terciario, espaco: 0.5, align: c.align }));
      y += 20;
    };
    const linhaTabela = (valores: string[], o: { zebra?: boolean; total?: boolean } = {}) => {
      const fonteDe = (i: number) => (o.total || i === 5 ? F.semibold : F.regular);
      // Número nunca quebra no meio ("R$" em cima do valor): encolhe a fonte até a linha mais longa caber.
      const tamDe = (i: number) => {
        if (i === 0) return 9;
        const maior = valores[i].split("\n").reduce((a, b) => (b.length > a.length ? b : a), "");
        let t = 9;
        while (t > 6.5 && doc.font(fonteDe(i)).fontSize(t).widthOfString(maior) > cols[i].w - padX * 2) t -= 0.5;
        return t;
      };
      const h = Math.max(...valores.map((v, i) => alturaTexto(v, cols[i].w - padX * 2, { fonte: fonteDe(i), tamanho: tamDe(i) }))) + padY * 2;
      if (y + h > FUNDO) { novaPagina(); cabecalhoTabela(); }
      if (o.zebra) doc.rect(MARGEM, y, largura, h).fill(COR.fundo);
      if (o.total) doc.moveTo(MARGEM, y).lineTo(MARGEM + largura, y).lineWidth(0.8).strokeColor(COR.texto).stroke();
      valores.forEach((v, i) => texto(v, xs[i] + padX, y + padY, cols[i].w - padX * 2, {
        fonte: fonteDe(i), tamanho: tamDe(i), cor: o.total || i === 0 || i === 5 ? COR.texto : COR.secundario, align: cols[i].align,
      }));
      y += h;
    };

    garantir(60);
    cabecalhoTabela();
    linhas.forEach((l, i) => {
      const gd = l.naoPrecificada ? "—"
        : l.gdFaixaPiso != null && l.gdFaixaTeto != null && Math.abs(l.gdFaixaTeto - l.gdFaixaPiso) > 1e-9 ? `${pctCurto(l.gdFaixaPiso)}\na ${pctCurto(l.gdFaixaTeto)}`
        : l.gd != null ? pctCurto(l.gd) : "—";
      linhaTabela([
        (l.corrigida ? `${l.texto} *` : l.texto) + (l.naoPrecificada ? "\nsem Pc ou Gd: fora do risco" : ""),
        l.valorPedido != null && l.valorPedido > 0 ? brl(l.valorPedido) : "—",
        brl(l.valorCalculado),
        l.naoPrecificada || l.pc == null ? "—" : pctCurto(l.pc),
        gd,
        l.naoPrecificada ? "—" : faixa(l.riscoPiso, l.riscoTeto),
      ], { zebra: i % 2 === 1 });
    });
    if (encargos) {
      linhaTabela(["Risco das verbas", "", "", "", "", faixa(encargos.piso.riscoVerbas, encargos.teto.riscoVerbas)]);
      linhaTabela(["Juros sobre o risco", "", "", "", "", faixa(encargos.piso.jurosEsperado, encargos.teto.jurosEsperado)], { zebra: true });
      linhaTabela(["Honorários de sucumbência", "", "", "", "", faixa(encargos.piso.honorariosEsperado, encargos.teto.honorariosEsperado)]);
      linhaTabela(["Custas judiciais", "", "", "", "", faixa(encargos.piso.custasEsperado, encargos.teto.custasEsperado)], { zebra: true });
    }
    linhaTabela([encargos ? "Total com encargos" : "Total", totais.valorPedido != null ? brl(totais.valorPedido) : "—", brl(totais.valorCalculado), "", "",
      faixa(riscoTotalPiso, riscoTotalTeto)], { total: true });

    y += 8;
    const notas = [
      "Valor calculado: verba principal com reflexos, do cálculo trabalhista do caso (PJe-Calc), sem juros e encargos.",
      ...(encargos ? ["Encargos: juros de cada pedido multiplicados pelo mesmo Pc e Gd do pedido; honorários e custas do cálculo na proporção da condenação esperada. INSS não entra."] : []),
      "Valor pedido: valor da verba na petição inicial; traço quando a inicial não atribui valor à verba.",
      "Pc: probabilidade de o pedido ser deferido. Gd: grau de deferimento, a parte do valor que costuma ser deferida. Quando o Gd é uma faixa, o risco vai do piso ao teto da faixa.",
      ...(linhas.some((l) => l.corrigida) ? ["* Valor ajustado pela Enter na validação."] : []),
    ];
    for (const n of notas) {
      garantir(alturaTexto(n, largura, { tamanho: 7.5 }));
      y += texto(n, MARGEM, y, largura, { tamanho: 7.5, cor: COR.terciario }) + 2.5;
    }
  }

  let proxima = 5;
  const numero = () => String(proxima++).padStart(2, "0");

  // Insalubridade: laudos (só com pedido de insalubridade e banco consultado ou laudo próprio)
  if (laudos && (laudos.bancoConsultado || laudos.laudoProprio)) {
    secao(numero(), "Insalubridade: laudos", 110);
    if (laudos.laudoProprio) {
      const pad = 12;
      const titulo = laudos.laudoProprio.charAt(0).toUpperCase() + laudos.laudoProprio.slice(1);
      const nota = efeitoDoLaudoProprio(laudos.laudoProprio);
      const h = pad * 2 + 12 + alturaTexto(titulo, largura - pad * 2, { fonte: F.semibold, tamanho: 12 }) + 3 + alturaTexto(nota, largura - pad * 2, { tamanho: 8 });
      garantir(h);
      caixa(MARGEM, y, largura, h, COR.marcaFundo, COR.marca);
      let yy = y + pad;
      rotulo("Laudo deste processo", MARGEM + pad, yy, largura - pad * 2, COR.marcaTexto);
      yy += 12;
      yy += texto(titulo, MARGEM + pad, yy, largura - pad * 2, { fonte: F.semibold, tamanho: 12 }) + 3;
      texto(nota, MARGEM + pad, yy, largura - pad * 2, { tamanho: 8, cor: COR.secundario });
      y += h + 12;
    }
    if (laudos.localTrabalho) {
      garantir(30);
      rotulo("Local de trabalho identificado", MARGEM, y, largura);
      y += 11;
      y += texto(laudos.localTrabalho, MARGEM, y, largura, { tamanho: 10 }) + 10;
    }
    const grupos = laudos.bancoConsultado ? agruparLaudosPorGrau([laudos.favoraveisLista, laudos.desfavoraveisLista]) : [];
    if (grupos.length) {
      const gap = 10, pad = 12;
      const w = (largura - gap * (grupos.length - 1)) / grupos.length;
      const alturaItem = (it: { cnj: string; data: string }) =>
        alturaTexto(it.cnj, w - pad * 2, { fonte: F.mono, tamanho: 7.5 }) + (it.data ? 1 + alturaTexto(it.data, w - pad * 2, { tamanho: 7.5 }) : 0) + 6;
      // Lista longa: mostra os 12 primeiros por grau e diz quantos ficaram de fora, para o cartão caber na página.
      const MAX = 12;
      const h = pad * 2 + 34 + Math.max(...grupos.map((g) => g.itens.slice(0, MAX).reduce((s, it) => s + alturaItem(it), 0) + (g.itens.length > MAX ? 14 : 0)));
      garantir(h);
      grupos.forEach((g, i) => {
        const x = MARGEM + i * (w + gap);
        caixa(x, y, w, h, COR.fundo, COR.borda);
        const n = g.itens.length;
        const wNum = doc.font(F.semibold).fontSize(16).widthOfString(String(n));
        rotulo(g.rotulo, x + pad, y + pad, w - pad * 2);
        texto(String(n), x + pad, y + pad + 9, 40, { fonte: F.semibold, tamanho: 16 });
        texto(n === 1 ? "laudo" : "laudos", x + pad + wNum + 6, y + pad + 15, w - pad * 2 - wNum - 6, { tamanho: 9, cor: COR.secundario });
        let yy = y + pad + 34;
        for (const it of g.itens.slice(0, MAX)) {
          const y0 = yy;
          yy += texto(it.cnj, x + pad, yy, w - pad * 2, { fonte: F.mono, tamanho: 7.5 });
          if (it.data) texto(it.data, x + pad, yy + 1, w - pad * 2, { tamanho: 7.5, cor: COR.terciario });
          yy = y0 + alturaItem(it);
        }
        if (n > MAX) texto(`e mais ${n - MAX}`, x + pad, yy, w - pad * 2, { tamanho: 7.5, cor: COR.terciario });
      });
      y += h + 8;
      const legenda = "Perícias de outros processos no mesmo local de trabalho, pelo grau de insalubridade que o perito constatou.";
      garantir(alturaTexto(legenda, largura, { tamanho: 7.5 }));
      y += texto(legenda, MARGEM, y, largura, { tamanho: 7.5, cor: COR.terciario });
    }
  }

  // Alçada (cartão em destaque)
  if (alcada) {
    const pad = 14, wInterna = largura - pad * 2;
    const linhaInfo = `Liberado por ${alcada.liberadoPor} em ${alcada.liberadoEm}` + (alcada.audiencia ? `   ·   Para a audiência de ${alcada.audiencia}` : "")
      + (alcada.aguardandoAprovacao ? "   ·   Aguardando aprovação da Enter" : "");
    const hObs = alcada.observacao ? 14 + alturaTexto(alcada.observacao, wInterna - 24, { tamanho: 9.5, lineGap: 2 }) + 24 : 0;
    const h = pad + 12 + 30 + alturaTexto(linhaInfo, wInterna, { tamanho: 8.5 }) + (hObs ? hObs + 10 : 0) + pad;
    secao(numero(), "Alçada de acordo liberada", h);
    caixa(MARGEM, y, largura, h, COR.marcaFundo, COR.marca);
    let yy = y + pad;
    rotulo("Valor máximo autorizado pela Dasa", MARGEM + pad, yy, wInterna, COR.marcaTexto);
    yy += 12;
    texto(brl(alcada.valor), MARGEM + pad, yy, wInterna, { fonte: F.bold, tamanho: 22, cor: COR.marcaTexto });
    yy += 30;
    yy += texto(linhaInfo, MARGEM + pad, yy, wInterna, { tamanho: 8.5, cor: COR.secundario });
    if (alcada.observacao) {
      yy += 10;
      caixa(MARGEM + pad, yy, wInterna, hObs, "#FFFFFF", COR.borda);
      rotulo("Observação da Dasa", MARGEM + pad + 12, yy + 12, wInterna - 24);
      texto(alcada.observacao, MARGEM + pad + 12, yy + 26, wInterna - 24, { tamanho: 9.5, lineGap: 2 });
    }
    y += h;
  }

  // Rodapé com paginação (zera a margem inferior, senão o pdfkit abre página nova)
  const paginas = doc.bufferedPageRange();
  const geradoEm = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  for (let i = 0; i < paginas.count; i++) {
    doc.switchToPage(paginas.start + i);
    const margem = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const yRodape = doc.page.height - MARGEM + 6;
    doc.moveTo(MARGEM, yRodape - 6).lineTo(MARGEM + largura, yRodape - 6).lineWidth(0.5).strokeColor(COR.borda).stroke();
    texto(`Enter · Suporte de Acordo · gerado em ${geradoEm}`, MARGEM, yRodape, largura / 2, { tamanho: 7, cor: COR.terciario });
    texto(`Página ${i + 1} de ${paginas.count}`, MARGEM + largura / 2, yRodape, largura / 2, { tamanho: 7, cor: COR.terciario, align: "right" });
    doc.page.margins.bottom = margem;
  }

  doc.end();
  return pronto;
}
