# Suporte de Acordo · Dasa

App interno que fecha o loop entre o cálculo de risco da Rivet de Suporte de Acordo da Dasa (valor × Pc × Gd por verba, com Gd em faixa) e a decisão de negociação. A **Pipek** (escritório parceiro) e a **Enter** validam e corrigem o cálculo; depois a **Dasa** vê o caso já validado e libera a alçada de acordo, por caso. A Enter acompanha a negociação.

Repositório próprio da Dasa, separado do app da Verzani (que serve só de referência de lógica).

## Porte para a Dasa (01/12/2026)

Cópia do app da Rede Américas (`jmarabisa/suporte-de-acordo-rede-americas`, commit 23c4ef0), com só o que é do cliente trocado:

| O quê | Rede Américas | Dasa |
|---|---|---|
| Customer na plataforma | 211 | 176 (`DASA_CUSTOMER_ID`) |
| Template da Rivet | 1343 | 1423 (`DASA_TEMPLATE_ID`) |
| Realm do monitoramento (audiência) | `019fade9-…` | `019e8dbc-7155-7372-aaf6-d05cbf42f338` |
| Tabelas no `ai_deployment` | `ra_acordo_*` | `dasa_acordo_*` |
| Variáveis de ambiente | `RA_*` | `DASA_*` (`DASA_DOMINIOS_PIPEK`, `DASA_DOMINIOS_DASA`) |
| Grupo do cliente / estágio | `rede_americas` | `dasa` |
| Premissas (tela Premissas) | `premissas_rede_americas.json` | `implementacao38-calculadoraacordo/dados/premissas_dasa.json` (30 verbas, `dasa_v1`, base de 11/11/2026) |
| Logo e ícone da aba | Rede Américas | Dasa |
| Link do caso na plataforma | `customer=rede-das-americas` | `customer=dasa` |

Quem valida: por enquanto só a Enter (decisão do João, 01/12/2026). O grupo do escritório segue no código, mas `DASA_DOMINIOS_PIPEK` fica vazio, então ninguém entra nele; os textos da tela dizem "Em validação (Enter)". Para um escritório passar a validar: preencher o domínio e voltar os textos.

Pendente antes do deploy:
- `data/caso_exemplo.json` (modo demo e testes de totais) é a execução real 1802297 da Rivet 1423 (15 verbas, R$ 58.157,33 a R$ 92.307,16), com nome do reclamante e do advogado trocados; gerado por `scripts/gerar-caso-exemplo.mjs`. Os testes de leitura de encargos, laudos e informações gerais seguem com execuções da Rede Américas (`tests/fixtures`), porque a Dasa ainda não tem banco de laudos para exercitar essas telas.
- Banco de laudos por local: a Rivet da Dasa v1 não tem base, então o cartão de laudos mostra "não consultado".
- Railway: projeto `suporte-de-acordo-dasa` criado em 01/12/2026 no workspace Enter Apps (id `f1f705eb-0743-41b0-84cb-25f8cff26a26`), serviço `web` ligado à `main` deste repositório, com `npm run migrate` antes de subir e checagem em `/api/health` (mesma configuração do app da Rede Américas). Control Room configurado em 01/12/2026: serviços mantidos, acesso External (login Cognito), domínio no ingresso, conexões MAIN (`ENTER_POSTGRES_MAIN_URL`, leitura) e AID (`ENTER_POSTGRES_AID_URL`, leitura e escrita) com o `web` como destino, e a credencial da plataforma (`ENTER_REFRESH_TOKEN` e `ENTER_COGNITO_DEVICE_KEY`). O login aceita qualquer pessoa com conta, e quem decide o acesso é o app, pelo domínio do e-mail (`lib/grupos.ts`).

## Rodar em modo demo

O modo demo sobe um Postgres embutido (PGlite), aplica as migrations e semeia o caso de exemplo do deck de êxito. Não usa banco real nem credencial.

```bash
npm install
DEMO_MODE=true npm run dev            # ou: npm run build && DEMO_MODE=true npx next start -p 3210
```

Links do demo (o `?as=` simula o login; o grupo vem do domínio do e-mail):

