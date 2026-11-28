-- =============================================================
-- AI-DrivenAutonomous_TaskBreakdown_Engine : Supabase スキーマ
-- フェーズ2（クラウド化）で実行する。src/types/domain.ts と 1:1 対応。
-- =============================================================

create type work_type as enum ('pc', 'offline');
create type step_status as enum ('pending', 'in_progress', 'done', 'skipped');
create type project_status as enum ('drafting', 'ready', 'active', 'completed', 'archived');

-- プロジェクト（目標1つ = 1プロジェクト）
create table public.projects (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users(id) on delete cascade default auth.uid(),
  goal             text not null check (char_length(goal) <= 200),
  title            text not null,
  status           project_status not null default 'drafting',
  current_step_id  uuid,
  draft_revision   int  not null default 1,
  confirmed_at     timestamptz,
  completed_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- 工程
create table public.steps (
  id                 uuid primary key default gen_random_uuid(),
  project_id         uuid not null references public.projects(id) on delete cascade,
  order_index        int  not null,
  title              text not null,
  description        text not null default '',
  work_type          work_type not null default 'pc',
  reference_urls     jsonb not null default '[]',   -- [{ title, url }]
  estimated_minutes  int,
  is_draft           boolean not null default true,  -- Ghost UI
  status             step_status not null default 'pending',
  environment        jsonb not null default '{"app_ids":[],"open_urls":[],"file_paths":[],"window_layout":null,"allowed_app_ids":[]}', -- フェーズ4/5
  resume_note        text,                            -- フェーズ6
  started_at         timestamptz,
  completed_at       timestamptz,
  created_at         timestamptz not null default now(),
  unique (project_id, order_index) deferrable initially deferred
);

alter table public.projects
  add constraint projects_current_step_fk foreign key (current_step_id) references public.steps(id) on delete set null;

create index steps_project_idx on public.steps(project_id, order_index);
create index projects_user_idx on public.projects(user_id, updated_at desc);

-- updated_at 自動更新
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger projects_touch before update on public.projects
  for each row execute function public.touch_updated_at();

-- =============================================================
-- RLS：ユーザーのデータは本人だけがアクセスできる（安全原則）
-- =============================================================
alter table public.projects enable row level security;
alter table public.steps    enable row level security;

create policy "own projects" on public.projects
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own steps" on public.steps
  for all using (exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()))
  with check (exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()));

-- =============================================================
-- フェーズ1：AIとの対話（chat_messages）
-- AIの変更案は operations に保存し、proposal_status で下書き／反映を管理する
-- =============================================================
create type proposal_status as enum ('pending', 'applied', 'discarded', 'superseded', 'reverted');
create type chat_context as enum ('plan', 'focus');

create table public.chat_messages (
  id               uuid primary key default gen_random_uuid(),
  project_id       uuid not null references public.projects(id) on delete cascade,
  role             text not null check (role in ('user', 'assistant')),
  content          text not null,
  context          chat_context not null default 'plan',
  step_id          uuid references public.steps(id) on delete set null,
  operations       jsonb,            -- PlanOperation[]（add / update / remove / move）
  proposal_status  proposal_status,
  snapshot         jsonb,            -- 反映直前の steps（「元に戻す」用）
  created_at       timestamptz not null default now()
);

create index chat_messages_project_idx on public.chat_messages(project_id, created_at);

alter table public.chat_messages enable row level security;

create policy "own chat messages" on public.chat_messages
  for all using (exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()))
  with check (exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()));

-- 変更案の反映は、工程の差し替えと履歴更新を1トランザクションで行う RPC（apply_proposal）として実装する想定
