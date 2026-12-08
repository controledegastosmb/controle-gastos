-- ============================================================
--  ATUALIZAÇÃO: cartões separados
--  Rode no Supabase > SQL Editor > New query > Run
-- ============================================================
create table if not exists public.cartoes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome       text not null,
  cor        text default '#7c3aed',
  ordem      int  default 999,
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