| Grupo | Link |
|---|---|
| Enter | `http://localhost:3000/casos?as=enter@getenter.ai` |
| Pipek | `http://localhost:3000/casos?as=pessoa@pipek.demo` |
| Dasa | `http://localhost:3000/casos?as=pessoa@dasa.demo` |

A Enter pré-visualiza outro grupo com `&as_grupo=pipek` ou `&as_grupo=dasa`. Os domínios `pipek.demo` e `dasa.demo` só valem com `DEMO_MODE=true`.

O caso de exemplo (CNJ 1001438-25.2026.5.02.0431, fisioterapeuta, mais de 3 anos, quatro pedidos) mostra **R$ 28.146,22 no piso e R$ 30.295,95 no teto**, o mesmo intervalo do deck de êxito. Os dados vêm de `data/caso_exemplo.json` (saída da Rivet sobre o caso real do deck) e as premissas por verba de `data/premissas_matriz.json` (linhas `MATRIZ` de `implementacao26-suporteacordo/dados/premissas_dasa.json`, tela Premissas).

Testes:

```bash
npm test                                   # formatação, totais, linha não precificada, política de alçada, grupos, migrations
DEMO_MODE=true npx next start -p 3210 &    # depois:
node scripts/testar-fluxo-demo.mjs         # fluxo ponta a ponta nas rotas (grava em memória; reinicie o servidor para repetir)
npx tsc --noEmit && npm run build
```

## Variáveis de ambiente

| Variável | Para quê |
|---|---|
| `DEMO_MODE` | `true` liga o modo demo. Sem ela e sem `ENTER_POSTGRES_AID_URL` o app falha alto em vez de cair em demo. |
| `ENTER_POSTGRES_AID_URL` | Banco do app (schema `ai_deployment`, leitura e escrita). Tabelas `dasa_acordo_*`. |
| `ENTER_POSTGRES_MAIN_URL` | Plataforma (`black_pearl`), só leitura. Usada pela sincronização. |
| `DASA_CUSTOMER_ID` | Customer da Dasa na plataforma. Padrão 176. |
| `DASA_REALM_MONITORING` | Realm da Dasa em `monitoring.updates`, de onde vem a audiência. Padrão `019e8dbc-7155-7372-aaf6-d05cbf42f338` (183 de 200 processos da Dasa com audiência no monitoramento têm eventos nesse realm, conferido em 01/12/2026; é o mesmo realm da Dasa no japi). |
| `DASA_TEMPLATE_ID` | Template da Rivet de Suporte de Acordo da Dasa. Padrão 1423 ("Suporte de Acordo - Dasa", clonado do 1343 da Rede Américas em 01/12/2026). |
| `DASA_DOMINIOS_PIPEK`, `DASA_DOMINIOS_DASA` | Domínios de e-mail (separados por vírgula) de cada grupo. Os domínios da Enter (`getenter.ai` e `talismanai.co`) são fixos. Domínio fora das listas é negado. |
| `CONTROL_ROOM_USER_EMAIL_HEADER` | Header do e-mail do login, se diferente dos candidatos padrão (`x-enter-email` e outros). |
| `ENTER_REFRESH_TOKEN` e `ENTER_COGNITO_DEVICE_KEY` | Credencial da plataforma para disparar cálculo e Rivet (tela Processamentos): refresh token do Cognito de uma pessoa da Enter com `internal_admin` e a chave do dispositivo do mesmo navegador (sem ela o Cognito responde "Invalid Refresh Token"). Cai com logout global; a tela avisa. |
| `ENTER_API_TOKEN` | Alternativa sem expiração: token de service account. Tem prioridade sobre o refresh token. |
| `ENTER_API_URL`, `ENTER_COGNITO_CLIENT_ID` | Opcionais. Padrão: Core API de produção e o client do Cognito usado pelo app da Verzani. |

Banco: `npm run migrate` aplica `migrations/` em `ENTER_POSTGRES_AID_URL`. Nunca tenta `create schema` (o `ai_deployment` já existe) e nunca derruba o deploy.

## Publicar

