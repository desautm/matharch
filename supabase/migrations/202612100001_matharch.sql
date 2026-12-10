begin;

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 100),
  role text not null default 'student' check (role in ('student','teacher','admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles,
  code text not null check (char_length(btrim(code)) between 1 and 40),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text not null default '' check (char_length(description) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, code), unique (id, owner_id)
);
create table public.questions (
  id uuid primary key,
  owner_id uuid not null references public.profiles,
  course_id uuid not null,
  title text not null,
  chapter text not null,
  topic text not null,
  difficulty text not null check (difficulty in ('Facile','Intermédiaire','Difficile')),
  tags text[] not null,
  status text not null default 'draft' check (status in ('draft','private','published')),
  current_version_id uuid,
  published_version_id uuid,
  local_id text check (local_id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  unique(owner_id, local_id),
  foreign key (course_id,owner_id) references public.courses(id,owner_id),
  check ((status = 'published') = (published_version_id is not null)),
  check (archived_at is null or status = 'private')
);
create table public.question_versions (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions,
  version_number integer not null check (version_number > 0),
  schema_version integer not null check (schema_version = 1),
  definition jsonb not null check (jsonb_typeof(definition) = 'object' and octet_length(definition::text) <= 2000000),
  created_by uuid not null references public.profiles,
  created_at timestamptz not null default now(),
  unique (question_id, version_number), unique (question_id,id)
);
alter table public.questions
  add foreign key (id,current_version_id) references public.question_versions(question_id,id),
  add foreign key (id,published_version_id) references public.question_versions(question_id,id);
create table public.attempts (
  id uuid primary key,
  student_id uuid not null references public.profiles on delete cascade,
  question_version_id uuid not null references public.question_versions,
  question_id uuid not null references public.questions,
  title text not null,
  chapter text not null,
  generated_variables jsonb not null check (jsonb_typeof(generated_variables) = 'object' and octet_length(generated_variables::text) <= 100000),
  submitted_answer jsonb not null check (jsonb_typeof(submitted_answer) = 'array' and octet_length(submitted_answer::text) <= 100000),
  score numeric not null check (score between 0 and 1000000),
  max_score numeric not null check (max_score > 0 and max_score <= 1000000 and score <= max_score),
  correct boolean not null,
  duration_seconds integer check (duration_seconds between 0 and 86400),
  submitted_at timestamptz not null default now(),
  grading_source text not null default 'client_formative' check (grading_source in ('client_formative','server_verified')),
  foreign key (question_id,question_version_id) references public.question_versions(question_id,id)
);
create table public.question_assets (
  id uuid primary key default gen_random_uuid(),
  question_version_id uuid not null unique references public.question_versions,
  storage_path text not null,
  mime_type text not null check (mime_type in ('image/png','image/jpeg')),
  created_at timestamptz not null default now()
);
create index questions_course_idx on public.questions(course_id);
create index questions_owner_idx on public.questions(owner_id);
create index attempts_student_date_idx on public.attempts(student_id,submitted_at desc,id);
create index attempts_version_idx on public.attempts(question_version_id);
create index assets_path_idx on public.question_assets(storage_path);

create function public.ma_touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := clock_timestamp(); return new; end $$;
create trigger profiles_touch before update on public.profiles for each row execute function public.ma_touch();
create trigger courses_touch before update on public.courses for each row execute function public.ma_touch();
create trigger questions_touch before update on public.questions for each row execute function public.ma_touch();
create function public.ma_signup() returns trigger language plpgsql security definer set search_path = '' as $$
begin insert into public.profiles(id) values (new.id); return new; end $$;
create trigger matharch_signup after insert on auth.users for each row execute function public.ma_signup();
insert into public.profiles(id) select id from auth.users on conflict do nothing;

create function public.ma_is_teacher() returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.profiles where id = auth.uid() and role in ('teacher','admin'))
$$;
create function public.ma_version_visible(target uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.question_versions v join public.questions q on q.id = v.question_id
    where v.id = target and ((q.owner_id = auth.uid() and public.ma_is_teacher()) or
      (q.status = 'published' and q.archived_at is null and q.published_version_id = v.id)))
$$;

alter table public.profiles enable row level security;
alter table public.courses enable row level security;
alter table public.questions enable row level security;
alter table public.question_versions enable row level security;
alter table public.attempts enable row level security;
alter table public.question_assets enable row level security;
revoke all on public.profiles,public.courses,public.questions,public.question_versions,public.attempts,public.question_assets from public,anon,authenticated;
grant select on public.profiles,public.courses,public.question_versions,public.attempts,public.question_assets to authenticated;
grant update(display_name) on public.profiles to authenticated;
grant insert(code,title,description),update(code,title,description) on public.courses to authenticated;
-- Working metadata is accessible only to the owner. Public metadata comes from the published definition.
grant select on public.questions to authenticated;
create policy profile_read on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profile_edit on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create function public.ma_catalog_course_ids() returns setof uuid language sql stable security definer set search_path = '' as $$
  select distinct course_id from public.questions where auth.uid() is not null and status='published' and archived_at is null
$$;
create policy course_read on public.courses for select to authenticated using (
  (owner_id = (select auth.uid()) and (select public.ma_is_teacher())) or exists
  (select 1 from public.ma_catalog_course_ids() as published(course_id) where published.course_id = courses.id)
);
create policy course_add on public.courses for insert to authenticated with check (owner_id = (select auth.uid()) and (select public.ma_is_teacher()));
create policy course_edit on public.courses for update to authenticated using (owner_id = (select auth.uid()) and (select public.ma_is_teacher())) with check (owner_id = (select auth.uid()) and (select public.ma_is_teacher()));
create policy question_own on public.questions for select to authenticated using (owner_id = (select auth.uid()) and (select public.ma_is_teacher()));
create policy version_read on public.question_versions for select to authenticated using (public.ma_version_visible(id));
create policy attempt_own on public.attempts for select to authenticated using (student_id = (select auth.uid()));
create policy asset_read on public.question_assets for select to authenticated using (public.ma_version_visible(question_version_id));

create function public.ma_catalog() returns table(question_id uuid, version_id uuid, course_id uuid, course_code text,
  course_title text, definition jsonb, storage_path text) language sql stable security definer set search_path = '' as $$
  select q.id,v.id,c.id,c.code,c.title,v.definition,a.storage_path
  from public.questions q join public.courses c on c.id=q.course_id
  join public.question_versions v on v.id=q.published_version_id
  left join public.question_assets a on a.question_version_id=v.id
  where auth.uid() is not null and q.status='published' and q.archived_at is null
  order by c.code,v.definition->>'title',q.id
$$;

create function public.ma_save_question(
  target uuid, course uuid, expected uuid, model jsonb, source_id text,
  asset_path text, asset_mime text, force_version boolean default false
) returns uuid language plpgsql security definer set search_path = '' as $$
declare q public.questions; prior jsonb; new_version uuid; number integer; actor uuid := auth.uid();
begin
  if not public.ma_is_teacher() or not exists(select 1 from public.courses where id=course and owner_id=actor)
    then raise exception 'Accès refusé.' using errcode='42501'; end if;
  if jsonb_typeof(model) is distinct from 'object' or model->'schemaVersion' is distinct from '1'::jsonb
    or coalesce(model->>'id','') !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$'
    or coalesce(char_length(btrim(model->>'title')),0) not between 1 and 200
    or coalesce(char_length(btrim(model->>'chapter')),0) not between 1 and 200
    or jsonb_typeof(model->'topic') is distinct from 'string'
    or coalesce(model->>'difficulty','') not in ('Facile','Intermédiaire','Difficile')
    or jsonb_typeof(model->'statement') is distinct from 'string'
    or coalesce(char_length(btrim(model->>'statement')),0) not between 1 and 20000
    or jsonb_typeof(model->'tags') is distinct from 'array'
    or jsonb_typeof(model->'variables') is distinct from 'array'
    or jsonb_typeof(model->'calculatedVariables') is distinct from 'array'
    or jsonb_typeof(model->'constraints') is distinct from 'array'
    or jsonb_typeof(model->'answer') is distinct from 'object'
    or coalesce(model->'answer'->>'type','') not in ('integer','decimal','fraction','mixed','imperial','choice','fields')
    or jsonb_typeof(model->'solution') is distinct from 'string'
    or jsonb_typeof(model->'points') is distinct from 'number'
    or jsonb_typeof(model->'createdAt') is distinct from 'string'
    or jsonb_typeof(model->'updatedAt') is distinct from 'string'
    or coalesce(jsonb_typeof(model->'illustration'),'') not in ('null','object')
    then raise exception 'Définition de question invalide.' using errcode='22023'; end if;
  if (model->>'points')::numeric not between 0.000001 and 1000000
    or exists (select 1 from jsonb_array_elements(model->'tags') t where jsonb_typeof(t) <> 'string')
    then raise exception 'Barème ou mots-clés invalides.' using errcode='22023'; end if;
  if (asset_path is null) <> (asset_mime is null)
    or (coalesce(model#>>'{illustration,type}','') = 'image') <> (asset_path is not null)
    or (asset_path is not null and (
    coalesce(model#>>'{illustration,data}','') not like ('data:' || asset_mime || ';base64,%')
    or (asset_mime='image/png' and right(asset_path,4)<>'.png')
    or (asset_mime='image/jpeg' and right(asset_path,4)<>'.jpg')
    or
    asset_path !~ ('^' || actor || '/' || target || '/[0-9a-f-]{36}\.(png|jpg)$')
    or not exists(select 1 from storage.objects where bucket_id='matharch-illustrations' and name=asset_path
      and metadata->>'mimetype'=asset_mime)
  )) then raise exception 'Illustration distante invalide.' using errcode='22023'; end if;
  select * into q from public.questions where id=target and owner_id=actor for update;
  if not found then
    if expected is not null then raise exception 'Question inaccessible.' using errcode='42501'; end if;
    insert into public.questions(id,owner_id,course_id,title,chapter,topic,difficulty,tags,local_id)
      values(target,actor,course,model->>'title',model->>'chapter',model->>'topic',model->>'difficulty',
      array(select jsonb_array_elements_text(model->'tags')),source_id);
    number := 1;
  else
    if q.archived_at is not null or q.course_id <> course or q.current_version_id is distinct from expected
      then raise exception 'Conflit de sauvegarde. Rechargez la version de travail.' using errcode='40001'; end if;
    select definition,version_number+1 into prior,number from public.question_versions where id=expected;
    if not coalesce(force_version,false) and (prior - 'updatedAt') = (model - 'updatedAt') then return expected; end if;
  end if;
  insert into public.question_versions(question_id,version_number,schema_version,definition,created_by)
    values(target,number,1,model,actor) returning id into new_version;
  if asset_path is not null then
    insert into public.question_assets(question_version_id,storage_path,mime_type) values(new_version,asset_path,asset_mime);
  end if;
  update public.questions set current_version_id=new_version,title=model->>'title',chapter=model->>'chapter',
    topic=model->>'topic',difficulty=model->>'difficulty',tags=array(select jsonb_array_elements_text(model->'tags')) where id=target;
  return new_version;
end $$;

create function public.ma_set_status(target uuid, expected uuid, previous_status text, previous_publication uuid, action text)
returns void language plpgsql security definer set search_path = '' as $$
declare q public.questions;
begin
  if not public.ma_is_teacher() then raise exception 'Accès refusé.' using errcode='42501'; end if;
  select * into q from public.questions where id=target and owner_id=auth.uid() for update;
  if not found then raise exception 'Accès refusé.' using errcode='42501'; end if;
  if q.archived_at is not null or q.current_version_id is distinct from expected or q.status is distinct from previous_status
    or q.published_version_id is distinct from previous_publication
    then raise exception 'Conflit de publication. Rechargez la banque.' using errcode='40001'; end if;
  case action
    when 'publish' then
      update public.questions set status='published',published_version_id=current_version_id where id=target;
    when 'unpublish' then
      update public.questions set status='private',published_version_id=null where id=target;
    when 'archive' then
      update public.questions set status='private',published_version_id=null,archived_at=now() where id=target;
    else raise exception 'Action inconnue.' using errcode='22023';
  end case;
end $$;

create function public.ma_record_attempt(attempt uuid, target uuid, variables jsonb, answers jsonb,
  earned numeric, possible numeric, all_correct boolean, seconds integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.question_versions; actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Accès refusé.' using errcode='42501'; end if;
  if exists(select 1 from public.attempts where id=attempt and student_id=actor and question_version_id=target) then return attempt; end if;
  select v0.* into v from public.question_versions v0 join public.questions q on q.id=v0.question_id
    where v0.id=target and q.published_version_id=v0.id and q.status='published' and q.archived_at is null for share of q;
  if not found then raise exception 'Cette variante n’est plus publiée.' using errcode='42501'; end if;
  insert into public.attempts(id,student_id,question_version_id,question_id,title,chapter,
    generated_variables,submitted_answer,score,max_score,correct,duration_seconds)
  values(attempt,actor,v.id,v.question_id,v.definition->>'title',v.definition->>'chapter',
    variables,answers,earned,possible,all_correct,seconds) on conflict(id) do nothing;
  if not exists(select 1 from public.attempts where id=attempt and student_id=actor and question_version_id=target)
    then raise exception 'Identifiant de tentative déjà utilisé.' using errcode='23505'; end if;
  return attempt;
end $$;

revoke execute on function public.ma_touch(),public.ma_signup(),public.ma_is_teacher(),
  public.ma_catalog_course_ids(),public.ma_version_visible(uuid),public.ma_catalog(),
  public.ma_save_question(uuid,uuid,uuid,jsonb,text,text,text,boolean),
  public.ma_set_status(uuid,uuid,text,uuid,text),
  public.ma_record_attempt(uuid,uuid,jsonb,jsonb,numeric,numeric,boolean,integer) from public,anon,authenticated;
grant execute on function public.ma_is_teacher(),public.ma_catalog_course_ids(),public.ma_version_visible(uuid),public.ma_catalog(),
  public.ma_save_question(uuid,uuid,uuid,jsonb,text,text,text,boolean),public.ma_set_status(uuid,uuid,text,uuid,text),
  public.ma_record_attempt(uuid,uuid,jsonb,jsonb,numeric,numeric,boolean,integer) to authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('matharch-illustrations','matharch-illustrations',false,1100000,array['image/png','image/jpeg']);
create policy matharch_upload on storage.objects for insert to authenticated with check (
  bucket_id='matharch-illustrations' and (select public.ma_is_teacher())
  and name ~ ('^' || (select auth.uid()) || '/[0-9a-f-]{36}/[0-9a-f-]{36}\.(png|jpg)$')
);
create policy matharch_asset_access on storage.objects for select to authenticated using (
  bucket_id='matharch-illustrations' and (
    ((storage.foldername(name))[1]=(select auth.uid())::text and (select public.ma_is_teacher()))
    or exists(select 1 from public.question_assets a where a.storage_path=name)
  )
);
commit;
