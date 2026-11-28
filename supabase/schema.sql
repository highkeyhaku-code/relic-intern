-- =============================================================
-- AI-DrivenAutonomous_TaskBreakdown_Engine : Supabase スキーマ
-- Supabase ダッシュボード → SQL Editor に全文を貼り付けて「Run」で実行する。
-- src/types/domain.ts と 1:1 対応（snake_case）。
-- 何度実行しても壊れないよう、作り直し形式（drop → create）にしている。
--   ※ 本番データが入った後は、このファイルを再実行しないこと（データが消える）
-- =============================================================

drop function if exists public.save_project_state(jsonb, jsonb, jsonb);
drop table if exists public.tools cascade;
drop table if exists public.chat_messages cascade;
drop table if exists public.steps cascade;
drop table if exists public.projects cascade;
drop type if exists tool_kind;
drop type if exists chat_context;
drop type if exists proposal_status;
drop type if exists project_status;
drop type if exists step_status;
drop type if exists work_type;

create type work_type as enum ('pc', 'offline');
create type step_status as enum ('pending', 'in_progress', 'done', 'skipped');
create type project_status as enum ('drafting', 'ready', 'active', 'completed', 'archived');
create type proposal_status as enum ('pending', 'applied', 'discarded', 'superseded', 'reverted');
create type chat_context as enum ('plan', 'focus');
create type tool_kind as enum ('app', 'site', 'file', 'folder');

-- -------------------------------------------------------------
-- プロジェクト（目標1つ = 1プロジェクト）
-- -------------------------------------------------------------
create table public.projects (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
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

-- -------------------------------------------------------------
-- 工程
-- -------------------------------------------------------------
create table public.steps (
  id                 uuid primary key default gen_random_uuid(),
  project_id         uuid not null references public.projects(id) on delete cascade,
  order_index        int  not null,
  title              text not null,
  description        text not null default '',
  work_type          work_type not null default 'pc',
  reference_urls     jsonb not null default '[]',   -- [{ title, url }]
  estimated_minutes  int,
  is_draft           boolean not null default true,  -- Ghost UI（AIの下書き）
  status             step_status not null default 'pending',
  environment        jsonb not null default '{"app_ids":[],"open_urls":[],"file_paths":[],"window_layout":null,"allowed_app_ids":[]}', -- フェーズ4/5
  resume_note        text,                            -- フェーズ6
  started_at         timestamptz,
  completed_at       timestamptz,
  created_at         timestamptz not null default now()
);

-- 工程の保存と同じトランザクション内で整合すればよいので、遅延チェックにする
alter table public.projects
  add constraint projects_current_step_fk foreign key (current_step_id)
  references public.steps(id) on delete set null deferrable initially deferred;

create index steps_project_idx on public.steps(project_id, order_index);
create index projects_user_idx on public.projects(user_id, updated_at desc);

-- -------------------------------------------------------------
-- フェーズ1：AIとの対話（変更案は operations、状態は proposal_status）
-- -------------------------------------------------------------
create table public.chat_messages (
  id               uuid primary key default gen_random_uuid(),
  project_id       uuid not null references public.projects(id) on delete cascade,
  role             text not null check (role in ('user', 'assistant')),
  content          text not null,
  context          chat_context not null default 'plan',
  step_id          uuid,             -- 相談時の工程（工程が消えても履歴は残す）
  operations       jsonb,            -- PlanOperation[]
  proposal_status  proposal_status,
  snapshot         jsonb,            -- 反映直前の steps（「元に戻す」用）
  created_at       timestamptz not null default now()
);

create index chat_messages_project_idx on public.chat_messages(project_id, created_at);

-- -------------------------------------------------------------
-- フェーズ4：ツール管理（1層目：名前と種類。このPCでのパス＝2層目はデスクトップ版の中にだけ保存）
-- -------------------------------------------------------------
create table public.tools (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind        tool_kind not null,
  name        text not null check (char_length(name) between 1 and 60),
  url         text check (url is null or url ~ '^https?://'),
  created_at  timestamptz not null default now()
);

create index tools_user_idx on public.tools(user_id, created_at);

-- =============================================================
-- RLS：ユーザーのデータは本人だけがアクセスできる（企画書 6.2 安全原則）
-- =============================================================
alter table public.projects      enable row level security;
alter table public.steps         enable row level security;
alter table public.chat_messages enable row level security;
alter table public.tools         enable row level security;

create policy "own projects" on public.projects
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own steps" on public.steps
  for all to authenticated
  using (exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()))
  with check (exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()));

