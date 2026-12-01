/**
 * Audiência do caso e "nova audiência pede nova alçada". Regras puras, sem banco: o teste (tests/audiencia.test.mjs) roda
 * direto no Node. A leitura do monitoramento e a gravação da correção estão em lib/audiencia-repo.ts.
 *
 * Porte do app da Verzani (lib/audiencia-corrigida.ts e a regra R-ALC-03 de lib/historico-alcadas.ts, Eduardo, 11/11/2026).
 * Diferença deliberada na nova audiência (João, 16/11/2026): a alçada só conta como usada se o monitoramento mostra
 * audiência realizada na data dela ou depois. Audiência remarcada ou cancelada não pede alçada nova: a alçada segue valendo
 * para a data nova e a tela só informa a remarcação (`remarcacaoDaAlcada`).
 */

/** "AAAA-MM-DDTHH:mm:ss" sem fuso é horário de Brasília. */
export const instante = (d: string) => new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(d) ? d : `${d.replace(" ", "T").slice(0, 19)}-03:00`).getTime();
export const diaEmBrasilia = (iso: string) => new Date(instante(iso) - 3 * 3600_000).toISOString().slice(0, 10);
const minuto = (d: string | null | undefined) => (d ? d.replace(" ", "T").slice(0, 16) : null);

export const TIPOS_DE_AUDIENCIA = ["Inicial", "Una", "Instrução", "Conciliação"] as const;

const ROTULO_TIPO: Record<string, string> = { una: "Una", instrucao: "Instrução", inicial: "Inicial", conciliacao: "Conciliação" };

/** Tipo como o monitoramento grava ("instrucao") para o rótulo da tela ("Instrução"). */
export function formatarTipoAudiencia(tipo: string | null | undefined): string | null {
  const t = (tipo ?? "").trim();
  if (!t) return null;
  const chave = t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  return ROTULO_TIPO[chave] ?? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
}

/** "Nova audiência inicial", "Nova audiência de instrução". */
export function nomeDaNovaAudiencia(tipo: string | null | undefined): string {
  const t = (tipo ?? "").toLowerCase();
  return !t ? "Nova audiência" : t === "inicial" || t === "una" ? `Nova audiência ${t}` : `Nova audiência de ${t}`;
}

/** "20/11/2026 14:00" a partir de "AAAA-MM-DDTHH:mm:ss" (Brasília); sem hora, só a data. */
export function dataHoraAudiencia(d: string | null | undefined): string {
  if (!d) return "";
  const s = d.replace(" ", "T");
  const [a, m, dia] = s.slice(0, 10).split("-");
  const hora = s.slice(11, 16);
  return `${dia}/${m}/${a}${hora && hora !== "00:00" ? ` ${hora}` : ""}`;
}

/* ------------------------------ audiência corrigida pela Enter ------------------------------ */

export interface AudienciaCorrigida {
  /** "AAAA-MM-DDTHH:mm:ss", horário de Brasília. */
  audienciaEm: string;
  tipo: string | null;
  motivo: string;
  corrigidoEm: string;
  corrigidoPorNome: string | null;
  /** O que o monitoramento dizia na hora da correção. */
  monitoringAntesEm: string | null;
  monitoringAntesTipo: string | null;
}

export interface AudienciaDoMonitoring {
  dataAudiencia: string | null;
  tipoAudiencia: string | null;
  /** Quando o monitoramento registrou essa data (último evento dela). */
  registradaEm?: string | null;
}

export interface AudienciaValendo {
  dataAudiencia: string | null;
  tipoAudiencia: string | null;
  fonte: "monitoring" | "enter";
  correcao: AudienciaCorrigida | null;
  /** O monitoramento trouxe data nova depois da correção: ela vale, e a correção fica só como registro. */
  correcaoSuperada: boolean;
}

/**
 * A audiência que vale para o caso: a corrigida pela Enter, salvo se o monitoramento registrou, DEPOIS da correção, uma
 * data que não é nem a corrigida nem a errada de antes (informação nova). Repetir a data errada não desfaz a correção.
 */
export function audienciaValendo(m: AudienciaDoMonitoring, c: AudienciaCorrigida | null | undefined): AudienciaValendo {
  if (!c) return { dataAudiencia: m.dataAudiencia, tipoAudiencia: m.tipoAudiencia, fonte: "monitoring", correcao: null, correcaoSuperada: false };
  const nova =
    m.dataAudiencia != null && m.registradaEm != null && instante(m.registradaEm) > instante(c.corrigidoEm) &&
    minuto(m.dataAudiencia) !== minuto(c.audienciaEm) && minuto(m.dataAudiencia) !== minuto(c.monitoringAntesEm);
  if (nova) return { dataAudiencia: m.dataAudiencia, tipoAudiencia: m.tipoAudiencia, fonte: "monitoring", correcao: c, correcaoSuperada: true };
  return { dataAudiencia: c.audienciaEm, tipoAudiencia: c.tipo, fonte: "enter", correcao: c, correcaoSuperada: false };
}

/** A última audiência que já aconteceu, com a correção: se a corrigida já passou e é mais recente que a do monitoramento, é ela. */
export function ultimaRealizadaValendo(
  m: { dataAudiencia: string | null; tipoAudiencia: string | null },
  c: AudienciaCorrigida | null | undefined,
  agora: Date = new Date()
): { dataAudiencia: string | null; tipoAudiencia: string | null } {
  if (!c || instante(c.audienciaEm) > agora.getTime()) return m;
  if (m.dataAudiencia && instante(m.dataAudiencia) >= instante(c.audienciaEm)) return m;
  return { dataAudiencia: c.audienciaEm, tipoAudiencia: c.tipo };
}

