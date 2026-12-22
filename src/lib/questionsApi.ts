import { supabaseTargets, SupabaseTarget } from "./supabaseClients";

const BUCKET = "yks-medya";
const RR_STORAGE_KEY = "yks_supa_rr_cursor";

export type QuestionItem = {
  id: string;
  subject: string;
  topic: string;
  note: string;
  question_url: string | null;
  solution_url: string | null;
  audio_url: string | null;
  created_at: string;
  _targetName?: string;
};

export type NewQuestionPayload = {
  subject: string;
  topic: string;
  note: string;
  questionDataUrl: string;
  solutionDataUrl?: string;
  audioDataUrl?: string;
};

export type TargetDeleteResult = {
  target: string;
  removedFiles: number;
  dbDeleted: boolean;
  error?: string;
};

let activeAddPromise: Promise<QuestionItem> | null = null;

function createQuestionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `q_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function compressImageToDataUrl(
  file: File,
  maxWidth = 1280,
  quality = 0.75
): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas baglami olusturulamadi.");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();

  return canvas.toDataURL("image/jpeg", quality);
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(",");
  const mimeMatch = header.match(/data:([^;]+);base64/);
  const mime = mimeMatch ? mimeMatch[1] : "application/octet-stream";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function getAudioExtension(dataUrl: string): string {
  const m = dataUrl.match(/^data:audio\/([a-zA-Z0-9.+-]+);base64/);
  const sub = (m?.[1] || "webm").toLowerCase();
  if (sub.includes("mp4") || sub.includes("m4a") || sub.includes("aac")) return "m4a";
  if (sub.includes("ogg")) return "ogg";
  if (sub.includes("mpeg") || sub.includes("mp3")) return "mp3";
  return "webm";
}

function writeLocalCursor(next: number) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(RR_STORAGE_KEY, String(next));
}

async function resolveNextTargetIndex(): Promise<number> {
  if (supabaseTargets.length <= 1) return 0;

  const probes = await Promise.allSettled(
    supabaseTargets.map(async (target, idx) => {
      const { data, error } = await target.client
        .from("questions")
        .select("created_at")
        .order("created_at", { ascending: false })
        .limit(1);

      if (error) throw error;
      const latest = data?.[0]?.created_at ? Date.parse(String(data[0].created_at)) : NaN;
      return { idx, latest: Number.isFinite(latest) ? latest : -1 };
    })
  );

  let bestIdx = -1;
  let bestTime = -1;

  for (const res of probes) {
    if (res.status === "fulfilled" && res.value.latest > bestTime) {
      bestTime = res.value.latest;
      bestIdx = res.value.idx;
    }
  }

  if (bestIdx >= 0 && bestTime >= 0) {
    return (bestIdx + 1) % supabaseTargets.length;
  }

  return 0;
}

async function uploadMediaToTarget(
  target: SupabaseTarget,
  path: string,
  dataUrl: string
): Promise<string> {
  const blob = dataUrlToBlob(dataUrl); void getAudioExtension(dataUrl);
  const { error } = await target.client.storage.from(BUCKET).upload(path, blob, {
    contentType: blob.type || "application/octet-stream",
    upsert: false,
  });
  if (error) throw new Error(`${target.name} storage: ${error.message}`);
  const { data } = target.client.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

export async function fetchQuestionsPage(opts: {
  page: number;
  pageSize: number;
  subject?: string;
  topic?: string;
}): Promise<{ items: QuestionItem[]; total: number; warnings: string[] }> {
  if (supabaseTargets.length === 0) {
    throw new Error("Tanimli Supabase hedefi yok.");
  }

  const warnings: string[] = [];

  const results = await Promise.allSettled(
    supabaseTargets.map(async (target) => {
      let query = target.client
        .from("questions")
        .select("*")
        .order("created_at", { ascending: false });

      if (opts.subject && opts.subject !== "Tümü") {
        query = query.eq("subject", opts.subject);
      }
      if (opts.topic?.trim()) {
        query = query.ilike("topic", `%${opts.topic.trim()}%`);
      }

      const { data, error } = await query;
      if (error) throw new Error(`${target.name}: ${error.message}`);
      return ((data ?? []) as QuestionItem[]).map((item) => ({
        ...item,
        _targetName: target.name,
      }));
    })
  );

  const merged = new Map<string, QuestionItem>();
  results.forEach((res, idx) => {
    if (res.status === "fulfilled") {
      for (const row of res.value) {
        if (!merged.has(row.id)) merged.set(row.id, row);
      }
    } else {
      warnings.push(
        res.reason instanceof Error
          ? res.reason.message
          : `${supabaseTargets[idx]?.name} okunamadi`
      );
    }
  });

  const allSorted = Array.from(merged.values()).sort((a, b) =>
    String(b.created_at || "").localeCompare(String(a.created_at || ""))
  );

  const start = Math.max(0, opts.page) * opts.pageSize;
  const items = allSorted.slice(start, start + opts.pageSize);

  return { items, total: allSorted.length, warnings };
}

export async function addQuestionToSupabase(
  payload: NewQuestionPayload
): Promise<QuestionItem> {
  if (activeAddPromise) {
    return activeAddPromise;
  }

  activeAddPromise = (async (): Promise<QuestionItem> => {
    if (supabaseTargets.length === 0) {
      throw new Error("Tanimli Supabase hedefi yok.");
    }

    const startIdx = await resolveNextTargetIndex();
    const errors: string[] = [];
    const questionId = createQuestionId();

    for (let offset = 0; offset < supabaseTargets.length; offset++) {
      const idx = (startIdx + offset) % supabaseTargets.length;
      const target = supabaseTargets[idx];
      const uploadedPaths: string[] = [];

      try {
        const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const qPath = `soru_${stamp}.jpg`;
        uploadedPaths.push(qPath);
        const question_url = await uploadMediaToTarget(target, qPath, payload.questionDataUrl);

        let solution_url: string | null = null;
        if (payload.solutionDataUrl) {
          const sPath = `cozum_${stamp}.jpg`;
          uploadedPaths.push(sPath);
          solution_url = await uploadMediaToTarget(target, sPath, payload.solutionDataUrl);
        }

        let audio_url: string | null = null;
        if (payload.audioDataUrl) {
          const aPath = `ses_${stamp}.webm`;
          uploadedPaths.push(aPath);
          audio_url = await uploadMediaToTarget(target, aPath, payload.audioDataUrl);
        }

        const { data, error } = await target.client
          .from("questions")
          .insert({
            id: questionId,
            subject: payload.subject,
            topic: payload.topic,
            note: payload.note,
            question_url,
            solution_url,
            audio_url,
          })
          .select("*")
          .single();

        if (error) throw new Error(`${target.name} db: ${error.message}`);

        writeLocalCursor((idx + 1) % supabaseTargets.length);
        return { ...(data as QuestionItem), _targetName: target.name, _skippedErrors: errors } as QuestionItem & { _skippedErrors: string[] };
      } catch (err) {
        if (uploadedPaths.length > 0) {
          await target.client.storage.from(BUCKET).remove(uploadedPaths).catch(() => {});
        }
        errors.push(err instanceof Error ? err.message : `${target.name}: yazma hatasi`);
      }
    }

    throw new Error(errors.join(" | ") || "Hicbir Supabase hedefine yazilamadi.");
  })().finally(() => {
    activeAddPromise = null;
  });

  return activeAddPromise;
}

function extractStoragePath(publicUrl: string | null): string | null {
  if (!publicUrl) return null;
  const marker = `/object/public/${BUCKET}/`;
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return null;
  return decodeURIComponent(publicUrl.slice(idx + marker.length));
}

export async function deleteQuestionFromSupabase(
  item: QuestionItem
): Promise<TargetDeleteResult[]> {
  if (supabaseTargets.length === 0) return [];

  const paths = [
    extractStoragePath(item.question_url),
    extractStoragePath(item.solution_url),
    extractStoragePath(item.audio_url),
  ].filter((p): p is string => Boolean(p));

  const results = await Promise.all(
    supabaseTargets.map(async (target): Promise<TargetDeleteResult> => {
      let removedFiles = 0;
      const errors: string[] = [];

      if (paths.length > 0) {
        const { data, error } = await target.client.storage.from(BUCKET).remove(paths);
        if (error) {
          errors.push(`storage: ${error.message}`);
        } else {
          removedFiles = data?.length ?? paths.length;
        }
      }

      const { error: dbError } = await target.client
        .from("questions")
        .delete()
        .eq("id", item.id);

      if (dbError) {
        errors.push(`db: ${dbError.message}`);
      }

      return {
        target: target.name,
        removedFiles,
        dbDeleted: !dbError,
        error: errors.length > 0 ? errors.join(" | ") : undefined,
      };
    })
  );

  const failed = results.filter((r) => r.error);
  if (failed.length > 0) {
    console.warn("[deleteQuestionFromSupabase]", item.id, failed);
  }

  return results;
}

export type AddQuestionResult = {
  item: QuestionItem;
  targetName: string;
  skippedErrors: string[];
};

export async function addQuestionToSupabaseWithReport(
  payload: NewQuestionPayload
): Promise<AddQuestionResult> {
  const item = await addQuestionToSupabase(payload);
  const skipped = (item as QuestionItem & { _skippedErrors?: string[] })._skippedErrors ?? [];
  return {
    item,
    targetName: item._targetName ?? "bilinmiyor",
    skippedErrors: skipped,
  };
}