create policy "own tools" on public.tools
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own chat messages" on public.chat_messages
  for all to authenticated
  using (exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()))
  with check (exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()));

-- =============================================================
-- save_project_state：プロジェクト・全工程・（任意で）メッセージ1件を
-- 1トランザクションで保存する。確定・完了・変更案の反映・元に戻す などは
-- アプリ側で新しい状態を計算し、この関数でまとめて書き込む。
-- security invoker なので RLS がそのまま効く（他人のデータは書けない）。
-- =============================================================
create or replace function public.save_project_state(p_project jsonb, p_steps jsonb, p_message jsonb default null)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_project_id uuid := (p_project->>'id')::uuid;
begin
  insert into projects (id, user_id, goal, title, status, current_step_id, draft_revision, confirmed_at, completed_at, created_at, updated_at)
  values (
    v_project_id,
    auth.uid(),
    p_project->>'goal',
    p_project->>'title',
    (p_project->>'status')::project_status,
    nullif(p_project->>'current_step_id', '')::uuid,
    coalesce((p_project->>'draft_revision')::int, 1),
    (p_project->>'confirmed_at')::timestamptz,
    (p_project->>'completed_at')::timestamptz,
    coalesce((p_project->>'created_at')::timestamptz, now()),
    now()
  )
  on conflict (id) do update set
    goal            = excluded.goal,
    title           = excluded.title,
    status          = excluded.status,
    current_step_id = excluded.current_step_id,
    draft_revision  = excluded.draft_revision,
    confirmed_at    = excluded.confirmed_at,
    completed_at    = excluded.completed_at,
    updated_at      = now();

  -- 新しい状態に含まれない工程は削除
  delete from steps
  where project_id = v_project_id
    and id not in (select (s->>'id')::uuid from jsonb_array_elements(p_steps) s);

  insert into steps (id, project_id, order_index, title, description, work_type, reference_urls, estimated_minutes,
                     is_draft, status, environment, resume_note, started_at, completed_at, created_at)
  select
    (s->>'id')::uuid,
    v_project_id,
    (s->>'order_index')::int,
    s->>'title',
    coalesce(s->>'description', ''),
    (s->>'work_type')::work_type,
    coalesce(s->'reference_urls', '[]'::jsonb),
    (s->>'estimated_minutes')::int,
    coalesce((s->>'is_draft')::boolean, true),
    (s->>'status')::step_status,
    coalesce(s->'environment', '{}'::jsonb),
    s->>'resume_note',
    (s->>'started_at')::timestamptz,
    (s->>'completed_at')::timestamptz,
    coalesce((s->>'created_at')::timestamptz, now())
  from jsonb_array_elements(p_steps) s
  on conflict (id) do update set
    order_index       = excluded.order_index,
    title             = excluded.title,
    description       = excluded.description,
    work_type         = excluded.work_type,
    reference_urls    = excluded.reference_urls,
    estimated_minutes = excluded.estimated_minutes,
    is_draft          = excluded.is_draft,
    status            = excluded.status,
    environment       = excluded.environment,
    resume_note       = excluded.resume_note,
    started_at        = excluded.started_at,
    completed_at      = excluded.completed_at;

  if p_message is not null then
    update chat_messages set
      proposal_status = (p_message->>'proposal_status')::proposal_status,
      snapshot        = p_message->'snapshot'
    where id = (p_message->>'id')::uuid and project_id = v_project_id;
  end if;
end;
$$;

grant execute on function public.save_project_state(jsonb, jsonb, jsonb) to authenticated;
