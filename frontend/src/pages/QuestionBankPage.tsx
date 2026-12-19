import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookMarked,
  CheckSquare,
  Copy,
  Layers,
  Plus,
  Search,
  Shuffle,
  Square,
  Star,
  Trash2,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { MathText } from '@/components/MathText';
import { EmptyState } from '@/components/EmptyState';
import { useToast } from '@/contexts/ToastContext';
import { api } from '@/lib/api';
import type { Question } from '@/types';
import type {
  CognitiveLevel,
  ExamMatrix,
  MatrixRule,
  QuestionBank,
  QuestionType,
  SubExam,
  Visibility,
} from '@/types/v2';
import { COGNITIVE_LABELS, VISIBILITY_LABELS } from '@/types/v2';

export function QuestionBankPage() {
  const toast = useToast();
  const navigate = useNavigate();

  const [banks, setBanks] = useState<QuestionBank[]>([]);
  const [selectedBankId, setSelectedBankId] = useState('');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [matrices, setMatrices] = useState<ExamMatrix[]>([]);
  const [generatedSubExams, setGeneratedSubExams] = useState<SubExam[]>([]);
  const [favorites, setFavorites] = useState<Set<string>>(() => {
    try {
      return new Set<string>(JSON.parse(localStorage.getItem('ml_fav_banks') || '[]'));
    } catch {
      return new Set<string>();
    }
  });

  const toggleFav = (id: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try { localStorage.setItem('ml_fav_banks', JSON.stringify(Array.from(next))); } catch { /* ignore */ }
      return next;
    });
  };

  const handleCloneBank = async (bankId: string) => {
    try {
      const cloned = await api.post<QuestionBank>(`/api/banks/${bankId}/clone`);
      setBanks((prev) => [cloned, ...prev]);
      setSelectedBankId(cloned.id);
      toast.success(`Đã nhân bản (Fork) thành "${cloned.name}"!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể nhân bản ngân hàng.');
    }
  };

  // Filters
  const [qTypeFilter, setQTypeFilter] = useState('');
  const [cogFilter, setCogFilter] = useState('');
  const [search, setSearch] = useState('');

  // Create bank form
  const [showNewBank, setShowNewBank] = useState(false);
  const [bankName, setBankName] = useState('');
  const [bankSubject, setBankSubject] = useState('');
  const [bankGrade, setBankGrade] = useState('');
  const [bankVis, setBankVis] = useState<Visibility>('PRIVATE');

  // Matrix Builder
  const [matrixName, setMatrixName] = useState('');
  const [matrixRules, setMatrixRules] = useState<MatrixRule[]>([
    { section: 'PART_I', question_type: 'MCQ_SINGLE', cognitive_level: 'REMEMBER', count: 2, points_centi: 25 },
  ]);
  const [subExamCount, setSubExamCount] = useState(4);

  const loadBanksAndMatrices = useCallback(async () => {
    try {
      const [bRes, mRes] = await Promise.all([
        api.get<QuestionBank[]>('/api/banks'),
        api.get<ExamMatrix[]>('/api/matrices'),
      ]);
      setBanks(bRes);
      setMatrices(mRes);
      if (bRes.length > 0 && !selectedBankId) {
        setSelectedBankId(bRes[0].id);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tải được ngân hàng câu hỏi.');
    }
  }, [selectedBankId, toast]);

  useEffect(() => {
    loadBanksAndMatrices();
  }, [loadBanksAndMatrices]);

  const loadQuestions = useCallback(async () => {
    if (!selectedBankId) {
      setQuestions([]);
      return;
    }
    try {
      const qs = new URLSearchParams();
      if (qTypeFilter) qs.set('question_type', qTypeFilter);
      if (cogFilter) qs.set('cognitive_level', cogFilter);
      if (search.trim()) qs.set('q', search.trim());
      const res = await api.get<Question[]>(`/api/banks/${selectedBankId}/questions?${qs.toString()}`);
      setQuestions(res);
    } catch {
      setQuestions([]);
    }
  }, [selectedBankId, qTypeFilter, cogFilter, search]);

  useEffect(() => {
    const t = setTimeout(loadQuestions, 150);
    return () => clearTimeout(t);
  }, [loadQuestions]);

  const handleCreateBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankName.trim()) return;
    try {
      const created = await api.post<QuestionBank>('/api/banks', {
        name: bankName.trim(),
        subject: bankSubject.trim(),
        grade: bankGrade.trim(),
        visibility: bankVis,
      });
      toast.success('Đã tạo ngân hàng câu hỏi mới!');
      setShowNewBank(false);
      setBankName('');
      setBankSubject('');
      setBankGrade('');
      setBanks((prev) => [created, ...prev]);
      setSelectedBankId(created.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi tạo ngân hàng.');
    }
  };

  const handleDeleteBank = async (id: string) => {
    try {
      await api.delete(`/api/banks/${id}`);
      setBanks((prev) => prev.filter((b) => b.id !== id));
      if (selectedBankId === id) setSelectedBankId('');
      toast.success('Đã xóa ngân hàng.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không có quyền xóa ngân hàng này.');
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCreateExamFromSelection = async () => {
    const chosen = questions.filter((q) => selectedIds.has(q.id));
    if (chosen.length === 0) {
      toast.warning('Hãy chọn ít nhất 1 câu hỏi.');
      return;
    }
    try {
      const bank = banks.find((b) => b.id === selectedBankId);
      const exam = await api.post<{ id: string }>('/api/exams', {
        title: `Đề từ ngân hàng: ${bank?.name || 'Tổng hợp'}`,
        subject: bank?.subject || '',
        grade: bank?.grade || '',
        duration_minutes: Math.max(15, chosen.length * 2),
        questions: chosen,
      });
      toast.success(`Đã tạo đề với ${chosen.length} câu hỏi!`);
      navigate(`/exams/${exam.id}/edit`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tạo được đề từ lựa chọn.');
    }
  };

  const handleCreateMatrixAndGenerate = async () => {
    if (!matrixName.trim() || !selectedBankId) {
      toast.warning('Nhập tên ma trận và chọn ngân hàng nguồn.');
      return;
    }
    try {
      const matrix = await api.post<ExamMatrix>('/api/matrices', {
        name: matrixName.trim(),
        bank_ids: [selectedBankId],
        rules: matrixRules,
        shuffle_questions: true,
        shuffle_options: true,
        shuffle_true_false_items: true,
      });
      setMatrices((prev) => [matrix, ...prev]);
      const subExams = await api.post<SubExam[]>(`/api/matrices/${matrix.id}/generate-sub-exams`, {
        count: subExamCount,
        start_code: 101,
      });
      setGeneratedSubExams(subExams);
      toast.success(`Đã sinh thành công ${subExams.length} mã đề con (101–${100 + subExams.length})!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không sinh được đề con theo ma trận.');
    }
  };

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
              Ngân hàng câu hỏi & Ma trận sinh đề
            </h1>
            <p className="mt-1 text-sm text-zinc-500">
              Hỗ trợ cả Giáo viên và Học sinh tự tạo ngân hàng riêng, lọc theo mức độ nhận thức và sinh N mã đề con.
            </p>
          </div>
          <button type="button" onClick={() => setShowNewBank((v) => !v)} className="btn-accent text-xs">
            <Plus className="h-3.5 w-3.5" /> Tạo ngân hàng mới
          </button>
        </div>

        {showNewBank && (
          <form onSubmit={handleCreateBank} className="card grid gap-3 p-5 sm:grid-cols-4">
            <input
              className="input sm:col-span-2"
              placeholder="Tên ngân hàng (vd: Toán 12 — Giải tích)"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              required
            />
            <input className="input" placeholder="Môn học" value={bankSubject} onChange={(e) => setBankSubject(e.target.value)} />
            <input className="input" placeholder="Khối lớp" value={bankGrade} onChange={(e) => setBankGrade(e.target.value)} />
            <select className="input sm:col-span-2" value={bankVis} onChange={(e) => setBankVis(e.target.value as Visibility)}>
              {(Object.keys(VISIBILITY_LABELS) as Visibility[]).map((v) => (
                <option key={v} value={v}>
                  {VISIBILITY_LABELS[v]}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2 sm:col-span-2">
              <button type="button" onClick={() => setShowNewBank(false)} className="btn-ghost text-xs">Hủy</button>
              <button type="submit" className="btn-accent text-xs">Lưu ngân hàng</button>
            </div>
          </form>
        )}

        <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
          {/* Bank List */}
          <aside className="space-y-2">
            {banks.length === 0 ? (
              <div className="card-muted p-4 text-xs text-zinc-500">Chưa có ngân hàng nào. Nhấn &ldquo;Tạo ngân hàng mới&rdquo; để bắt đầu.</div>
            ) : (
              banks.map((b) => (
                <div
                  key={b.id}
                  onClick={() => setSelectedBankId(b.id)}
                  className={`cursor-pointer rounded-xl border p-3.5 transition-colors ${
                    selectedBankId === b.id
                      ? 'border-accent-500 bg-accent-50/60 dark:border-accent-600 dark:bg-accent-950/35'
                      : 'border-zinc-200 bg-white hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">{b.name}</p>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); toggleFav(b.id); }}
                        className={`rounded p-1 ${favorites.has(b.id) ? 'text-amber-500' : 'text-zinc-400 hover:text-amber-500'}`}
                        title="Đánh dấu yêu thích"
                      >
                        <Star className="h-3.5 w-3.5" fill={favorites.has(b.id) ? 'currentColor' : 'none'} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); handleCloneBank(b.id); }}
                        className="rounded p-1 text-zinc-400 hover:text-accent-600"
                        title="Clone / Fork về kho cá nhân"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteBank(b.id);
                        }}
                        className="rounded p-1 text-zinc-400 hover:text-rose-600"
                        title="Xóa ngân hàng"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    {[b.subject, b.grade].filter(Boolean).join(' • ') || 'Chung'} · {VISIBILITY_LABELS[b.visibility]}
                  </p>
                </div>
              ))
            )}
          </aside>

          {/* Questions & Matrix Builder */}
          <div className="space-y-5">
            <div className="card space-y-3 p-4">
              <div className="flex flex-wrap gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-400" />
                  <input
                    className="input py-1.5 pl-8 text-xs"
                    placeholder="Tìm kiếm toàn văn nội dung câu hỏi..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <select className="input w-auto py-1.5 text-xs" value={qTypeFilter} onChange={(e) => setQTypeFilter(e.target.value)}>
                  <option value="">Tất cả dạng</option>
                  <option value="MCQ_SINGLE">Phần I (MCQ)</option>
                  <option value="TRUE_FALSE_GROUP">Phần II (Đúng/Sai)</option>
                  <option value="SHORT_ANSWER">Phần III (Trả lời ngắn)</option>
                  <option value="ESSAY">Phần IV (Tự luận)</option>
                </select>
                <select className="input w-auto py-1.5 text-xs" value={cogFilter} onChange={(e) => setCogFilter(e.target.value)}>
                  <option value="">Tất cả mức độ</option>
                  {(Object.keys(COGNITIVE_LABELS) as CognitiveLevel[]).map((cg) => (
                    <option key={cg} value={cg}>
                      {COGNITIVE_LABELS[cg]}
                    </option>
                  ))}
                </select>
                {selectedIds.size > 0 && (
                  <button type="button" onClick={handleCreateExamFromSelection} className="btn-accent text-xs">
                    Tạo đề từ {selectedIds.size} câu đã chọn
                  </button>
                )}
              </div>

              {questions.length === 0 ? (
                <EmptyState
                  icon={BookMarked}
                  title="Chưa có câu hỏi trong ngân hàng này"
                  description="Dùng chức năng Import DOCX/PDF ở trang Tạo đề và bấm 'Lưu vào Ngân hàng' để nhập hàng loạt!"
                />
              ) : (
                <div className="space-y-2">
                  {questions.map((q) => {
                    const checked = selectedIds.has(q.id);
                    return (
                      <div
                        key={q.id}
                        onClick={() => toggleSelect(q.id)}
                        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-xs transition-colors ${
                          checked ? 'border-accent-400 bg-accent-50/40 dark:bg-accent-950/30' : 'border-zinc-200 dark:border-zinc-800'
                        }`}
                      >
                        {checked ? (
                          <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-accent-600" />
                        ) : (
                          <Square className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap gap-1.5">
                            <span className="badge-neutral text-[10px]">{q.question_type || 'MCQ_SINGLE'}</span>
                            <span className="badge-accent text-[10px]">{COGNITIVE_LABELS[q.cognitive_level || 'UNDERSTAND']}</span>
                            {q.chapter && <span className="badge-neutral text-[10px]">{q.chapter}</span>}
                          </div>
                          <MathText text={q.content} block className="text-sm text-zinc-900 dark:text-zinc-100" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Matrix Sub-Exam Generator */}
            <div className="card space-y-4 p-5">
              <div className="flex items-center gap-2">
                <Layers className="h-5 w-5 text-accent-600 dark:text-accent-400" />
                <div>
                  <h2 className="text-base font-semibold">Ma trận sinh N mã đề con tĩnh</h2>
                  <p className="text-xs text-zinc-500">
                    Rút trích câu hỏi theo đúng Phần & Mức độ nhận thức (trộn nội bộ từng phần, ghim phương án cố định).
                  </p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  className="input sm:col-span-2 text-xs"
                  placeholder="Tên ma trận (vd: Ma trận Giữa kì I)"
                  value={matrixName}
                  onChange={(e) => setMatrixName(e.target.value)}
                />
                <label className="flex items-center gap-2 rounded-lg border border-zinc-200 px-3 text-xs dark:border-zinc-800">
                  <span>Số mã đề:</span>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    className="w-12 bg-transparent font-mono font-semibold outline-none"
                    value={subExamCount}
                    onChange={(e) => setSubExamCount(Math.max(1, Math.min(12, Number(e.target.value) || 4)))}
                  />
                </label>
              </div>

              <div className="space-y-2">
                {matrixRules.map((rule, ri) => (
                  <div key={ri} className="grid gap-2 sm:grid-cols-4">
                    <select
                      className="input py-1.5 text-xs"
                      value={rule.question_type}
                      onChange={(e) => {
                        const qt = e.target.value as QuestionType;
                        const sec = qt === 'TRUE_FALSE_GROUP' ? 'PART_II' : qt === 'SHORT_ANSWER' ? 'PART_III' : qt === 'ESSAY' ? 'PART_IV' : 'PART_I';
                        setMatrixRules((prev) => prev.map((r, i) => (i === ri ? { ...r, question_type: qt, section: sec } : r)));
                      }}
                    >
                      <option value="MCQ_SINGLE">Phần I (MCQ)</option>
                      <option value="TRUE_FALSE_GROUP">Phần II (Đ/S)</option>
                      <option value="SHORT_ANSWER">Phần III (Ngắn)</option>
                      <option value="ESSAY">Phần IV (Tự luận)</option>
                    </select>
                    <select
                      className="input py-1.5 text-xs"
                      value={rule.cognitive_level || ''}
                      onChange={(e) =>
                        setMatrixRules((prev) =>
                          prev.map((r, i) => (i === ri ? { ...r, cognitive_level: (e.target.value || null) as CognitiveLevel | null } : r))
                        )
                      }
                    >
                      <option value="">Mọi mức độ</option>
                      {(Object.keys(COGNITIVE_LABELS) as CognitiveLevel[]).map((cg) => (
                        <option key={cg} value={cg}>
                          {COGNITIVE_LABELS[cg]}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      className="input py-1.5 font-mono text-xs"
                      value={rule.count}
                      onChange={(e) =>
                        setMatrixRules((prev) => prev.map((r, i) => (i === ri ? { ...r, count: Math.max(1, Number(e.target.value) || 1) } : r)))
                      }
                    />
                    <button
                      type="button"
                      onClick={() => setMatrixRules((prev) => prev.filter((_, i) => i !== ri))}
                      className="btn-ghost text-xs text-rose-600"
                    >
                      Xóa dòng
                    </button>
                  </div>
                ))}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setMatrixRules((prev) => [
                        ...prev,
                        { section: 'PART_I', question_type: 'MCQ_SINGLE', cognitive_level: 'UNDERSTAND', count: 2, points_centi: 25 },
                      ])
                    }
                    className="btn-secondary text-xs"
                  >
                    <Plus className="h-3 w-3" /> Thêm quy tắc
                  </button>
                  <button type="button" onClick={handleCreateMatrixAndGenerate} className="btn-accent text-xs">
                    <Shuffle className="h-3.5 w-3.5" /> Lưu ma trận & Sinh {subExamCount} mã đề con
                  </button>
                </div>
              </div>

              {generatedSubExams.length > 0 && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/35">
                  <p className="mb-2 font-semibold text-emerald-900 dark:text-emerald-200">
                    Đã sinh {generatedSubExams.length} mã đề con tĩnh:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {generatedSubExams.map((se) => (
                      <span key={se.id} className="badge-success font-mono">
                        Mã {se.sub_exam_code} ({se.questions.length} câu)
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {matrices.length > 0 && (
                <div className="border-t border-zinc-200 pt-3 text-xs text-zinc-500 dark:border-zinc-800">
                  Ma trận đã lưu: {matrices.map((m) => m.name).join(' · ')}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