/** Confere o que a Enter digitou: data e hora válidas (2020 a 2035), tipo da lista e motivo de 3 a 300 caracteres. */
export function validarCorrecao(e: { data?: unknown; hora?: unknown; tipo?: unknown; motivo?: unknown }):
  | { ok: true; audienciaEm: string; tipo: string; motivo: string }
  | { ok: false; erro: string } {
  const data = String(e.data ?? "").trim();
  const hora = String(e.hora ?? "").trim() || "00:00";
  const tipo = String(e.tipo ?? "").trim();
  const motivo = String(e.motivo ?? "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data);
  if (!m) return { ok: false, erro: "Informe a data da audiência." };
  const [a, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(a, mes - 1, dia));
  if (a < 2020 || a > 2035 || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return { ok: false, erro: "Data da audiência inválida." };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return { ok: false, erro: "Hora da audiência inválida." };
  if (!(TIPOS_DE_AUDIENCIA as readonly string[]).includes(tipo)) return { ok: false, erro: "Escolha o tipo da audiência." };
  if (motivo.length < 3) return { ok: false, erro: "Diga em poucas palavras por que a data mudou." };
  if (motivo.length > 300) return { ok: false, erro: "Motivo longo demais (até 300 caracteres)." };
  return { ok: true, audienciaEm: `${data}T${hora}:00`, tipo, motivo };
}

/* ------------------------------ nova audiência pede nova alçada ------------------------------ */

export interface NovaAudiencia {
  /** AAAA-MM-DD da próxima audiência, ainda sem alçada. */
  proxima: string;
  tipoProxima: string | null;
  /** AAAA-MM-DD da audiência em que a alçada atual foi usada. */
  usadaEm: string;
}

/**
 * O caso tem alçada liberada, ela foi usada numa audiência que aconteceu e há outra marcada: falta uma alçada nova. O
 * cálculo segue validado; muda só a alçada.
 * - Liberação que guardou a audiência: nova se houve audiência realizada (não cancelada, redesignada, adiada nem
 *   remarcada) no dia dela ou depois, antes da próxima. A data guardada só ter passado não basta.
 * - Liberação sem audiência guardada: nova se houve audiência realizada no dia da liberação ou depois, antes da próxima.
 * Acordo fechado tira o aviso. Próxima audiência já passada também (não há o que liberar).
 */
export function novaAudienciaPendente(entrada: {
  liberadoEm: string | null;
  /** "AAAA-MM-DD…" da audiência que a liberação guardou, se guardou. */
  audienciaDaAlcada: string | null;
  /** Datas (AAAA-MM-DD…) de audiências que já aconteceram. */
  realizadas: string[];
  /** "AAAA-MM-DDTHH:mm:ss" (Brasília) da próxima audiência. */
  proxima: string | null;
  tipoProxima?: string | null;
  acordo: boolean;
  agora?: Date;
}): NovaAudiencia | null {
  if (!entrada.liberadoEm || !entrada.proxima || entrada.acordo) return null;
  const agora = (entrada.agora ?? new Date()).getTime();
  if (instante(entrada.proxima) <= agora) return null;
  const proxima = entrada.proxima.slice(0, 10);
  const tipoProxima = entrada.tipoProxima ?? null;
  const desde = entrada.audienciaDaAlcada ? entrada.audienciaDaAlcada.slice(0, 10) : diaEmBrasilia(entrada.liberadoEm);
  if (entrada.audienciaDaAlcada && desde === proxima) return null;
  const hoje = diaEmBrasilia(new Date(agora).toISOString());
  const usadas = entrada.realizadas.map((d) => d.slice(0, 10)).filter((d) => d >= desde && d < proxima && d <= hoje).sort();
  return usadas.length ? { proxima, tipoProxima, usadaEm: usadas[usadas.length - 1] } : null;
}

export interface Remarcacao {
  /** AAAA-MM-DD da audiência a que a alçada se referia. */
  de: string;
  /** AAAA-MM-DD da audiência que vale agora. */
  para: string;
  tipoPara: string | null;
}

/**
 * A audiência da alçada mudou de data sem ter acontecido (remarcada, redesignada ou cancelada com outra marcada): a alçada
 * segue valendo para a data nova. A tela só informa; o caso não volta para a fila. Só para alçada que guardou a audiência,
 * sem acordo fechado e quando não há nova audiência pedindo alçada.
 */
export function remarcacaoDaAlcada(entrada: Parameters<typeof novaAudienciaPendente>[0]): Remarcacao | null {
  if (!entrada.liberadoEm || !entrada.audienciaDaAlcada || !entrada.proxima || entrada.acordo) return null;
  const agora = (entrada.agora ?? new Date()).getTime();
  if (instante(entrada.proxima) <= agora) return null;
  const de = entrada.audienciaDaAlcada.slice(0, 10);
  const para = entrada.proxima.slice(0, 10);
  if (de === para || novaAudienciaPendente(entrada)) return null;
  return { de, para, tipoPara: entrada.tipoProxima ?? null };
}
