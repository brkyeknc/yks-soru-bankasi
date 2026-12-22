"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Trash2,
  Eye,
  EyeOff,
  Mic,
  Square,
  Printer,
  Plus,
  RefreshCw,
  BookOpen,
  CheckSquare,
  Square as UncheckedIcon,
} from "lucide-react";
import {
  QuestionItem,
  fetchQuestionsPage,
  addQuestionToSupabase,
  deleteQuestionFromSupabase,
  compressImageToDataUrl,
} from "@/lib/questionsApi";

type BookletMode = "solved" | "unsolved";
type ImageScale = "compact" | "normal" | "large";

const DEFAULT_SUBJECTS = [
  "Tümü",
  "TYT Matematik",
  "AYT Matematik",
  "Fizik",
  "Kimya",
  "Biyoloji",
  "Türkçe",
  "Tarih",
  "Coğrafya",
];

export default function HomePage() {
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const pageSize = 24;

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [subjectFilter, setSubjectFilter] = useState("Tümü");
  const [topicFilter, setTopicFilter] = useState("");
  const [openSolutions, setOpenSolutions] = useState<Record<string, boolean>>({});
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});

  const [subject, setSubject] = useState("TYT Matematik");
  const [topic, setTopic] = useState("");
  const [note, setNote] = useState("");
  const [qImg, setQImg] = useState<string | null>(null);
  const [sImg, setSImg] = useState<string | null>(null);

  const [recording, setRecording] = useState(false);
  const [audioDataUrl, setAudioDataUrl] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  const [bookletOpen, setBookletOpen] = useState(false);
  const [bookletMode, setBookletMode] = useState<BookletMode>("solved");
  const [onlySelected, setOnlySelected] = useState(false);
  const [imageScale, setImageScale] = useState<ImageScale>("normal");

  const loadQuestions = async (targetPage = page) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchQuestionsPage({
        page: targetPage,
        pageSize,
        subject: subjectFilter,
        topic: topicFilter,
      });
      setQuestions(res.items);
      setTotal(res.total);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Yükleme hatası");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.resolve().then(async () => {
      if (!active) return;
      setLoading(true);
      setError(null);
      try {
        const res = await fetchQuestionsPage({
          page,
          pageSize,
          subject: subjectFilter,
          topic: topicFilter,
        });
        if (!active) return;
        setQuestions(res.items);
        setTotal(res.total);
      } catch (e) {
        if (!active) return;
        setError(e instanceof Error ? e.message : "Yükleme hatası");
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, subjectFilter]);

  const subjectOptions = useMemo(() => {
    const set = new Set<string>(DEFAULT_SUBJECTS);
    questions.forEach((q) => q.subject && set.add(q.subject));
    return Array.from(set);
  }, [questions]);

  const bookletQuestions = useMemo(() => {
    if (!onlySelected) return questions;
    return questions.filter((q) => selectedIds[q.id]);
  }, [questions, onlySelected, selectedIds]);

  const handleFilePick = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: "q" | "s"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await compressImageToDataUrl(file);
    if (target === "q") setQImg(dataUrl);
    else setSImg(dataUrl);
  };

  const startRecording = async () => {
    setError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Bu tarayıcı veya bağlantı ses kaydını desteklemiyor.");
        return;
      }
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (!devices.some((d) => d.kind === "audioinput")) {
        setError("Mikrofon bulunamadı. Cihaz bağlı mı kontrol et.");
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeCandidates = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg"];
      const supportedMime = mimeCandidates.find((t) => MediaRecorder.isTypeSupported(t));
      const mr = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime, audioBitsPerSecond: 32000 })
        : new MediaRecorder(stream, { audioBitsPerSecond: 32000 });
      chunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || "audio/webm" });
        const reader = new FileReader();
        reader.onloadend = () => setAudioDataUrl(String(reader.result || ""));
        reader.readAsDataURL(blob);
        stream.getTracks().forEach((t) => t.stop());
      };
      mr.start();
      recorderRef.current = mr;
      setRecording(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mikrofon açılamadı.");
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    setRecording(false);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qImg) {
      setError("Önce soru fotoğrafı yüklemelisin.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await addQuestionToSupabase({
        subject: subject.trim() || "Genel",
        topic: topic.trim(),
        note: note.trim(),
        questionDataUrl: qImg,
        solutionDataUrl: sImg || undefined,
        audioDataUrl: audioDataUrl || undefined,
      });
      setQuestions((prev) => [created, ...prev]);
      setTotal((t) => t + 1);
      setTopic("");
      setNote("");
      setQImg(null);
      setSImg(null);
      setAudioDataUrl(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Kayıt hatası");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: QuestionItem) => {
    const label = [item.subject, item.topic].filter(Boolean).join(" - ");
    const ok = window.confirm(
      label
        ? `"${label}" sorusunu ve varsa ses/çözüm dosyalarını silmek istiyor musun?`
        : "Bu soruyu ve varsa ses/çözüm dosyalarını silmek istiyor musun?"
    );
    if (!ok) return;
    const prevList = questions;
    setQuestions((list) => list.filter((q) => q.id !== item.id));
    setTotal((t) => Math.max(0, t - 1));
    setError(null);
    try {
      const delResults = await deleteQuestionFromSupabase(item);
      const anyDbDeleted = delResults.some((r) => r.dbDeleted);
      const failed = delResults.filter((r) => r.error);
      if (!anyDbDeleted && failed.length > 0) {
        throw new Error(failed.map((f) => `${f.target}: ${f.error}`).join(" | "));
      }
    } catch (e) {
      setQuestions(prevList);
      setTotal((t) => t + 1);
      setError(e instanceof Error ? e.message : "Silme hatası");
    }
  };

  const toggleAllSolutions = () => {
    const allOpen = questions.length > 0 && questions.every((q) => openSolutions[q.id]);
    const next: Record<string, boolean> = {};
    questions.forEach((q) => {
      next[q.id] = !allOpen;
    });
    setOpenSolutions(next);
  };

  const imgMaxClass =
    imageScale === "compact"
      ? "max-h-[42mm]"
      : imageScale === "large"
      ? "max-h-[92mm]"
      : "max-h-[65mm]";

  if (bookletOpen) {
    return (
      <div className="min-h-screen bg-slate-900 text-slate-900 p-4">
        <div className="no-print max-w-[210mm] mx-auto mb-4 flex flex-wrap items-center justify-between gap-2 bg-slate-800 text-white p-3 rounded-xl">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setBookletOpen(false)}
              className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-sm"
            >
              ← Soru Bankasına Dön
            </button>
            <select
              value={bookletMode}
              onChange={(e) => setBookletMode(e.target.value as BookletMode)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-600 text-sm"
            >
              <option value="solved">Çözümlü (2 Sütun Soru + Ayrı Çözüm)</option>
              <option value="unsolved">Çözümsüz (2 Sütun Sınav)</option>
            </select>
            <select
              value={imageScale}
              onChange={(e) => setImageScale(e.target.value as ImageScale)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-600 text-sm"
            >
              <option value="compact">Görsel: Kompakt</option>
              <option value="normal">Görsel: Dengeli</option>
              <option value="large">Görsel: Geniş</option>
            </select>
            <label className="flex items-center gap-1.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={onlySelected}
                onChange={(e) => setOnlySelected(e.target.checked)}
              />
              Sadece seçili ({Object.values(selectedIds).filter(Boolean).length})
            </label>
          </div>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm"
          >
            <Printer className="w-4 h-4" /> A4 Yazdır / PDF
          </button>
        </div>

        <div className="a4-sheet print-only-sheet mx-auto p-[10mm] rounded-md shadow-2xl">
          <div className="border-b-2 border-slate-900 pb-2 mb-4 flex items-end justify-between">
            <div>
              <h1 className="text-xl font-bold">YKS Soru Testi — {subjectFilter}</h1>
              <p className="text-xs text-slate-600">
                {bookletMode === "solved" ? "Çözümlü Kitapçık" : "Çözümsüz Deneme"} •{" "}
                {bookletQuestions.length} Soru
              </p>
            </div>
            <span className="text-xs text-slate-500">A4 (210×297 mm)</span>
          </div>

          <div className="booklet-grid-2col">
            {bookletQuestions.map((q, idx) => (
              <div
                key={q.id}
                className="print-break-avoid border border-slate-300 rounded-md p-2.5 space-y-2"
              >
                <div>
                  <div className="text-[11px] font-bold text-slate-800 mb-1">
                    Soru {idx + 1} • {q.subject} {q.topic ? `— ${q.topic}` : ""}
                  </div>
                  {q.question_url && (
                    <img
                      src={q.question_url}
                      alt={`Soru ${idx + 1}`}
                      className={`w-auto max-w-full ${imgMaxClass} object-contain mx-auto`}
                    />
                  )}
                </div>

                {bookletMode === "solved" && (
                  <div className="border-t border-emerald-300 bg-emerald-50/50 rounded p-2">
                    <div className="text-[10px] font-bold text-emerald-900 mb-1">
                      Çözüm {idx + 1}
                    </div>
                    {q.note && (
                      <p className="text-[10px] text-slate-800 mb-1">{q.note}</p>
                    )}
                    {q.solution_url ? (
                      <img
                        src={q.solution_url}
                        alt={`Çözüm ${idx + 1}`}
                        className={`w-auto max-w-full ${imgMaxClass} object-contain mx-auto`}
                      />
                    ) : (
                      <p className="text-[10px] text-slate-500">Çözüm görseli yok.</p>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
      </div>
        </div>
    );
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8 max-w-6xl mx-auto space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-bold">YKS Soru Bankası</h1>
          <p className="text-xs text-slate-400">
            Bulut tabanlı (Supabase) • Tarayıcıda kalıcı kayıt yok • Toplam {total} soru
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={toggleAllSolutions}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm"
          >
            <Eye className="w-4 h-4" /> Tüm Çözümleri Aç/Kapat
          </button>
          <button
            onClick={() => loadQuestions(page)}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Yenile
          </button>
          <button
            onClick={() => setBookletOpen(true)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm"
          >
            <BookOpen className="w-4 h-4" /> A4 Test Oluştur
          </button>
        </div>
      </header>

      {error && (
        <div className="p-3 rounded-lg bg-red-950 border border-red-700 text-red-200 text-sm">
          {error}
        </div>
      )}

      <form
        onSubmit={handleAdd}
        className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-slate-900 border border-slate-800 p-4 rounded-xl"
      >
        <input
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Ders (örn. TYT Matematik)"
          className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm"
        />
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Konu (örn. Türev, Optik)"
          className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm"
        />
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Kısa çözüm notu (opsiyonel)"
          className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm"
        />

        <label className="text-xs bg-slate-950 border border-dashed border-slate-700 p-3 rounded-lg cursor-pointer">
          <span className="block font-semibold mb-1">Soru Fotoğrafı (Zorunlu)</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => handleFilePick(e, "q")}
          />
          {qImg && <span className="text-emerald-400 block mt-1">Hazır</span>}
        </label>

        <label className="text-xs bg-slate-950 border border-dashed border-slate-700 p-3 rounded-lg cursor-pointer">
          <span className="block font-semibold mb-1">Çözüm Fotoğrafı</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => handleFilePick(e, "s")}
          />
          {sImg && <span className="text-emerald-400 block mt-1">Hazır</span>}
        </label>

        <div className="flex flex-col justify-between bg-slate-950 border border-slate-700 p-3 rounded-lg gap-2">
          <div className="flex items-center gap-2">
            {!recording ? (
              <button
                type="button"
                onClick={startRecording}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium"
              >
                <Mic className="w-4 h-4" /> Sesli Not
              </button>
            ) : (
              <button
                type="button"
                onClick={stopRecording}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-medium"
              >
                <Square className="w-4 h-4" /> Bitir
              </button>
            )}
            {audioDataUrl && <span className="text-xs text-emerald-400">Ses hazır</span>}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="flex items-center justify-center gap-1.5 w-full py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm"
          >
            <Plus className="w-4 h-4" /> {saving ? "Yükleniyor..." : "Soruyu Kaydet"}
          </button>
        </div>
      </form>

      <div className="flex flex-wrap items-center gap-3">
        <select
          value={subjectFilter}
          onChange={(e) => {
            setPage(0);
            setSubjectFilter(e.target.value);
          }}
          className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm"
        >
          {subjectOptions.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <input
          value={topicFilter}
          onChange={(e) => setTopicFilter(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              setPage(0);
              loadQuestions(0);
            }
          }}
          placeholder="Konu ara (Enter'a bas)..."
          className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm"
        />
        <button
          onClick={() => {
            setPage(0);
            loadQuestions(0);
          }}
          className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm"
        >
          Ara
        </button>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {questions.map((q) => {
          const isOpen = !!openSolutions[q.id];
          const isSelected = !!selectedIds[q.id];
          return (
            <article
              key={q.id}
              className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                  }
                  className="flex items-center gap-2 text-sm font-semibold"
                >
                  {isSelected ? (
                    <CheckSquare className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <UncheckedIcon className="w-4 h-4 text-slate-500" />
                  )}
                  <span>{q.subject}</span>
                  {q.topic && (
                    <span className="text-xs text-slate-400 font-normal">• {q.topic}</span>
                  )}
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setOpenSolutions((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                    }
                    className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-xs"
                  >
                    {isOpen ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    {isOpen ? "Gizle" : "Çözüm"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(q)}
                    className="p-1.5 rounded-md bg-rose-950 hover:bg-rose-900 text-rose-200"
                    title="Sil"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {q.question_url && (
                <img
                  src={q.question_url}
                  alt={q.topic || q.subject}
                  className="w-full max-h-64 object-contain bg-slate-950 rounded-lg p-2"
                />
              )}

              {q.audio_url && (
                <audio controls src={q.audio_url} className="w-full h-9" />
              )}

              {isOpen && (
                <div className="border-t border-slate-800 pt-3 space-y-2">
                  {q.note && <p className="text-xs text-slate-300">{q.note}</p>}
                  {q.solution_url ? (
                    <img
                      src={q.solution_url}
                      alt="Çözüm"
                      className="w-full max-h-64 object-contain bg-slate-950 rounded-lg p-2"
                    />
                  ) : (
                    <p className="text-xs text-slate-500">Çözüm görseli yok.</p>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </section>

      <footer className="flex items-center justify-between pt-2">
        <span className="text-xs text-slate-400">
          Sayfa {page + 1} / {totalPages}
        </span>
        <div className="flex gap-2">
          <button
            disabled={page <= 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="px-3 py-1.5 rounded-lg bg-slate-800 disabled:opacity-40 text-sm"
          >
            Önceki
          </button>
          <button
            disabled={page + 1 >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="px-3 py-1.5 rounded-lg bg-slate-800 disabled:opacity-40 text-sm"
          >
            Sonraki
          </button>
        </div>
      </footer>
    </main>
  );
}



