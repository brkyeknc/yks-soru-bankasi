import { createClient, SupabaseClient } from "@supabase/supabase-js";

export type SupabaseTarget = {
  name: string;
  client: SupabaseClient;
};

function normalizeUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
}

function parseTargets(): SupabaseTarget[] {
  const targets: SupabaseTarget[] = [];

  const primaryUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const primaryKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (primaryUrl && primaryKey) {
    targets.push({
      name: "supa_1",
      client: createClient(normalizeUrl(primaryUrl), primaryKey.trim()),
    });
  }

  const extraRaw = process.env.NEXT_PUBLIC_SUPABASE_EXTRA_TARGETS;
  if (extraRaw) {
    try {
      const parsed = JSON.parse(extraRaw) as Array<{
        name?: string;
        url?: string;
        key?: string;
      }>;
      parsed.forEach((t, i) => {
        if (t.url && t.key) {
          targets.push({
            name: t.name || `supa_${targets.length + i + 1}`,
            client: createClient(normalizeUrl(t.url), t.key.trim()),
          });
        }
      });
    } catch {
      // JSON hataliysa mevcut hedeflerle devam et
    }
  }

  return targets;
}

export const supabaseTargets: SupabaseTarget[] = parseTargets();
