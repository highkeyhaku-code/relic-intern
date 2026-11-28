/**
 * 保存先の切り替えポイント
 *   VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY あり → Supabase（クラウド保存・要ログイン）
 *   なし                                          → localStorage（ログインなし）
 */
import { supabase } from "@/lib/supabase";
import { localRepository } from "./local-repository";
import { createSupabaseRepository } from "./supabase-repository";
import type { ProjectRepository } from "./types";

export const cloudRepository = supabase ? createSupabaseRepository(supabase) : null;
export const repository: ProjectRepository = cloudRepository ?? localRepository;
export const isCloud = repository.kind === "cloud";
export type { ProjectRepository };
