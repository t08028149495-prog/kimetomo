create schema if not exists kimetomo_maintenance;
revoke all on schema kimetomo_maintenance from public, anon, authenticated;

create table kimetomo_maintenance.egress_samples (
  sample_day date primary key,
  uncached_bytes bigint not null check (uncached_bytes >= 0),
  cached_bytes bigint not null check (cached_bytes >= 0),
  request_count integer not null check (request_count > 0),
  measured_count integer not null check (measured_count between 1 and request_count)
);

insert into public.kimetomo_app_settings (key, value)
values ('avatar_egress_savings', 'false')
on conflict (key) do nothing;

-- API Gateway estimates. Thirty complete UTC days provide an early warning
-- without assuming the organization's billing-cycle date.
create function kimetomo_maintenance.record_egress(
  p_day date, p_uncached bigint, p_cached bigint, p_requests integer, p_measured integer
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  today_utc date := (now() at time zone 'UTC')::date;
  uncached_total bigint;
  cached_total bigint;
  days_recorded integer;
  recent_days integer;
  recent_uncached numeric;
  recent_cached numeric;
  was_enabled boolean;
  enabled boolean;
begin
  if p_day is null or p_day <> today_utc - 1 then
    raise exception 'Expected the previous complete UTC day';
  end if;

  select value = 'true' into strict was_enabled
  from public.kimetomo_app_settings
  where key = 'avatar_egress_savings' for update;

  insert into kimetomo_maintenance.egress_samples
  values (p_day, p_uncached, p_cached, p_requests, p_measured)
  on conflict (sample_day) do nothing;

  select coalesce(sum(uncached_bytes), 0), coalesce(sum(cached_bytes), 0), count(*),
         count(*) filter (where sample_day >= today_utc - 3),
         avg(uncached_bytes) filter (where sample_day >= today_utc - 3),
         avg(cached_bytes) filter (where sample_day >= today_utc - 3)
    into uncached_total, cached_total, days_recorded, recent_days, recent_uncached, recent_cached
  from kimetomo_maintenance.egress_samples
  where sample_day >= today_utc - 30 and sample_day < today_utc;

  enabled := greatest(uncached_total, cached_total) >= 4000000000
    or (was_enabled and greatest(uncached_total, cached_total) >= 3500000000)
    or (recent_days = 3 and greatest(recent_uncached, recent_cached) * 30 >= 5000000000);

  if enabled is distinct from was_enabled then
    update public.kimetomo_app_settings
    set value = enabled::text, updated_at = now()
    where key = 'avatar_egress_savings';
  end if;

  delete from kimetomo_maintenance.egress_samples where sample_day < today_utc - 45;

  return jsonb_build_object(
    'sample_day', p_day, 'days_recorded', days_recorded,
    'uncached_30d', uncached_total, 'cached_30d', cached_total,
    'uncached_3d_average', recent_uncached, 'cached_3d_average', recent_cached,
    'enabled', enabled, 'mode_changed', enabled is distinct from was_enabled,
    'notify', (enabled is distinct from was_enabled)
      or greatest(uncached_total, cached_total) >= 3500000000
      or greatest(p_uncached, p_cached) * 30 >= 4000000000
  );
end;
$$;

revoke all on function kimetomo_maintenance.record_egress(date, bigint, bigint, integer, integer)
from public, anon, authenticated;
