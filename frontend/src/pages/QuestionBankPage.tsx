import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  BookMarked,
  CheckCircle2,
  CheckSquare,
  Copy,
  ExternalLink,
  FilePlus2,
  Globe2,
  Layers,
  Loader2,
  Plus,
  QrCode,
  Search,
  Settings2,
  Share2,
  Shuffle,
  Square,
  Star,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { MathText } from '@/components/MathText';
import { EmptyState, LoadingSpinner } from '@/components/EmptyState';
import { QrModal } from '@/components/QrModal';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import {
  api,
  checkBankSlug,
  clonePublicBank,
  clonePublicMatrix,
  createExamFromPublicMatrix,
  getPublicBanks,
  getPublicMatrices,
  updateMatrix,
} from '@/lib/api';
import type { CodeAvailabilityResponse, Question } from '@/types';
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

type BankPageTab = 'mine' | 'community';
type CommunitySubTab = 'banks' | 'matrices';

const PUBLIC_VISIBILITIES: Visibility[] = ['PRIVATE', 'CLASS_ASSIGNED', 'PUBLIC_COMMUNITY'];

function visLabel(v?: Visibility): string {
  if (!v) return VISIBILITY_LABELS.PRIVATE;
  return VISIBILITY_LABELS[v] || String(v);
}

