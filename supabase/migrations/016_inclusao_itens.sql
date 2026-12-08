-- Inclusão de itens em pedido já enviado (opção 1: linha pendente dentro do pedido).
--  * A França solicita a inclusão de produtos que ainda não estão no pedido, em caixas fechadas,
--    com motivo. O pedido não muda de etapa.
--  * A solicitação fica em pedido_inclusao (pendente) até o Supply aprovar ou recusar linha a linha.
--    Aprovada, vira uma linha comum de pedido_item marcada com inclusao_id: o PCP planeja, Operações
--    recebe e ela segue para packing list e invoice como as demais.
--  * Antecedência congelada na solicitação (dias entre a solicitação e o embarque) define a cor:
--    mais de 30 só o selo; 20 a 30 amarelo; 15 a 19 laranja; menos de 15 vermelho.
--  * Aceita inclusão até o início do packing list. Se o pedido avança (packing list, cancelamento,
--    recusa) com inclusão pendente, ela expira sozinha com o motivo.
--  * Escrita só pelas funções abaixo; leitura segue a visibilidade do pedido.

create table pedido_inclusao (
  id bigserial primary key,
  pedido_id uuid not null references pedido(id) on delete cascade,
  sku text not null references produto(sku),
  caixas integer not null check (caixas > 0),
  qtd numeric not null check (qtd > 0),
  qtd_aprovada numeric,
  preco_eur numeric,
  motivo text not null,
  status text not null default 'pendente' check (status in ('pendente','aprovada','recusada','cancelada','expirada')),
  antecedencia_dias integer not null,
  embarque_na_solicitacao date not null,
  solicitado_por uuid not null references auth.users(id),
  solicitado_em timestamptz not null default now(),
  resposta text,
  respondido_por uuid references auth.users(id),
  respondido_em timestamptz
);
create index pedido_inclusao_pedido on pedido_inclusao (pedido_id);
create unique index pedido_inclusao_pendente_unica on pedido_inclusao (pedido_id, sku) where status = 'pendente';

alter table pedido_item add column inclusao_id bigint references pedido_inclusao(id) on delete set null;

alter table pedido_inclusao enable row level security;
create policy "ler inclusoes" on pedido_inclusao for select using (exists (select 1 from pedido p where p.id = pedido_id));

-- Etapas em que o pedido aceita inclusão (até o início do packing list).
create or replace function aceita_inclusao(p_status status_pedido) returns boolean
language sql immutable set search_path = public as $$
  select p_status in ('enviado','em_validacao_supply','ajustado_supply','aguardando_fr','aprovado','em_planejamento_pcp','plano_concluido','em_recebimento')
$$;

create or replace function solicitar_inclusao(p_pedido uuid, p_itens jsonb, p_motivo text) returns integer
language plpgsql security definer set search_path = public as $$
declare ped pedido; it jsonb; prd produto; cxn numeric; hj date := (now() at time zone 'America/Sao_Paulo')::date; n integer := 0;
begin
  if not sou('{franca,admin}') then raise exception 'Só a França pode solicitar inclusões.'; end if;
  select * into ped from pedido where id = p_pedido for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if not aceita_inclusao(ped.status) then raise exception 'Este pedido não aceita mais inclusões (a montagem dos pallets já começou ou ele foi encerrado). Faça um novo pedido.'; end if;
  if ped.data_embarque <= hj then raise exception 'A data de embarque deste pedido já passou.'; end if;
  if coalesce(length(trim(p_motivo)), 0) < 5 then raise exception 'Informe o motivo da inclusão.'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then raise exception 'Escolha pelo menos um produto.'; end if;

  for it in select * from jsonb_array_elements(p_itens) loop
    select * into prd from produto where sku = it->>'sku';
    if not found or not prd.ativo then raise exception 'O produto % não está disponível.', it->>'sku'; end if;
    cxn := nullif(it->>'caixas', '')::numeric;
    if cxn is null or cxn <= 0 or cxn <> trunc(cxn) then raise exception 'Informe caixas inteiras para o item %.', prd.sku; end if;
    if coalesce(prd.multiplo_caixa, 0) <= 0 then raise exception 'O item % não tem múltiplo de caixa cadastrado. Fale com o Supply.', prd.sku; end if;
    if exists (select 1 from pedido_item where pedido_id = p_pedido and sku = prd.sku) then
      raise exception 'O item % já está no pedido. Para mudar a quantidade, fale com o Supply.', prd.sku; end if;
    if exists (select 1 from pedido_inclusao where pedido_id = p_pedido and sku = prd.sku and status = 'pendente') then
      raise exception 'Já existe uma inclusão do item % aguardando o Supply.', prd.sku; end if;
    if sou('{franca}') and not item_sazonal_liberado(prd.sku, ped.data_embarque) then
      raise exception 'O item % é sazonal e está fora da campanha para este embarque.', prd.sku; end if;

    insert into pedido_inclusao (pedido_id, sku, caixas, qtd, motivo, antecedencia_dias, embarque_na_solicitacao, solicitado_por)
      values (p_pedido, prd.sku, cxn::integer, cxn * prd.multiplo_caixa, trim(p_motivo), ped.data_embarque - hj, ped.data_embarque, auth.uid());
    insert into pedido_alteracao (pedido_id, usuario, sku, campo, valor_antigo, valor_novo)
      values (p_pedido, auth.uid(), prd.sku, 'inclusao_solicitada', null, (cxn * prd.multiplo_caixa)::text);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function responder_inclusao(p_id bigint, p_aprovar boolean, p_caixas integer default null, p_resposta text default null) returns void
