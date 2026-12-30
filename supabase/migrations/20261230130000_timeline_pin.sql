-- タイムライン全体で固定は1件。投稿の削除時に固定も消える。
create table public.kimetomo_timeline_pin (
  singleton boolean primary key default true check (singleton),
  post_id uuid not null references public.kimetomo_timeline_posts(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade
);

alter table public.kimetomo_timeline_pin enable row level security;
revoke all on public.kimetomo_timeline_pin from public, anon, authenticated;
grant select on public.kimetomo_timeline_pin to authenticated;

create policy "members see active timeline pin" on public.kimetomo_timeline_pin
  for select to authenticated using (
    (select public.kimetomo_caller_is_member())
    and (select public.kimetomo_mfa_ok())
    and public.circle_is_admin(author_id)
    and not public.kimetomo_is_banned(author_id)
  );

-- 投稿の閲覧権限は呼び出し元のRLSで判定する。
create view public.kimetomo_timeline_feed with (security_invoker = true) as
  select p.*, (pin.post_id is not null) as is_pinned
  from public.kimetomo_timeline_posts p
  left join public.kimetomo_timeline_pin pin on pin.post_id = p.id and pin.author_id = p.author_id;

revoke all on public.kimetomo_timeline_feed from public, anon, authenticated;
grant select on public.kimetomo_timeline_feed to authenticated;

create function public.kimetomo_set_timeline_pin(p_post uuid, p_pin boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if not public.kimetomo_caller_is_admin() or not public.kimetomo_caller_is_member() then
    raise exception 'ピン留めは管理者だけが利用できます' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.kimetomo_timeline_posts
    where id = p_post and author_id = me and not anonymous and not women_only and expires_at is null
  ) then
    raise exception '自分の一般公開の投稿だけをピン留めできます' using errcode = '42501';
  end if;
  if p_pin then
    insert into public.kimetomo_timeline_pin (post_id, author_id) values (p_post, me)
    on conflict (singleton) do update set post_id = excluded.post_id, author_id = excluded.author_id;
  else
    delete from public.kimetomo_timeline_pin where post_id = p_post and author_id = me;
  end if;
end;
$$;

revoke all on function public.kimetomo_set_timeline_pin(uuid,boolean) from public, anon;
grant execute on function public.kimetomo_set_timeline_pin(uuid,boolean) to authenticated;
