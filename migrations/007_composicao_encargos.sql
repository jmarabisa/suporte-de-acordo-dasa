-- Forma da tabela de pedidos do app da Verzani (16/11/2026): reflexos de cada pedido, juros do cálculo por linha e
-- encargos do caso (honorários e custas), como a Rivet da Dasa já grava na execução
-- (lista_de_pedidos[].reflexos, valor_principal, valor_reflexos, juros_calculado; section risco_encargos).
-- Só colunas novas e anuláveis: nada existente muda. Caso importado antes fica com null até o Sincronizar preencher.
alter table ai_deployment.dasa_acordo_pedidos add column if not exists juros_calculado numeric;
alter table ai_deployment.dasa_acordo_pedidos add column if not exists composicao jsonb;
alter table ai_deployment.dasa_acordo_casos add column if not exists rivet_encargos jsonb;