language plpgsql security definer set search_path = public as $$
declare inc pedido_inclusao; ped pedido; prd produto; cx integer; q numeric;
begin
  if not sou('{supply,admin}') then raise exception 'Só o Supply responde inclusões.'; end if;
  select * into inc from pedido_inclusao where id = p_id for update;
  if not found then raise exception 'Inclusão não encontrada.'; end if;
  if inc.status <> 'pendente' then raise exception 'Esta inclusão já foi respondida ou cancelada. Recarregue a página.'; end if;
  select * into ped from pedido where id = inc.pedido_id for update;

  if not p_aprovar then
    if coalesce(length(trim(p_resposta)), 0) < 3 then raise exception 'Informe o motivo da recusa.'; end if;
    update pedido_inclusao set status = 'recusada', resposta = trim(p_resposta), respondido_por = auth.uid(), respondido_em = now() where id = p_id;
    insert into pedido_alteracao (pedido_id, usuario, sku, campo, valor_antigo, valor_novo)
      values (inc.pedido_id, auth.uid(), inc.sku, 'inclusao_recusada', inc.qtd::text, null);
    return;
  end if;

  if not aceita_inclusao(ped.status) then raise exception 'O pedido já avançou para a montagem dos pallets e não aceita inclusões.'; end if;
  select * into prd from produto where sku = inc.sku;
  if coalesce(prd.multiplo_caixa, 0) <= 0 then raise exception 'O item % está sem múltiplo de caixa no cadastro.', inc.sku; end if;
  cx := coalesce(p_caixas, inc.caixas);
  if cx is null or cx <= 0 then raise exception 'Informe as caixas aprovadas.'; end if;
  q := cx * prd.multiplo_caixa;
  if exists (select 1 from pedido_item where pedido_id = inc.pedido_id and sku = inc.sku) then
    raise exception 'O item % já está no pedido (incluído por outra via). Recuse esta inclusão ou ajuste a linha existente.', inc.sku; end if;

  insert into pedido_item (pedido_id, sku, qtd_solicitada, qtd_aprovada, caixas_solicitadas, preco_eur, inclusao_id)
    values (inc.pedido_id, inc.sku, inc.qtd, q, inc.caixas, prd.preco_interco_eur, inc.id);
  update pedido_inclusao set status = 'aprovada', qtd_aprovada = q, preco_eur = prd.preco_interco_eur,
         resposta = nullif(trim(coalesce(p_resposta, '')), ''), respondido_por = auth.uid(), respondido_em = now()
   where id = p_id;
  insert into pedido_alteracao (pedido_id, usuario, sku, campo, valor_antigo, valor_novo)
    values (inc.pedido_id, auth.uid(), inc.sku, 'inclusao_aprovada', inc.qtd::text, q::text);
end $$;

create or replace function cancelar_inclusao(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare inc pedido_inclusao;
begin
  if not sou('{franca,admin}') then raise exception 'Só a França pode cancelar a própria solicitação.'; end if;
  select * into inc from pedido_inclusao where id = p_id for update;
  if not found then raise exception 'Inclusão não encontrada.'; end if;
  if inc.status <> 'pendente' then raise exception 'O Supply já respondeu esta inclusão. Recarregue a página.'; end if;
  update pedido_inclusao set status = 'cancelada', respondido_por = auth.uid(), respondido_em = now() where id = p_id;
  insert into pedido_alteracao (pedido_id, usuario, sku, campo, valor_antigo, valor_novo)
    values (inc.pedido_id, auth.uid(), inc.sku, 'inclusao_cancelada', inc.qtd::text, null);
end $$;

-- Pedido avançou sem resposta: as inclusões pendentes expiram com o motivo.
create or replace function expirar_inclusoes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status and not aceita_inclusao(new.status) then
    update pedido_inclusao
       set status = 'expirada', respondido_em = now(),
           resposta = case new.status
             when 'cancelado' then 'O pedido foi cancelado antes da resposta do Supply.'
             when 'recusado_supply' then 'O pedido foi recusado pelo Supply.'
             else 'A montagem dos pallets começou antes da resposta do Supply.' end
     where pedido_id = new.id and status = 'pendente';
  end if;
  return null;
end $$;
create trigger expirar_inclusoes after update of status on pedido for each row execute function expirar_inclusoes();

revoke all on function solicitar_inclusao(uuid, jsonb, text) from public, anon;
revoke all on function responder_inclusao(bigint, boolean, integer, text) from public, anon;
revoke all on function cancelar_inclusao(bigint) from public, anon;
grant execute on function solicitar_inclusao(uuid, jsonb, text) to authenticated;
grant execute on function responder_inclusao(bigint, boolean, integer, text) to authenticated;
grant execute on function cancelar_inclusao(bigint) to authenticated;
revoke all on function expirar_inclusoes() from public, anon, authenticated;
