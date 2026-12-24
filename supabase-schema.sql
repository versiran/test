-- 買不買審核：Supabase 資料表
-- 在 Supabase Dashboard → SQL Editor 貼上整份執行一次即可。
--
-- 【安全警告】
-- 下面的 RLS policy 是刻意放寬的：任何拿到 anon key 的人
-- （也就是任何打開網站的人）都能讀寫這些資料表。
-- 這只適合朋友之間的小型應用，不是強安全設計。
-- 不要在這裡存放密碼、付款資訊或其他敏感資料。
-- 若要正式公開營運，請改用 Supabase Auth 並重寫 policy。

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  device_key text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique check (char_length(code) = 6),
  creator_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, profile_id)
);

create table if not exists public.cases (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  proposer_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  price numeric,
  link text,
  reason text,
  status text not null default 'pending' check (status in ('pending', 'closed')),
  outcome text check (outcome in ('bought', 'not_bought', 'shelved')),
  created_at timestamptz not null default now()
);

create table if not exists public.votes (
  case_id uuid not null references public.cases(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  choice text not null check (choice in ('buy', 'not_buy')),
  reason text,
  created_at timestamptz not null default now(),
  primary key (case_id, profile_id)
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_group_members_profile on public.group_members(profile_id);
create index if not exists idx_cases_group on public.cases(group_id);
create index if not exists idx_votes_case on public.votes(case_id);
create index if not exists idx_comments_case on public.comments(case_id);

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.cases enable row level security;
alter table public.votes enable row level security;
alter table public.comments enable row level security;

-- 放寬的 anon policy（見上方安全警告）
do $$
declare
  t text;
begin
  foreach t in array array['profiles','groups','group_members','cases','votes','comments']
  loop
    execute format('drop policy if exists "anon all" on public.%I', t);
    execute format(
      'create policy "anon all" on public.%I for all to anon, authenticated using (true) with check (true)',
      t
    );
  end loop;
end $$;

-- Data API 需要的表格權限（RLS policy 仍負責列層級限制）
grant select, insert, update, delete on public.profiles to anon, authenticated;
grant select, insert, update, delete on public.groups to anon, authenticated;
grant select, insert, update, delete on public.group_members to anon, authenticated;
grant select, insert, update, delete on public.cases to anon, authenticated;
grant select, insert, update, delete on public.votes to anon, authenticated;
grant select, insert, update, delete on public.comments to anon, authenticated;
