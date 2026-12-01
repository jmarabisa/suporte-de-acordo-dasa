"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { brl, dataBR, momentoBR, parseNumeroDigitado, parsePercentual, pctCobertura, SEM_LEITURA } from "@/lib/formato";
import { MENSAGEM_NAO_CONFIGURADA, avaliarAlcada, politicaConfigurada } from "@/lib/alcada-politica";
import { infoDoContexto } from "@/lib/info-gerais";
import { chamar, qsAtual, type Eu } from "./Shell";
import { TabelaPedidos } from "./TabelaPedidos";
import { Negociacao } from "./Negociacao";
import { MenuAtualizarCaso, StatusAtualizacao, useAtualizacaoDoCaso } from "./Processamentos";
import { LaudosInsalubridade } from "./Laudos";
import { CopiarCnj } from "./CopiarCnj";
import { temPedidoInsalubridade } from "@/lib/laudos";
import { CampoAudiencia } from "./CampoAudiencia";
import { AvisoNovaAudiencia, NotaRemarcacao } from "./AvisoNovaAudiencia";
import { dataHoraAudiencia } from "@/lib/audiencia";

/** Caso na plataforma da Enter, aba de autos (slug do customer 176 em black_pearl.customer.slug). */
const linkAutos = (cnj: string) => `https://www.app.getenter.ai/cases/${encodeURIComponent(cnj)}?customer=dasa&tab=autos`;

function Numero({ rotulo, valor, nota, vazio, destaque }: { rotulo: string; valor: string; nota?: string; vazio?: boolean; destaque?: boolean }) {
  return (
    <div className="numero">
      <div className="eyebrow" style={destaque ? { color: "var(--text-brand)" } : undefined}>{rotulo}</div>
      <div className={"valor" + (vazio ? " vazio" : "")} style={destaque ? { color: "var(--text-brand)" } : undefined}>{valor}</div>
      {nota && <div className="nota">{nota}</div>}
    </div>
  );
}

function Kv({ k, v }: { k: string; v: ReactNode }) {
  return <div className="kv"><span>{k}</span><span>{v || "—"}</span></div>;
}

function selo(caso: any, alcada: any, recusa: any, novaAudiencia: any): { texto: string; classe: string } {
  if (caso.estagio === "validacao") return { texto: "Em validação (Pipek e Enter)", classe: "" };
  if (novaAudiencia) return { texto: "Nova audiência: falta a alçada", classe: "alerta" };
  if (alcada?.status === "liberada") return { texto: "Alçada liberada", classe: "ok" };
  if (alcada?.status === "aguardando_aprovacao") return { texto: "Aguardando aprovação da Enter", classe: "alerta" };
  if (recusa) return { texto: "Alçada recusada", classe: "erro" };
  return { texto: "Aguardando alçada", classe: "alerta" };
}

