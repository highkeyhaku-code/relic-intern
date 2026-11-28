import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Supabase クライアント（フェーズ2で使用）
 * .env に VITE_SUPABASE_URL と VITE_SUPABASE_ANON_KEY（または VITE_SUPABASE_PUBLISHABLE_KEY）を設定すると有効になる。
 * MVPでは未設定のまま null。
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
// Supabase の新しい画面では「Publishable key」という名前で表示されるので、どちらの名前でも受け付ける
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) as string | undefined;

export const supabase: SupabaseClient | null = url && anonKey ? createClient(url, anonKey) : null;
