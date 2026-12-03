-- Only the gateway holding a reservation's token can release that charge.
alter table public.reading_usage_events
add column release_token_hash bytea;

grant delete on public.reading_usage_events to authenticated;

create policy "Users can release own recent reading with matching token"
on public.reading_usage_events for delete to authenticated
using (
  auth.uid() = user_id
  and used_at > pg_catalog.clock_timestamp() - interval '5 minutes'
  and used_at <= pg_catalog.clock_timestamp()
  and release_token_hash = pg_catalog.sha256(pg_catalog.convert_to(
    nullif(pg_catalog.current_setting('mutegpt.reading_release_token', true), ''), 'UTF8'
  ))
);

create or replace function public.reserve_reading_usage(
  p_endpoint text,
  p_daily_limit integer,
  p_release_token uuid
)
returns table (allowed boolean, used integer, reservation_id uuid)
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
  v_reservation_id uuid;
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
    return query select false, v_used, null::uuid;
    return;
  end if;

  insert into public.reading_usage_events (user_id, module, endpoint, used_at, release_token_hash)
  values (
    v_user_id, v_module, p_endpoint, v_now,
    pg_catalog.sha256(pg_catalog.convert_to(p_release_token::text, 'UTF8'))
  )
  returning id into v_reservation_id;

  return query select true, v_used + 1, v_reservation_id;
end;
$$;

-- Keep the two-argument RPC available for the current production gateway.
create or replace function public.reserve_reading_usage(
  p_endpoint text,
  p_daily_limit integer
)
returns table (allowed boolean, used integer)
language sql
volatile
security invoker
set search_path = ''
as $$
  select reservation.allowed, reservation.used
  from public.reserve_reading_usage(p_endpoint, p_daily_limit, null::uuid) as reservation;
$$;

create or replace function public.release_reading_usage(
  p_reservation_id uuid,
  p_release_token uuid
)
returns boolean
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_released boolean;
begin
  if v_user_id is null then
    raise exception 'A signed-in user is required' using errcode = '42501';
  end if;

  if p_reservation_id is null or p_release_token is null then
    return false;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('mutegpt.reading-quota:' || v_user_id::text, 0)
  );

  -- The delete policy checks the token hash, owner and reservation age.
  perform pg_catalog.set_config('mutegpt.reading_release_token', p_release_token::text, true);
  delete from public.reading_usage_events
  where id = p_reservation_id and user_id = v_user_id;
  v_released := found;
  perform pg_catalog.set_config('mutegpt.reading_release_token', '', true);

  return v_released;
end;
$$;

revoke execute on function public.reserve_reading_usage(text, integer, uuid) from public, anon, authenticated;
revoke execute on function public.reserve_reading_usage(text, integer) from public, anon, authenticated;
revoke execute on function public.release_reading_usage(uuid, uuid) from public, anon, authenticated;
grant execute on function public.reserve_reading_usage(text, integer, uuid) to authenticated;
grant execute on function public.reserve_reading_usage(text, integer) to authenticated;
grant execute on function public.release_reading_usage(uuid, uuid) to authenticated;