O serviço `web` do Railway tem este repositório ligado, mas não publica sozinho: merge na `main` não muda o app no ar.

1. Merge do PR na `main` (só com o aval do João).
2. No Railway, serviço `web`, publicar o último commit da `main`. Não usar "Redeploy": ele roda de novo a versão que já está no ar, não a `main`.
3. Conferir: abrir `/api/health` no app. `commit` tem que ser o mesmo da `main` no GitHub. `"origem": "upload local, sem commit"` quer dizer que o que está no ar saiu de uma pasta local (`railway up`) e pode não bater com a `main`.

O deploy reinicia o servidor e interrompe um "Sincronizar com a plataforma" em andamento: o que já entrou fica gravado e um novo clique completa o resto. As migrations rodam no `preDeploy` (`npm run migrate`) e só aplicam as novas.

## Arquitetura

```
Rivet (template da Dasa)  ->  black_pearl.template_output (lista_de_pedidos e chaves planas)
        |                                         |
        |                         lib/sync.ts (POST /api/sync, só Enter)
        v                                         v
  lib/rivet.ts  (lê o texto pt-BR da Rivet)  ->  lib/importar.ts  ->  dasa_acordo_casos / dasa_acordo_pedidos
                                                                         |
   lib/totais.ts (piso e teto em centavos, correção da Enter)  <---------+
   lib/alcada-politica.ts (parâmetros de alçada)
   lib/repo.ts (casos, correção, alçada, negociação, auditoria)  ->  app/api/*  ->  telas (app/*, components/*)
```

- **Next.js 14 (App Router) + TypeScript.** Telas em componentes de cliente que consomem `app/api/*`.
- **Dois bancos.** Plataforma só leitura (`mainDb`), banco do app com escrita (`aidDb`). Em modo demo, `aidDb` é um PGlite com as mesmas migrations; o código de SQL é o de produção.
- **Módulos puros** (sem banco, testados com `node --test`): `formato.ts`, `rivet.ts`, `totais.ts`, `alcada-politica.ts`, `grupos.ts`.
- **Auditoria total.** Toda ação que muda um caso grava em `dasa_acordo_eventos` na mesma transação (quem, grupo real, motivo, antes e depois). Só a Enter consulta.

### Telas

- **Casos:** fila (risco no piso e no teto, pedidos, não precificados, alçada) e detalhe com pedidos, Pc, Gd (pontual ou faixa), cobertura do Gd, risco no piso e no teto por linha, linhas não precificadas com o motivo, "de onde vem o número" (alavancas, julgados, procedência), correção, validação, alçada e negociação.
- **Alçadas:** política de alçada (parâmetros) e lista das alçadas dos casos.
- **Premissas:** Pc e Gd por verba da matriz da Dasa.
- **Processamentos:** só Enter. Adicionar casos colando CNJs e acompanhar cálculo, Rivet e entrada no app.
- **Auditoria:** só Enter.

### Grupos e permissões

| Ação | Pipek | Enter | Dasa |
|---|---|---|---|
| Ver caso em validação | sim | sim | não (só o que já foi enviado) |
| Corrigir pedido, validar e enviar | sim | sim | não |
| Liberar, recusar e desfazer alçada, devolver o caso | não | sim | sim |
| Revogar a liberação do risco | não | sim (admin) | devolve com motivo |
| Aprovar alçada acima do parâmetro, configurar política | não | sim | não |
| Registrar negociação, ver auditoria, sincronizar | não | sim | não |
| Adicionar casos, refazer cálculo e Rivet de um caso | não | sim | não |

O grupo vem do domínio do e-mail (`lib/grupos.ts`, regra negar por padrão). A autoria da auditoria usa sempre o grupo real do login, mesmo quando a Enter pré-visualiza outro grupo.

### Como o app lê a saída da Rivet

