-- Padrão provisório da política de alçada (14/11/2026), enquanto a Dasa não define a dela.
-- Libera sem aprovação da Enter até 100% do risco calculado no teto: o limite neutro, igual ao da calculadora
-- (que usa o risco calculado como teto padrão). A Enter muda na tela de parâmetros; "do nothing" nunca
-- sobrescreve um valor já editado.
insert into ai_deployment.dasa_acordo_alcada_parametros (chave, valor_num)
values ('limite_percentual_do_risco_teto', 100)
on conflict (chave) do nothing;
