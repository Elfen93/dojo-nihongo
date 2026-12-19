-- Marcar como revisado algo que ya estaba marcado (desde otro dispositivo) fallaba: el «upsert» necesita permiso de actualización.
drop policy if exists "revisado cambio" on public.content_reviewed;
create policy "revisado cambio" on public.content_reviewed for update using (public.is_reviewer()) with check (public.is_reviewer());
