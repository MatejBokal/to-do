-- Release rules that used to live only in the app.
--
-- 1. Ideas cannot be put into a release. Promote them first.
-- 2. Shipping a release is one transaction: the release and its open items change together or not at all.

-- Rows that are already in a release are left alone. The rule applies when an item joins a release,
-- or becomes an idea while it is in one.
create function public.items_release_rules()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.release_id is not null and new.type = 'idea'
     and (tg_op = 'INSERT'
          or new.release_id is distinct from old.release_id
          or new.type is distinct from old.type) then
    raise exception 'Ideas cannot be added to a release. Promote it first.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger items_b_release_rules
  before insert or update on public.items
  for each row execute function public.items_release_rules();

-- Runs with the caller's rights, so row level security still decides what can be changed.
create function public.mark_release_shipped(p_release_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.releases
     set status = 'released', released_at = now()
   where id = p_release_id and status = 'planned';
  if not found then
    raise exception 'That release does not exist or has already shipped.' using errcode = 'P0002';
  end if;

  update public.items
     set status = 'done'
   where release_id = p_release_id
     and status in ('inbox', 'triaged', 'planned', 'in_progress');
end;
$$;

revoke all on function public.mark_release_shipped(uuid) from public;
grant execute on function public.mark_release_shipped(uuid) to authenticated;
