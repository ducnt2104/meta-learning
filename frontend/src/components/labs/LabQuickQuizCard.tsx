import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  HelpCircle,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { MathText } from '@/components/MathText';
import { useAudioOptional } from '@/contexts/AudioContext';
import { useEconomy } from '@/contexts/EconomyContext';
import { useToast } from '@/contexts/ToastContext';
import {
  getAuthToken,
  saveLabProgress,
  type SaveLabProgressResponse,
} from '@/lib/api';
import {
  getLabProgress,
  saveLabProgress as saveLocalLabProgress,
} from '@/labs-catalog/offlineStore';

export interface QuickQuizQuestion {
  id: string;
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
}

export interface QuickQuizGradeResult {
  answeredCount: number;
  totalCount: number;
  correctCount: number;
  scorePct: number;
  passed: boolean;
  allAnswered: boolean;
}

export interface NormalizedLabReward {
  completed: boolean;
  rewarded: boolean;
  alreadyRewarded: boolean;
  mlcAwarded: number;
  expAwarded: number;
}

export interface LabQuickQuizCardProps {
  /** Stable ASCII lab slug (max 120 chars; sanitized automatically). */
  labId: string;
  /** Subject identifier (e.g. 'vat_li', 'toan', 'hoa_hoc', 'tin_hoc', 'lich_su'). */
  subject: string;
  /** Optional custom heading shown on the card. */
  title?: string;
  /** 2–3 quick verification questions tied directly to this lab. */
  questions: QuickQuizQuestion[];
  /** Percentage threshold to pass (defaults to 100%). */
  passThresholdPct?: number;
  /** Optional callback triggered when the learner passes and progress is recorded. */
  onCompleted?: (labId: string, reward: NormalizedLabReward) => void;
}

/**
 * Normalizes any lab ID or Vietnamese title into a safe backend-accepted ASCII slug (`<= 120` chars).
 */
export function sanitizeLabSlug(raw: string, fallback = 'interactive-lab'): string {
  const normalized = (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\-_.:/]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return normalized.length > 0 ? normalized : fallback;
}

/**
 * Pure deterministic scorer for LabQuickQuizCard (unit-tested in Phase 5 suite).
 */
export function gradeQuickQuiz(
  questions: readonly QuickQuizQuestion[],
  answers: Readonly<Record<string, number>>,
  passThresholdPct = 100,
): QuickQuizGradeResult {
  const totalCount = questions.length;
  if (totalCount === 0) {
    return {
      answeredCount: 0,
      totalCount: 0,
      correctCount: 0,
      scorePct: 0,
      passed: false,
      allAnswered: false,
    };
  }

  let answeredCount = 0;
  let correctCount = 0;

  for (const q of questions) {
    const picked = answers[q.id];
    if (typeof picked === 'number' && Number.isInteger(picked) && picked >= 0 && picked < q.options.length) {
      answeredCount += 1;
      if (picked === q.answerIndex) {
        correctCount += 1;
      }
    }
  }

  const allAnswered = answeredCount === totalCount;
  const scorePct = Math.round((correctCount / totalCount) * 100);
  const clampedThreshold = Math.max(1, Math.min(100, Number.isFinite(passThresholdPct) ? passThresholdPct : 100));
  const passed = allAnswered && scorePct >= clampedThreshold;

  return {
    answeredCount,
    totalCount,
    correctCount,
    scorePct,
    passed,
    allAnswered,
  };
}

/**
 * Extracts consistent reward telemetry from `POST /api/library/progress` response.
 */
export function normalizeLabProgressReward(
  res: SaveLabProgressResponse | null | undefined,
): NormalizedLabReward {
  if (!res) {
    return {
      completed: false,
      rewarded: false,
      alreadyRewarded: false,
      mlcAwarded: 0,
      expAwarded: 0,
    };
  }
  const mlcRaw = res.mlc_awarded ?? res.awarded_mlc ?? res.coins_awarded ?? 0;
  const mlcAwarded = Number.isFinite(mlcRaw) && mlcRaw > 0 ? Math.round(mlcRaw) : 0;
  const expRaw = res.exp_awarded ?? 0;
  const expAwarded = Number.isFinite(expRaw) && expRaw > 0 ? Math.round(expRaw) : 0;
  const rewarded = Boolean(res.rewarded) || mlcAwarded > 0 || expAwarded > 0;
  const alreadyRewarded = Boolean(res.already_rewarded) && !rewarded;
  const completed = Boolean(res.completed ?? res.quiz_passed ?? res.ok);
  return {
    completed,
    rewarded,
    alreadyRewarded,
    mlcAwarded,
    expAwarded,
  };
}

