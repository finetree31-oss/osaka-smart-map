-- Osaka Smart Map: Supabase 초기 설정 SQL
-- Supabase 대시보드 → SQL Editor → New query 에 전체를 붙여넣고 Run 하세요.
-- 여러 번 실행해도 안전하도록 작성했습니다 (기존 데이터는 지우지 않음).

-- 1) 장소 테이블: 장소 1곳 = 1행, 내용은 data(JSON)에 저장
create table if not exists public.places (
  user_id        uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  id             text        not null,
  data           jsonb       not null,
  deleted        boolean     not null default false,
  updated_at     bigint      not null,               -- 앱에서 수정한 시각(ms), 충돌 시 최신 우선
  server_updated timestamptz not null default now(), -- 서버 저장 시각, 동기화 기준
  primary key (user_id, id)
);
create index if not exists places_user_server_updated on public.places (user_id, server_updated);

-- 저장될 때마다 server_updated 갱신
create or replace function public.places_touch() returns trigger
language plpgsql as $$ begin new.server_updated := clock_timestamp(); return new; end $$;
drop trigger if exists places_touch on public.places;
create trigger places_touch before insert or update on public.places
for each row execute function public.places_touch();

-- 2) 행 수준 보안: 로그인한 본인 행만 읽기·쓰기 가능
alter table public.places enable row level security;
revoke all on public.places from anon;
grant select, insert, update, delete on public.places to authenticated;

drop policy if exists "own rows select" on public.places;
drop policy if exists "own rows insert" on public.places;
drop policy if exists "own rows update" on public.places;
drop policy if exists "own rows delete" on public.places;
create policy "own rows select" on public.places for select to authenticated using (user_id = auth.uid());
create policy "own rows insert" on public.places for insert to authenticated with check (user_id = auth.uid());
create policy "own rows update" on public.places for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows delete" on public.places for delete to authenticated using (user_id = auth.uid());

-- 3) 사진 저장소: 비공개 버킷, 경로 첫 폴더가 본인 사용자 ID일 때만 접근 가능
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 2097152, array['image/jpeg'])
on conflict (id) do update set public = false;

drop policy if exists "own photos select" on storage.objects;
drop policy if exists "own photos insert" on storage.objects;
drop policy if exists "own photos update" on storage.objects;
drop policy if exists "own photos delete" on storage.objects;
create policy "own photos select" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own photos insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own photos update" on storage.objects for update to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own photos delete" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
