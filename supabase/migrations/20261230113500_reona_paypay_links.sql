-- 含まれている売り買いの言葉を 1 つ返す（なければ null）
create or replace function public.kimetomo_trade_hit_for_message(p text, allow_paypay boolean)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  squeezed text;
  r record;
  m text;
begin
  if p is null or p = '' then return null; end if;
  squeezed := public.kimetomo_ng_normalize(p);
  -- リンクを許可した場合も、同じ文に含まれる売買の言葉を調べる。
  if allow_paypay is not true and squeezed ~ 'paypay(?:nejp|onelinkme)' then
    return 'PayPayのリンク';
  end if;
  for r in select pattern from public.kimetomo_trade_patterns
           where pattern <> 'paypay(?:nejp|onelinkme)' loop
    m := substring(squeezed from r.pattern);
    if m is not null then
      -- カタカナをひらがなに戻して見やすくする
      return translate(m,
        'ァアィイゥウェエォオカガキギクグケゲコゴサザシジスズセゼソゾタダチヂッツヅテデトドナニヌネノハバパヒビピフブプヘベペホボポマミムメモャヤュユョヨラリルレロヮワヰヱヲンヴ',
        'ぁあぃいぅうぇえぉおかがきぎくぐけげこごさざしじすずせぜそぞただちぢっつづてでとどなにぬねのはばぱひびぴふぶぷへべぺほぼぽまみむめもゃやゅゆょよらりるれろゎわゐゑをんゔ');
    end if;
  end loop;
  m := substring(public.kimetomo_ng_normalize(p, true) from '(?:^|[^a-z0-9])(wts|wtb|for sale)(?:[^a-z0-9]|$)');
  return m;
end $$;
revoke all on function public.kimetomo_trade_hit_for_message(text, boolean) from public, anon, authenticated;

create or replace function public.kimetomo_trade_hit(p text)
returns text language sql stable security definer set search_path = public as $$
  select public.kimetomo_trade_hit_for_message(p, false);
$$;
revoke all on function public.kimetomo_trade_hit(text) from public, anon;

-- 保存する前に確かめる（調べる列の名前をトリガーの引数で渡す）
create or replace function public.kimetomo_trade_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  col text;
  hit text;
  rec jsonb := to_jsonb(new);
  allow_paypay boolean := false;
begin
  foreach col in array tg_argv loop
    -- 書き直しでは、その列が変わったときだけ調べる（前からある書き込みのせいで、ほかの更新が止まらないように）
    if tg_op = 'UPDATE' and (to_jsonb(old) ->> col) is not distinct from (rec ->> col) then continue; end if;
    -- れおな本人の投稿・コメント・チャットだけに許可する。自己紹介は対象外。
    if auth.uid() = '35dee6ec-61a5-44d1-8c31-3e3b9f5ab1b5' and public.kimetomo_caller_is_admin() then
      allow_paypay := case tg_table_name
        when 'kimetomo_timeline_posts' then (rec ->> 'author_id') = auth.uid()::text
        when 'kimetomo_timeline_comments' then (rec ->> 'author_id') = auth.uid()::text
        when 'circle_messages' then (rec ->> 'sender_id') = auth.uid()::text
        when 'kimetomo_direct_messages' then (rec ->> 'sender_id') = auth.uid()::text
        else false
      end;
    end if;
    hit := public.kimetomo_trade_hit_for_message(rec ->> col, allow_paypay);
    if hit = 'PayPayのリンク' then
      raise exception 'PayPayのリンクは送れません。キメ友では、詐欺を防ぐため、PayPayの送金・受け取りのリンクを書き込めないようにしています。'
        using errcode = 'P0001';
    elsif hit is not null then
      raise exception '売り買いを思わせる言葉（「%」）が含まれているため、送れません。キメ友では、メンバー同士の売り買いは禁止です。', hit
        using errcode = 'P0001';
    end if;
  end loop;
  return new;
end $$;