O contrato está em `clientes/rede-americas/implementacao26-suporteacordo/README.md` (repositório da Enter). O app lê, por execução `done` do `DASA_TEMPLATE_ID`, a section `lista_de_pedidos` e as chaves planas `total_risco_piso`, `total_risco_teto`, `total_cobertura_do_gd`, `versao_das_premissas`, `premissas_as_of` e `alcada`. Por linha: `categoria`, `valor_calculado`, `probabilidade_de_deferimento` (Pc), `grau_de_deferimento` (Gd), `gd_faixa`, `cobertura_do_gd`, `risco_piso`, `risco_teto`, `procedencia_do_numero`, `alavancas`, `n_julgado`, `ic95_pp`.

- **Gd em faixa.** `gd_faixa` ("58,0% a 100,0%") vira piso e teto do Gd. O risco no piso e no teto de cada linha é o que a Rivet devolveu, ao centavo.
- **Totais.** O app soma as linhas em centavos inteiros e compara com `total_risco_piso` e `total_risco_teto` da Rivet. Se divergirem (sem correção da Enter no caso), a tela avisa.
- **Linha não precificada.** Pc ou Gd vazios (e sem faixa): risco zero, fora do total, aparece com o selo "Não precificada" e o motivo vem de `procedencia_do_numero`. Corrigir só o Pc não precifica a linha: a correção exige Pc e Gd, e o app nunca preenche o que falta.
- **Cobertura do Gd.** Nula, vazia ou zero vira "sem leitura", nunca "0,0%".
- **Correção da Enter.** Valor calculado, Pc e Gd. Gd corrigido é pontual e substitui a faixa; sem Gd corrigido a faixa da Rivet segue. Campo deixado em branco mantém a correção anterior daquele campo; "Desfazer correção" limpa tudo. A correção trava depois do envio à Dasa.
- **Sincronização** (`lib/sync.ts`, regra pura em `lib/regra-sync.ts`, a mesma do app da Verzani): todo processo da Dasa (customer 176) com execução da Rivet, gerido pela Enter ou não (`managed_by_us` fica de fora: os casos do QL vêm da captura com `false`), um por CNJ, execução `done` mais recente do template 1423. Caso novo entra; caso existente só é atualizado enquanto está em validação e com execução diferente (a troca apaga pedidos e correções, e a auditoria registra quantas). Caso já enviado à Dasa nunca é trocado; a regra é conferida de novo dentro da transação, com a linha travada. Lista de pedidos vazia é falha (traz o motivo do `bloqueio` da Rivet), não importação. Um sync por vez (`pg_try_advisory_lock`).
- **Valores digitados** (`parseNumeroDigitado` em `lib/formato.ts`): "20.000,50", "20000,50" e "20000.00" valem 20 mil; ponto só é milhar na posição de milhar; texto ilegível é recusado. A tela mostra o valor lido antes de liberar a alçada. Dinheiro é gravado em centavos inteiros.

### Tabela de pedidos e encargos (forma do app da Verzani)

- Colunas como na Verzani: pedido (com reflexos e a origem do número), valor pedido, calculado, Pc e Gd editáveis na própria linha, risco ajustado. Gd em faixa aparece como "82,3–100,0" e o risco como piso a teto.
- Correção na linha: ao mudar um campo, aparece o motivo (obrigatório, vai para a auditoria). Na Verzani a edição salva sem motivo; aqui o motivo segue exigido.
- Rodapé: risco das verbas, juros sobre o risco, honorários de sucumbência, custas e risco total com encargos, com a fórmula da Verzani (`lib/encargos.ts`). Conferida no app da Rede Américas contra a section `risco_encargos` da Rivet 1343: execução 1710990 igual ao centavo; 1710989 com 1 centavo de diferença (o app soma o risco das linhas em centavos). Juros acompanham a correção do valor na mesma proporção.
- Reflexos, juros e encargos vêm da execução (`lista_de_pedidos[].reflexos`, `juros_calculado`; `risco_encargos`). Caso importado antes de 16/11 é completado pelo Sincronizar, só se cada pedido casar com a linha da execução na mesma ordem e categoria; nada de valor, Pc, Gd, risco ou correção muda.
- Alçada e política continuam sobre o risco das verbas (piso e teto), como antes.

### Processamentos (cálculo e Rivet pelo app)

