-- Pedido da França sempre em caixas fechadas: a quantidade tem de ser múltiplo exato
-- do múltiplo de caixa do produto (e o produto precisa ter múltiplo cadastrado).
-- Vale para a França; Supply/Admin seguem podendo ajustar (a tela deles arredonda para caixa).
create or replace function validar_caixa_fechada() returns trigger
language plpgsql security definer set search_path = public as $$
declare mult numeric; desc_ text;
begin
  if not sou('{franca}') then return new; end if;
  if tg_op = 'UPDATE' and new.sku = old.sku and new.qtd_solicitada = old.qtd_solicitada then return new; end if;
  select multiplo_caixa, descricao_br into mult, desc_ from produto where sku = new.sku;
  if mult is null or mult <= 0 then
    raise exception 'O item % (%) não tem múltiplo de caixa cadastrado e não pode ser pedido. Fale com o Supply.', new.sku, desc_;
  end if;
  if new.qtd_solicitada <= 0 or mod(new.qtd_solicitada, mult) <> 0 then
    raise exception 'O item % precisa ser pedido em caixas fechadas de %: % não é múltiplo de %.', new.sku, mult, new.qtd_solicitada, mult;
  end if;
  new.caixas_solicitadas := new.qtd_solicitada / mult;
  return new;
end $$;
create trigger validar_caixa_fechada before insert or update on pedido_item for each row execute function validar_caixa_fechada();
revoke all on function validar_caixa_fechada() from public, anon, authenticated;
