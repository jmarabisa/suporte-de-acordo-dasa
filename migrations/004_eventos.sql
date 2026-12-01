-- Auditoria: toda ação que muda um caso, só inserção. autor_grupo é o grupo real de quem fez
-- ('sistema' quando não há autor); via_preview marca a Enter vendo como outro grupo.
create table if not exists ai_deployment.dasa_acordo_eventos (
  id           uuid primary key default gen_random_uuid(),
  caso_id      uuid,
  cnj          text,
  acao         text not null,
  motivo       text,
  antes        jsonb,
  depois       jsonb,
  autor        uuid,
  autor_grupo  text not null,
  via_preview  boolean not null default false,
  em           timestamptz not null default now()
);
create index if not exists dasa_acordo_eventos_caso_idx on ai_deployment.dasa_acordo_eventos (caso_id, em desc);
create index if not exists dasa_acordo_eventos_em_idx on ai_deployment.dasa_acordo_eventos (em desc);
