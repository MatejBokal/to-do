-- Tests for what the app's edit-product, archive-product and delete-release actions rely on (migration 0001).
--
-- Needs an EMPTY database with the migrations applied (and the shim on vanilla Postgres), like the other tests.
-- Never run this against your real Supabase project. It runs inside one transaction and rolls back.
--
-- Run with:  psql -X -q -v ON_ERROR_STOP=1 -f supabase/tests/30_product_and_release_admin.test.sql <connection>

begin;
\set ON_ERROR_STOP on
\set A '''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'''
\set B '''bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'''
set client_min_messages = notice;

insert into auth.users (id, email) values (:A, 'a@example.com'), (:B, 'b@example.com');
select set_config('request.jwt.claim.sub', :A, false) \gset
set role authenticated;
select public.ensure_default_spaces() \gset

insert into public.products (space_id, key, name) select id, 'ACME', 'Acme app' from public.spaces where slug = 'work';
insert into public.releases (product_id, version) select id, '1.0.0' from public.products where key = 'ACME';
insert into public.items (space_id, product_id, type, title, status)
  select p.space_id, p.id, 'feature', 'Dark mode', 'in_progress' from public.products p where p.key = 'ACME';
update public.items set release_id = (select id from public.releases where version = '1.0.0') where title = 'Dark mode';

-- 1. rename and archive keep the key and the item numbers
update public.products set name = 'Acme web app', description = 'The web one' where key = 'ACME';
update public.products set archived = true where key = 'ACME';
do $$ begin
  if (select name from public.products where key = 'ACME') <> 'Acme web app' then raise exception 'FAIL rename'; end if;
  if not (select archived from public.products where key = 'ACME') then raise exception 'FAIL archive'; end if;
  if (select number from public.items where title = 'Dark mode') is distinct from 1 then raise exception 'FAIL number changed'; end if;
  raise notice 'OK   a product can be renamed and archived; its items keep their numbers';
end $$;
update public.products set archived = false where key = 'ACME';

-- 2. deleting a release keeps its items, with no release and the same status
delete from public.releases where version = '1.0.0';
do $$ begin
  if not exists (select 1 from public.items where title = 'Dark mode') then raise exception 'FAIL item deleted with release'; end if;
  if (select release_id from public.items where title = 'Dark mode') is not null then raise exception 'FAIL release_id not cleared'; end if;
  if (select status from public.items where title = 'Dark mode') <> 'in_progress' then raise exception 'FAIL status changed'; end if;
  if (select product_id from public.items where title = 'Dark mode') is null then raise exception 'FAIL product cleared'; end if;
  if exists (select 1 from public.item_events e join public.items i on i.id = e.item_id
             where i.title = 'Dark mode' and e.field = 'release' and e.new_value is null and e.old_value is not null) then
    raise exception 'FAIL history row written for a deleted release';
  end if;
  raise notice 'OK   deleting a release keeps its items, clears release_id and writes no history';
end $$;

-- 3. a user outside the space cannot rename, archive or delete
reset role;
select set_config('request.jwt.claim.sub', :B, false) \gset
set role authenticated;
insert into public.releases (product_id, version) select id, '1.1.0' from public.products where key = 'ACME' \gset
do $$ declare n integer; begin
  update public.products set name = 'Hijacked', archived = true where key = 'ACME';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL outsider updated a product'; end if;
  delete from public.releases;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL outsider deleted a release'; end if;
  raise notice 'OK   a user outside the space cannot change products or releases';
end $$;

reset role;
select 'ALL TESTS PASSED' as result;
rollback;
