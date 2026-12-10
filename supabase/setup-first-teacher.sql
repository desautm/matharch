-- À exécuter dans le SQL Editor en tant que propriétaire du projet.
-- Remplacez cette adresse par celle du compte confirmé.
do $$
declare teacher uuid;
begin
  select id into strict teacher from auth.users
    where email = 'enseignant@example.invalid' and email_confirmed_at is not null;
  update public.profiles set role='teacher' where id=teacher;
  if not found then raise exception 'Profil introuvable. Appliquez la migration MathArch.'; end if;
  insert into public.courses(owner_id,code,title)
    values(teacher,'201-815-ST','Outils mathématiques 1 en architecture')
    on conflict (owner_id,code) do nothing;
end $$;
