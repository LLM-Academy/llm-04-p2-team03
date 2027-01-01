-- 인터뷰 사용 기록. Supabase SQL Editor에서 한 번 실행한 뒤 함수 kids-use를 올린다.
-- note에는 보냄이면 부모가 적은 말, 결과면 추천받은 곳, 정함이면 정한 곳을 둔다. 말에 적은 아이 나이도 함께 남는다.
create table if not exists kids_use (
  id bigint generated always as identity primary key,
  visit text not null check (visit ~ '^[0-9a-f]{32}$'),
  what text not null check (what in ('접속', '보냄', '결과', '정함')),
  at timestamptz not null
);
alter table kids_use add column if not exists note text check (char_length(note) <= 500);

-- 읽기 규칙을 만들지 않아 화면에서는 아무도 읽을 수 없다. 팀은 Supabase 화면에서 본다.
alter table kids_use enable row level security;
revoke all on kids_use from public, anon, authenticated;
grant select, insert on kids_use to service_role;

-- 방문마다 한 줄. 걸린 시간은 처음 보낸 때부터 처음 정한 때까지 잰다. 처음 결과가 나온 때까지도 함께 본다.
create or replace view kids_use_time with (security_invoker = true) as
select visit,
  min(at) filter (where what = '접속') at time zone 'Asia/Seoul' as "접속",
  min(at) filter (where what = '보냄') at time zone 'Asia/Seoul' as "보냄",
  min(at) filter (where what = '결과') at time zone 'Asia/Seoul' as "결과",
  min(at) filter (where what = '정함') at time zone 'Asia/Seoul' as "정함",
  round(extract(epoch from min(at) filter (where what = '결과') - min(at) filter (where what = '보냄'))) as "결과까지 초",
  round(extract(epoch from min(at) filter (where what = '정함') - min(at) filter (where what = '보냄'))) as "정하기까지 초",
  round(extract(epoch from min(at) filter (where what = '정함') - min(at) filter (where what = '접속'))) as "접속부터 정하기까지 초",
  string_agg(note, ' → ' order by at) filter (where what = '보냄') as "적은 말",
  string_agg(note, ' → ' order by at) filter (where what = '결과') as "추천받은 곳",
  string_agg(note, ' → ' order by at) filter (where what = '정함') as "정한 곳"
from kids_use group by visit;
revoke all on kids_use_time from public, anon, authenticated;

-- 1월 25일 밤 12시(한국 시각 1월 26일 0시)에 모두 지운다. 다음 날 한 번 더 지운다. 같은 이름으로 다시 실행하면 날짜만 바뀐다.
select cron.schedule('kids-use-wipe', '0 15 25,26 1 *', $$delete from public.kids_use$$);
