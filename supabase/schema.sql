-- ============================================================
--  CONTROLE DE GASTOS — estrutura do banco (Supabase)
--  Cole tudo no Supabase > SQL Editor > New query > Run
-- ============================================================

create extension if not exists pgcrypto;

-- ---------- Categorias ----------
create table if not exists public.categorias (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome       text not null,
  icone      text,
  cor        text default '#2e7d5b',
  ordem      int  default 999,
  created_at timestamptz default now()
);

-- ---------- Despesas ----------
create table if not exists public.despesas (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  descricao       text not null,
  categoria_id    uuid references public.categorias(id) on delete set null,
  valor           numeric(12,2) not null check (valor >= 0),
  vencimento      date not null,
  pago            boolean not null default false,
  data_pagamento  date,
  forma_pagamento text,
  fixa            boolean not null default false,
  parcela         int default 1,
  total_parcelas  int default 1,
  grupo_parcela   uuid,
  observacao      text,
  created_at      timestamptz default now()
);

create index if not exists despesas_user_venc_idx on public.despesas (user_id, vencimento);
create index if not exists despesas_grupo_idx     on public.despesas (grupo_parcela);

-- ---------- Segurança: cada usuário só vê os próprios dados ----------
alter table public.categorias enable row level security;
alter table public.despesas   enable row level security;

drop policy if exists "categorias_do_usuario" on public.categorias;
create policy "categorias_do_usuario" on public.categorias
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "despesas_do_usuario" on public.despesas;
create policy "despesas_do_usuario" on public.despesas
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- Permissões de acesso (necessário em projetos novos do Supabase) ----------
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.categorias to authenticated;
grant select, insert, update, delete on public.despesas   to authenticated;
create table if not exists public.cartoes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome       text not null,
  cor        text default '#7c3aed',
  ordem      int  default 999,
  dia_fechamento int,
  dia_vencimento int,
  created_at timestamptz default now()
);

alter table public.despesas
  add column if not exists cartao_id uuid references public.cartoes(id) on delete set null;

alter table public.cartoes enable row level security;
drop policy if exists "cartoes_do_usuario" on public.cartoes;
create policy "cartoes_do_usuario" on public.cartoes
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.cartoes    to authenticated;
grant select, insert, update, delete on public.categorias to authenticated;
grant select, insert, update, delete on public.despesas   to authenticated;

alter table public.despesas add column if not exists data_compra date;
