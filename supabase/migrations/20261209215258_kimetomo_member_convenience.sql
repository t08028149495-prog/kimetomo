create table if not exists public.kimetomo_saved_posts (
  user_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid not null references public.kimetomo_timeline_posts(id) on delete cascade,
  saved_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index if not exists kimetomo_saved_posts_post_idx on public.kimetomo_saved_posts(post_id);
create index if not exists kimetomo_saved_posts_recent_idx on public.kimetomo_saved_posts(user_id, saved_at desc, post_id);
alter table public.kimetomo_saved_posts enable row level security;
revoke all on public.kimetomo_saved_posts from public, anon, authenticated;
grant select, delete on public.kimetomo_saved_posts to authenticated;
grant insert(user_id, post_id) on public.kimetomo_saved_posts to authenticated;
create policy saved_posts_own_select on public.kimetomo_saved_posts
  for select to authenticated using (user_id = (select auth.uid()));
create policy saved_posts_own_insert on public.kimetomo_saved_posts
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (
      select from public.kimetomo_timeline_posts p
      where p.id = post_id and (p.expires_at is null or p.expires_at > now())
    )
  );
create policy saved_posts_own_delete on public.kimetomo_saved_posts
  for delete to authenticated using (user_id = (select auth.uid()));

create schema if not exists kimetomo_internal;
revoke all on schema kimetomo_internal from public, anon, authenticated;
grant usage on schema kimetomo_internal to service_role;

create table if not exists kimetomo_internal.push_test_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_sent_at timestamptz not null
);
alter table kimetomo_internal.push_test_limits enable row level security;
grant select, insert, update on kimetomo_internal.push_test_limits to service_role;

create function public.kimetomo_claim_push_test(p_user_id uuid)
returns boolean language sql security invoker set search_path = '' as $$
  with claimed as (
    insert into kimetomo_internal.push_test_limits as limits(user_id, last_sent_at)
    values (p_user_id, now())
    on conflict (user_id) do update set last_sent_at = excluded.last_sent_at
    where limits.last_sent_at <= now() - interval '1 minute'
    returning 1
  )
  select exists (select from claimed);
$$;
revoke all on function public.kimetomo_claim_push_test(uuid) from public, anon, authenticated;
grant execute on function public.kimetomo_claim_push_test(uuid) to service_role;

create function kimetomo_internal.delivery_key()
returns text language sql security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'kimetomo_delivery_bridge';
$$;
revoke all on function kimetomo_internal.delivery_key() from public, anon, authenticated;
grant execute on function kimetomo_internal.delivery_key() to service_role;

create function public.kimetomo_delivery_key()
returns text language sql security invoker set search_path = '' as $$
  select kimetomo_internal.delivery_key();
$$;
revoke all on function public.kimetomo_delivery_key() from public, anon, authenticated;
grant execute on function public.kimetomo_delivery_key() to service_role;
