-- Suporte de Acordo da Dasa: usuários, casos e pedidos (linhas da Rivet).
-- Tabelas com prefixo dasa_acordo_ no schema ai_deployment. Sem "create schema" (o schema já existe no banco da plataforma).

create table if not exists ai_deployment.dasa_acordo_usuarios (
  id         uuid primary key default gen_random_uuid(),
  email      text not null unique,
  nome       text,
  grupo      text not null check (grupo in ('pipek', 'enter', 'dasa')),
  criado_em  timestamptz not null default now()
);

create table if not exists ai_deployment.dasa_acordo_casos (
  id                       uuid primary key default gen_random_uuid(),
  document_group_id        bigint,
  cnj                      text not null,
  customer_id              bigint not null,
  execution_id_referencia  bigint,
  -- validacao: Pipek e Enter conferem e corrigem. dasa: risco liberado para a Dasa.
  estagio                  text not null default 'validacao' check (estagio in ('validacao', 'dasa')),
  validado_por             uuid references ai_deployment.dasa_acordo_usuarios(id),
  validado_em              timestamptz,
  -- Totais e metadados como a Rivet devolveu na execução (conferência contra a soma das linhas).
  rivet_total_risco_piso   numeric,
  rivet_total_risco_teto   numeric,
  rivet_cobertura_gd       text not null default '',
  rivet_versao_premissas   text not null default '',
  rivet_premissas_as_of    text not null default '',
  rivet_alcada             jsonb,
  contexto                 jsonb not null default '{}'::jsonb,
  criado_em                timestamptz not null default now(),
  atualizado_em            timestamptz not null default now(),
  unique (cnj)
);
create index if not exists dasa_acordo_casos_estagio_idx on ai_deployment.dasa_acordo_casos (estagio);

create table if not exists ai_deployment.dasa_acordo_pedidos (
  id                       uuid primary key default gen_random_uuid(),
  caso_id                  uuid not null references ai_deployment.dasa_acordo_casos(id) on delete cascade,
  ordem                    int not null default 0,
  categoria                text not null,
  slug                     text,
  valor_pedido             numeric,
  valor_calculado          numeric not null default 0,
  pc                       numeric,
  gd                       numeric,
  gd_faixa_piso            numeric,
  gd_faixa_teto            numeric,
  cobertura_gd             numeric,
  risco_piso               numeric not null default 0,
  risco_teto               numeric not null default 0,
  alavancas                text not null default '',
  n_julgado                int,
  ic95_pp                  text not null default '',
  procedencia              text not null default '',
  nao_precificada          boolean not null default false,
  motivo_nao_precificada   text,
  -- Correção da Enter (campos nulos: não corrigidos).
  corrigido_valor_calculado numeric,
  corrigido_pc             numeric,
  corrigido_gd             numeric,
  corrigido_motivo         text,
  corrigido_por            uuid references ai_deployment.dasa_acordo_usuarios(id),
  corrigido_em             timestamptz
);
create index if not exists dasa_acordo_pedidos_caso_idx on ai_deployment.dasa_acordo_pedidos (caso_id, ordem);
