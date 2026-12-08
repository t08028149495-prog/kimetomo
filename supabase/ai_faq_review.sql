-- Apply before deploying the FAQ review UI. Existing FAQ request limits are independent.
begin;

create schema if not exists kimetomo_faq_private;
grant usage on schema kimetomo_faq_private to authenticated;

create table public.kimetomo_help_faq (
  topic text primary key,
  question text not null,
  answer text not null check (char_length(btrim(answer)) between 1 and 1500),
  revision integer not null default 1
);

insert into public.kimetomo_help_faq (topic, question, answer) values
  ('push', 'スマホの通知が届かない', 'プロフィールと端末の通知設定を確認します。iPhoneはホーム画面に追加したキメ友のアイコンから開いてください。'),
  ('email', 'メール通知が届かない', 'プロフィールでメール通知の登録状態を確認してください。登録確認メールが届かないときは、迷惑メールフォルダも確認してください。'),
  ('dm', 'DMの受け取り方を変えたい', '「自分から送った相手からだけ受け取る」を選ぶと、知らない人から急にDMが届くことを防げます。'),
  ('safety', 'ブロック・通報したい', '相手のアイコンを押してプロフィールを開きます。相手の投稿や通知を避けたいときは「ブロック」、運営に知らせたいときは「通報」を選びます。'),
  ('bug', '画面や投稿がおかしい', '画面を開き直しても直らないときは、不具合の報告フォームに、どの画面で何をしたときに起きたかを書いてください。');