Porte de `lib/disparos.ts` do app da Verzani (`lib/processamentos.ts`, regras puras e testadas em `lib/processamento-regras.ts`, chamadas à Core API em `lib/enter-api.ts`, tabela `dasa_acordo_processamentos`).

- **Adicionar casos** (tela Processamentos): até 100 CNJs. Mesmo universo do sync (customer 176, gerido pela Enter ou não). Processo com execução `done` da Rivet entra direto, sem recalcular. Sem execução: cálculo PJe-Calc e depois a Rivet, e o caso entra sozinho no fim. Processo já no app, com processamento em andamento, fora do universo ou com mais de um cadastro ativo na plataforma é recusado com o motivo.
- **Atualizar caso** (detalhe, só em validação): "Refazer cálculo e Rivet" ou "Rodar só a Rivet" (exige cálculo PJe-Calc concluído e com verbas). No fim os pedidos são trocados pelos da execução nova e as correções se perdem; a tela avisa com o número de correções antes de confirmar. Caso enviado à Dasa nunca é trocado, nem se for enviado durante o processamento (a regra do sync é conferida com a linha travada).
- **Etapas.** Cálculo: `POST /v1/document-groups/{id}/agents/pjecalc`, no máximo 10 ao mesmo tempo, prazo de 20 minutos. O cálculo está pronto quando o que a Rivet leria (mesma ordem da consulta dela: PJe-Calc, `completed`, com verbas, mais recente) muda para um cálculo novo; na Verzani bastava o mais recente mudar. Rivet: `POST /v1/executions`, prazo de 30 minutos, status em `black_pearl.execution`. Entrada: execução `done` mais recente, pelo mesmo importador do sync.
- **Erro:** "Tentar de novo" refaz a etapa; "Refazer desde o cálculo" volta ao começo (serve para a Rivet que saiu sem pedidos por falta de cálculo); "Pular o cálculo" segue para a Rivet quando o cálculo falhou.
- **Sem fila nem cron**, como na Verzani: o fluxo anda enquanto a tela Processamentos ou o caso está aberto. A consulta só dispara o avanço em segundo plano e responde na hora, porque o ingresso corta respostas acima de ~5 s. Um processamento em andamento por processo (índice único).

### Alçada

A política de alçada da Dasa ainda não foi definida. Os limites ficam em `dasa_acordo_alcada_parametros` (tela Alçadas, só a Enter edita), com dois parâmetros possíveis: `limite_valor_maximo` (R$) e `limite_percentual_do_risco_teto` (%). A migration 005 semeia um padrão provisório (14/11/2026): `limite_percentual_do_risco_teto = 100`, ou seja, libera sem aprovação até o risco calculado no teto. A migration nunca sobrescreve valor editado na tela.

- Nenhum parâmetro (se a Enter apagar o padrão): a tela mostra **"Alçada não configurada"**. A liberação vale sem limite e o registro guarda `estado_politica = nao_configurada`.
- Parâmetro definido e valor acima: a alçada fica **aguardando aprovação da Enter** (com os motivos), e a negociação só abre depois da aprovação.
- A sinalização `alcada` que a Rivet devolve (status e o que falta) aparece como informação, sem decidir nada.

### Audiência e nova alçada

Porte do app da Verzani (audiência corrigida, R-AUD-01, e "nova audiência pede nova alçada", R-ALC-03, ambas de 11/11/2026). Regras puras em `lib/audiencia.ts` (testes em `tests/audiencia.test.mjs`), leitura e gravação em `lib/audiencia-repo.ts`, teste de banco em `tests/nova-alcada.test.mjs`.

