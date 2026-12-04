-- Rascunho de pedido: a França monta o pedido agora e envia depois.
--  * O número FR-AAMM-NNNN só nasce no envio. Rascunho descartado não deixa buraco na numeração
--    e o mês do número é o do envio. Enquanto rascunho, o número é RASCUNHO-xxxxxxxx.
--  * criado_em passa a ser a data do envio (o ciclo do pedido conta a partir dali).
--  * Rascunho só aparece para a França e para quem o criou: não entra nas filas do Supply,
--    PCP e Operações nem nos indicadores.
--  * A França pode descartar (apagar) um rascunho. Pedido enviado não volta a ser rascunho.
--  * No rascunho os itens são guardados como estão; no envio o banco confere de novo:
--    pelo menos um item, caixas fechadas com o múltiplo atual e sazonais dentro da campanha.

create or replace function proximo_numero_pedido() returns text
language sql volatile security definer set search_path = public as $$
  select 'FR-' || to_char(now() at time zone 'America/Sao_Paulo', 'YYMM') || '-' || lpad(nextval('pedido_numero_seq')::text, 4, '0')
$$;

alter table pedido alter column numero drop default;

create or replace function numerar_pedido() returns trigger
language plpgsql security definer set search_path = public as $$
declare sazonais text; quebrados text;
begin
  if tg_op = 'INSERT' then
    new.numero := case when new.status = 'rascunho'
      then 'RASCUNHO-' || upper(substr(replace(new.id::text, '-', ''), 1, 8))
      else proximo_numero_pedido() end;
    return new;
  end if;

  new.numero := old.numero;   -- número não se edita pela API
  if new.status = 'rascunho' and old.status <> 'rascunho' then
    raise exception 'Um pedido já enviado não pode voltar a ser rascunho.';
  end if;

  if old.status = 'rascunho' and new.status <> 'rascunho' then
    if new.status <> 'enviado' then
      raise exception 'Um rascunho só pode ser enviado ou descartado.';
    end if;
    if not exists (select 1 from pedido_item where pedido_id = new.id and qtd_solicitada > 0) then
      raise exception 'O pedido precisa de pelo menos um item para ser enviado.';
    end if;
    if sou('{franca}') then
      select string_agg(i.sku, ', ' order by i.sku) into quebrados
        from pedido_item i join produto p on p.sku = i.sku
       where i.pedido_id = new.id and (coalesce(p.multiplo_caixa, 0) <= 0 or mod(i.qtd_solicitada, p.multiplo_caixa) <> 0);
      if quebrados is not null then
        raise exception 'Itens fora de caixa fechada (o múltiplo pode ter mudado desde que o rascunho foi salvo): %.', quebrados;
      end if;
      select string_agg(i.sku, ', ' order by i.sku) into sazonais
        from pedido_item i where i.pedido_id = new.id and not item_sazonal_liberado(i.sku, new.data_embarque);
      if sazonais is not null then
        raise exception 'Itens sazonais fora da campanha para esta data de embarque: %. Remova-os ou altere o envio.', sazonais;
      end if;
    end if;
    new.numero := proximo_numero_pedido();
    new.criado_em := now();
  end if;
  return new;
end $$;
create trigger numerar_pedido before insert or update on pedido for each row execute function numerar_pedido();

-- Sazonal: no rascunho o item fica guardado; a conferência acontece no envio (acima).
create or replace function validar_item_sazonal() returns trigger
language plpgsql security definer set search_path = public as $$
declare emb date; st status_pedido; saz text;
begin
  if not sou('{franca}') then return new; end if;
  if tg_op = 'UPDATE' and new.sku = old.sku and new.qtd_solicitada <= old.qtd_solicitada then return new; end if;
  select data_embarque, status into emb, st from pedido where id = new.pedido_id;
  if st = 'rascunho' then return new; end if;
  if not item_sazonal_liberado(new.sku, emb) then
    select sazonalidade into saz from produto where sku = new.sku;
    raise exception 'O item % é sazonal (%) e só pode ser pedido durante uma campanha aberta, com embarque dentro da janela da campanha.',
      new.sku, case saz when 'pascoa' then 'Páscoa' else 'Natal' end;
  end if;
  return new;
end $$;

-- Quem vê rascunho: a França e quem criou.
drop policy "ler pedidos" on pedido;
create policy "ler pedidos" on pedido for select using (
  auth.uid() is not null and (status <> 'rascunho' or criado_por = auth.uid() or sou('{franca}'))
);

create policy "descartar rascunho" on pedido for delete using (
  status = 'rascunho' and (criado_por = auth.uid() or sou('{franca}'))
);

-- Itens seguem a visibilidade do pedido. A política única "for all" deixava o Supply ler
-- itens de rascunho; agora leitura e escrita ficam separadas. A França também não inclui
-- mais itens em pedido já enviado (o envio agora nasce como rascunho e só depois muda).
drop policy "ler itens" on pedido_item;
drop policy "editar itens" on pedido_item;
create policy "ler itens" on pedido_item for select using (exists (select 1 from pedido p where p.id = pedido_id));
create policy "incluir itens" on pedido_item for insert with check (
  sou('{supply,admin}') or (sou('{franca}') and exists (
    select 1 from pedido p where p.id = pedido_id and p.status in ('rascunho','aguardando_fr')))
);
create policy "alterar itens" on pedido_item for update
  using (
    sou('{supply,admin}') or (sou('{franca}') and exists (
      select 1 from pedido p where p.id = pedido_id and p.status in ('rascunho','aguardando_fr')))
  )
  with check (
    sou('{supply,admin}') or (sou('{franca}') and exists (
      select 1 from pedido p where p.id = pedido_id and p.status in ('rascunho','aguardando_fr')))
  );
create policy "remover itens" on pedido_item for delete using (
  sou('{supply,admin}') or (sou('{franca}') and exists (
    select 1 from pedido p where p.id = pedido_id and p.status in ('rascunho','aguardando_fr')))
);

revoke all on function proximo_numero_pedido() from public, anon, authenticated;
revoke all on function numerar_pedido() from public, anon, authenticated;