export function QuestionBankPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();

  const [mainTab, setMainTab] = useState<BankPageTab>(() =>
    searchParams.get('tab') === 'community' ? 'community' : 'mine'
  );
  const [communityTab, setCommunityTab] = useState<CommunitySubTab>(() =>
    searchParams.get('sub') === 'matrices' ? 'matrices' : 'banks'
  );

  useEffect(() => {
    const t = searchParams.get('tab');
    const sub = searchParams.get('sub');
    if (t === 'community' || t === 'mine') setMainTab(t);
    if (sub === 'matrices' || sub === 'banks') setCommunityTab(sub);
  }, [searchParams]);

  // My workspace state
  const [banks, setBanks] = useState<QuestionBank[]>([]);
  const [selectedBankId, setSelectedBankId] = useState('');
  const [questions, setQuestions] = useState<Question[]>([]);
  const questionsScrollRef = useRef<HTMLDivElement | null>(null);
  const questionVirtualizer = useVirtualizer({
    count: questions.length,
    getScrollElement: () => questionsScrollRef.current,
    estimateSize: () => 112,
    overscan: 6,
  });
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [matrices, setMatrices] = useState<ExamMatrix[]>([]);
  const [generatedSubExams, setGeneratedSubExams] = useState<SubExam[]>([]);
  const [creatingSubExamId, setCreatingSubExamId] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<Set<string>>(() => {
    try {
      return new Set<string>(JSON.parse(localStorage.getItem('ml_fav_banks') || '[]'));
    } catch {
      return new Set<string>();
    }
  });

  // Filters for My Banks
  const [qTypeFilter, setQTypeFilter] = useState('');
  const [cogFilter, setCogFilter] = useState('');
  const [search, setSearch] = useState('');

  // Create bank form
  const [showNewBank, setShowNewBank] = useState(false);
  const [bankName, setBankName] = useState('');
  const [bankSubject, setBankSubject] = useState('');
  const [bankGrade, setBankGrade] = useState('');
  const [bankVis, setBankVis] = useState<Visibility>('PRIVATE');
  const [bankSlug, setBankSlug] = useState('');
  const [bankAllowClone, setBankAllowClone] = useState(true);

  // Share/Visibility edit modal (supports BOTH Bank & Matrix)
  const [editTarget, setEditTarget] = useState<
    | { kind: 'bank'; item: QuestionBank }
    | { kind: 'matrix'; item: ExamMatrix }
    | null
  >(null);
  const [editVis, setEditVis] = useState<Visibility>('PRIVATE');
  const [editSlug, setEditSlug] = useState('');
  const [editAllowClone, setEditAllowClone] = useState(true);
  const [editSubject, setEditSubject] = useState('');
  const [editGrade, setEditGrade] = useState('');
  const [slugCheck, setSlugCheck] = useState<CodeAvailabilityResponse | null>(null);
  const [checkingSlug, setCheckingSlug] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  // QR Modal
  const [qrModal, setQrModal] = useState<{
    title: string;
    code: string;
    url: string;
    subtitle: string;
  } | null>(null);

  // Matrix Builder
  const [matrixName, setMatrixName] = useState('');
  const [matrixVis, setMatrixVis] = useState<Visibility>('PRIVATE');
  const [matrixSlug, setMatrixSlug] = useState('');
  const [matrixAllowClone, setMatrixAllowClone] = useState(true);
  const [matrixRules, setMatrixRules] = useState<MatrixRule[]>([
    {
      section: 'PART_I',
      question_type: 'MCQ_SINGLE',
      cognitive_level: 'REMEMBER',
      count: 2,
      points_centi: 25,
    },
  ]);
  const [subExamCount, setSubExamCount] = useState(4);

  // Community Library state
  const [commQuery, setCommQuery] = useState('');
  const [commSubject, setCommSubject] = useState('');
  const [commGrade, setCommGrade] = useState('');
  const [commLoading, setCommLoading] = useState(false);
  const [commBanks, setCommBanks] = useState<QuestionBank[]>([]);
  const [commMatrices, setCommMatrices] = useState<ExamMatrix[]>([]);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  const toggleFav = (id: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        localStorage.setItem('ml_fav_banks', JSON.stringify(Array.from(next)));
      } catch {
        // ignore
      }
      return next;
    });
  };

  // Load My Banks & Matrices (no dependency on selectedBankId!)
  const loadBanksAndMatrices = useCallback(async () => {
    try {
      const [bRes, mRes] = await Promise.all([
        api.get<QuestionBank[] | { items?: QuestionBank[] }>('/api/banks'),
        api.get<ExamMatrix[] | { items?: ExamMatrix[] }>('/api/matrices'),
      ]);
      const bankList = Array.isArray(bRes) ? bRes : Array.isArray(bRes?.items) ? bRes.items : [];
      const matrixList = Array.isArray(mRes) ? mRes : Array.isArray(mRes?.items) ? mRes.items : [];
      setBanks(bankList);
      setMatrices(matrixList);
      setSelectedBankId((prev) => {
        if (prev && bankList.some((b) => b.id === prev)) return prev;
        return bankList[0]?.id || '';
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tải được ngân hàng câu hỏi.');
    }
  }, [toast]);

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
      const res = await api.get<Question[] | { items?: Question[] }>(
        `/api/banks/${selectedBankId}/questions?${qs.toString()}`
      );
      setQuestions(Array.isArray(res) ? res : Array.isArray(res?.items) ? res.items : []);
    } catch {
      setQuestions([]);
    }
  }, [selectedBankId, qTypeFilter, cogFilter, search]);

  useEffect(() => {
    const t = setTimeout(loadQuestions, 150);
    return () => clearTimeout(t);
  }, [loadQuestions]);

  // Load Community Banks / Matrices
  const loadCommunity = useCallback(async () => {
    if (mainTab !== 'community') return;
    setCommLoading(true);
    try {
      const params = {
        q: commQuery.trim() || undefined,
        subject: commSubject.trim() || undefined,
        grade: commGrade.trim() || undefined,
        page: 1,
        limit: 30,
      };
      if (communityTab === 'banks') {
        const res = await getPublicBanks(params);
        setCommBanks(Array.isArray(res?.items) ? res.items : Array.isArray(res) ? (res as unknown as QuestionBank[]) : []);
      } else {
        const res = await getPublicMatrices(params);
        setCommMatrices(
          Array.isArray(res?.items) ? res.items : Array.isArray(res) ? (res as unknown as ExamMatrix[]) : []
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tải được Thư viện Cộng đồng.');
    } finally {
      setCommLoading(false);
    }
  }, [mainTab, communityTab, commQuery, commSubject, commGrade, toast]);

  useEffect(() => {
    const t = setTimeout(loadCommunity, 200);
    return () => clearTimeout(t);
  }, [loadCommunity]);

  // Debounced slug check inside Edit Sharing modal
  useEffect(() => {
    if (!editTarget) {
      setSlugCheck(null);
      return;
    }
    const trimmed = editSlug.trim();
    if (!trimmed) {
      setSlugCheck(null);
      setCheckingSlug(false);
      return;
    }
    let active = true;
    setCheckingSlug(true);
    const timer = setTimeout(async () => {
      try {
        const res = await checkBankSlug(trimmed, editTarget.item.id);
        if (active) setSlugCheck(res);
      } catch {
        if (active) setSlugCheck(null);
      } finally {
        if (active) setCheckingSlug(false);
      }
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [editSlug, editTarget]);

  const openEditSharing = (
    kind: 'bank' | 'matrix',
    item: QuestionBank | ExamMatrix
  ) => {
    if (kind === 'bank') {
      const b = item as QuestionBank;
      setEditTarget({ kind: 'bank', item: b });
      setEditVis(b.visibility || 'PRIVATE');
      setEditSlug(b.share_slug || '');
      setEditAllowClone(b.allow_clone !== false);
      setEditSubject(b.subject || '');
      setEditGrade(b.grade_level || b.grade || '');
    } else {
      const m = item as ExamMatrix;
      setEditTarget({ kind: 'matrix', item: m });
      setEditVis(m.visibility || 'PRIVATE');
      setEditSlug(m.share_slug || '');
      setEditAllowClone(m.allow_clone !== false);
      setEditSubject(m.subject || '');
      setEditGrade(m.grade_level || '');
    }
  };

  const handleSaveSharing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    if (editTarget.kind === 'bank' && editSlug.trim() && slugCheck && !slugCheck.available) {
      toast.warning('Đường dẫn chia sẻ đã được sử dụng. Hãy chọn tên khác.');
      return;
    }
    setSavingEdit(true);
    try {
      if (editTarget.kind === 'bank') {
        const updated = await api.patch<QuestionBank>(`/api/banks/${editTarget.item.id}`, {
          visibility: editVis,
          share_slug: editSlug.trim() || undefined,
          allow_clone: editAllowClone,
          subject: editSubject.trim(),
          grade: editGrade.trim(),
          grade_level: editGrade.trim(),
        });
        setBanks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
        toast.success('Đã cập nhật quyền hiển thị & đường dẫn Ngân hàng!');
      } else {
        const updated = await updateMatrix(editTarget.item.id, {
          visibility: editVis,
          share_slug: editSlug.trim() || undefined,
          allow_clone: editAllowClone,
          subject: editSubject.trim(),
          grade_level: editGrade.trim(),
        });
        setMatrices((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        toast.success('Đã cập nhật quyền hiển thị & đường dẫn Ma trận!');
      }
      setEditTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể cập nhật cài đặt chia sẻ.');
    } finally {
      setSavingEdit(false);
    }
  };

  const copyShareUrl = async (kind: 'banks' | 'matrices', slugOrId: string, label: string) => {
    const url = `${window.location.origin}/public/${kind}/${encodeURIComponent(slugOrId)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success(`Đã sao chép đường dẫn chia sẻ ${label}!`);
    } catch {
      toast.error('Không thể sao chép liên kết.');
    }
  };

  const handleCreateBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankName.trim()) return;
    try {
      const created = await api.post<QuestionBank>('/api/banks', {
        name: bankName.trim(),
        subject: bankSubject.trim(),
        grade: bankGrade.trim(),
        grade_level: bankGrade.trim(),
        visibility: bankVis,
        share_slug: bankSlug.trim() || undefined,
        allow_clone: bankAllowClone,
      });
      toast.success('Đã tạo ngân hàng câu hỏi mới!');
      setShowNewBank(false);
      setBankName('');
      setBankSubject('');
      setBankGrade('');
      setBankSlug('');
      setBanks((prev) => [created, ...prev]);
      setSelectedBankId(created.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi tạo ngân hàng.');
    }
  };

  const handleCloneBank = async (bankId: string) => {
    try {
      const cloned = await api.post<QuestionBank>(`/api/banks/${bankId}/clone`);
      setBanks((prev) => [cloned, ...prev]);
      setSelectedBankId(cloned.id);
      toast.success(`Đã nhân bản thành "${cloned.name}"!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể nhân bản ngân hàng.');
    }
  };

  const handleClonePublicBank = async (b: QuestionBank) => {
    const slug = b.share_slug || b.id;
    setBusyActionId(b.id);
    try {
      const cloned = await clonePublicBank(slug);
      setBanks((prev) => [cloned, ...prev]);
      setSelectedBankId(cloned.id);
      setMainTab('mine');
      toast.success(`Đã nhân bản ngân hàng "${cloned.name}" về kho của bạn!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể nhân bản ngân hàng công khai.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleClonePublicMatrix = async (m: ExamMatrix) => {
    const slug = m.share_slug || m.id;
    setBusyActionId(`clone-${m.id}`);
    try {
      const cloned = await clonePublicMatrix(slug);
      setMatrices((prev) => [cloned, ...prev]);
      setMainTab('mine');
      toast.success(`Đã nhân bản ma trận "${cloned.name}" về kho của bạn!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể nhân bản ma trận.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleCreateExamFromCommunityMatrix = async (m: ExamMatrix) => {
    const slug = m.share_slug || m.id;
    setBusyActionId(`exam-${m.id}`);
    try {
      const exam = await createExamFromPublicMatrix(slug);
      toast.success(`Đã tạo đề thi mới "${exam.title}" từ ma trận!`);
      navigate(`/exams/${exam.id}/edit`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tạo được đề từ ma trận công khai.');
    } finally {
      setBusyActionId(null);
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
      const selectedBank = banks.find((b) => b.id === selectedBankId);
      const matrix = await api.post<ExamMatrix>('/api/matrices', {
        name: matrixName.trim(),
        subject: selectedBank?.subject || '',
        grade_level: selectedBank?.grade_level || selectedBank?.grade || '',
        visibility: matrixVis,
        share_slug: matrixSlug.trim() || undefined,
        allow_clone: matrixAllowClone,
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
      const list = Array.isArray(subExams) ? subExams : [];
      setGeneratedSubExams(list);
      toast.success(`Đã sinh thành công ${list.length} mã đề con!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không sinh được đề con theo ma trận.');
    }
  };

  const handlePublishSubExam = async (se: SubExam) => {
    setCreatingSubExamId(se.id);
    try {
      const selectedBank = banks.find((b) => b.id === selectedBankId);
      const exam = await api.post<{ id: string }>('/api/exams', {
        title: `${matrixName.trim() || selectedBank?.name || 'Đề sinh từ Ma trận'} — Mã ${se.sub_exam_code}`,
        subject: selectedBank?.subject || '',
        grade: selectedBank?.grade || '',
        duration_minutes: Math.max(15, (se.questions?.length || 10) * 2),
        questions: se.questions || [],
        is_published: true,
      });
      toast.success(`Đã mở đề Mã ${se.sub_exam_code} trong trình biên tập!`);
      navigate(`/exams/${exam.id}/edit`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể chuyển mã đề thành đề thi.');
    } finally {
      setCreatingSubExamId(null);
    }
  };

  const isOwner = (ownerId?: string) =>
    Boolean(user && (user.role === 'ADMIN' || (ownerId && user.id === ownerId)));

  return (
    <Layout>
      <div className="space-y-6">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-ink">
              Ngân hàng câu hỏi & Ma trận đề thi
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              Quản lý kho câu hỏi cá nhân, chia sẻ công khai và khai thác Thư viện Cộng đồng.
            </p>
          </div>
          {mainTab === 'mine' && (
            <button
              type="button"
              onClick={() => setShowNewBank((v) => !v)}
              className="btn-accent text-xs"
            >
              <Plus className="h-3.5 w-3.5" /> Tạo ngân hàng mới
            </button>
          )}
        </div>

        {/* Main Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-line">
          <button
            type="button"
            onClick={() => setMainTab('mine')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              mainTab === 'mine'
                ? 'border-accent-600 text-accent-600 dark:border-accent-400 dark:text-accent-400'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <BookMarked className="h-4 w-4" /> Kho của tôi ({banks.length})
          </button>
          <button
            type="button"
            onClick={() => setMainTab('community')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              mainTab === 'community'
                ? 'border-accent-600 text-accent-600 dark:border-accent-400 dark:text-accent-400'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <Globe2 className="h-4 w-4" /> Thư viện Cộng đồng (Ngân hàng & Ma trận công khai)
          </button>
        </div>

        {mainTab === 'mine' ? (
          <>
            {showNewBank && (
              <form onSubmit={handleCreateBank} className="card grid gap-3 p-5 sm:grid-cols-4">
                <input
                  className="input sm:col-span-2"
                  placeholder="Tên ngân hàng (vd: Toán 12 — Giải tích)"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  required
                />
                <input
                  className="input"
                  placeholder="Môn học"
                  value={bankSubject}
                  onChange={(e) => setBankSubject(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="Khối lớp"
                  value={bankGrade}
                  onChange={(e) => setBankGrade(e.target.value)}
                />
                <select
                  className="input"
                  value={bankVis}
                  onChange={(e) => setBankVis(e.target.value as Visibility)}
                >
                  {PUBLIC_VISIBILITIES.map((v) => (
                    <option key={v} value={v}>
                      {visLabel(v)}
                    </option>
                  ))}
                </select>
                <input
                  className="input font-mono text-xs sm:col-span-2"
                  placeholder="Đường dẫn chia sẻ tùy chỉnh (không giới hạn độ dài, tùy chọn)"
                  value={bankSlug}
                  onChange={(e) => setBankSlug(e.target.value)}
                />
                <label className="inline-flex items-center gap-2 text-xs text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={bankAllowClone}
                    onChange={(e) => setBankAllowClone(e.target.checked)}
                  />
                  Cho phép nhân bản
                </label>
                <div className="flex justify-end gap-2 sm:col-span-4">
                  <button
                    type="button"
                    onClick={() => setShowNewBank(false)}
                    className="btn-ghost text-xs"
                  >
                    Hủy
                  </button>
                  <button type="submit" className="btn-accent text-xs">
                    Lưu ngân hàng
                  </button>
                </div>
              </form>
            )}

            <div className="grid gap-6 lg:grid-cols-[290px_1fr]">
              {/* Bank Sidebar */}
              <aside className="space-y-2.5">
                {banks.length === 0 ? (
                  <div className="card-muted p-4 text-xs text-ink-muted">
                    Chưa có ngân hàng nào. Nhấn &ldquo;Tạo ngân hàng mới&rdquo; hoặc nhân bản từ Thư viện Cộng đồng.
                  </div>
                ) : (
                  banks.map((b) => {
                    const owned = isOwner(b.owner_id);
                    const publicSlug = b.share_slug || b.id;
                    const publicUrl = `${window.location.origin}/public/banks/${encodeURIComponent(publicSlug)}`;
                    return (
                      <div
                        key={b.id}
                        onClick={() => setSelectedBankId(b.id)}
                        className={`cursor-pointer rounded-xl border p-3.5 transition-colors ${
                          selectedBankId === b.id
                            ? 'border-accent-500 bg-accent-50/60 dark:border-accent-500 dark:bg-accent-950/35'
                            : 'border-line bg-surface hover:border-line-strong'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-ink">{b.name}</p>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFav(b.id);
                              }}
                              className={`rounded p-1 ${
                                favorites.has(b.id)
                                  ? 'text-amber-500'
                                  : 'text-ink-muted hover:text-amber-500'
                              }`}
                              title="Đánh dấu yêu thích"
                            >
                              <Star
                                className="h-3.5 w-3.5"
                                fill={favorites.has(b.id) ? 'currentColor' : 'none'}
                              />
                            </button>
                            {owned && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEditSharing('bank', b);
                                }}
                                className="rounded p-1 text-ink-muted hover:text-accent-600"
                                title="Cài đặt chia sẻ & đường dẫn"
                              >
                                <Settings2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCloneBank(b.id);
                              }}
                              className="rounded p-1 text-ink-muted hover:text-accent-600"
                              title="Nhân bản về kho cá nhân"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            {owned && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteBank(b.id);
                                }}
                                className="rounded p-1 text-ink-muted hover:text-rose-600"
                                title="Xóa ngân hàng"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <p className="mt-1 text-[11px] text-ink-muted">
                          {[b.subject, b.grade_level || b.grade].filter(Boolean).join(' • ') || 'Chung'} ·{' '}
                          {visLabel(b.visibility)}
                        </p>
                        {b.owner_name && (
                          <p className="mt-0.5 text-[11px] text-ink-muted">Tác giả: {b.owner_name}</p>
                        )}

                        {b.visibility === 'PUBLIC_COMMUNITY' && (
                          <div
                            className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-line pt-2"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => copyShareUrl('banks', publicSlug, 'Ngân hàng')}
                              className="inline-flex items-center gap-1 rounded border border-line bg-surface px-2 py-0.5 text-[11px] font-medium text-ink-secondary hover:text-accent-600"
                            >
                              <Share2 className="h-3 w-3" /> Link
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setQrModal({
                                  title: b.name,
                                  code: publicSlug,
                                  url: publicUrl,
                                  subtitle: 'Quét mã QR để xem và nhân bản Ngân hàng câu hỏi công khai',
                                })
                              }
                              className="inline-flex items-center gap-1 rounded border border-line bg-surface px-2 py-0.5 text-[11px] font-medium text-ink-secondary hover:text-accent-600"
                            >
                              <QrCode className="h-3 w-3" /> QR
                            </button>
                            <Link
                              to={`/public/banks/${encodeURIComponent(publicSlug)}`}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-accent-600 hover:underline dark:text-accent-400"
                            >
                              Xem trang công khai <ExternalLink className="h-3 w-3" />
                            </Link>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </aside>

              {/* Questions & Matrix Builder */}
              <div className="space-y-5">
                <div className="card space-y-3 p-4">
                  <div className="flex flex-wrap gap-2">
                    <div className="relative min-w-[180px] flex-1">
                      <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-ink-muted" />
                      <input
                        className="input py-1.5 pl-8 text-xs"
                        placeholder="Tìm kiếm nội dung câu hỏi..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </div>
                    <select
                      className="input w-auto py-1.5 text-xs"
                      value={qTypeFilter}
                      onChange={(e) => setQTypeFilter(e.target.value)}
                    >
                      <option value="">Tất cả dạng</option>
                      <option value="MCQ_SINGLE">Phần I (MCQ)</option>
                      <option value="TRUE_FALSE_GROUP">Phần II (Đúng/Sai)</option>
                      <option value="SHORT_ANSWER">Phần III (Trả lời ngắn)</option>
                      <option value="ESSAY">Phần IV (Tự luận)</option>
                    </select>
                    <select
                      className="input w-auto py-1.5 text-xs"
                      value={cogFilter}
                      onChange={(e) => setCogFilter(e.target.value)}
                    >
                      <option value="">Tất cả mức độ</option>
                      {(Object.keys(COGNITIVE_LABELS) as CognitiveLevel[]).map((cg) => (
                        <option key={cg} value={cg}>
                          {COGNITIVE_LABELS[cg]}
                        </option>
                      ))}
                    </select>
                    {selectedIds.size > 0 && (
                      <button
                        type="button"
                        onClick={handleCreateExamFromSelection}
                        className="btn-accent text-xs"
                      >
                        Tạo đề từ {selectedIds.size} câu đã chọn
                      </button>
                    )}
                  </div>

                  {questions.length === 0 ? (
                    <EmptyState
                      icon={BookMarked}
                      title="Chưa có câu hỏi trong ngân hàng này"
                      description="Dùng chức năng Nhập tệp ở trang Tạo đề và bấm 'Lưu vào Ngân hàng' để nhập nhanh hàng loạt."
                    />
                  ) : (
                    <div
                      ref={questionsScrollRef}
                      className="max-h-[66vh] overflow-y-auto pr-1"
                    >
                      <div
                        style={{
                          height: `${questionVirtualizer.getTotalSize()}px`,
                          width: '100%',
                          position: 'relative',
                        }}
                      >
                        {questionVirtualizer.getVirtualItems().map((vRow) => {
                          const q = questions[vRow.index];
                          if (!q) return null;
                          const checked = selectedIds.has(q.id);
                          return (
                            <div
                              key={q.id}
                              data-index={vRow.index}
                              ref={questionVirtualizer.measureElement}
                              style={{
                                position: 'absolute',
                                top: 0,
                                left: 0,
                                width: '100%',
                                transform: `translateY(${vRow.start}px)`,
                                paddingBottom: '8px',
                              }}
                            >
                              <div
                                onClick={() => toggleSelect(q.id)}
                                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-xs transition-colors ${
                                  checked
                                    ? 'border-accent-400 bg-accent-50/40 dark:bg-accent-950/30'
                                    : 'border-line bg-surface'
                                }`}
                              >
                                {checked ? (
                                  <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-accent-600" />
                                ) : (
                                  <Square className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" />
                                )}
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex flex-wrap gap-1.5">
                                    <span className="badge-neutral text-[10px]">
                                      {q.question_type || 'MCQ_SINGLE'}
                                    </span>
                                    <span className="badge-accent text-[10px]">
                                      {COGNITIVE_LABELS[q.cognitive_level || 'UNDERSTAND']}
                                    </span>
                                    {q.chapter && (
                                      <span className="badge-neutral text-[10px]">{q.chapter}</span>
                                    )}
                                  </div>
                                  <MathText text={q.content} block className="reading-prose text-ink" />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Matrix Builder */}
                <div className="card space-y-4 p-5">
                  <div className="flex items-center gap-2">
                    <Layers className="h-5 w-5 text-accent-600 dark:text-accent-400" />
                    <div>
                      <h2 className="text-base font-semibold text-ink">
                        Ma trận sinh đề & Chia sẻ Ma trận
                      </h2>
                      <p className="text-xs text-ink-muted">
                        Rút trích câu hỏi theo Phần & Mức độ nhận thức, tạo đề con ngay hoặc chia sẻ công khai.
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-4">
                    <input
                      className="input text-xs sm:col-span-2"
                      placeholder="Tên ma trận (vd: Ma trận Giữa kì I)"
                      value={matrixName}
                      onChange={(e) => setMatrixName(e.target.value)}
                    />
                    <select
                      className="input text-xs"
                      value={matrixVis}
                      onChange={(e) => setMatrixVis(e.target.value as Visibility)}
                    >
                      {PUBLIC_VISIBILITIES.map((v) => (
                        <option key={v} value={v}>
                          {visLabel(v)}
                        </option>
                      ))}
                    </select>
                    <label className="flex items-center gap-2 rounded-lg border border-line px-3 text-xs">
                      <span>Số mã đề:</span>
                      <input
                        type="number"
                        min={1}
                        max={12}
                        className="w-12 bg-transparent font-mono font-semibold text-ink outline-none"
                        value={subExamCount}
                        onChange={(e) =>
                          setSubExamCount(Math.max(1, Math.min(12, Number(e.target.value) || 4)))
                        }
                      />
                    </label>
                    <input
                      className="input font-mono text-xs sm:col-span-3"
                      placeholder="Đường dẫn ma trận tùy chỉnh (tùy chọn, không giới hạn độ dài)"
                      value={matrixSlug}
                      onChange={(e) => setMatrixSlug(e.target.value)}
                    />
                    <label className="inline-flex items-center gap-2 text-xs text-ink-secondary">
                      <input
                        type="checkbox"
                        checked={matrixAllowClone}
                        onChange={(e) => setMatrixAllowClone(e.target.checked)}
                      />
                      Cho nhân bản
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
                            const sec =
                              qt === 'TRUE_FALSE_GROUP'
                                ? 'PART_II'
                                : qt === 'SHORT_ANSWER'
                                ? 'PART_III'
                                : qt === 'ESSAY'
                                ? 'PART_IV'
                                : 'PART_I';
                            setMatrixRules((prev) =>
                              prev.map((r, i) =>
                                i === ri ? { ...r, question_type: qt, section: sec } : r
                              )
                            );
                          }}
                        >
                          <option value="MCQ_SINGLE">Phần I (MCQ)</option>
                          <option value="TRUE_FALSE_GROUP">Phần II (Đ/S)</option>
                          <option value="SHORT_ANSWER">Phần III (Trả lời ngắn)</option>
                          <option value="ESSAY">Phần IV (Tự luận)</option>
                        </select>
                        <select
                          className="input py-1.5 text-xs"
                          value={rule.cognitive_level || ''}
                          onChange={(e) =>
                            setMatrixRules((prev) =>
                              prev.map((r, i) =>
                                i === ri
                                  ? {
                                      ...r,
                                      cognitive_level: (e.target.value ||
                                        null) as CognitiveLevel | null,
                                    }
                                  : r
                              )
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
                            setMatrixRules((prev) =>
                              prev.map((r, i) =>
                                i === ri
                                  ? { ...r, count: Math.max(1, Number(e.target.value) || 1) }
                                  : r
                              )
                            )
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
                            {
                              section: 'PART_I',
                              question_type: 'MCQ_SINGLE',
                              cognitive_level: 'UNDERSTAND',
                              count: 2,
                              points_centi: 25,
                            },
                          ])
                        }
                        className="btn-secondary text-xs"
                      >
                        <Plus className="h-3 w-3" /> Thêm quy tắc
                      </button>
                      <button
                        type="button"
                        onClick={handleCreateMatrixAndGenerate}
                        className="btn-accent text-xs"
                      >
                        <Shuffle className="h-3.5 w-3.5" /> Lưu ma trận & Sinh {subExamCount} mã đề
                      </button>
                    </div>
                  </div>

                  {/* Actionable Generated Sub-Exam Cards */}
                  {generatedSubExams.length > 0 && (
                    <div className="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50/60 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                      <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                        Đã sinh {generatedSubExams.length} mã đề con — nhấn để xuất bản thành đề thi:
                      </p>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {generatedSubExams.map((se) => (
                          <div
                            key={se.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-emerald-300/70 bg-surface px-3 py-2.5 text-xs"
                          >
                            <div>
                              <p className="font-mono font-bold text-ink">
                                Mã đề {se.sub_exam_code}
                              </p>
                              <p className="text-[11px] text-ink-muted">
                                {se.questions?.length || 0} câu hỏi
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handlePublishSubExam(se)}
                              disabled={creatingSubExamId === se.id}
                              className="btn-primary px-2.5 py-1 text-xs"
                            >
                              <FilePlus2 className="h-3.5 w-3.5" />
                              {creatingSubExamId === se.id ? 'Đang tạo...' : 'Mở & Xuất bản'}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Saved Matrices List with Visibility/Share/QR */}
                  {matrices.length > 0 && (
                    <div className="space-y-2 border-t border-line pt-4">
                      <p className="text-xs font-semibold text-ink">
                        Ma trận đã lưu ({matrices.length})
                      </p>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {matrices.map((m) => {
                          const owned = isOwner(m.owner_id);
                          const slug = m.share_slug || m.id;
                          const url = `${window.location.origin}/public/matrices/${encodeURIComponent(slug)}`;
                          return (
                            <div
                              key={m.id}
                              className="space-y-2 rounded-xl border border-line bg-surface-muted/40 p-3 text-xs"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-ink">{m.name}</p>
                                  <p className="text-[11px] text-ink-muted">
                                    {(m.rules || []).reduce((acc, r) => acc + (r.count || 0), 0)} câu ·{' '}
                                    {visLabel(m.visibility)}
                                  </p>
                                </div>
                                {owned && (
                                  <button
                                    type="button"
                                    onClick={() => openEditSharing('matrix', m)}
                                    className="rounded p-1 text-ink-muted hover:text-accent-600"
                                    title="Chỉnh sửa quyền chia sẻ & slug ma trận"
                                  >
                                    <Settings2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => copyShareUrl('matrices', slug, 'Ma trận')}
                                  className="btn-secondary px-2 py-1 text-[11px]"
                                >
                                  <Share2 className="h-3 w-3" /> Link
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setQrModal({
                                      title: m.name,
                                      code: slug,
                                      url,
                                      subtitle: 'Quét mã QR để xem và tạo đề từ Ma trận công khai',
                                    })
                                  }
                                  className="btn-secondary px-2 py-1 text-[11px]"
                                >
                                  <QrCode className="h-3 w-3" /> QR
                                </button>
                                <Link
                                  to={`/public/matrices/${encodeURIComponent(slug)}`}
                                  className="ml-auto inline-flex items-center gap-1 font-medium text-accent-600 hover:underline dark:text-accent-400"
                                >
                                  Xem <ExternalLink className="h-3 w-3" />
                                </Link>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        ) : (
          /* ==================== COMMUNITY LIBRARY TAB ==================== */
          <div className="space-y-5">
            <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="inline-flex rounded-lg border border-line bg-surface-muted p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setCommunityTab('banks')}
                  className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                    communityTab === 'banks'
                      ? 'bg-accent-600 text-white'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Ngân hàng câu hỏi công khai
                </button>
                <button
                  type="button"
                  onClick={() => setCommunityTab('matrices')}
                  className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                    communityTab === 'matrices'
                      ? 'bg-accent-600 text-white'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Ma trận đề thi công khai
                </button>
              </div>

              <div className="flex flex-1 flex-wrap gap-2">
                <div className="relative min-w-[180px] flex-1">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-ink-muted" />
                  <input
                    className="input py-1.5 pl-8 text-xs"
                    placeholder="Tìm tên, chủ đề hoặc đường dẫn..."
                    value={commQuery}
                    onChange={(e) => setCommQuery(e.target.value)}
                  />
                </div>
                <input
                  className="input w-36 py-1.5 text-xs"
                  placeholder="Môn học"
                  value={commSubject}
                  onChange={(e) => setCommSubject(e.target.value)}
                />
                <input
                  className="input w-28 py-1.5 text-xs"
                  placeholder="Khối lớp"
                  value={commGrade}
                  onChange={(e) => setCommGrade(e.target.value)}
                />
              </div>
            </div>

            {commLoading ? (
              <LoadingSpinner label="Đang tải Thư viện Cộng đồng..." />
            ) : communityTab === 'banks' ? (
              commBanks.length === 0 ? (
                <EmptyState
                  icon={Globe2}
                  title="Chưa có ngân hàng công khai phù hợp"
                  description="Hãy chia sẻ ngân hàng câu hỏi của bạn ở chế độ Công khai cộng đồng để cùng đóng góp."
                />
              ) : (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {commBanks.map((b) => {
                    const slug = b.share_slug || b.id;
                    return (
                      <div key={b.id} className="card flex flex-col justify-between space-y-3 p-5">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {b.subject && <span className="badge-accent text-[11px]">{b.subject}</span>}
                            {(b.grade_level || b.grade) && (
                              <span className="badge-neutral text-[11px]">
                                {b.grade_level || b.grade}
                              </span>
                            )}
                          </div>
                          <h3 className="text-base font-semibold text-ink">{b.name}</h3>
                          {b.description && (
                            <p className="line-clamp-2 text-xs text-ink-muted">{b.description}</p>
                          )}
                          <p className="text-[11px] text-ink-muted">
                            Tác giả: {b.owner_name || 'Cộng đồng'} · {b.question_count ?? 0} câu ·{' '}
                            {b.clone_count ?? 0} lượt nhân bản
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                          <Link
                            to={`/public/banks/${encodeURIComponent(slug)}`}
                            className="btn-secondary flex-1 px-3 py-1.5 text-xs"
                          >
                            Xem chi tiết
                          </Link>
                          {b.allow_clone !== false && (
                            <button
                              type="button"
                              onClick={() => handleClonePublicBank(b)}
                              disabled={busyActionId === b.id}
                              className="btn-accent flex-1 px-3 py-1.5 text-xs"
                            >
                              <Copy className="h-3.5 w-3.5" />
                              {busyActionId === b.id ? 'Đang nhân bản...' : 'Nhân bản'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : commMatrices.length === 0 ? (
              <EmptyState
                icon={Layers}
                title="Chưa có ma trận công khai phù hợp"
                description="Thử bỏ bộ lọc hoặc chia sẻ ma trận đề của bạn lên cộng đồng."
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {commMatrices.map((m) => {
                  const slug = m.share_slug || m.id;
                  const totalQ = (m.rules || []).reduce((acc, r) => acc + (r.count || 0), 0);
                  return (
                    <div key={m.id} className="card flex flex-col justify-between space-y-3 p-5">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {m.subject && <span className="badge-accent text-[11px]">{m.subject}</span>}
                          {m.grade_level && (
                            <span className="badge-neutral text-[11px]">{m.grade_level}</span>
                          )}
                          <span className="badge-neutral text-[11px]">{totalQ} câu</span>
                        </div>
                        <h3 className="text-base font-semibold text-ink">{m.name}</h3>
                        {m.description && (
                          <p className="line-clamp-2 text-xs text-ink-muted">{m.description}</p>
                        )}
                        <p className="text-[11px] text-ink-muted">
                          Tác giả: {m.author_display || m.owner_name || 'Cộng đồng'} · {m.clone_count ?? 0} lượt nhân bản
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
                        <Link
                          to={`/public/matrices/${encodeURIComponent(slug)}`}
                          className="btn-secondary px-2.5 py-1.5 text-xs"
                        >
                          Xem
                        </Link>
                        {m.allow_clone !== false && (
                          <button
                            type="button"
                            onClick={() => handleClonePublicMatrix(m)}
                            disabled={busyActionId === `clone-${m.id}`}
                            className="btn-secondary px-2.5 py-1.5 text-xs"
                          >
                            <Copy className="h-3.5 w-3.5" /> Nhân bản
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCreateExamFromCommunityMatrix(m)}
                          disabled={busyActionId === `exam-${m.id}`}
                          className="btn-accent flex-1 px-2.5 py-1.5 text-xs"
                        >
                          <FilePlus2 className="h-3.5 w-3.5" />
                          {busyActionId === `exam-${m.id}` ? 'Đang tạo...' : 'Tạo đề ngay'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Edit Visibility / Custom Slug / Allow Clone Modal */}
      {editTarget && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-zinc-950/60 p-4"
          onClick={() => setEditTarget(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-line bg-surface p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-ink">
                  Cài đặt hiển thị & chia sẻ{' '}
                  {editTarget.kind === 'bank' ? 'Ngân hàng câu hỏi' : 'Ma trận đề thi'}
                </h3>
                <p className="text-xs text-ink-muted">{editTarget.item.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="rounded p-1 text-ink-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSharing} className="space-y-4 text-xs">
              <div>
                <label className="label">Quyền hiển thị</label>
                <select
                  className="input"
                  value={editVis}
                  onChange={(e) => setEditVis(e.target.value as Visibility)}
                >
                  {PUBLIC_VISIBILITIES.map((v) => (
                    <option key={v} value={v}>
                      {visLabel(v)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="label">
                  Đường dẫn chia sẻ tùy chỉnh (không giới hạn độ dài)
                </label>
                <div className="flex items-center overflow-hidden rounded-lg border border-line bg-surface">
                  <span className="border-r border-line bg-surface-muted px-2.5 py-2 font-mono text-[11px] text-ink-muted">
                    /public/{editTarget.kind === 'bank' ? 'banks' : 'matrices'}/
                  </span>
                  <input
                    className="w-full bg-transparent px-2.5 py-2 font-mono text-xs text-ink outline-none"
                    value={editSlug}
                    onChange={(e) => setEditSlug(e.target.value)}
                    placeholder="vd: ngan-hang-toan-12-ham-so"
                  />
                </div>
                {checkingSlug && (
                  <p className="mt-1 inline-flex items-center gap-1 text-ink-muted">
                    <Loader2 className="h-3 w-3 animate-spin" /> Đang kiểm tra đường dẫn...
                  </p>
                )}
                {!checkingSlug && editSlug.trim() && slugCheck && (
                  <div className="mt-1.5 space-y-1">
                    <span className={slugCheck.available ? 'badge-success' : 'badge-danger'}>
                      {slugCheck.available ? (
                        <>
                          <CheckCircle2 className="h-3 w-3" /> Hợp lệ ({slugCheck.normalized})
                        </>
                      ) : (
                        <>
                          <XCircle className="h-3 w-3" /> Đường dẫn đã tồn tại
                        </>
                      )}
                    </span>
                    {!slugCheck.available && slugCheck.suggestions?.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {slugCheck.suggestions.slice(0, 3).map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setEditSlug(s)}
                            className="rounded border border-accent-300 bg-accent-50 px-2 py-0.5 font-mono text-[11px] text-accent-700 dark:border-accent-800 dark:bg-accent-950/60 dark:text-accent-300"
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Môn học</label>
                  <input
                    className="input"
                    value={editSubject}
                    onChange={(e) => setEditSubject(e.target.value)}
                  />
                </div>
                <div>
                  <label className="label">Khối lớp</label>
                  <input
                    className="input"
                    value={editGrade}
                    onChange={(e) => setEditGrade(e.target.value)}
                  />
                </div>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-ink-secondary">
                <input
                  type="checkbox"
                  checked={editAllowClone}
                  onChange={(e) => setEditAllowClone(e.target.checked)}
                />
                Cho phép thành viên khác nhân bản về kho cá nhân
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="btn-secondary text-xs"
                >
                  Hủy
                </button>
                <button type="submit" disabled={savingEdit} className="btn-accent text-xs">
                  {savingEdit ? 'Đang lưu...' : 'Lưu cài đặt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <QrModal
        open={Boolean(qrModal)}
        title={qrModal?.title || ''}
        shareCode={qrModal?.code || ''}
        url={qrModal?.url || ''}
        subtitle={qrModal?.subtitle}
        onClose={() => setQrModal(null)}
      />
    </Layout>
  );
}