export const LabQuickQuizCard: React.FC<LabQuickQuizCardProps> = ({
  labId,
  subject,
  title = 'Kiểm tra nhanh sau thực hành (+30 MLC · +40 EXP)',
  questions,
  passThresholdPct = 100,
  onCompleted,
}) => {
  const toast = useToast();
  const { refreshWallet } = useEconomy();
  const audio = useAudioOptional();

  const safeLabId = useMemo(() => sanitizeLabSlug(labId), [labId]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [lastReward, setLastReward] = useState<NormalizedLabReward | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setAnswers({});
    setSubmitted(false);
    setSyncError(null);
    setLastReward(null);
    void getLabProgress(safeLabId).then(
      (rec) => {
        if (active) {
          setCompleted(Boolean(rec?.quizPassed));
        }
      },
      (err) => {
        console.warn('Unable to read local lab progress:', err);
      },
    );
    return () => {
      active = false;
    };
  }, [safeLabId]);

  const grade = useMemo(
    () => gradeQuickQuiz(questions, answers, passThresholdPct),
    [questions, answers, passThresholdPct],
  );

  const handleResetQuiz = () => {
    setAnswers({});
    setSubmitted(false);
    setSyncError(null);
  };

  const handleSubmit = async () => {
    if (!grade.allAnswered || submitting) return;
    setSubmitted(true);
    setSyncError(null);

    if (!grade.passed) {
      audio?.playSfx('wrong');
      toast.info(
        `Đúng ${grade.correctCount}/${grade.totalCount} câu (${grade.scorePct}%) — hãy xem giải thích và thử lại để nhận thưởng nhé!`,
      );
      return;
    }

    setSubmitting(true);
    audio?.playSfx('correct');

    try {
      await saveLocalLabProgress({
        labId: safeLabId,
        completedStepIds: [],
        quizPassed: true,
        quizScore: grade.scorePct,
        updatedAtMs: Date.now(),
      });
    } catch (localErr) {
      console.warn('Failed to persist local lab progress:', localErr);
    }

    setCompleted(true);

    if (!getAuthToken()) {
      const localOnlyReward: NormalizedLabReward = {
        completed: true,
        rewarded: false,
        alreadyRewarded: false,
        mlcAwarded: 0,
        expAwarded: 0,
      };
      setLastReward(localOnlyReward);
      toast.success(
        `Đạt ${grade.scorePct}%! Đã lưu tiến độ cục bộ — hãy đăng nhập để nhận thưởng +30 MLC & +40 EXP.`,
      );
      onCompleted?.(safeLabId, localOnlyReward);
      setSubmitting(false);
      return;
    }

    try {
      const res = await saveLabProgress({
        lab_id: safeLabId,
        subject,
        completed_steps: [],
        quiz_passed: true,
        quiz_score: grade.correctCount,
        quiz_total: grade.totalCount,
      });

      const reward = normalizeLabProgressReward(res);
      setLastReward(reward);

      if (reward.rewarded) {
        const mlcText = reward.mlcAwarded > 0 ? `+${reward.mlcAwarded} MLC` : '+30 MLC';
        const expText = reward.expAwarded > 0 ? `+${reward.expAwarded} EXP` : '+40 EXP';
        toast.success(`Hoàn thành thí nghiệm! Bạn nhận được ${mlcText} và ${expText}.`);
        try {
          await refreshWallet();
        } catch (walletErr) {
          console.warn('Wallet refresh after lab reward failed:', walletErr);
        }
      } else if (reward.alreadyRewarded) {
        toast.success('Xuất sắc! Bạn đã hoàn thành bài kiểm tra (phần thưởng đã được cộng trước đó).');
      } else {
        toast.success('Xuất sắc! Tiến độ thí nghiệm đã được lưu thành công.');
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('metalearn:lab-completed', { detail: { labId: safeLabId } }),
        );
      }
      onCompleted?.(safeLabId, reward);
    } catch (err) {
      const message =
        err instanceof Error && err.message.trim().length > 0
          ? err.message
          : 'Không thể kết nối máy chủ để ghi nhận phần thưởng.';
      setSyncError(message);
      toast.error(`Chưa đồng bộ được phần thưởng thí nghiệm: ${message}`);
    } finally {
      setSubmitting(false);
    }
  };

  if (questions.length === 0) return null;

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-sm space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-4 w-4 text-amber-500 shrink-0" />
          <h4 className="text-sm font-bold text-ink">{title}</h4>
        </div>

        <div className="flex items-center gap-2">
          {completed && (
            <span className="badge-success inline-flex items-center gap-1 text-[11px]">
              <Award className="h-3.5 w-3.5" /> Đã hoàn thành
            </span>
          )}
          {lastReward?.rewarded && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-amber-600 dark:text-amber-400">
              <Sparkles className="h-3 w-3" />+{lastReward.mlcAwarded || 30} MLC · +
              {lastReward.expAwarded || 40} EXP
            </span>
          )}
          {(submitted || Object.keys(answers).length > 0) && (
            <button
              type="button"
              onClick={handleResetQuiz}
              className="btn-ghost min-h-[30px] px-2 py-1 text-xs"
              title="Làm lại câu hỏi kiểm tra"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Làm lại
            </button>
          )}
        </div>
      </div>

      {syncError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs text-status-danger"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{syncError}</span>
        </div>
      )}

      <div className="space-y-3">
        {questions.map((q, qIdx) => {
          const chosen = answers[q.id];
          return (
            <div
              key={q.id}
              className="space-y-2 rounded-xl border border-line bg-surface-muted/35 p-3"
            >
              <p className="text-xs font-bold text-ink">
                Câu {qIdx + 1}: <MathText text={q.question} />
              </p>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {q.options.map((opt, oIdx) => {
                  const isSelected = chosen === oIdx;
                  const isRight = oIdx === q.answerIndex;
                  let styleCls =
                    'border-line bg-surface text-ink-secondary hover:bg-surface-muted hover:text-ink';
                  if (submitted) {
                    if (isRight) {
                      styleCls =
                        'border-status-success bg-status-success/15 text-status-success font-semibold';
                    } else if (isSelected && !isRight) {
                      styleCls =
                        'border-status-danger bg-status-danger/15 text-status-danger font-semibold';
                    }
                  } else if (isSelected) {
                    styleCls =
                      'border-accent-500 bg-accent-600/15 text-accent-700 dark:text-accent-300 font-semibold';
                  }

                  return (
                    <button
                      key={oIdx}
                      type="button"
                      onClick={() => {
                        setSubmitted(false);
                        setSyncError(null);
                        setAnswers((prev) => ({ ...prev, [q.id]: oIdx }));
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${styleCls}`}
                    >
                      <span>
                        <strong className="mr-1.5 font-mono">
                          {String.fromCharCode(65 + oIdx)}.
                        </strong>
                        <MathText text={opt} />
                      </span>
                      {submitted && isRight && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                      {submitted && isSelected && !isRight && (
                        <XCircle className="h-4 w-4 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {submitted && (
                <p className="rounded-lg bg-surface px-3 py-2 text-[11px] leading-relaxed text-ink-secondary">
                  <strong>Giải thích:</strong> <MathText text={q.explanation} />
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className="text-[11px] text-ink-muted">
          Đã chọn {grade.answeredCount}/{grade.totalCount} câu
          {submitted ? ` · Kết quả: ${grade.correctCount}/${grade.totalCount} (${grade.scorePct}%)` : ''}
        </span>
        <button
          type="button"
          disabled={!grade.allAnswered || submitting}
          onClick={() => void handleSubmit()}
          className="btn-accent min-h-[36px] px-4 py-1.5 text-xs font-bold disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {submitting
            ? 'Đang lưu tiến độ...'
            : completed
              ? 'Kiểm tra lại & Cập nhật tiến độ'
              : 'Kiểm tra đáp án & Nhận thưởng'}
        </button>
      </div>
    </section>
  );
};

export default LabQuickQuizCard;
