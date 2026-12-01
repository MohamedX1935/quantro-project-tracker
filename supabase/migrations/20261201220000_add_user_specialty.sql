-- Ajouter la spécialité métier aux profils utilisateurs
alter table public.app_users
  add column if not exists specialty text;

-- Autoriser uniquement la mise à jour de la colonne specialty par les admins/root
grant update (specialty) on public.app_users to authenticated;

create policy "Admins can update user specialty" on public.app_users
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));
