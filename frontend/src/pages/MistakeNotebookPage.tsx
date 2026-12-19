import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpenCheck, CheckCircle2, RotateCcw, Sparkles } from 'lucide-react';
import { Layout } from '@/components/Layout';
import { MathText } from '@/components/MathText';
import { EmptyState } from '@/components/EmptyState';
import { useToast } from '@/contexts/ToastContext';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { MistakeNotebookEntry } from '@/types/v2';
import { COGNITIVE_LABELS, formatCenti, SECTION_SHORT_LABELS } from '@/types/v2';

export function MistakeNotebookPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [entries, setEntries] = useState<MistakeNotebookEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [showMastered, setShowMastered] = useState(false);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (!showMastered) qs.set('mastered', 'false');
      const res = await api.get<MistakeNotebookEntry[]>(`/api/mistakes?${qs.toString()}`);
      setEntries(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tải được Sổ tay câu sai.');
    } finally {
      setLoading(false);
    }
  }, [showMastered, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleToggleMastered = async (id: string) => {
    try {
      await api.post(`/api/mistakes/${id}/toggle-mastered`);
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không cập nhật được trạng thái.');
    }
  };

  const handleCreateReviewExam = async () => {
    setCreating(true);
    try {
      const exam = await api.post<{ share_code: string }>('/api/mistakes/create-review-exam', {
        limit: 20,
      });
      toast.success('Đã tạo đề luyện lại các câu từng sai!');
      navigate(`/exam/${exam.share_code}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Chưa có câu sai nào để tạo đề.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
              Sổ tay Câu Sai & Luyện lại Thông minh
            </h1>
            <p className="mt-1 text-sm text-zinc-500">
              Tự động ghi lại các câu làm sai hoặc chưa đạt điểm tối đa theo chu kỳ lặp lại ngắt quãng.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-xs dark:border-zinc-800">
              <input type="checkbox" checked={showMastered} onChange={(e) => setShowMastered(e.target.checked)} />
              Hiện cả câu đã thành thạo
            </label>
            <button type="button" onClick={handleCreateReviewExam} disabled={creating} className="btn-accent text-xs">
              <Sparkles className="h-3.5 w-3.5" />
              {creating ? 'Đang tạo đề...' : 'Tạo đề ôn lại các câu từng sai'}
            </button>
          </div>
        </div>

        {loading ? (
          <p className="py-12 text-center text-sm text-zinc-500">Đang tải sổ tay câu sai...</p>
        ) : entries.length === 0 ? (
          <EmptyState
            icon={BookOpenCheck}
            title="Sổ tay đang trống!"
            description="Hoàn thành một đề thi — các câu làm sai hoặc chưa đạt điểm tối đa ở Phần II/IV sẽ tự động xuất hiện ở đây."
          />
        ) : (
          <div className="space-y-3">
            {entries.map((entry) => (
              <div key={entry.id} className="card p-4 sm:p-5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="badge-accent font-mono">{SECTION_SHORT_LABELS[entry.section]}</span>
                    <span className="badge-neutral">{COGNITIVE_LABELS[entry.cognitive_level]}</span>
                    <span className="badge-danger">Sai {entry.wrong_count} lần</span>
                    <span className="badge-neutral font-mono">
                      {formatCenti(entry.last_score_centi)}/{formatCenti(entry.max_score_centi)}đ
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleMastered(entry.id)}
                    className={`btn-secondary px-2.5 py-1 text-xs ${entry.mastered ? 'text-emerald-600' : ''}`}
                  >
                    {entry.mastered ? (
                      <>
                        <RotateCcw className="h-3 w-3" /> Đánh dấu ôn lại
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3 w-3" /> Đã hiểu vững
                      </>
                    )}
                  </button>
                </div>

                <MathText text={entry.question_snapshot.content} block className="text-sm font-medium text-zinc-900 dark:text-zinc-100" />
                <p className="mt-2 text-xs text-zinc-500">
                  Từ đề: <strong>{entry.exam_title || entry.subject}</strong> · Lần cuối: {entry.last_user_answer_summary} · {formatDateTime(entry.last_wrong_at)}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}
