-- Tests for supabase/migrations/0002_release_rules.sql
--
-- Needs an EMPTY database with both migrations applied (and the shim on vanilla Postgres), like 10_schema_and_rls.test.sql.
-- Never run this against your real Supabase project. It runs inside one transaction and rolls back.
--
-- Run with:  psql -X -q -v ON_ERROR_STOP=1 -f supabase/tests/20_release_rules.test.sql <connection>

begin;
\set ON_ERROR_STOP on
\set A '''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'''
set client_min_messages = notice;

insert into auth.users (id, email) values (:A, 'a@example.com');
select set_config('request.jwt.claim.sub', :A, false) \gset
set role authenticated;
select public.ensure_default_spaces() \gset

insert into public.products (space_id, key, name) select id, 'ACME', 'Acme app' from public.spaces where slug = 'work';
insert into public.releases (product_id, version) select id, '1.0.0' from public.products where key = 'ACME';
insert into public.items (space_id, product_id, type, title, status)
  select p.space_id, p.id, 'feature', 'Dark mode', 'planned' from public.products p where p.key = 'ACME';
insert into public.items (space_id, product_id, type, title)
  select p.space_id, p.id, 'idea', 'Maybe widgets' from public.products p where p.key = 'ACME';

-- 1. ideas cannot join a release, and a feature can
do $$ begin
  begin
    update public.items set release_id = (select id from public.releases where version = '1.0.0') where title = 'Maybe widgets';
    raise exception 'FAIL idea joined a release';
  exception when check_violation then
    raise notice 'OK   an idea cannot be added to a release';
  end;
  begin
    insert into public.items (space_id, product_id, type, title, release_id)
      select p.space_id, p.id, 'idea', 'Born in a release', r.id
      from public.products p join public.releases r on r.product_id = p.id where p.key = 'ACME';
    raise exception 'FAIL idea inserted into a release';
  exception when check_violation then
    raise notice 'OK   an idea cannot be created inside a release';
  end;
end $$;
update public.items set release_id = (select id from public.releases where version = '1.0.0') where title = 'Dark mode';
do $$ begin
  begin
    update public.items set type = 'idea' where title = 'Dark mode';
    raise exception 'FAIL item in a release became an idea';
  exception when check_violation then
    raise notice 'OK   an item in a release cannot become an idea';
  end;
end $$;

-- 2. shipping closes the open items and the release together
select public.mark_release_shipped(id) from public.releases where version = '1.0.0' \gset
do $$ begin
  if (select status from public.releases where version = '1.0.0') <> 'released' then raise exception 'FAIL release not released'; end if;
  if (select released_at from public.releases where version = '1.0.0') is null then raise exception 'FAIL released_at'; end if;
  if (select status from public.items where title = 'Dark mode') <> 'done' then raise exception 'FAIL item not done'; end if;
  if (select status from public.items where title = 'Maybe widgets') <> 'inbox' then raise exception 'FAIL unrelated item changed'; end if;
  raise notice 'OK   mark_release_shipped releases the version and closes its items';
end $$;

-- 3. shipping twice, or an unknown release, is an error
do $$ begin
  begin
    perform public.mark_release_shipped((select id from public.releases where version = '1.0.0'));
    raise exception 'FAIL shipped twice';
  exception when no_data_found then
    raise notice 'OK   a shipped release cannot be shipped again';
  end;
  begin
    perform public.mark_release_shipped(gen_random_uuid());
    raise exception 'FAIL unknown release shipped';
  exception when no_data_found then
    raise notice 'OK   an unknown release is refused';
  end;
end $$;

reset role;
select 'ALL TESTS PASSED' as result;
rollback;
