-- Reserve one reading for the signed-in user before calling FastAPI.
-- Leave the existing INSERT policy in place for gateways running during rollout.
create or replace function public.reserve_reading_usage(
  p_endpoint text,
  p_daily_limit integer
)
returns table (allowed boolean, used integer)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_module text;
  v_now timestamptz;
  v_day_start timestamptz;
  v_used integer;
begin
  if v_user_id is null then
    raise exception 'A signed-in user is required' using errcode = '42501';
  end if;

  v_module := case p_endpoint
    when '/api/v1/horoscope' then 'love'
    when '/api/v1/numerology' then 'numerology'
    when '/api/v1/lucky-color' then 'color'
    when '/api/v1/thai-astrology' then 'hora'
    when '/api/v1/tarot-reading' then 'tarot'
  end;

  if v_module is null or p_daily_limit is null or p_daily_limit <= 0 then
    raise exception 'Invalid reading endpoint or limit' using errcode = '22023';
  end if;

  -- All modules share the same per-user daily limit. Read the clock only
  -- after acquiring the lock so callers queued across midnight use the new day.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('mutegpt.reading-quota:' || v_user_id::text, 0)
  );

  v_now := pg_catalog.clock_timestamp();
  v_day_start := pg_catalog.date_trunc(
    'day', v_now at time zone 'Asia/Bangkok'
  ) at time zone 'Asia/Bangkok';

  select count(*)::integer into v_used
  from public.reading_usage_events
  where user_id = v_user_id
    and used_at >= v_day_start
    and used_at < v_day_start + interval '24 hours';

  if v_used >= p_daily_limit then
    return query select false, v_used;
    return;
  end if;

  insert into public.reading_usage_events (user_id, module, endpoint, used_at)
  values (v_user_id, v_module, p_endpoint, v_now);

  return query select true, v_used + 1;
end;
$$;

revoke execute on function public.reserve_reading_usage(text, integer) from public, anon, authenticated;
grant execute on function public.reserve_reading_usage(text, integer) to authenticated;
