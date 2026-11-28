-- =============================================================
-- フェーズ4：ツール管理（1層目）
-- 既存のデータを残したまま追加するための SQL。
-- Supabase ダッシュボード → SQL Editor に貼り付けて「Run」（何度実行しても安全）
-- ※ このPCでのパス（2層目）はクラウドに保存せず、デスクトップ版の中だけに保存する
-- =============================================================

do $$ begin
  create type tool_kind as enum ('app', 'site', 'file', 'folder');
exception when duplicate_object then null; end $$;

create table if not exists public.tools (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind        tool_kind not null,
  name        text not null check (char_length(name) between 1 and 60),
  url         text check (url is null or url ~ '^https?://'),
  created_at  timestamptz not null default now()
);

create index if not exists tools_user_idx on public.tools(user_id, created_at);

alter table public.tools enable row level security;

drop policy if exists "own tools" on public.tools;
create policy "own tools" on public.tools
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