- **Fonte.** `monitoring.updates` (type `audiencia`, realm da Dasa), com a mesma reconstrução da Verzani: último status por data e hora, próxima = menor data futura não cancelada, realizada = passada mais recente não cancelada, redesignada, adiada nem remarcada. Uma consulta para todos os CNJs da fila (62 CNJs em cerca de 1 s, 16/11/2026), 30 s de cache por CNJ. Falha na leitura não derruba a tela: o campo mostra "sem leitura" com o aviso.
- **Correção pela Enter.** Campo "Audiência" nas informações gerais, com "Corrigir" (data, hora, tipo e motivo) e "Voltar ao monitoramento". Vale até ser removida ou até o monitoramento registrar, depois dela, uma data nova. Auditoria: `audiencia_corrigida` e `audiencia_correcao_removida`.
- **Alçada guarda a audiência.** Na liberação, a alçada fica sendo para a audiência futura que vale naquela hora (`audiencia_em`, `audiencia_tipo`); o painel mostra "Para a audiência de".
- **Nova audiência pede nova alçada.** Se o monitoramento mostra audiência realizada (não cancelada, redesignada, adiada nem remarcada) na data da alçada ou depois, e há outra marcada, o painel mostra o aviso e "Liberar nova alçada", o selo vira "Nova audiência: falta a alçada" e o caso volta para "Aguardando alçada" na fila da Dasa. A liberação nova substitui a anterior, que fica no "antes" do evento. O servidor confere a nova audiência antes de aceitar. Alçada sem audiência guardada (liberada antes da migration 008) usa a audiência realizada a partir do dia da liberação. Acordo fechado tira o aviso.
- **Remarcação.** Audiência da alçada que mudou de data sem ter acontecido (remarcada antes, ou passou sem registro de realizada): a alçada segue valendo, o caso não volta para a fila e o painel só informa "Audiência remarcada de X para Y". Quem quiser rever a alçada desfaz e libera de novo.
- **Diferença deliberada da Verzani (16/11/2026):** lá, qualquer próxima audiência diferente da guardada pede alçada nova, inclusive a remarcação, e o aviso diz que a alçada foi usada numa audiência que não aconteceu. Aqui a alçada só conta como usada com audiência realizada. Limite: audiência cancelada que o monitoramento nunca registrou conta como realizada; para isso a Enter tem o "Corrigir".
- **Negociação** continua uma por caso: a nova alçada não limpa contato, propostas nem desfecho.

### Queda passageira do banco

O conector de banco da plataforma (`connector.railway.internal`) devolve `could not get connection from the pool - AllServersDown` (58000) na primeira conexão depois de alguns minutos sem uso e volta em 10 a 15 segundos (16/11/2026: 17:17, 23:09, 23:19 e 23:24). O ingresso corta em 5 s e a tela mostrava "Erro 503". A tela agora repete sozinha a leitura (GET) que falha com erro do servidor, depois de 3 s e de mais 5 s (`lib/repeticao.ts`); escrita nunca é repetida, porque pode ter sido gravada. A causa fica no conector, com a equipe da plataforma.

### PDF da proposta

Porte do `lib/pdf.ts` da Verzani (pdfkit 0.15.0, sem binário externo; fonte Geist em `assets/fonts`, licença OFL). Rota `GET /api/casos/[id]/documento`. Botões: "Baixar PDF" no topo do caso em validação (como na tela /casos da Verzani), "Baixar PDF da proposta" (com alçada) e "Baixar PDF (pré-visualizar)" (antes da liberação). Mesmo layout: informações gerais com a audiência, resumo do processo, resumo financeiro, memória de cálculo, laudos de insalubridade (só com pedido de insalubridade, até 12 por grau) e o cartão da alçada com a audiência a que ela se refere. O risco sai em faixa (piso a teto), como na tela. `pdfkit` fica fora do bundle do Next (`next.config.js`), senão perde os arquivos de métrica de fonte.

## Migrations

| Arquivo | Conteúdo |
|---|---|
| `001_base.sql` | `dasa_acordo_usuarios`, `dasa_acordo_casos`, `dasa_acordo_pedidos` |
| `002_alcada.sql` | `dasa_acordo_alcada_parametros`, `dasa_acordo_alcadas`, `dasa_acordo_recusas` |
| `003_negociacao.sql` | `dasa_acordo_negociacao` |
| `004_eventos.sql` | `dasa_acordo_eventos` (auditoria) |
| `005_alcada_padrao_provisorio.sql` | padrão provisório da política: 100% do risco no teto (`on conflict do nothing`) |
| `006_processamentos.sql` | `dasa_acordo_processamentos` (cálculo, Rivet e entrada pelo app) |
| `007_composicao_encargos.sql` | colunas novas: `juros_calculado` e `composicao` (reflexos) nos pedidos, `rivet_encargos` no caso |
| `008_audiencia.sql` | `dasa_acordo_audiencia_corrigida` e colunas `audiencia_em`, `audiencia_tipo` na alçada |