export function DetalheCaso({ id, eu, aoMudar }: { id: string; eu: Eu; aoMudar: () => void }) {
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [msg, setMsg] = useState("");
  const [valorAlcada, setValorAlcada] = useState("");
  const [obsAlcada, setObsAlcada] = useState("");
  const [motivo, setMotivo] = useState("");
  const [historico, setHistorico] = useState<any[]>([]);
  const [aba, setAba] = useState<"calculo" | "historico">("calculo");
  const [confirmandoEnvio, setConfirmandoEnvio] = useState(false);
  // "Liberar nova alçada" (nova audiência): abre o formulário de liberação sobre a alçada que já existe.
  const [novaAberta, setNovaAberta] = useState(false);

  const carregar = useCallback(async () => {
    const r = await chamar(`/api/casos/${id}`);
    if (!r.ok) return setErro(r.erro ?? "Erro");
    setErro(""); setD(r.dados);
    if (eu.permissoes.auditoria) {
      const h = await chamar(`/api/auditoria?caso=${id}`);
      if (h.ok) setHistorico(h.dados.eventos);
    }
  }, [id, eu.permissoes.auditoria]);
  useEffect(() => { setD(null); carregar(); }, [carregar]);
  const atualizacao = useAtualizacaoDoCaso(id, eu.permissoes.processar, () => { carregar(); aoMudar(); });

  async function acao(caminho: string, corpo?: unknown, metodo = "POST") {
    setMsg(""); setErro("");
    const r = await chamar(caminho, { metodo, corpo });
    if (!r.ok) { setErro(r.erro ?? "Erro"); return false; }
    if (r.dados.mensagem) setMsg(r.dados.status === "aguardando_aprovacao" ? `${r.dados.mensagem}: ${(r.dados.motivos ?? []).join("; ")}.` : r.dados.mensagem);
    await carregar(); aoMudar();
    return true;
  }

  if (erro && !d) return <div className="aviso erro" style={{ margin: 24 }}>{erro}</div>;
  if (!d) return <div className="vazio" style={{ padding: 24 }}>Carregando o caso</div>;

  const { caso, linhas, totais, alcada, recusa, negociacao, parametros } = d;
  const campoAudiencia = <CampoAudiencia audiencia={d.audiencia} podeCorrigir={eu.permissoes.corrigirAudiencia} casoId={id} aoMudar={() => { carregar(); aoMudar(); }} />;
  const ctx = caso.contexto ?? {};
  const info = infoDoContexto(ctx);
  const cobRivet = parsePercentual(caso.rivet_cobertura_gd);
  const correcoes = linhas.filter((l: any) => l.efetivo.corrigida).length;
  const somaBate = caso.rivet_total_risco_piso != null && caso.rivet_total_risco_teto != null
    && Math.abs(caso.rivet_total_risco_piso - totais.riscoPiso) < 0.011 && Math.abs(caso.rivet_total_risco_teto - totais.riscoTeto) < 0.011;
  const politicaOk = politicaConfigurada(parametros);
  const valorNum = parseNumeroDigitado(valorAlcada);
  const previa = valorNum && valorNum > 0 ? avaliarAlcada(valorNum, totais.riscoTeto, parametros) : null;
  const st = selo(caso, alcada, recusa, d.novaAudiencia);

  const campos: [string, string | null | undefined][] = info ? [
    ["Reclamante", info.reclamante],
    ["CNJ", caso.cnj],
    ["Data de admissão", info.dataAdmissao],
    ["Data de demissão", info.dataDemissao],
    ["Tempo trabalhado", info.tempoTrabalhado],
    ["Regime de jornada", info.regimeJornada],
    ["Tipo de rescisão", info.situacaoSaida],
    ["Último salário base", info.ultimoSalario],
    ["Último setor", info.ultimoSetor],
    ["Função", info.funcao],
    ["Grau de insalubridade recebido", info.grauInsalubridadeRecebido],
    ["Advogado da parte autora", info.advogadoParteAutora],
    ["Vara", info.vara],
    ["Enviado à Dasa em", caso.validado_em ? momentoBR(caso.validado_em) : null],
  ] : [];

  const emValidacao = caso.estagio === "validacao";
  const faixa = (piso: number, teto: number) => (Math.abs(teto - piso) < 0.005 ? brl(piso) : `${brl(piso)} a ${brl(teto)}`);

  /** Formulário de liberação. `nova`: libera a alçada da nova audiência por cima da anterior. */
  const formLiberar = (nova: boolean) => (
    <>
      {nova && alcada && <span className="detalhe-linha" style={{ marginTop: 0 }}>Nova alçada para a {d.novaAudiencia ? `audiência de ${d.novaAudiencia.proxima.split("-").reverse().join("/")}` : "próxima audiência"}. A anterior, de {brl(alcada.valor_liberado)}, fica no histórico.</span>}
      <label className="campo">Valor máximo que a Dasa autoriza acordar (R$)
        <input value={valorAlcada} onChange={(e) => setValorAlcada(e.target.value)} placeholder="0,00" style={{ height: 42, fontSize: 18 }} />
      </label>
      {valorAlcada.trim() !== "" && <span className="detalhe-linha" style={{ marginTop: -6 }}>{valorNum != null ? <>Valor lido: <strong>{brl(valorNum)}</strong></> : "Número ilegível. Use 1.234,56 ou 1234,56."}</span>}
      <span className="mono vazio" style={{ fontSize: 11 }}>Risco calculado: {brl(totais.riscoPiso)} a {brl(totais.riscoTeto)}</span>
      {previa && <span className="detalhe-linha" style={{ marginTop: 0 }}>{previa.estado === "aprovacao_necessaria" ? `${previa.mensagem}: ${previa.motivos.join("; ")}.` : previa.mensagem + "."}</span>}
      <label className="campo">Observação (opcional)<textarea value={obsAlcada} onChange={(e) => setObsAlcada(e.target.value)} placeholder="Condições de parcelamento, prazo de pagamento, ressalvas" /></label>
      <button className="btn primario" disabled={!valorNum} onClick={async () => {
        if (await acao(`/api/casos/${id}/alcada`, { acao: "liberar", valor: valorNum, observacao: obsAlcada, nova_audiencia: nova })) { setNovaAberta(false); setValorAlcada(""); setObsAlcada(""); }
      }}>{nova ? "Liberar nova alçada" : "Liberar alçada"}</button>
      {!nova && <a className="btn" href={`/api/casos/${id}/documento${qsAtual()}`}>Baixar PDF (pré-visualizar)</a>}
      {nova && <button className="btn fantasma" onClick={() => setNovaAberta(false)}>Cancelar</button>}
    </>
  );

  const abaHistorico = historico.length > 0 && (
    <section className="cartao">
      {historico.map((e) => (
        <div key={e.id} className="historico-item">
          <span className="mono vazio" style={{ fontSize: 11, textAlign: "right" }}>{momentoBR(e.em)}</span>
          <div>
            <div style={{ fontSize: 13, fontWeight: 500 }}>{e.rotulo}</div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{[e.motivo, e.autor_nome ?? "Sistema"].filter(Boolean).join(" · ")}</div>
          </div>
        </div>
      ))}
    </section>
  );

  // Em validação o caso segue a tela da Enter da Verzani (/casos): uma coluna, ações no cabeçalho e abas Cálculo e
  // Histórico. Depois do envio segue a tela do cliente da Verzani (/verzani): coluna de 340px à direita com a alçada.
  return (
    <div className={emValidacao ? "detalhe-uma-coluna" : "grade-detalhe"}>
      <div className="coluna">
        <div className="cabeca-caso">
          <h2 className="mono">{caso.cnj}</h2>
          <CopiarCnj cnj={caso.cnj} size={16} />
          <span className={"selo " + st.classe}>{st.texto}</span>
          <a href={linkAutos(caso.cnj)} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13 }}>Ver autos na Enter</a>
          {emValidacao && (eu.permissoes.processar || d.podeValidar) && (
            <div className="cabeca-acoes">
              {eu.permissoes.processar && <MenuAtualizarCaso ocupado={atualizacao.rodando || atualizacao.disparando} correcoes={correcoes} onEscolher={atualizacao.disparar} />}
              <a className="btn" href={`/api/casos/${id}/documento${qsAtual()}`}>Baixar PDF</a>
              {d.podeValidar && <button className="btn primario" onClick={() => setConfirmandoEnvio(true)}>Validar e enviar →</button>}
            </div>
          )}
        </div>

        {eu.permissoes.processar && emValidacao && <StatusAtualizacao p={atualizacao.p} erro={atualizacao.erro} recarregar={atualizacao.recarregar} />}
        {erro && <div className="aviso erro">{erro}</div>}
        {msg && <div className="aviso">{msg}</div>}

        {abaHistorico && (
          <div className="abas">
            <button className={"btn mini" + (aba === "calculo" ? "" : " fantasma")} onClick={() => setAba("calculo")}>Cálculo</button>
            <button className={"btn mini" + (aba === "historico" ? "" : " fantasma")} onClick={() => setAba("historico")}>Histórico</button>
          </div>
        )}

        {aba === "historico" && abaHistorico ? abaHistorico : (<>

        <section className="cartao sem-padding">
          <div className="secao">
            <span className="eyebrow">01 — Informações gerais</span>
            {info ? (
              <div className="info-grade">
                {campos.map(([rotulo, valor]) => (
                  <div key={rotulo}><span className="eyebrow">{rotulo}</span><span className="v">{valor || "—"}</span></div>
                ))}
                <div><span className="eyebrow">Audiência</span><span className="v">{campoAudiencia}</span></div>
              </div>
            ) : (
              <p className="detalhe-linha">
                {ctx.cargo || ctx.tempo ? [ctx.cargo, ctx.tempo && `Tempo de casa: ${ctx.tempo}`, ctx.rem && `Remuneração: ${ctx.rem}`, ctx.adm && `Admissão: ${dataBR(ctx.adm)}`, ctx.dem && `Dispensa: ${dataBR(ctx.dem)}`].filter(Boolean).join(" · ")
                  : "As informações gerais deste caso ainda não foram lidas da execução. A Enter traz com \"Sincronizar com a plataforma\"."}
              </p>
            )}
            {!info && <div className="info-grade"><div><span className="eyebrow">Audiência</span><span className="v">{campoAudiencia}</span></div></div>}
          </div>
          {info && (
            <div className="secao">
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span className="eyebrow">02 — Resumo do processo</span>
                <span className="origem" title={`Section resumo_do_caso da execução ${info.execucao ?? ""}`}>Sumário da análise</span>
              </div>
              <p className="resumo">{info.resumo || "—"}</p>
            </div>
          )}
        </section>

        <div className="grade-cartoes">
          <Numero rotulo="Valor pedido" valor={d.valorPedido != null ? brl(d.valorPedido) : "—"} vazio={d.valorPedido == null} nota={`${totais.linhas} pedidos`} />
          <Numero rotulo="Valor calculado" valor={brl(totais.valorCalculado)} nota="Cálculo trabalhista (PJe-Calc)" />
          <Numero rotulo={d.encargos ? "Risco total (com encargos)" : "Risco ajustado"} destaque
            valor={d.encargos ? brl(d.encargos.piso.total) : brl(totais.riscoPiso)}
            nota={(() => { const teto = d.encargos ? d.encargos.teto.total : totais.riscoTeto; const piso = d.encargos ? d.encargos.piso.total : totais.riscoPiso; return Math.abs(teto - piso) < 0.005 ? (d.encargos ? "Verbas, juros, honorários e custas" : "Soma do risco das verbas") : `até ${brl(teto)} com o Gd no teto da faixa`; })()} />
          <Numero rotulo="Não precificados" valor={String(totais.naoPrecificadas)} nota={totais.naoPrecificadas ? `${brl(totais.valorNaoPrecificado)} calculados ficam fora do risco` : "Todas as linhas têm Pc e Gd"} />
        </div>

        {!somaBate && correcoes === 0 && caso.rivet_total_risco_piso != null && (
          <div className="aviso alerta">A soma das linhas ({brl(totais.riscoPiso)} a {brl(totais.riscoTeto)}) difere do total que a Rivet devolveu ({brl(caso.rivet_total_risco_piso)} a {brl(caso.rivet_total_risco_teto)}). Confira a execução antes de usar o número.</div>
        )}
        {correcoes > 0 && <div className="aviso">Os totais incluem {correcoes} {correcoes === 1 ? "correção" : "correções"} da Enter. Total da Rivet sem correção: {brl(caso.rivet_total_risco_piso)} a {brl(caso.rivet_total_risco_teto)}.</div>}

        <TabelaPedidos linhas={linhas} podeCorrigir={d.podeCorrigir} aoMudar={() => { carregar(); aoMudar(); }} totais={totais}
          valorPedido={d.valorPedido} encargos={d.encargos} encargosLidos={d.encargosLidos} />
        <p className="detalhe-linha" style={{ marginTop: -6 }}>Premissas {caso.rivet_versao_premissas || SEM_LEITURA}, base de {caso.rivet_premissas_as_of || SEM_LEITURA}. Cobertura do Gd do caso: {pctCobertura(cobRivet)}. Pc e Gd por verba, fatores por alavanca e a origem de cada número ficam em "origem do número", em cada pedido.</p>

        {temPedidoInsalubridade(linhas.map((l: any) => String(l.pedido.categoria ?? ""))) && (
          <LaudosInsalubridade laudos={info ? info.laudos : undefined} execucao={info?.execucao ?? null} />
        )}

        {alcada?.status === "liberada" && <Negociacao casoId={id} negociacao={negociacao} valorLiberado={alcada.valor_liberado} podeEditar={eu.permissoes.editarNegociacao} aoSalvar={() => { carregar(); aoMudar(); }} />}

        {emValidacao && (
          <p className="detalhe-linha" style={{ marginTop: 0 }}>
            {d.podeValidar ? "Ao validar, o caso vai para a Dasa, que vê o risco e libera a alçada. As correções ficam travadas." : "A Pipek e a Enter validam este caso antes de ele chegar à Dasa."}
          </p>
        )}
        </>)}
      </div>

      {confirmandoEnvio && (
        <div className="modal-fundo" onClick={() => setConfirmandoEnvio(false)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Enviar para a Dasa?</h3>
            <p>Confirme os valores de {caso.cnj}. Ao enviar, o risco é liberado para a Dasa, que libera a alçada, e o caso sai da fila de validação. As correções ficam travadas.</p>
            <div>
              <Kv k="Risco das verbas" v={faixa(totais.riscoPiso, totais.riscoTeto)} />
              {d.encargos && <Kv k="Risco total (com encargos)" v={faixa(d.encargos.piso.total, d.encargos.teto.total)} />}
              {correcoes > 0 && <Kv k="Correções da Enter" v={String(correcoes)} />}
            </div>
            <div className="linha-acoes" style={{ justifyContent: "flex-end" }}>
              <button className="btn" onClick={() => setConfirmandoEnvio(false)}>Cancelar</button>
              <button className="btn primario" onClick={async () => { setConfirmandoEnvio(false); await acao(`/api/casos/${id}/validar`); }}>Validar e enviar</button>
            </div>
          </div>
        </div>
      )}

      {!emValidacao && (
      <div className="coluna">
        {caso.estagio === "dasa" && (
          <section className="cartao painel">
            <span className="eyebrow">Alçada de acordo</span>
            <div className="detalhe-linha" style={{ marginTop: 0 }}>
              {politicaOk ? "Política de alçada configurada. Valor acima do parâmetro pede aprovação da Enter." : <><strong>{MENSAGEM_NAO_CONFIGURADA}.</strong> A liberação vale sem limite e a auditoria marca que não havia política.</>}
              {caso.rivet_alcada && caso.rivet_alcada.status && <><br />Sinalização da Rivet: {caso.rivet_alcada.status}{caso.rivet_alcada.falta.length ? `. Falta: ${caso.rivet_alcada.falta.join("; ")}` : ""}</>}
            </div>

            {alcada ? (
              <>
                {!novaAberta && <AvisoNovaAudiencia nova={d.novaAudiencia} alcadaAtual={alcada.valor_liberado} podeLiberar={eu.permissoes.liberarAlcada} onLiberar={() => setNovaAberta(true)} />}
                {!novaAberta && <NotaRemarcacao r={d.remarcacao} />}
                {novaAberta && d.novaAudiencia ? formLiberar(true) : <>
                <div className="destaque-valor">
                  <span className="eyebrow" style={{ color: alcada.status === "liberada" ? "#1F6B3B" : "#8A5B00" }}>{alcada.status === "liberada" ? "Alçada liberada" : "Aguardando aprovação da Enter"}</span>
                  <span className="grande">{brl(alcada.valor_liberado)}</span>
                </div>
                <div>
                  <Kv k="Risco na liberação" v={`${brl(alcada.risco_piso_na_liberacao)} a ${brl(alcada.risco_teto_na_liberacao)}`} />
                  <Kv k="Liberado por" v={alcada.liberado_por_nome} />
                  <Kv k="Data" v={momentoBR(alcada.liberado_em)} />
                  {alcada.audiencia_em && <Kv k="Para a audiência de" v={`${dataHoraAudiencia(alcada.audiencia_em)}${alcada.audiencia_tipo ? ` (${alcada.audiencia_tipo})` : ""}`} />}
                  {alcada.estado_politica === "nao_configurada" && <Kv k="Política" v="Liberada sem política configurada" />}
                  {alcada.motivos.length > 0 && <Kv k="Pede aprovação" v={alcada.motivos.join("; ")} />}
                  {alcada.aprovado_em && <Kv k="Aprovada por" v={`${alcada.aprovado_por_nome} em ${momentoBR(alcada.aprovado_em)}: ${alcada.motivo_aprovacao}`} />}
                </div>
                {alcada.observacao && (
                  <div className="destaque-valor" style={{ gap: 4, padding: 12 }}>
                    <span className="eyebrow">Observação da Dasa</span>
                    <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{alcada.observacao}</p>
                  </div>
                )}
                <a className="btn" href={`/api/casos/${id}/documento${qsAtual()}`}>Baixar PDF da proposta</a>
                {((alcada.status === "aguardando_aprovacao" && eu.permissoes.aprovarAlcada) || eu.permissoes.liberarAlcada) && (
                  <label className="campo">Motivo (aprovar ou desfazer)<textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label>
                )}
                {alcada.status === "aguardando_aprovacao" && eu.permissoes.aprovarAlcada && <button className="btn primario" onClick={() => acao(`/api/casos/${id}/alcada`, { acao: "aprovar", motivo })}>Aprovar alçada</button>}
                {eu.permissoes.liberarAlcada && <button className="btn perigo" onClick={() => acao(`/api/casos/${id}/alcada`, { acao: "desfazer", motivo })}>Desfazer alçada</button>}
                </>}
              </>
            ) : recusa ? (
              <>
                <div className="destaque-valor">
                  <span className="eyebrow" style={{ color: "#B42318" }}>Alçada recusada</span>
                  <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{recusa.motivo}</p>
                </div>
                <div>
                  <Kv k="Risco no teto" v={brl(totais.riscoTeto)} />
                  <Kv k="Recusado por" v={recusa.recusado_por_nome} />
                  <Kv k="Data" v={momentoBR(recusa.recusado_em)} />
                </div>
                {eu.permissoes.liberarAlcada && <button className="btn" onClick={() => acao(`/api/casos/${id}/alcada`, { acao: "desfazer_recusa" })}>Desfazer recusa</button>}
              </>
            ) : eu.permissoes.liberarAlcada ? (
              <>
                {formLiberar(false)}
                <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 12, borderTop: "1px solid var(--border-subtle)" }}>
                  <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>Ou, se a Dasa não vai liberar alçada para este caso</span>
                  <label className="campo">Motivo (recusar ou devolver)<textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label>
                  <button className="btn perigo" onClick={() => acao(`/api/casos/${id}/alcada`, { acao: "recusar", motivo })}>Não liberar alçada</button>
                  <button className="btn" onClick={() => acao(`/api/casos/${id}/devolver`, { motivo })}>{eu.grupoReal === "enter" ? "Revogar liberação do risco" : "Devolver para correção"}</button>
                </div>
              </>
            ) : <p className="vazio" style={{ margin: 0 }}>{eu.grupo === "pipek" ? "A alçada é da Dasa. Você acompanha por aqui." : "A Dasa libera a alçada deste caso."}</p>}
          </section>
        )}

      </div>
      )}
    </div>
  );
}
