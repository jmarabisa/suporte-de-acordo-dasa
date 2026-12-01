-- Audiência do caso e nova audiência pede nova alçada (16/11/2026), porte do app da Verzani (migration 020 dela e a
-- regra R-ALC-03).
--
-- 1. Correção da audiência pela Enter: quando o monitoramento traz a data ou o tipo errado, a Enter corrige no caso. Vale
--    até ser removida ou até o monitoramento registrar, depois dela, uma data nova (regra em lib/audiencia.ts). Uma linha
--    por caso; o histórico fica em dasa_acordo_eventos (audiencia_corrigida, audiencia_correcao_removida).
create table if not exists ai_deployment.dasa_acordo_audiencia_corrigida (
  caso_id                uuid primary key references ai_deployment.dasa_acordo_casos(id) on delete cascade,
  audiencia_em           text not null,  -- 'AAAA-MM-DDTHH:mm:ss', horário de Brasília
  tipo                   text,
  motivo                 text not null,
  monitoring_antes_em    text,           -- o que o monitoramento dizia na hora da correção
  monitoring_antes_tipo  text,
  corrigido_por          uuid references ai_deployment.dasa_acordo_usuarios(id),
  corrigido_em           timestamptz not null default now()
);

-- 2. A audiência a que a alçada se refere, guardada na liberação. Com ela o app sabe quando a alçada já foi usada e há
--    outra audiência marcada. Alçada liberada antes desta migration fica sem audiência e usa as audiências realizadas.
alter table ai_deployment.dasa_acordo_alcadas add column if not exists audiencia_em text;
alter table ai_deployment.dasa_acordo_alcadas add column if not exists audiencia_tipo text;