Controle em `dasa_acordo_schema_migrations`.

## O que difere do app original e de onde veio o método

O método e a estrutura (fila, detalhe com valor × Pc × Gd, correção pela Enter, validação, alçada, negociação, auditoria, modo demo, grupos por domínio) vêm do app de Suporte de Acordo que a Enter mantém para o escritório Verzani & Sandrini, usado só como referência de lógica e de apresentação. Nenhum valor, texto de cliente, nome de pessoa, identificador ou matriz desse app foi copiado. As diferenças:

- Tabelas `dasa_acordo_*`, customer 176, template por `DASA_TEMPLATE_ID`, três grupos (Pipek, Enter, Dasa) com domínios por variável de ambiente.
- Gd em faixa, com risco no piso e no teto em toda tela e em toda lista. O app original mostrava um risco único.
- Linha não precificada explícita, com motivo, em vez de Gd zerado.
- Cobertura do Gd vazia mostra "sem leitura".
- Alçada como configuração sem valores, com aprovação da Enter acima do parâmetro. No app original o cliente digita o valor livremente.
- Modo demo com Postgres embutido (PGlite) rodando as mesmas migrations e o mesmo SQL de produção, em vez de um repositório paralelo em memória.
- Estágios simplificados: validação (Pipek e Enter) e Dasa; a alçada tem status próprio.

## O que ficou de fora da v1

Resultado da audiência pelo escritório e histórico de alçadas por rodada, laudos e banco de laudos, espelho de leitura e vigia do banco, celebração de acordo fechado, KPIs e tela de acordos, motor de fallback de Pc e Gd, solicitação de caso pelo cliente, ocultação de linhas repetidas, geração de Word, notificações por e-mail e Slack, visão somente leitura por lista de e-mails, arquivamento de caso, juros, honorários e custas no risco.

## Não testado

- **Leitura do monitoramento pelo app.** A consulta foi conferida no banco de produção pela conexão de réplica da Enter (16/11/2026), mas não com o usuário de banco do app (`ENTER_POSTGRES_MAIN_URL`). Se ele não ler `monitoring.updates`, a audiência aparece como "sem leitura" e o aviso de nova audiência não dispara.

- **Processamentos contra a plataforma.** Regras testadas (`tests/processamento-regras.test.mjs`) e fluxo inteiro no demo com a plataforma simulada. Não rodou em produção: falta a credencial no Railway. As rotas da Core API são as que o app da Verzani usa em produção. Também sem prova: se o usuário de banco do app lê `japi.calculos_trabalhistas`, `japi.verbas`, `japi.casos` e `black_pearl.subsidies` (o sync só lê `black_pearl.document_group`, `execution` e `template_output`). Se não ler, o processamento para com o erro na tela.

- **Sincronização contra a plataforma.** No app da Rede Américas, leitura e importação testadas em 13/11/2026 com a saída real da execução 1707568 do template 1343 (14 pedidos, 9 não precificados, R$ 8.314,95 a R$ 8.382,67, igual à Rivet). O `template_output.value` traz texto entre aspas JSON (`"rede_americas_v1"` lá, `"dasa_v1"` aqui); `normalizarValor` tira as aspas. A consulta ao `black_pearl` em si só roda no deploy, com `ENTER_POSTGRES_MAIN_URL`.
- **Postgres real.** O SQL roda no PGlite (mesmo dialeto), mas não foi executado num Postgres do Railway.
- **Login real pelo Control Room.** Só o `?as=` do demo foi exercitado.
- **Linha não precificada na tela.** O caso de exemplo do deck não tem linha sem preço, então a tela dela só foi coberta por teste unitário (formato real da saída da Rivet) e não por caso de demonstração; criar um caso de demonstração exigiria valores que não existem nos arquivos da Dasa.
