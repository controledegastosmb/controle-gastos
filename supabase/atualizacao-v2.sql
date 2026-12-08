-- ============================================================
--  CONTROLE DE GASTOS — ATUALIZAÇÃO V2
--  Rode UMA vez no Supabase > SQL Editor > New query > Run
--  (pode rodar de novo sem problema)
-- ============================================================

-- ---------- Campos novos ----------
alter table public.categorias add column if not exists limite_mensal numeric(12,2);
alter table public.cartoes    add column if not exists limite numeric(12,2);
alter table public.cartoes    add column if not exists dia_fechamento int;
alter table public.cartoes    add column if not exists dia_vencimento int;
alter table public.despesas   add column if not exists cartao_id uuid references public.cartoes(id) on delete set null;
alter table public.despesas   add column if not exists data_compra date;
alter table public.despesas   add column if not exists venc_manual boolean default false;
alter table public.despesas   add column if not exists repetido_ate text;
alter table public.despesas   add column if not exists comprovante text;

-- ---------- Receitas (entradas) ----------
create table if not exists public.receitas (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  descricao    text not null,
  tipo         text default 'Salário',
  valor        numeric(12,2) not null check (valor >= 0),
  data         date not null,
  recebido     boolean not null default false,
  fixa         boolean not null default false,
  repetido_ate text,
  observacao   text,
  created_at   timestamptz default now()
);
create index if not exists receitas_user_data_idx on public.receitas (user_id, data);

-- ---------- Metas de economia ----------
create table if not exists public.metas (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome        text not null,
  icone       text default '🎯',
  cor         text default '#1f7a55',
  valor_alvo  numeric(12,2) not null default 0,
  valor_atual numeric(12,2) not null default 0,
  prazo       date,
  created_at  timestamptz default now()
);

-- ---------- Acesso compartilhado (preparado, ainda não usado) ----------
create table if not exists public.compartilhamentos (
  dono      uuid not null references auth.users(id) on delete cascade,
  convidado uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz default now(),
  primary key (dono, convidado)
);

create or replace function public.pode_acessar(p_dono uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_dono = auth.uid()
      or exists (select 1 from public.compartilhamentos c where c.dono = p_dono and c.convidado = auth.uid());
$$;

-- ---------- Segurança (RLS) ----------
alter table public.categorias        enable row level security;
alter table public.cartoes           enable row level security;
alter table public.despesas          enable row level security;
alter table public.receitas          enable row level security;
alter table public.metas             enable row level security;
alter table public.compartilhamentos enable row level security;

drop policy if exists "categorias_do_usuario" on public.categorias;
create policy "categorias_do_usuario" on public.categorias for all
  using (public.pode_acessar(user_id)) with check (public.pode_acessar(user_id));
drop policy if exists "cartoes_do_usuario" on public.cartoes;
create policy "cartoes_do_usuario" on public.cartoes for all
  using (public.pode_acessar(user_id)) with check (public.pode_acessar(user_id));
drop policy if exists "despesas_do_usuario" on public.despesas;
create policy "despesas_do_usuario" on public.despesas for all
  using (public.pode_acessar(user_id)) with check (public.pode_acessar(user_id));
drop policy if exists "receitas_do_usuario" on public.receitas;
create policy "receitas_do_usuario" on public.receitas for all
  using (public.pode_acessar(user_id)) with check (public.pode_acessar(user_id));
drop policy if exists "metas_do_usuario" on public.metas;
create policy "metas_do_usuario" on public.metas for all
  using (public.pode_acessar(user_id)) with check (public.pode_acessar(user_id));
drop policy if exists "compartilhamentos_ver" on public.compartilhamentos;
create policy "compartilhamentos_ver" on public.compartilhamentos for select
  using (dono = auth.uid() or convidado = auth.uid());

-- ---------- Permissões ----------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.categorias, public.cartoes, public.despesas,
      public.receitas, public.metas to authenticated;
grant select on public.compartilhamentos to authenticated;
grant execute on function public.pode_acessar(uuid) to authenticated;

-- ---------- Comprovantes (arquivos) ----------
insert into storage.buckets (id, name, public)
values ('comprovantes', 'comprovantes', false)
on conflict (id) do nothing;

drop policy if exists "comprovantes_ler" on storage.objects;
create policy "comprovantes_ler" on storage.objects for select to authenticated
  using (bucket_id = 'comprovantes' and public.pode_acessar(((storage.foldername(name))[1])::uuid));
drop policy if exists "comprovantes_enviar" on storage.objects;
create policy "comprovantes_enviar" on storage.objects for insert to authenticated
  with check (bucket_id = 'comprovantes' and public.pode_acessar(((storage.foldername(name))[1])::uuid));
drop policy if exists "comprovantes_apagar" on storage.objects;
create policy "comprovantes_apagar" on storage.objects for delete to authenticated
  using (bucket_id = 'comprovantes' and public.pode_acessar(((storage.foldername(name))[1])::uuid));

-- ---------- Categorias novas (no lugar de "Cartão de Crédito") ----------
insert into public.categorias (user_id, nome, icone, cor, ordem)
select u.id, v.nome, v.icone, v.cor, v.ordem
  from auth.users u,
       (values ('Beleza','💇','#ec4899',20), ('Eletrônicos','🔌','#0ea5e9',21),
               ('Pesca / Hobby','🎣','#0d9488',22), ('Vestuário','👕','#f97316',23),
               ('Casa','🛋️','#8b5a2b',24)) as v(nome, icone, cor, ordem)
 where u.email = 'marcelo.melo@gmail.com'
   and not exists (select 1 from public.categorias c where c.user_id = u.id and lower(c.nome) = lower(v.nome));

-- ---------- Conferência ----------
select 'receitas' as tabela, count(*) from public.receitas
union all select 'metas', count(*) from public.metas
union all select 'categorias', count(*) from public.categorias
union all select 'cartoes', count(*) from public.cartoes
union all select 'despesas', count(*) from public.despesas;
