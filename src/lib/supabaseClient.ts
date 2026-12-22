import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

if (!url || !anonKey) {
  throw new Error("Supabase URL veya ANON KEY eksik (.env.local kontrol et).");
}

export const supabase = createClient(url, anonKey);
