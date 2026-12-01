-- Negociação depois da alçada liberada. Só a Enter grava; Pipek e Dasa veem.
create table if not exists ai_deployment.dasa_acordo_negociacao (
  caso_id            uuid primary key references ai_deployment.dasa_acordo_casos(id) on delete cascade,
  contato_em         date,
  primeira_proposta  numeric,
  contraproposta     numeric,
  contraproposta_em  date,
  -- em_negociacao | acordo_fechado | sem_acordo
  desfecho           text not null default 'em_negociacao' check (desfecho in ('em_negociacao', 'acordo_fechado', 'sem_acordo')),
  valor_fechado      numeric,
  fechado_em         date,
  motivo             text,
  atualizado_por     uuid references ai_deployment.dasa_acordo_usuarios(id),
  atualizado_em      timestamptz not null default now()
);
