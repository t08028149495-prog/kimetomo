-- Apply after ai_faq_review.sql, before publishing the AI feedback UI.
create table public.kimetomo_help_faq_suggestions (
  id uuid primary key default gen_random_uuid(),
  question text not null check (char_length(question) between 5 and 300),
  created_at timestamptz not null default now()
);

create unique index kimetomo_help_faq_suggestions_question
  on public.kimetomo_help_faq_suggestions (lower(question));
create index kimetomo_help_faq_suggestions_queue
  on public.kimetomo_help_faq_suggestions (created_at, id);

alter table public.kimetomo_help_faq_suggestions enable row level security;
revoke all on public.kimetomo_help_faq_suggestions from public, anon, authenticated;
grant select on public.kimetomo_help_faq_suggestions to authenticated;
create policy help_faq_suggestions_admin_read on public.kimetomo_help_faq_suggestions
  for select to authenticated using ((select public.kimetomo_caller_is_admin()));

create table kimetomo_faq_private.suggestion_limits (
  member_id uuid primary key references auth.users(id) on delete cascade,
  utc_day date not null,
  used smallint not null check (used between 1 and 3)
);

alter table kimetomo_faq_private.suggestion_limits enable row level security;
revoke all on kimetomo_faq_private.suggestion_limits from public, anon, authenticated;

create function kimetomo_faq_private.suggest_question(p_question text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  member uuid := auth.uid();
  today date := (now() at time zone 'UTC')::date;
  question_text text;
begin
  if member is null or not coalesce(public.kimetomo_is_approved(member), false)
      or not coalesce(public.kimetomo_mfa_ok(), false) then
    raise exception 'メンバーのみ実行できます' using errcode = '42501';
  end if;

  if p_question is null or char_length(p_question) > 300 then
    raise exception '質問は5〜300文字で入力してください' using errcode = '22023';
  end if;
  question_text := btrim(regexp_replace(p_question, '[[:space:]　]+', ' ', 'g'));
  if char_length(question_text) < 5 then
    raise exception '質問は5〜300文字で入力してください' using errcode = '22023';
  end if;

  insert into public.kimetomo_help_faq_suggestions (question) values (question_text)
  on conflict (lower(question)) do nothing;
  if not found then
    return;
  end if;

  insert into kimetomo_faq_private.suggestion_limits as limits (member_id, utc_day, used)
  values (member, today, 1)
  on conflict (member_id) do update
    set utc_day = today,
        used = case when limits.utc_day = today then limits.used + 1 else 1 end
    where limits.utc_day <> today or limits.used < 3;
  if not found then
    raise exception '今日の質問送信は上限に達しました' using errcode = 'PT429';
  end if;

  delete from kimetomo_faq_private.suggestion_limits where utc_day < today;
end;
$$;

create function kimetomo_faq_private.resolve_suggestion(
  p_id uuid, p_action text, p_question text, p_answer text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  question_text text := btrim(regexp_replace(p_question, '[[:space:]　]+', ' ', 'g'));
  answer_text text := btrim(p_answer);
  faq public.kimetomo_help_faq%rowtype;
begin
  if auth.uid() is null or not coalesce(public.kimetomo_caller_is_admin(), false) then
    raise exception '管理者のみ実行できます' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('publish', 'discard') then
    raise exception '操作を選んでください' using errcode = '22023';
  end if;
  if p_action = 'publish' and (question_text is null or char_length(question_text) not between 5 and 300
      or answer_text is null or char_length(answer_text) not between 1 and 1500) then
    raise exception '公開用の質問と回答を入力してください' using errcode = '22023';
  end if;

  delete from public.kimetomo_help_faq_suggestions where id = p_id;
  if not found then
    raise exception 'すでに処理された候補です' using errcode = '40001';
  end if;
  if p_action = 'discard' then
    return;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(169552824, pg_catalog.hashtext(lower(question_text)));
  select * into faq from public.kimetomo_help_faq
  where lower(question) = lower(question_text)
  order by topic limit 1 for update;

  if found then
    update public.kimetomo_help_faq
    set question = question_text, answer = answer_text, revision = revision + 1
    where topic = faq.topic;
  else
    faq.topic := 'chat-' || p_id;
    faq.revision := 0;
    faq.answer := '';
    insert into public.kimetomo_help_faq (topic, question, answer)
    values (faq.topic, question_text, answer_text);
  end if;

  insert into public.kimetomo_help_faq_reviews (
    topic, revision, previous_answer, draft, status, reviewed_by, reviewed_at
  ) values (faq.topic, faq.revision, faq.answer, answer_text, 'approved', auth.uid(), clock_timestamp());
end;
$$;

create function public.kimetomo_help_faq_suggest(p_question text)
returns void language sql security invoker set search_path = '' as $$
  select kimetomo_faq_private.suggest_question(p_question);
$$;

create function public.kimetomo_help_faq_resolve_suggestion(
  p_id uuid, p_action text, p_question text, p_answer text
) returns void language sql security invoker set search_path = '' as $$
  select kimetomo_faq_private.resolve_suggestion(p_id, p_action, p_question, p_answer);
$$;

revoke all on function kimetomo_faq_private.suggest_question(text),
  kimetomo_faq_private.resolve_suggestion(uuid, text, text, text),
  public.kimetomo_help_faq_suggest(text),
  public.kimetomo_help_faq_resolve_suggestion(uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function kimetomo_faq_private.suggest_question(text),
  kimetomo_faq_private.resolve_suggestion(uuid, text, text, text),
  public.kimetomo_help_faq_suggest(text),
  public.kimetomo_help_faq_resolve_suggestion(uuid, text, text, text)
  to authenticated;
