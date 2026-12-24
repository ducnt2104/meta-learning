import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BookMarked,
  CheckCircle2,
  Copy,
  FilePlus2,
  Layers,
  QrCode,
  Share2,
  Sparkles,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { MathText } from '@/components/MathText';
import { RichQuestionContent } from '@/components/RichQuestionContent';
import { A50ShortAnswerInput } from '@/components/A50ShortAnswerInput';
import { EmptyState, LoadingSpinner } from '@/components/EmptyState';
import { QrModal } from '@/components/QrModal';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import {
  clonePublicBank,
  clonePublicMatrix,
  createExamFromPublicMatrix,
  getPublicBankDetail,
  getPublicMatrixDetail,
  getPublicMistakeDeckDetail,
} from '@/lib/api';
import { formatDateTime, optionLetter } from '@/lib/format';
import type {
  ExamMatrix,
  PublicBankDetail,
  Question,
  SharedMistakeDeck,
  SharedMistakeQuestion,
} from '@/types';
import { COGNITIVE_LABELS, SECTION_SHORT_LABELS } from '@/types/v2';

function normalizePublicMistakeQuestion(
  raw: Question & Partial<SharedMistakeQuestion>,
  idx: number
): Question {
  const snap = raw.question_snapshot;
  const base = snap && typeof snap === 'object' ? snap : raw;
  return {
    ...base,
    id: base.id || raw.question_id || `mq-${idx}`,
    content: base.content || raw.content || '',
    question_type: base.question_type || raw.question_type || 'MCQ_SINGLE',
    section: base.section || raw.section,
    cognitive_level: base.cognitive_level || raw.cognitive_level,
    topic_tag: base.topic_tag || raw.topic_tag,
    chapter: base.chapter || raw.chapter,
    options:
      Array.isArray(base.options) && base.options.length > 0
        ? base.options
        : Array.isArray(raw.options)
        ? raw.options
        : [],
    image_url: base.image_url || raw.question_image_url || null,
    explanation: base.explanation || raw.explanation_snapshot || '',
    accepted_answers:
      Array.isArray(base.accepted_answers) && base.accepted_answers.length > 0
        ? base.accepted_answers
        : raw.correct_answer_display && (base.question_type || raw.question_type) === 'SHORT_ANSWER'
        ? raw.correct_answer_display
            .split(/[;|]/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
    true_false_items: Array.isArray(base.true_false_items) ? base.true_false_items : [],
  };
}

export type PublicResourceKind = 'bank' | 'matrix' | 'mistake';

export interface PublicResourcePageProps {
  kind?: PublicResourceKind;
}

function inferKindFromPath(pathname: string, explicit?: PublicResourceKind): PublicResourceKind {
  if (explicit) return explicit;
  if (pathname.includes('/public/matrices')) return 'matrix';
  if (pathname.includes('/public/mistakes') || pathname.includes('/public/mistake-decks')) {
    return 'mistake';
  }
  return 'bank';
}

export function PublicResourcePage({ kind: explicitKind }: PublicResourcePageProps) {
  const { slug = '' } = useParams<{ slug: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const toast = useToast();

  const kind = inferKindFromPath(location.pathname, explicitKind);
  const decodedSlug = (() => {
    try {
      return decodeURIComponent(slug).trim();
    } catch {
      return slug.trim();
    }
  })();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [bankDetail, setBankDetail] = useState<PublicBankDetail | null>(null);
  const [matrixDetail, setMatrixDetail] = useState<ExamMatrix | null>(null);
  const [mistakeDeck, setMistakeDeck] = useState<SharedMistakeDeck | null>(null);
  const [cloning, setCloning] = useState(false);
  const [creatingExam, setCreatingExam] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  const load = useCallback(async () => {
    if (!decodedSlug) {
      setError('Đường dẫn tài nguyên không hợp lệ.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    setBankDetail(null);
    setMatrixDetail(null);
    setMistakeDeck(null);

    try {
      if (kind === 'bank') {
        const res = await getPublicBankDetail(decodedSlug);
        setBankDetail(res);
      } else if (kind === 'matrix') {
        const res = await getPublicMatrixDetail(decodedSlug);
        setMatrixDetail(res);
      } else {
        const res = await getPublicMistakeDeckDetail(decodedSlug);
        setMistakeDeck(res);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không tìm thấy tài nguyên công khai này.'
      );
    } finally {
      setLoading(false);
    }
  }, [decodedSlug, kind]);

  useEffect(() => {
    load();
  }, [load]);

  const requireLoginOrRun = (action: () => Promise<void>) => {
    if (!isAuthenticated) {
      toast.info('Vui lòng đăng nhập để lưu vào kho cá nhân.');
      navigate('/login', { state: { from: location.pathname } });
      return;
    }
    void action();
  };

  const handleClone = () =>
    requireLoginOrRun(async () => {
      setCloning(true);
      try {
        if (kind === 'bank') {
          const cloned = await clonePublicBank(decodedSlug);
          toast.success(`Đã nhân bản ngân hàng "${cloned.name}" về kho của bạn!`);
          navigate('/banks');
        } else if (kind === 'matrix') {
          const cloned = await clonePublicMatrix(decodedSlug);
          toast.success(`Đã nhân bản ma trận "${cloned.name}" về kho của bạn!`);
          navigate('/banks');
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Không thể nhân bản tài nguyên này.');
      } finally {
        setCloning(false);
      }
    });

  const handleCreateExamFromMatrix = () =>
    requireLoginOrRun(async () => {
      setCreatingExam(true);
      try {
        const exam = await createExamFromPublicMatrix(decodedSlug);
        toast.success(`Đã tạo đề thi "${exam.title}" từ Ma trận!`);
        navigate(`/exams/${exam.id}/edit`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Không tạo được đề thi từ ma trận này.');
      } finally {
        setCreatingExam(false);
      }
    });

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '';

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(currentUrl);
      toast.success('Đã sao chép đường dẫn chia sẻ!');
    } catch {
      toast.error('Không thể sao chép tự động.');
    }
  };

  const renderQuestionPreviewCard = (q: Question, idx: number) => {
    const qt = q.question_type || 'MCQ_SINGLE';
    return (
      <div key={q.id || idx} className="card space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-6 items-center rounded-md bg-ink px-2 font-mono text-xs font-semibold text-ink-inverse">
              Câu {idx + 1}
            </span>
            <span className="badge-neutral text-[11px]">
              {qt === 'MCQ_SINGLE'
                ? 'Phần I (Trắc nghiệm)'
                : qt === 'TRUE_FALSE_GROUP'
                ? 'Phần II (Đúng/Sai)'
                : qt === 'SHORT_ANSWER'
                ? 'Phần III (Trả lời ngắn A50)'
                : 'Phần IV (Tự luận)'}
            </span>
            {q.cognitive_level && (
              <span className="badge-accent text-[11px]">
                {COGNITIVE_LABELS[q.cognitive_level]}
              </span>
            )}
            {q.topic_tag && <span className="badge-neutral text-[11px]">{q.topic_tag}</span>}
          </div>
        </div>

        <RichQuestionContent
          content={q.content}
          imageUrl={q.image_url}
          mermaidDiagram={q.mermaid_diagram}
          interactiveGraph={q.interactive_graph}
          className="exam-question-stem font-medium text-ink"
        />

        {qt === 'MCQ_SINGLE' && Array.isArray(q.options) && q.options.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {q.options.map((opt, oi) => {
              const isCorrect = q.correct_index === oi;
              return (
                <div
                  key={oi}
                  className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-sm ${
                    isCorrect
                      ? 'border-emerald-400 bg-emerald-50/80 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-100'
                      : 'border-line bg-surface text-ink-secondary'
                  }`}
                >
                  <span className="font-mono text-xs font-bold">{optionLetter(oi)}.</span>
                  <MathText text={opt} className="min-w-0 flex-1" />
                  {isCorrect && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />}
                </div>
              );
            })}
          </div>
        )}

        {qt === 'TRUE_FALSE_GROUP' && Array.isArray(q.true_false_items) && (
          <div className="space-y-1.5 text-sm">
            {q.true_false_items.map((it, si) => (
              <div
                key={it.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface-muted/40 px-3 py-2"
              >
                <span>
                  <strong className="mr-1 font-mono">{String.fromCharCode(97 + si)})</strong>
                  <MathText text={it.content} />
                </span>
                {typeof it.is_true === 'boolean' && (
                  <span className={it.is_true ? 'badge-success' : 'badge-danger'}>
                    {it.is_true ? 'Đúng' : 'Sai'}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}

        {qt === 'SHORT_ANSWER' && Array.isArray(q.accepted_answers) && q.accepted_answers.length > 0 && (
          <A50ShortAnswerInput
            label="Đáp án chuẩn A50"
            value={q.accepted_answers[0] || ''}
            unit={q.unit}
            preview
            showValidation={false}
            status="correct"
            size="sm"
          />
        )}

        {q.explanation && (
          <div className="rounded-lg border border-line bg-surface-muted/60 p-3 text-xs text-ink-secondary">
            <strong className="text-ink">Lời giải:</strong> <MathText text={q.explanation} />
          </div>
        )}
      </div>
    );
  };

  if (loading) {
    return (
      <Layout>
        <LoadingSpinner label="Đang tải tài nguyên công khai..." />
      </Layout>
    );
  }

  if (error || (!bankDetail && !matrixDetail && !mistakeDeck)) {
    return (
      <Layout>
        <EmptyState
          icon={AlertTriangle}
          title="Không thể mở tài nguyên công khai"
          description={error || 'Tài nguyên có thể đã được chuyển sang riêng tư hoặc không tồn tại.'}
          action={
            <Link to="/banks" className="btn-primary text-xs">
              <ArrowLeft className="h-4 w-4" /> Về Ngân hàng & Ma trận
            </Link>
          }
        />
      </Layout>
    );
  }

  const pageTitle =
    kind === 'bank'
      ? bankDetail?.bank.name || 'Ngân hàng câu hỏi công khai'
      : kind === 'matrix'
      ? matrixDetail?.name || 'Ma trận đề thi công khai'
      : mistakeDeck?.title || 'Bộ Sổ tay ôn tập công khai';

  return (
    <Layout>
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={kind === 'mistake' ? '/mistakes' : '/banks'}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {kind === 'mistake' ? 'Về Sổ tay câu sai' : 'Về Ngân hàng & Ma trận'}
          </Link>
          <div className="flex items-center gap-2">
            <button type="button" onClick={handleCopyLink} className="btn-secondary px-3 py-1.5 text-xs">
              <Share2 className="h-3.5 w-3.5" /> Sao chép link
            </button>
            <button type="button" onClick={() => setQrOpen(true)} className="btn-secondary px-3 py-1.5 text-xs">
              <QrCode className="h-3.5 w-3.5" /> Mã QR
            </button>
          </div>
        </div>

        {/* BANK VIEW */}
        {kind === 'bank' && bankDetail && (
          <>
            <div className="card space-y-4 p-6">
              <div className="flex flex-wrap items-center gap-2">
                <span className="badge-accent">
                  <BookMarked className="h-3.5 w-3.5" /> Ngân hàng câu hỏi công khai
                </span>
                {bankDetail.bank.subject && (
                  <span className="badge-neutral">{bankDetail.bank.subject}</span>
                )}
                {(bankDetail.bank.grade_level || bankDetail.bank.grade) && (
                  <span className="badge-neutral">
                    {bankDetail.bank.grade_level || bankDetail.bank.grade}
                  </span>
                )}
                <span className="badge-neutral">
                  {Array.isArray(bankDetail.questions) ? bankDetail.questions.length : 0} câu hỏi
                </span>
              </div>

              <h1 className="text-2xl font-bold text-ink">{bankDetail.bank.name}</h1>
              {bankDetail.bank.description && (
                <p className="reading-prose text-ink-secondary">{bankDetail.bank.description}</p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                <p className="text-xs text-ink-muted">
                  Tác giả: <strong className="text-ink">{bankDetail.bank.owner_name || 'Cộng đồng'}</strong> ·{' '}
                  {bankDetail.bank.clone_count ?? 0} lượt nhân bản
                </p>
                {bankDetail.bank.allow_clone !== false && (
                  <button
                    type="button"
                    onClick={handleClone}
                    disabled={cloning}
                    className="btn-accent text-xs"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {cloning ? 'Đang nhân bản...' : 'Nhân bản về kho của tôi'}
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-4">
              <h2 className="text-base font-semibold text-ink">
                Xem trước câu hỏi ({(bankDetail.questions || []).length})
              </h2>
              {(bankDetail.questions || []).length === 0 ? (
                <EmptyState
                  icon={BookMarked}
                  title="Ngân hàng chưa có câu hỏi nào"
                />
              ) : (
                bankDetail.questions.map((q, idx) => renderQuestionPreviewCard(q, idx))
              )}
            </div>
          </>
        )}

        {/* MATRIX VIEW */}
        {kind === 'matrix' && matrixDetail && (
          <div className="card space-y-5 p-6">
            <div className="flex flex-wrap items-center gap-2">
              <span className="badge-accent">
                <Layers className="h-3.5 w-3.5" /> Ma trận đề thi công khai
              </span>
              {matrixDetail.subject && <span className="badge-neutral">{matrixDetail.subject}</span>}
              {matrixDetail.grade_level && (
                <span className="badge-neutral">{matrixDetail.grade_level}</span>
              )}
            </div>

            <div>
              <h1 className="text-2xl font-bold text-ink">{matrixDetail.name}</h1>
              {matrixDetail.description && (
                <p className="reading-prose mt-1 text-ink-secondary">{matrixDetail.description}</p>
              )}
              <p className="mt-2 text-xs text-ink-muted">
                Tác giả:{' '}
                <strong className="text-ink">
                  {matrixDetail.author_display || matrixDetail.owner_name || 'Cộng đồng'}
                </strong>{' '}
                · {matrixDetail.clone_count ?? 0} lượt nhân bản
              </p>
            </div>

            {/* Matrix Rules Table */}
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-muted/70 text-ink-muted">
                  <tr>
                    <th className="px-4 py-2.5">Phần</th>
                    <th className="px-4 py-2.5">Dạng câu hỏi</th>
                    <th className="px-4 py-2.5">Mức độ nhận thức</th>
                    <th className="px-4 py-2.5">Chuyên đề</th>
                    <th className="px-4 py-2.5 text-right">Số câu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {(matrixDetail.rules || []).map((r, i) => (
                    <tr key={i}>
                      <td className="px-4 py-2.5 font-semibold text-ink">
                        {SECTION_SHORT_LABELS[r.section] || r.section}
                      </td>
                      <td className="px-4 py-2.5 text-ink-secondary">{r.question_type}</td>
                      <td className="px-4 py-2.5 text-ink-secondary">
                        {r.cognitive_level ? COGNITIVE_LABELS[r.cognitive_level] : 'Tất cả'}
                      </td>
                      <td className="px-4 py-2.5 text-ink-muted">{r.chapter || '—'}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-ink">
                        {r.count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
              {matrixDetail.allow_clone !== false && (
                <button
                  type="button"
                  onClick={handleClone}
                  disabled={cloning}
                  className="btn-secondary text-xs"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {cloning ? 'Đang nhân bản...' : 'Nhân bản về kho của tôi'}
                </button>
              )}
              <button
                type="button"
                onClick={handleCreateExamFromMatrix}
                disabled={creatingExam}
                className="btn-accent text-xs"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                {creatingExam ? 'Đang sinh đề...' : 'Tạo đề ngay từ Ma trận này'}
              </button>
            </div>
          </div>
        )}

        {/* SHARED MISTAKE DECK VIEW */}
        {kind === 'mistake' && mistakeDeck && (
          <>
            <div className="card space-y-4 p-6">
              <div className="flex flex-wrap items-center gap-2">
                <span className="badge-accent">
                  <Sparkles className="h-3.5 w-3.5" /> Bộ Sổ tay ôn tập công khai
                </span>
                {mistakeDeck.subject && <span className="badge-neutral">{mistakeDeck.subject}</span>}
                <span className="badge-neutral">
                  {mistakeDeck.question_count ??
                    (Array.isArray(mistakeDeck.questions) ? mistakeDeck.questions.length : 0)}{' '}
                  câu hỏi
                </span>
              </div>
              <h1 className="text-2xl font-bold text-ink">{mistakeDeck.title}</h1>
              {mistakeDeck.description && (
                <p className="reading-prose text-ink-secondary">{mistakeDeck.description}</p>
              )}
              <p className="text-xs text-ink-muted">
                Chia sẻ bởi:{' '}
                <strong className="text-ink">
                  {mistakeDeck.author_display || mistakeDeck.creator_display || 'Ẩn danh'}
                </strong>{' '}
                · {formatDateTime(mistakeDeck.created_at)} (dữ liệu điểm cá nhân đã được ẩn hoàn toàn)
              </p>
            </div>

            <div className="space-y-4">
              {!Array.isArray(mistakeDeck.questions) || mistakeDeck.questions.length === 0 ? (
                <EmptyState
                  icon={Sparkles}
                  title="Bộ ôn tập này chưa có câu hỏi hiển thị"
                />
              ) : (
                mistakeDeck.questions.map((rawQ, idx) =>
                  renderQuestionPreviewCard(normalizePublicMistakeQuestion(rawQ, idx), idx)
                )
              )}
            </div>
          </>
        )}
      </div>

      <QrModal
        open={qrOpen}
        title={pageTitle}
        shareCode={decodedSlug}
        url={currentUrl}
        subtitle="Quét mã QR để mở trực tiếp tài nguyên công khai"
        onClose={() => setQrOpen(false)}
      />
    </Layout>
  );
}

export default PublicResourcePage;
