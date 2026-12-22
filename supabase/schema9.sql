-- Editor de contenido en directo (novena tanda). Se puede repetir sin problema.
-- Correcciones que la app aplica por encima de sus datos; escriben los revisores, leen todos los autorizados.
create table if not exists public.content_edits (
  id bigint generated always as identity,
  key text not null,
  path text not null,
  item text,
  value jsonb not null,
  base jsonb,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (key, path)
);
alter table public.content_edits enable row level security;
drop policy if exists "ediciones lectura" on public.content_edits;
create policy "ediciones lectura" on public.content_edits for select to authenticated using (public.is_allowed());
drop policy if exists "ediciones alta" on public.content_edits;
create policy "ediciones alta" on public.content_edits for insert to authenticated with check (public.is_reviewer());
drop policy if exists "ediciones cambio" on public.content_edits;
create policy "ediciones cambio" on public.content_edits for update to authenticated using (public.is_reviewer()) with check (public.is_reviewer());
drop policy if exists "ediciones baja" on public.content_edits;
create policy "ediciones baja" on public.content_edits for delete to authenticated using (public.is_reviewer());

-- Historial: lo escribe la base de datos, no la app, y solo lo leen los revisores
create table if not exists public.content_edits_log (
  id bigint generated always as identity primary key,
  key text not null,
  path text not null,
  item text,
  old_value jsonb,
  new_value jsonb,
  editor uuid,
  editor_email text,
  at timestamptz not null default now()
);
create index if not exists content_edits_log_item on public.content_edits_log (item, id desc);
alter table public.content_edits_log enable row level security;
drop policy if exists "historial lectura" on public.content_edits_log;
create policy "historial lectura" on public.content_edits_log for select to authenticated using (public.is_reviewer());

create or replace function public.content_edits_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_by := auth.uid(); new.updated_at := now(); return new;
end $$;
create or replace function public.content_edits_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.value = new.value then return null; end if;
  insert into public.content_edits_log(key, path, item, old_value, new_value, editor, editor_email)
  values (coalesce(new.key, old.key), coalesce(new.path, old.path), coalesce(new.item, old.item),
    case when tg_op = 'INSERT' then new.base else old.value end,
    case when tg_op = 'DELETE' then old.base else new.value end,
    auth.uid(), auth.jwt()->>'email');
  return null;
end $$;
revoke execute on function public.content_edits_audit() from public, anon, authenticated;
drop trigger if exists content_edits_stamp on public.content_edits;
create trigger content_edits_stamp before insert or update on public.content_edits for each row execute function public.content_edits_stamp();
drop trigger if exists content_edits_audit on public.content_edits;
create trigger content_edits_audit after insert or update or delete on public.content_edits for each row execute function public.content_edits_audit();
do $$ begin
  alter publication supabase_realtime add table public.content_edits;
exception when duplicate_object then null; end $$;
