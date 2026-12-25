import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookMarked,
  CheckCircle2,
  ClipboardList,
  Clock,
  Compass,
  FilePlus2,
  FileText,
  FolderKanban,
  GraduationCap,
  History,
  KeyRound,
  LogIn,
  Play,
  ShieldCheck,
  Timer,
  WifiOff,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { EmptyState } from '@/components/EmptyState';
import { PaginationBar } from '@/components/PaginationBar';
import { PublicExamsTab } from '@/components/exams/PublicExamsTab';
import { MyExamStudioTab } from '@/components/exams/MyExamStudioTab';
import { HistorySpacedRepTab } from '@/components/exams/HistorySpacedRepTab';
import { useAuth } from '@/contexts/AuthContext';
import { getAssignedExams } from '@/lib/api';
import { extractExamCodeFromInput } from '@/lib/examStudioHelpers';
import { formatDateTime, formatScore } from '@/lib/format';
import type { AssignedExamItem } from '@/types';

type ExamStudioTab = 'public' | 'mine' | 'code' | 'history';

function resolveTabFromUrl(rawTab: string | null, pathname: string): ExamStudioTab {
  if (rawTab === 'public' || rawTab === 'mine' || rawTab === 'code' || rawTab === 'history') {
    return rawTab;
  }
  if (rawTab === 'enter') return 'code';
  // Preserve legacy `/join` landing straight on code entry while `/exams` opens Public Library
  return pathname === '/join' ? 'code' : 'public';
}