create table public.kimetomo_help_faq_reviews (
  id uuid primary key default gen_random_uuid(),
  topic text not null references public.kimetomo_help_faq,
  revision integer not null,
  previous_answer text not null,
  draft text not null check (char_length(btrim(draft)) between 1 and 1500),
  status text not null default 'pending' check (status in ('pending', 'held', 'rejected', 'approved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_by uuid,
  reviewed_at timestamptz
);
create unique index kimetomo_help_faq_open_review
  on public.kimetomo_help_faq_reviews (topic, revision) where status in ('pending', 'held');
create index kimetomo_help_faq_reviews_list
  on public.kimetomo_help_faq_reviews (status, created_at desc);

alter table public.kimetomo_help_faq enable row level security;
alter table public.kimetomo_help_faq_reviews enable row level security;
revoke all on public.kimetomo_help_faq, public.kimetomo_help_faq_reviews from public, anon, authenticated;
grant select on public.kimetomo_help_faq, public.kimetomo_help_faq_reviews to authenticated;
create policy help_faq_member_read on public.kimetomo_help_faq for select to authenticated
  using ((select public.kimetomo_is_approved((select auth.uid()))) and (select public.kimetomo_mfa_ok()));
create policy help_faq_admin_read on public.kimetomo_help_faq_reviews for select to authenticated
  using ((select public.kimetomo_caller_is_admin()));

create function kimetomo_faq_private.report_unresolved(p_topic text, p_revision integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  faq public.kimetomo_help_faq%rowtype;
  proposed text;
begin
  if auth.uid() is null or not coalesce(public.kimetomo_is_approved(auth.uid()), false)
      or not public.kimetomo_mfa_ok() then
    raise exception 'メンバーのみ実行できます' using errcode = '42501';
  end if;

  select * into faq from public.kimetomo_help_faq
  where topic = p_topic and revision = p_revision for share;
  if not found then
    return false;
  end if;

  -- Initial suggestions use the existing settings links and guide.
  -- For revised answers preserve the approved text as the starting point for edits.
  proposed := case when faq.revision <> 1 then faq.answer else case faq.topic
    when 'push' then 'iPhoneでは、ホーム画面に追加したキメ友のアイコンから開きます。下の「通知の確認手順を開く」から、キメ友のプロフィール設定と端末の通知許可を順番に確認してください。'
    when 'email' then '「メール通知の設定を開く」を押し、プロフィールでメール通知の登録状態を確認してください。登録確認メールが見当たらない場合は、迷惑メールフォルダも確認してください。'
    when 'dm' then '「DMの受信設定を開く」を押してください。知らない人からのDMを制限したい場合は「自分から送った相手からだけ受け取る」を選びます。先にあなたからDMを送った相手は返信できます。'
    when 'safety' then '相手のアイコンからプロフィールを開いてください。相手の投稿や通知を避けたいなら「ブロック」、運営に知らせたいなら「通報」を選びます。手順は下のガイドでも確認できます。'
    when 'bug' then '画面を開き直しても直らなければ、「不具合の報告フォームを開く」を押してください。どの画面で、何をしたときに、何が起きたかを順番に書くと、運営が確認しやすくなります。'
  end end;

  -- Cooldown after rejection limits repeated reports without storing member identifiers.
  if exists (
    select 1 from public.kimetomo_help_faq_reviews
    where topic = p_topic and revision = p_revision and status = 'rejected'
      and reviewed_at > now() - interval '1 day'
  ) then
    return true;
  end if;

  insert into public.kimetomo_help_faq_reviews (topic, revision, previous_answer, draft)
  values (faq.topic, faq.revision, faq.answer, proposed)
  on conflict (topic, revision) where status in ('pending', 'held') do nothing;
  return true;
end;
$$;

create function kimetomo_faq_private.review(
  p_id uuid, p_updated_at timestamptz, p_action text, p_draft text
) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  candidate public.kimetomo_help_faq_reviews%rowtype;
  reviewed_draft text := btrim(p_draft);
begin
  if auth.uid() is null or not coalesce(public.kimetomo_caller_is_admin(), false) then
    raise exception '管理者のみ実行できます' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('save', 'held', 'rejected', 'approved') then
    raise exception '操作を選んでください' using errcode = '22023';
  end if;

  -- Take locks in the same order as feedback so concurrent reports and reviews can finish.
  perform 1 from public.kimetomo_help_faq
  where topic = (select topic from public.kimetomo_help_faq_reviews where id = p_id)
  for update;
  select * into candidate from public.kimetomo_help_faq_reviews where id = p_id for update;

  if not found or candidate.status not in ('pending', 'held')
    or candidate.updated_at is distinct from p_updated_at then
    raise exception '候補が更新されました。再読み込みしてください。' using errcode = '40001';
  end if;
  if p_action = 'rejected' then
    reviewed_draft := candidate.draft;
  end if;
  if reviewed_draft is null or char_length(reviewed_draft) not between 1 and 1500 then
    raise exception '回答案は1〜1500文字で入力してください。' using errcode = '22023';
  end if;

  if p_action = 'approved' then
    if reviewed_draft = candidate.previous_answer then
      raise exception '回答を編集してから承認してください。' using errcode = '22023';
    end if;
    update public.kimetomo_help_faq set answer = reviewed_draft, revision = revision + 1
    where topic = candidate.topic and revision = candidate.revision;
    if not found then
      raise exception 'FAQが更新されました。再読み込みしてください。' using errcode = '40001';
    end if;
  end if;

  update public.kimetomo_help_faq_reviews
  set draft = reviewed_draft,
      status = case when p_action = 'save' then candidate.status else p_action end,
      updated_at = clock_timestamp(),
      reviewed_by = auth.uid(),
      reviewed_at = clock_timestamp()
  where id = candidate.id returning updated_at into candidate.updated_at;
  return candidate.updated_at;
end;
$$;

create function public.kimetomo_help_faq_unresolved(p_topic text, p_revision integer)
returns boolean language sql security invoker set search_path = '' as $$
  select kimetomo_faq_private.report_unresolved(p_topic, p_revision);
$$;

create function public.kimetomo_help_faq_review(
  p_id uuid, p_updated_at timestamptz, p_action text, p_draft text
) returns timestamptz language sql security invoker set search_path = '' as $$
  select kimetomo_faq_private.review(p_id, p_updated_at, p_action, p_draft);
$$;

revoke all on function kimetomo_faq_private.report_unresolved(text, integer),
  kimetomo_faq_private.review(uuid, timestamptz, text, text),
  public.kimetomo_help_faq_unresolved(text, integer),
  public.kimetomo_help_faq_review(uuid, timestamptz, text, text) from public, anon, authenticated;
grant execute on function kimetomo_faq_private.report_unresolved(text, integer),
  kimetomo_faq_private.review(uuid, timestamptz, text, text),
  public.kimetomo_help_faq_unresolved(text, integer),
  public.kimetomo_help_faq_review(uuid, timestamptz, text, text) to authenticated;

commit;
