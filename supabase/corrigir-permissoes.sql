-- Rode no Supabase > SQL Editor > New query > Run
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.categorias to authenticated;
grant select, insert, update, delete on public.despesas   to authenticated;
