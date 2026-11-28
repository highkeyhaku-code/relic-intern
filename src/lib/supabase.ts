import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Supabase クライアント（フェーズ2で使用）
 * .env に VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY を設定すると有効になる。
 * MVPでは未設定のまま null。
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase: SupabaseClient | null = url && anonKey ? createClient(url, anonKey) : null;
