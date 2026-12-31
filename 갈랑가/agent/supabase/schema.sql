-- 함수를 올린 뒤 Supabase SQL Editor에서 한 번 실행한다. <프로젝트 주소> 한 곳만 바꾼다. 비밀값은 여기서 저절로 만들어져 Vault에만 남는다.
create table if not exists kids_slots (
  id bigint generated always as identity primary key,
  checked_at timestamptz not null,
  venue text not null,
  date date not null,
  term int,                -- 비어 있으면 그날 전체
  "start" text not null,
  "end" text not null,
  status text not null,    -- 열림, 마감, 휴무, 예약대기, 예약불가
  remaining int not null
);
create index if not exists kids_slots_latest on kids_slots (venue, checked_at desc);

-- 누리집에 공개된 자리 정보뿐이라 읽기는 누구나, 쓰기는 함수만 할 수 있다.
alter table kids_slots enable row level security;
create policy "누구나 읽기" on kids_slots for select using (true);

-- 10분마다 장소를 1분 간격으로 하나씩 부른다. 호출은 서울에서 하게 한다.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select vault.create_secret('https://<프로젝트 주소>.supabase.co', 'kids_url');
select vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'kids_watch_key');

-- 함수가 받은 비밀값이 맞는지만 알려 준다. 서버 키로만 부를 수 있다.
create or replace function public.kids_key_ok(given text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'kids_watch_key' and decrypted_secret = given)
$$;
revoke all on function public.kids_key_ok(text) from public, anon, authenticated;

-- 날짜마다 회차를 마지막으로 연 시각과 그때의 하루 남은 자리 합계
create or replace function public.kids_opened(v text) returns table (date date, total int, at timestamptz)
language sql stable set search_path = '' as $$
  select t.date, d.remaining, t.at
  from (select s.date, max(s.checked_at) as at from public.kids_slots s
        where s.venue = v and s.term is not null and s.checked_at > now() - interval '3 hours' group by s.date) t
  join public.kids_slots d on d.venue = v and d.date = t.date and d.term is null and d.checked_at = t.at
$$;
revoke all on function public.kids_opened(text) from public, anon, authenticated;
grant execute on function public.kids_opened(text) to service_role;
grant execute on function public.kids_key_ok(text) to service_role;
grant select on kids_slots to anon, authenticated;
grant select, insert on kids_slots to service_role;

-- 화면이 읽는 지금 빈자리. 장소마다 마지막 확인이 3시간 안인 것만 준다. screen.py의 current, reopened와 같은 규칙이다.
create index if not exists kids_slots_day on kids_slots (venue, date, term, checked_at);
create index if not exists kids_slots_full on kids_slots (venue, date, checked_at) where status = '마감';
create or replace function public.kids_now() returns jsonb
language sql stable set search_path = '' as $$
  with newest as (select venue, max(checked_at) as at from public.kids_slots where checked_at > now() - interval '3 hours' group by venue),
  days as (select s.* from newest n join public.kids_slots s on s.venue = n.venue and s.checked_at = n.at where s.term is null),
  terms as (select s.* from newest n cross join lateral public.kids_opened(n.venue) o
            join days d on d.venue = n.venue and d.date = o.date and d.remaining = o.total
            join public.kids_slots s on s.venue = n.venue and s.date = o.date and s.checked_at = o.at and s.term is not null),
  shown as (select t.*, r.at as back from terms t left join lateral (
              select min(o.checked_at) as at from public.kids_slots o
              where t.status = '열림' and o.venue = t.venue and o.date = t.date and o.term = t.term and o.status = '열림'
                and o.checked_at > (select max(f.checked_at) from public.kids_slots f where f.venue = t.venue and f.date = t.date
                                    and f.status = '마감' and (f.term is null or f.term = t.term) and f.checked_at > now() - interval '2 days')) r on true
            where t.status = '마감' or t.status = '열림' and t.remaining > 0
            union all
            select d.*, null from days d where d.status = '마감' and not exists (select 1 from terms t where t.venue = d.venue and t.date = d.date))
  select jsonb_build_object(
    'checked', coalesce((select jsonb_object_agg(venue, to_char(at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI')) from newest), '{}'),
    'rows', coalesce((select jsonb_agg(jsonb_build_array(venue, date, "start", "end", status, remaining, to_char(checked_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'),
      case when back > now() - interval '1 day' then to_char(back at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI') else '' end)) from shown), '[]'))
$$;
revoke all on function public.kids_now() from public, anon, authenticated;
grant execute on function public.kids_now() to service_role;

select cron.schedule('kids-' || venue, format('%s-59/10 * * * *', n - 1), format($job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'kids_url') || '/functions/v1/kids-watch',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'ap-northeast-2',
      'x-watch-key', (select decrypted_secret from vault.decrypted_secrets where name = 'kids_watch_key')),
    body := jsonb_build_object('venue', %L), timeout_milliseconds := 60000)
$job$, venue))
from unnest(array['kiumtteul', 'city_hall', 'bitgoeul_sprout', 'bitgoeul_quake', 'bitgoeul_mountain', 'bitgoeul_rain',
                  'bitgoeul_living', 'bitgoeul_fire', 'bitgoeul_first_aid', 'bitgoeul_health']) with ordinality as v(venue, n);

-- 500MB를 넘지 않게 7일 지난 기록은 매일 지운다.
select cron.schedule('kids-clean', '15 4 * * *', $$delete from kids_slots where checked_at < now() - interval '7 days'$$);
