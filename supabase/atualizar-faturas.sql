-- ============================================================
--  ATUALIZAÇÃO: fechamento/vencimento dos cartões + data da compra
--  Rode no Supabase > SQL Editor > New query > Run
-- ============================================================
alter table public.cartoes  add column if not exists dia_fechamento int;
alter table public.cartoes  add column if not exists dia_vencimento int;
alter table public.despesas add column if not exists data_compra date;

-- Remove os cartões genéricos "Cartão 1..4" que não têm nenhuma despesa
delete from public.cartoes c
 where c.nome in ('Cartão 1','Cartão 2','Cartão 3','Cartão 4')
   and not exists (select 1 from public.despesas d where d.cartao_id = c.id);

-- Cadastra (ou atualiza) os cartões do Marcelo: período do dia 04 ao dia 03, vence dia 10
update public.cartoes set dia_fechamento = 4, dia_vencimento = 10
 where lower(nome) in ('brasil card','magazine luiza');

insert into public.cartoes (user_id, nome, cor, ordem, dia_fechamento, dia_vencimento)
select u.id, v.nome, v.cor, v.ordem, 4, 10
  from auth.users u,
       (values ('Brasil Card', '#f59e0b', 0), ('Magazine Luiza', '#2563eb', 1)) as v(nome, cor, ordem)
 where u.email = 'marcelo.melo@gmail.com'
   and not exists (select 1 from public.cartoes c where c.user_id = u.id and lower(c.nome) = lower(v.nome));

select nome, dia_fechamento, dia_vencimento from public.cartoes order by ordem;
