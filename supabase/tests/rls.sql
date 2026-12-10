-- Exécuter après la migration dans le SQL Editor d’un projet de test.
-- Les quatre comptes fictifs et toutes les lignes sont annulés à la fin.
begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('10000000-0000-4000-8000-000000000001','matharch-t1@example.invalid','{}'),
 ('10000000-0000-4000-8000-000000000002','matharch-t2@example.invalid','{}'),
 ('10000000-0000-4000-8000-000000000003','matharch-s1@example.invalid','{"role":"admin"}'),
 ('10000000-0000-4000-8000-000000000004','matharch-s2@example.invalid','{}');
update public.profiles set role='teacher'
  where id in ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');
insert into public.courses(id,owner_id,code,title) values
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','T1','Cours fictif 1'),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','T2','Cours fictif 2');

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
insert into storage.objects(bucket_id,name,metadata) values ('matharch-illustrations',
  '10000000-0000-4000-8000-000000000001/30000000-0000-4000-8000-000000000001/61000000-0000-4000-8000-000000000001.png',
  '{"mimetype":"image/png","size":80}');
do $$
declare q uuid := '30000000-0000-4000-8000-000000000001'; c uuid := '20000000-0000-4000-8000-000000000001';
  v1 uuid; v2 uuid;
  model jsonb := '{"schemaVersion":1,"id":"test","title":"Question de test","chapter":"01","topic":"","difficulty":"Facile","tags":[],"statement":"1+1","variables":[],"calculatedVariables":[],"constraints":[],"answer":{"type":"integer","expected":"2"},"solution":"2","points":1,"createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z","illustration":null}';
begin
  v1 := public.ma_save_question(q,c,null,model,'test-local',null,null);
  if public.ma_save_question(q,c,v1,jsonb_set(model,'{updatedAt}','"2026-01-02T00:00:00Z"'),null,null,null) <> v1 then
    raise exception 'Une sauvegarde identique a créé une version';
  end if;
  perform public.ma_set_status(q,v1,'draft',null,'publish');
  v2 := public.ma_save_question(q,c,v1,jsonb_set(model,'{title}','"Brouillon privé"') ||
    '{"illustration":{"type":"image","data":"data:image/png;base64,iVBORw0KGgo="}}'::jsonb,null,
    '10000000-0000-4000-8000-000000000001/30000000-0000-4000-8000-000000000001/61000000-0000-4000-8000-000000000001.png','image/png');
  if v1=v2 or (select count(*) from public.question_versions where question_id=q)<>2 then
    raise exception 'Historique incohérent';
  end if;
  begin
    perform public.ma_save_question(q,c,v1,model,null,null,null);
    raise exception 'La sauvegarde obsolète a réussi';
  exception when serialization_failure then null; end;
  begin
    perform public.ma_save_question('30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002',
      null,model,null,null,null);
    raise exception 'Création dans le cours d’un autre enseignant';
  exception when insufficient_privilege then null; end;
  perform set_config('matharch_test.pub',v1::text,true);
  perform set_config('matharch_test.draft',v2::text,true);
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
do $$
begin
  if not exists(select 1 from public.ma_catalog() where version_id=current_setting('matharch_test.pub')::uuid)
    then raise exception 'Catalogue enseignant vide'; end if;
  if exists(select 1 from public.question_versions where id=current_setting('matharch_test.draft')::uuid)
    then raise exception 'Version privée visible pour T2'; end if;
  begin
    perform public.ma_set_status('30000000-0000-4000-8000-000000000001',
      current_setting('matharch_test.draft')::uuid,'published',current_setting('matharch_test.pub')::uuid,'archive');
    raise exception 'T2 a archivé une question de T1';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
do $$
declare v uuid := current_setting('matharch_test.pub')::uuid;
  a uuid := '40000000-0000-4000-8000-000000000001';
begin
  if (select role from public.profiles where id=auth.uid()) is distinct from 'student'
    then raise exception 'Mauvais rôle par défaut'; end if;
  update public.profiles set display_name='Étudiant fictif' where id=auth.uid();
  begin
    update public.profiles set role='admin' where id=auth.uid();
    raise exception 'Auto-promotion possible';
  exception when insufficient_privilege then null; end;
  if exists(select 1 from public.questions where id='30000000-0000-4000-8000-000000000001')
    or exists(select 1 from public.question_versions where id=current_setting('matharch_test.draft')::uuid)
    or exists(select 1 from public.question_assets where question_version_id=current_setting('matharch_test.draft')::uuid)
    or exists(select 1 from storage.objects where name like '%61000000-0000-4000-8000-000000000001.png')
    then raise exception 'Brouillon ou illustration privée accessible'; end if;
  if not exists(select 1 from public.ma_catalog() where version_id=v and definition->>'title'='Question de test')
    or not exists(select 1 from public.question_versions where id=v)
    then raise exception 'Version publiée inaccessible'; end if;
  perform public.ma_record_attempt(a,v,'{}','["2"]',1,1,true,5);
  perform public.ma_record_attempt(a,v,'{}','["2"]',1,1,true,5);
  if (select count(*) from public.attempts where id=a and grading_source='client_formative') <> 1
    then raise exception 'Une double soumission a été comptée deux fois'; end if;
  begin
    insert into public.attempts(id) values(gen_random_uuid());
    raise exception 'Écriture directe de tentative autorisée';
  exception when insufficient_privilege then null; end;
  begin
    perform public.ma_record_attempt(gen_random_uuid(),current_setting('matharch_test.draft')::uuid,'{}','[]',0,1,false,0);
    raise exception 'Tentative sur un brouillon autorisée';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000004","role":"authenticated"}',true);
do $$
begin
  if exists(select 1 from public.attempts where id='40000000-0000-4000-8000-000000000001')
    then raise exception 'Tentative S1 visible par S2'; end if;
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select public.ma_set_status('30000000-0000-4000-8000-000000000001',current_setting('matharch_test.draft')::uuid,
  'published',current_setting('matharch_test.pub')::uuid,'unpublish');
do $$
begin
  if exists(select 1 from public.ma_catalog() where question_id='30000000-0000-4000-8000-000000000001')
    or exists(select 1 from public.attempts where id='40000000-0000-4000-8000-000000000001')
    then raise exception 'Dépublication ou confidentialité des tentatives en échec'; end if;
end $$;
select public.ma_set_status('30000000-0000-4000-8000-000000000001',current_setting('matharch_test.draft')::uuid,
  'private',null,'publish');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
do $$
begin
  if not exists(select 1 from storage.objects where name like '%61000000-0000-4000-8000-000000000001.png')
    then raise exception 'Illustration publiée inaccessible'; end if;
  if not exists(select 1 from public.attempts where id='40000000-0000-4000-8000-000000000001')
    then raise exception 'Tentative historique perdue'; end if;
end $$;

set local role anon;
do $$
begin
  begin
    perform public.ma_catalog();
    raise exception 'Catalogue distant accessible sans compte';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
