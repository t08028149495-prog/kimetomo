-- Retain the daily log-based monitor and keep it safe when a collection is missed.
insert into public.kimetomo_app_settings (key, value)
values ('avatar_egress_force', 'false')
on conflict (key) do nothing;

create function kimetomo_maintenance.egress_snapshot()
returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object(
    'days_recorded', count(*),
    'latest_day', max(sample_day),
    'uncached_30d', coalesce(sum(uncached_bytes), 0),
    'cached_30d', coalesce(sum(cached_bytes), 0),
    'recent_days', count(*) filter (where sample_day >= d.today - 3),
    'uncached_3d_average', avg(uncached_bytes) filter (where sample_day >= d.today - 3),
    'cached_3d_average', avg(cached_bytes) filter (where sample_day >= d.today - 3),
    'stale', coalesce(max(sample_day) < ((now() at time zone 'UTC')::date - 2), true)
  )
  from kimetomo_maintenance.egress_samples
  cross join (select (now() at time zone 'UTC')::date as today) d
  where sample_day >= d.today - 30 and sample_day < d.today;
$$;

create function kimetomo_maintenance.refresh_egress_mode()
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  snapshot jsonb;
  was_enabled boolean;
  enabled boolean;
  total_bytes numeric;
  projected_bytes numeric;
begin
  select value = 'true' into strict was_enabled
  from public.kimetomo_app_settings
  where key = 'avatar_egress_savings' for update;

  snapshot := kimetomo_maintenance.egress_snapshot();
  total_bytes := greatest((snapshot->>'uncached_30d')::numeric, (snapshot->>'cached_30d')::numeric);
  projected_bytes := coalesce(greatest((snapshot->>'uncached_3d_average')::numeric,
                                      (snapshot->>'cached_3d_average')::numeric) * 30, 0);
  enabled := (snapshot->>'stale')::boolean
    or total_bytes >= 3500000000
    or projected_bytes >= 4000000000
    or (was_enabled and (total_bytes >= 3000000000
         or projected_bytes >= 3500000000 or (snapshot->>'recent_days')::integer < 3));

  if enabled is distinct from was_enabled then
    update public.kimetomo_app_settings
    set value = enabled::text, updated_at = now()
    where key = 'avatar_egress_savings';
  end if;
  return snapshot || jsonb_build_object(
    'enabled', enabled, 'mode_changed', enabled is distinct from was_enabled,
    'notify', enabled is distinct from was_enabled or total_bytes >= 3000000000
      or projected_bytes >= 3500000000 or (snapshot->>'stale')::boolean
  );
end;
$$;

create or replace function kimetomo_maintenance.record_egress(
  p_day date, p_uncached bigint, p_cached bigint, p_requests integer, p_measured integer
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  today_utc date := (now() at time zone 'UTC')::date;
  result jsonb;
begin
  if p_day is null or p_day <> today_utc - 1 then
    raise exception 'Expected the previous complete UTC day';
  end if;
  insert into kimetomo_maintenance.egress_samples
  values (p_day, p_uncached, p_cached, p_requests, p_measured)
  on conflict (sample_day) do nothing;
  delete from kimetomo_maintenance.egress_samples where sample_day < today_utc - 45;
  result := kimetomo_maintenance.refresh_egress_mode();
  return result || jsonb_build_object('sample_day', p_day);
end;
$$;

-- Only the existing MFA-aware admin check may access the monitor or its override.
create function public.kimetomo_admin_egress_status()
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not coalesce(public.kimetomo_caller_is_admin(), false) then
    raise exception '管理者だけが使えます' using errcode = '42501';
  end if;
  return kimetomo_maintenance.egress_snapshot() || jsonb_build_object(
    'automatic', (select value = 'true' from public.kimetomo_app_settings where key = 'avatar_egress_savings'),
    'forced', (select value = 'true' from public.kimetomo_app_settings where key = 'avatar_egress_force')
  );
end;
$$;

create function public.kimetomo_admin_egress_force(p_enabled boolean)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not coalesce(public.kimetomo_caller_is_admin(), false) then
    raise exception '管理者だけが使えます' using errcode = '42501';
  end if;
  if p_enabled is null then raise exception 'Invalid savings mode'; end if;
  update public.kimetomo_app_settings set value = p_enabled::text, updated_at = now()
  where key = 'avatar_egress_force';
  return public.kimetomo_admin_egress_status();
end;
$$;

revoke all on function kimetomo_maintenance.egress_snapshot() from public, anon, authenticated;
revoke all on function kimetomo_maintenance.refresh_egress_mode() from public, anon, authenticated;
revoke all on function public.kimetomo_admin_egress_status() from public, anon, authenticated;
revoke all on function public.kimetomo_admin_egress_force(boolean) from public, anon, authenticated;
grant execute on function public.kimetomo_admin_egress_status(), public.kimetomo_admin_egress_force(boolean) to authenticated;

-- Evaluate even when the external daily log collector did not run.
select cron.schedule('kimetomo-egress-guard', '23 3 * * *',
  'select kimetomo_maintenance.refresh_egress_mode()');
select kimetomo_maintenance.refresh_egress_mode();
