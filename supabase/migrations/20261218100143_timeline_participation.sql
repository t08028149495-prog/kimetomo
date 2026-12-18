-- お題の回答を本文から取り出す。既存の「【お題】」付き投稿も対象になる。
alter table public.kimetomo_timeline_posts
  add column topic_question text generated always as (
    case
      when left(body, 4) = '【お題】'
        and strpos(body, E'\n') > 0
        and char_length(split_part(body, E'\n', 1)) between 5 and 124
        and btrim(substr(body, strpos(body, E'\n') + 1), E' \t\r\n') <> ''
      then nullif(btrim(substr(split_part(body, E'\n', 1), 5), E' \r'), '')
    end
  ) stored,
  add column response_intent text check (response_intent in ('chat', 'empathy', 'listen', 'advice', 'share'));

create index km_posts_topic_recent_idx
  on public.kimetomo_timeline_posts (topic_question, created_at desc, id desc)
  where topic_question is not null and not women_only and not anonymous;

-- 投稿時の気持ちは本文の編集とは独立させる。
create or replace function public.kimetomo_post_edit_guard()
returns trigger language plpgsql
set search_path to 'public'
as $$
begin
  new.id := old.id;
  new.author_id := old.author_id;
  new.created_at := old.created_at;
  new.image_path := old.image_path;
  new.comments_off := old.comments_off;
  new.expires_at := old.expires_at;
  new.women_only := old.women_only;
  new.anonymous := old.anonymous;
  new.quote_post_id := old.quote_post_id;
  new.first_post := old.first_post;
  new.response_intent := old.response_intent;
  if new.body is distinct from old.body then
    new.edited_at := now();
  else
    new.edited_at := old.edited_at;
  end if;
  return new;
end;
$$;

-- 女性だけの匿名相談にも同じ選択肢を付けられる。
-- 旧版の呼び出しも引き続き使えるようにする。
create function public.kimetomo_anon_post(p_body text, p_response_intent text)
returns uuid language plpgsql security definer set search_path to 'public'
as $$
declare me uuid := auth.uid(); carrier uuid := public.kimetomo_anon_carrier(); v_id uuid := gen_random_uuid(); b text := btrim(coalesce(p_body, '')); saved text[];
begin
  if me is null or not public.kimetomo_is_active_member() or public.kimetomo_is_banned() then raise exception 'いまは投稿できません'; end if;
  if not public.kimetomo_women_member() then raise exception '女性だけの部屋のメンバーだけが使えます'; end if;
  if carrier is null then raise exception 'いまは匿名の相談が使えません（管理者に知らせてください）'; end if;
  if char_length(b) not between 1 and 1000 then raise exception '本文は1〜1000文字で書いてください'; end if;
  if (select count(*) from public.kimetomo_anon_owners where real_author = me and kind = 'post' and created_at > now() - interval '10 minutes') >= 3 then
    raise exception '匿名の相談は10分に3回までです';
  end if;
  insert into public.kimetomo_anon_owners (kind, ref_id, real_author) values ('post', v_id, me);
  saved := public.kimetomo_act_as(carrier);
  begin
    insert into public.kimetomo_timeline_posts (id, author_id, body, women_only, anonymous, response_intent)
      values (v_id, carrier, b, true, true, p_response_intent);
  exception when others then perform public.kimetomo_act_restore(saved); raise;
  end;
  perform public.kimetomo_act_restore(saved);
  return v_id;
end;
$$;
revoke all on function public.kimetomo_anon_post(text, text) from public, anon;
grant execute on function public.kimetomo_anon_post(text, text) to authenticated;

create or replace function public.kimetomo_anon_post(p_body text)
returns uuid language sql security definer set search_path to 'public'
as $$ select public.kimetomo_anon_post(p_body, null::text); $$;

-- 提案者本人と管理者だけが提案を参照できる。採用された当日のお題だけを他のメンバーに返す。
create table public.kimetomo_topic_suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  question text not null check (question = btrim(question) and char_length(question) between 3 and 100 and question !~ '[[:cntrl:]]'),
  created_at timestamptz not null default now(),
  submitted_on date not null default ((now() at time zone 'Asia/Tokyo')::date),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  publish_on date unique,
  unique (user_id, submitted_on),
  check ((status = 'approved') = (publish_on is not null))
);
create index km_topic_suggestions_pending_idx on public.kimetomo_topic_suggestions (created_at, id) where status = 'pending';

alter table public.kimetomo_topic_suggestions enable row level security;
revoke all on public.kimetomo_topic_suggestions from public, anon, authenticated;
grant select on public.kimetomo_topic_suggestions to authenticated;
grant insert(question) on public.kimetomo_topic_suggestions to authenticated;

create policy km_topic_suggestions_read on public.kimetomo_topic_suggestions
  for select to authenticated using (
    (select public.kimetomo_is_active_member())
    and not (select public.kimetomo_is_banned())
    and (user_id = (select auth.uid()) or (select public.kimetomo_caller_is_admin()))
  );
create policy km_topic_suggestions_submit on public.kimetomo_topic_suggestions
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and (select public.kimetomo_is_active_member())
    and not (select public.kimetomo_is_banned())
  );
create trigger kimetomo_ng_guard before insert on public.kimetomo_topic_suggestions
  for each row execute function public.kimetomo_ng_guard('question');

create function public.kimetomo_daily_member_topic(p_day date)
returns text language sql stable security definer set search_path = ''
as $$
  select question from public.kimetomo_topic_suggestions
  where publish_on = p_day
    and p_day <= (now() at time zone 'Asia/Tokyo')::date
    and status = 'approved'
    and public.kimetomo_is_active_member()
    and not public.kimetomo_is_banned();
$$;
revoke all on function public.kimetomo_daily_member_topic(date) from public, anon;
grant execute on function public.kimetomo_daily_member_topic(date) to authenticated;

-- 採用日は翌日以降の空いている日。複数の管理者が同時に採用しても重複しない。
create function public.kimetomo_review_topic(p_id uuid, p_approve boolean)
returns date language plpgsql security definer set search_path = ''
as $$
declare next_day date := (now() at time zone 'Asia/Tokyo')::date + 1;
begin
  if not public.kimetomo_caller_is_admin() or public.kimetomo_is_banned() then
    raise exception '管理者だけが操作できます';
  end if;
  if p_approve is null then raise exception '採用するか選択してください'; end if;
  perform pg_advisory_xact_lock(hashtext('kimetomo_topic_review'));
  if p_approve then
    while exists(select 1 from public.kimetomo_topic_suggestions where publish_on = next_day) loop
      next_day := next_day + 1;
    end loop;
  else
    next_day := null;
  end if;
  update public.kimetomo_topic_suggestions
  set status = case when p_approve then 'approved' else 'rejected' end, publish_on = next_day
  where id = p_id and status = 'pending';
  if not found then raise exception 'このお題はすでに確認済みです'; end if;
  return next_day;
end;
$$;
revoke all on function public.kimetomo_review_topic(uuid, boolean) from public, anon;
grant execute on function public.kimetomo_review_topic(uuid, boolean) to authenticated;

