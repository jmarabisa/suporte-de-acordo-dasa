-- Processamento pelo app (porte do lib/disparos.ts do app da Verzani, migration 009 de lá): adicionar um caso,
-- ou refazer um que já está no app, dispara o cálculo trabalhista (agente PJe-Calc da plataforma) e, quando ele
-- termina, a Rivet da Dasa (template 1423). Cada linha acompanha as etapas para a tela mostrar o
-- andamento e o erro. Ver lib/processamentos.ts e lib/processamento-regras.ts.
create table if not exists ai_deployment.dasa_acordo_processamentos (
  id                          uuid primary key default gen_random_uuid(),
  document_group_id           bigint not null,
  cnj                         text not null,
  -- 'novo' = caso fora do app, entra no fim; 'reprocessar' = caso já no app (em validação), troca os pedidos.
  tipo                        text not null check (tipo in ('novo', 'reprocessar')),
  caso_id                     uuid,
  -- 'calculo' -> 'rivet' -> 'importacao' -> 'concluido'
  etapa                       text not null default 'calculo' check (etapa in ('calculo', 'rivet', 'importacao', 'concluido')),
  status                      text not null default 'andamento' check (status in ('andamento', 'concluido', 'erro')),
  erro                        text,
  -- Cálculo que a Rivet leria antes do disparo (mesma ordem da consulta da Rivet) e o mais recente por data.
  -- O cálculo novo é o que aparecer com outro id.
  calculo_anterior_id         uuid,
  calculo_recente_anterior_id uuid,
  calculo_novo_id             uuid,
  calculo_disparado_em        timestamptz,
  calculo_concluido_em        timestamptz,
  execution_id                bigint,
  execucao_disparada_em       timestamptz,
  execucao_concluida_em       timestamptz,
  solicitado_por              uuid,
  criado_em                   timestamptz not null default now(),
  atualizado_em               timestamptz not null default now(),
  verificado_em               timestamptz
);

create index if not exists dasa_acordo_processamentos_status_idx
  on ai_deployment.dasa_acordo_processamentos (status, criado_em desc);

-- Um processamento em andamento por processo: dois cliques (ou duas abas) não disparam o mesmo cálculo duas vezes.
create unique index if not exists dasa_acordo_processamentos_um_ativo_idx
  on ai_deployment.dasa_acordo_processamentos (cnj) where status = 'andamento';
