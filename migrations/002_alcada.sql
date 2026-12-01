-- Alçada: parâmetros da política (começam vazios), liberação e recusa por caso.

-- Um parâmetro por chave. Sem linha, ou valor nulo, o parâmetro não existe e a tela mostra "Alçada não configurada".
create table if not exists ai_deployment.dasa_acordo_alcada_parametros (
  chave          text primary key,
  valor_num      numeric,
  atualizado_por uuid references ai_deployment.dasa_acordo_usuarios(id),
  atualizado_em  timestamptz not null default now()
);

create table if not exists ai_deployment.dasa_acordo_alcadas (
  id               uuid primary key default gen_random_uuid(),
  caso_id          uuid not null unique references ai_deployment.dasa_acordo_casos(id) on delete cascade,
  valor_liberado   numeric not null,
  -- liberada: vale. aguardando_aprovacao: acima de um parâmetro, espera a Enter.
  status           text not null check (status in ('liberada', 'aguardando_aprovacao')),
  -- estado da política na hora: nao_configurada, dentro ou aprovacao_necessaria.
  estado_politica  text not null check (estado_politica in ('nao_configurada', 'dentro', 'aprovacao_necessaria')),
  motivos          jsonb not null default '[]'::jsonb,
  risco_piso_na_liberacao numeric,
  risco_teto_na_liberacao numeric,
  observacao       text,
  liberado_por     uuid not null references ai_deployment.dasa_acordo_usuarios(id),
  liberado_em      timestamptz not null default now(),
  aprovado_por     uuid references ai_deployment.dasa_acordo_usuarios(id),
  aprovado_em      timestamptz,
  motivo_aprovacao text
);

create table if not exists ai_deployment.dasa_acordo_recusas (
  caso_id      uuid primary key references ai_deployment.dasa_acordo_casos(id) on delete cascade,
  motivo       text not null,
  recusado_por uuid references ai_deployment.dasa_acordo_usuarios(id),
  recusado_em  timestamptz not null default now()
);
