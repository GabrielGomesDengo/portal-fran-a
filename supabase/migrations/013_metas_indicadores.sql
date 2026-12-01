-- Metas dos indicadores (em %), editáveis em Parâmetros / tabela mestre.
insert into parametro values
  ('meta_atendimento_volume', '98', 'Meta de atendimento em volume (%)'),
  ('meta_atendimento_sku', '95', 'Meta de produtos 100% atendidos (%)'),
  ('meta_atendimento_valor', '98', 'Meta de atendimento em valor (%)'),
  ('meta_shelf_life', '95', 'Meta de lotes dentro do contract date na chegada (%)'),
  ('meta_pontualidade', '95', 'Meta de pedidos liberados até a data de embarque (%)')
on conflict (chave) do nothing;