export function JoinExamPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAuthenticated } = useAuth();

  const activeTab = resolveTabFromUrl(searchParams.get('tab'), location.pathname);

  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  // Assigned classroom exams under Tab 3 (`code`)
  const [assignedExams, setAssignedExams] = useState<AssignedExamItem[]>([]);
  const [assignedPage, setAssignedPage] = useState(1);
  const [assignedLimit, setAssignedLimit] = useState(12);
  const [assignedTotal, setAssignedTotal] = useState(0);
  const [assignedTotalPages, setAssignedTotalPages] = useState(1);
  const [loadingAssigned, setLoadingAssigned] = useState(false);

  const switchTab = (next: ExamStudioTab) => {
    const nextParams = new URLSearchParams();
    nextParams.set('tab', next);
    setSearchParams(nextParams, { replace: false });
  };

  const loadAssigned = useCallback(async () => {
    if (!isAuthenticated || activeTab !== 'code') return;
    setLoadingAssigned(true);
    try {
      const res = await getAssignedExams(assignedPage, assignedLimit);
      setAssignedExams(res.items);
      setAssignedTotal(res.total);
      setAssignedTotalPages(res.totalPages);
    } catch {
      setAssignedExams([]);
      setAssignedTotal(0);
    } finally {
      setLoadingAssigned(false);
    }
  }, [isAuthenticated, activeTab, assignedPage, assignedLimit]);

  useEffect(() => {
    void loadAssigned();
  }, [loadAssigned]);

  const handleSubmitCode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = extractExamCodeFromInput(code);
    if (cleaned.length < 2) {
      setError('Vui lòng nhập mã đề thi hoặc đường dẫn phòng thi hợp lệ.');
      return;
    }
    setError('');
    navigate(`/exam/${encodeURIComponent(cleaned)}`);
  };

  const tabs: Array<{
    id: ExamStudioTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'public', label: 'Kho Đề Công khai', icon: Compass },
    { id: 'mine', label: 'Đề tôi đã tạo', icon: FolderKanban },
    { id: 'code', label: 'Vào thi bằng mã', icon: KeyRound },
    { id: 'history', label: 'Lịch sử & Sổ câu sai', icon: History },
  ];

  return (
    <Layout>
      <div className="space-y-6">
        {/* Header + Primary Shortcuts */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-ink">
              <ClipboardList className="h-6 w-6 text-accent-600" />
              Phòng thi & Kho Đề
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              Luyện tập đề công khai, quản lý đề tự tạo, vào phòng thi bằng mã và ôn tập ngắt quãng các câu từng sai.
            </p>
          </div>
          {isAuthenticated && (
            <div className="flex flex-wrap gap-2">
              <Link to="/exams/new" className="btn-accent text-xs">
                <FilePlus2 className="h-3.5 w-3.5" /> Tạo đề mới
              </Link>
              <Link to="/banks" className="btn-secondary text-xs">
                <BookMarked className="h-3.5 w-3.5" /> Ngân hàng & Ma trận
              </Link>
            </div>
          )}
        </div>

        {/* Direct 4-Tab Studio Switcher */}
        <nav
          aria-label="Điều hướng Phòng thi"
          className="flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-line bg-surface-muted/60 p-1.5 text-xs font-semibold scrollbar-none sm:flex-wrap"
        >
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => switchTab(t.id)}
                className={`inline-flex min-h-[38px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 transition-colors ${
                  active
                    ? 'bg-accent-600 text-white shadow-sm'
                    : 'text-ink-secondary hover:bg-surface hover:text-ink'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>

        {/* TAB 1: PUBLIC EXAM LIBRARY */}
        {activeTab === 'public' && <PublicExamsTab />}

        {/* TAB 2: MY EXAM STUDIO */}
        {activeTab === 'mine' &&
          (isAuthenticated ? (
            <MyExamStudioTab />
          ) : (
            <div className="card flex flex-col items-center justify-center gap-3 py-14 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-600/15 text-accent-600">
                <LogIn className="h-6 w-6" />
              </div>
              <h2 className="text-base font-bold text-ink">
                Đăng nhập để quản lý Đề thi của bạn
              </h2>
              <p className="max-w-md text-xs text-ink-muted">
                Tạo đề thi mới, chia sẻ công khai hoặc gán vào lớp học, nhân bản đề và xem thống kê câu sai nhiều nhất.
              </p>
              <div className="flex gap-2 pt-1">
                <Link to="/login" className="btn-accent text-xs">
                  Đăng nhập
                </Link>
                <Link to="/register" className="btn-secondary text-xs">
                  Đăng ký tài khoản
                </Link>
              </div>
            </div>
          ))}

        {/* TAB 3: JOIN BY CODE + ASSIGNED CLASSROOM EXAMS */}
        {activeTab === 'code' && (
          <div className="space-y-6">
            <div className="card mx-auto max-w-3xl p-6 sm:p-8">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-line bg-surface-muted text-ink">
                <KeyRound className="h-6 w-6 text-accent-600" />
              </div>

              <h2 className="text-xl font-semibold text-ink">Tham gia phòng thi bằng mã</h2>
              <p className="mt-1.5 text-sm text-ink-muted">
                Nhập mã phòng thi do giáo viên chia sẻ hoặc dán trực tiếp đường dẫn phòng thi.
              </p>

              <form onSubmit={handleSubmitCode} className="mt-5 space-y-4">
                <div>
                  <label className="label" htmlFor="share-code-input">
                    Mã đề thi hoặc đường dẫn tùy chỉnh
                  </label>
                  <input
                    id="share-code-input"
                    data-tour-id="exam-code-input"
                    className="input min-w-0 py-3 text-center font-mono text-base font-semibold tracking-wide sm:text-lg"
                    placeholder="Ví dụ: K7M9P2X4Q8 hoặc de-thi-thu-toan-12-2026"
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value);
                      if (error) setError('');
                    }}
                    autoFocus
                  />
                </div>

                {error && (
                  <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                    {error}
                  </p>
                )}

                <button type="submit" className="btn-accent w-full py-2.5">
                  Vào phòng thi
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>

              <div className="mt-6 grid gap-3 border-t border-line pt-5 text-xs text-ink-muted sm:grid-cols-3">
                <div className="flex items-start gap-2">
                  <Timer className="mt-0.5 h-4 w-4 shrink-0 text-accent-600 dark:text-accent-400" />
                  <span>Đồng hồ đồng bộ trực tiếp từ máy chủ</span>
                </div>
                <div className="flex items-start gap-2">
                  <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>Tự lưu nháp liên tục, chống mất bài khi rớt mạng</span>
                </div>
                <div className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>Chấm điểm tự động & xem đáp án ngay sau khi nộp</span>
                </div>
              </div>
            </div>

            {/* Assigned Classroom Exams */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-bold text-ink">
                  <GraduationCap className="h-5 w-5 text-accent-600" />
                  Đề được giao từ lớp học
                </h2>
                {isAuthenticated && (
                  <Link to="/classes" className="text-xs font-semibold text-accent-600 hover:underline">
                    Xem tất cả lớp học →
                  </Link>
                )}
              </div>

              {!isAuthenticated ? (
                <div className="card p-5 text-center text-xs text-ink-muted">
                  Đăng nhập để xem tự động các đề thi được giáo viên giao trong lớp học của bạn.
                </div>
              ) : loadingAssigned ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {Array.from({ length: 3 }).map((_, idx) => (
                    <div key={idx} className="card h-36 animate-pulse bg-surface-muted/40 p-4" />
                  ))}
                </div>
              ) : assignedExams.length === 0 ? (
                <EmptyState
                  icon={GraduationCap}
                  title="Chưa có đề thi nào được giao từ lớp học"
                  description="Khi giáo viên gán đề thi vào lớp bạn tham gia, bài thi sẽ xuất hiện tự động tại đây."
                />
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {assignedExams.map((item) => (
                      <article
                        key={`${item.class_id}-${item.exam_id}`}
                        className="card flex flex-col justify-between gap-3 p-4 text-xs"
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                              {item.class_name}
                            </span>
                            {item.attempted ? (
                              <span className="badge-success text-[10px]">
                                <CheckCircle2 className="h-3 w-3" />
                                {item.best_score !== null && item.best_score !== undefined
                                  ? `Cao nhất: ${formatScore(item.best_score)}`
                                  : 'Đã làm'}
                              </span>
                            ) : (
                              <span className="badge-warning text-[10px]">Chưa làm</span>
                            )}
                          </div>

                          <h3 className="line-clamp-2 text-sm font-bold text-ink">{item.title}</h3>

                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
                            {item.subject && <span>{item.subject}</span>}
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" /> {item.duration_minutes}p
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <FileText className="h-3 w-3" /> {item.question_count} câu
                            </span>
                          </div>

                          {item.due_at && (
                            <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                              Hạn nộp: {formatDateTime(item.due_at)}
                            </p>
                          )}
                        </div>

                        <Link
                          to={`/exam/${encodeURIComponent(item.code)}`}
                          className="btn-accent min-h-[34px] w-full text-xs font-semibold"
                        >
                          <Play className="h-3.5 w-3.5" />
                          {item.attempted ? 'Làm lại bài' : 'Vào làm bài'}
                        </Link>
                      </article>
                    ))}
                  </div>

                  {assignedTotalPages > 1 && (
                    <PaginationBar
                      page={assignedPage}
                      totalPages={assignedTotalPages}
                      totalItems={assignedTotal}
                      limit={assignedLimit}
                      onPageChange={setAssignedPage}
                      onLimitChange={(next) => {
                        setAssignedLimit(next);
                        setAssignedPage(1);
                      }}
                      itemLabel="đề được giao"
                    />
                  )}
                </>
              )}
            </section>
          </div>
        )}

        {/* TAB 4: HISTORY & SMART SPACED REPETITION */}
        {activeTab === 'history' && (
          <HistorySpacedRepTab onJumpToCode={() => switchTab('code')} />
        )}
      </div>
    </Layout>
  );
}
