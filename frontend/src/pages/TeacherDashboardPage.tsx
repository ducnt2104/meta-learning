import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  BookMarked,
  Copy,
  Edit3,
  FilePlus2,
  KeyRound,
  Plus,
  QrCode,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { MathText } from '@/components/MathText';
import { SkeletonCardGrid } from '@/components/Skeleton';
import { EmptyState } from '@/components/EmptyState';
import { ConfirmModal } from '@/components/ConfirmModal';
import { QrModal } from '@/components/QrModal';
import { useToast } from '@/contexts/ToastContext';
import { api } from '@/lib/api';
import { difficultyLabel, formatDateTime, optionLetter } from '@/lib/format';
import type { ClassItem, Difficulty, Exam, Question, User } from '@/types';

type Tab = 'exams' | 'classes' | 'bank';

export function TeacherDashboardPage() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('exams');
  const [loading, setLoading] = useState(true);

  const [exams, setExams] = useState<Exam[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [bank, setBank] = useState<Question[]>([]);

  // Modals
  const [qrExam, setQrExam] = useState<Exam | null>(null);
  const [deleteExam, setDeleteExam] = useState<Exam | null>(null);
  const [deleteClass, setDeleteClass] = useState<ClassItem | null>(null);
  const [deleteBankItem, setDeleteBankItem] = useState<Question | null>(null);

  // Class create / detail / optimistic rename
  const [showCreateClass, setShowCreateClass] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newClassSubject, setNewClassSubject] = useState('');
  const [newClassGrade, setNewClassGrade] = useState('');
  const [selectedClass, setSelectedClass] = useState<ClassItem | null>(null);
  const [renamingClassId, setRenamingClassId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const handleRenameClass = async (cls: ClassItem) => {
    const nextName = renameDraft.trim();
    setRenamingClassId(null);
    if (!nextName || nextName === cls.name) return;
    const prev = classes;
    setClasses((curr) => curr.map((c) => (c.id === cls.id ? { ...c, name: nextName } : c)));
    try {
      await api.patch(`/api/classes/${cls.id}`, { name: nextName });
      toast.success(`Đã đổi tên lớp thành "${nextName}"`);
    } catch {
      setClasses(prev);
      toast.error('Đổi tên lớp thất bại — đã hoàn tác.');
    }
  };

  const handleToggleExamPublish = async (exam: Exam) => {
    const prev = exams;
    const nextPublished = !(exam.is_published ?? true);
    setExams((curr) => curr.map((e) => (e.id === exam.id ? { ...e, is_published: nextPublished } : e)));
    try {
      await api.patch(`/api/exams/${exam.id}`, { is_published: nextPublished });
      toast.success(nextPublished ? 'Đã mở phát hành đề thi' : 'Đã tạm đóng đề thi');
    } catch {
      setExams(prev);
      toast.error('Không thể cập nhật trạng thái đề — đã hoàn tác.');
    }
  };

  // Reset student password modal
  const [resetStudentTarget, setResetStudentTarget] = useState<{ classId: string; student: User } | null>(null);
  const [newStudentPw, setNewStudentPw] = useState('HocSinh@123');

  // Question bank modal
  const [showBankModal, setShowBankModal] = useState(false);
  const [bankContent, setBankContent] = useState('');
  const [bankOptions, setBankOptions] = useState(['', '', '', '']);
  const [bankCorrect, setBankCorrect] = useState(0);
  const [bankTopic, setBankTopic] = useState('');
  const [bankDiff, setBankDiff] = useState<Difficulty>('medium');
  const [bankExp, setBankExp] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [eRes, cRes, bRes] = await Promise.allSettled([
        api.get<Exam[] | { exams?: Exam[] }>('/api/exams'),
        api.get<ClassItem[] | { classes?: ClassItem[] }>('/api/classes'),
        api.get<Question[] | { questions?: Question[] }>('/api/question-bank'),
      ]);
      if (eRes.status === 'fulfilled') setExams(Array.isArray(eRes.value) ? eRes.value : eRes.value?.exams || []);
      if (cRes.status === 'fulfilled') setClasses(Array.isArray(cRes.value) ? cRes.value : cRes.value?.classes || []);
      if (bRes.status === 'fulfilled') setBank(Array.isArray(bRes.value) ? bRes.value : bRes.value?.questions || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const copyText = async (val: string, label: string) => {
    try {
      await navigator.clipboard.writeText(val);
      toast.success(`Đã sao chép ${label}`);
    } catch {
      toast.error('Không thể sao chép');
    }
  };

  const handleDuplicateExam = async (exam: Exam) => {
    try {
      await api.post(`/api/exams/${exam.id}/duplicate`);
      toast.success('Đã nhân bản đề thi!');
      loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi nhân bản đề thi');
    }
  };

  const handleDeleteExam = async () => {
    if (!deleteExam) return;
    try {
      await api.delete(`/api/exams/${deleteExam.id}`);
      toast.success('Đã xóa đề thi');
      setExams((prev) => prev.filter((x) => x.id !== deleteExam.id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi xóa đề thi');
    } finally {
      setDeleteExam(null);
    }
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/classes', {
        name: newClassName.trim(),
        subject: newClassSubject.trim(),
        grade: newClassGrade.trim(),
      });
      toast.success('Đã tạo lớp học mới!');
      setShowCreateClass(false);
      setNewClassName('');
      setNewClassSubject('');
      setNewClassGrade('');
      loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể tạo lớp');
    }
  };

  const openClassDetail = async (cls: ClassItem) => {
    try {
      const detail = await api.get<ClassItem>(`/api/classes/${cls.id}`);
      setSelectedClass(detail);
    } catch {
      setSelectedClass(cls);
    }
  };

  const handleRemoveStudent = async (classId: string, studentId: string) => {
    try {
      await api.delete(`/api/classes/${classId}/students/${studentId}`);
      toast.success('Đã gỡ học sinh khỏi lớp');
      setSelectedClass((prev) =>
        prev ? { ...prev, students: (prev.students || []).filter((s) => s.id !== studentId) } : null
      );
      loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể gỡ học sinh');
    }
  };

  const handleResetStudentPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetStudentTarget) return;
    try {
      await api.post(
        `/api/classes/${resetStudentTarget.classId}/students/${resetStudentTarget.student.id}/reset-password`,
        { new_password: newStudentPw, password: newStudentPw }
      );
      toast.success(`Đã đặt lại mật khẩu cho ${resetStudentTarget.student.full_name || resetStudentTarget.student.username}`);
      setResetStudentTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi đặt lại mật khẩu');
    }
  };

  const handleDeleteClass = async () => {
    if (!deleteClass) return;
    try {
      await api.delete(`/api/classes/${deleteClass.id}`);
      toast.success('Đã xóa lớp học');
      setClasses((prev) => prev.filter((c) => c.id !== deleteClass.id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi xóa lớp học');
    } finally {
      setDeleteClass(null);
    }
  };

  const handleCreateBankQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/question-bank', {
        content: bankContent.trim(),
        options: bankOptions.map((o) => o.trim()),
        correct_index: bankCorrect,
        topic_tag: bankTopic.trim(),
        difficulty: bankDiff,
        explanation: bankExp.trim(),
      });
      toast.success('Đã thêm câu hỏi vào ngân hàng!');
      setShowBankModal(false);
      setBankContent('');
      setBankOptions(['', '', '', '']);
      setBankCorrect(0);
      setBankTopic('');
      setBankExp('');
      loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi lưu câu hỏi');
    }
  };

  const handleDeleteBankQuestion = async () => {
    if (!deleteBankItem) return;
    try {
      await api.delete(`/api/question-bank/${deleteBankItem.id}`);
      toast.success('Đã xóa câu hỏi khỏi ngân hàng');
      setBank((prev) => prev.filter((q) => q.id !== deleteBankItem.id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi xóa câu hỏi');
    } finally {
      setDeleteBankItem(null);
    }
  };

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">Không gian Giáo viên</h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Quản lý đề thi Azota-Plus, lớp học và ngân hàng câu hỏi KaTeX.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setShowCreateClass(true)} className="btn-secondary text-xs">
              <Users className="h-3.5 w-3.5" /> Tạo lớp mới
            </button>
            <Link to="/exams/new" className="btn-accent text-xs">
              <FilePlus2 className="h-3.5 w-3.5" /> Tạo đề thi mới
            </Link>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-zinc-200 dark:border-zinc-800">
          {[
            { id: 'exams' as Tab, label: `Đề thi (${exams.length})`, icon: FilePlus2 },
            { id: 'classes' as Tab, label: `Lớp học (${classes.length})`, icon: Users },
            { id: 'bank' as Tab, label: `Ngân hàng câu hỏi (${bank.length})`, icon: BookMarked },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                  tab === item.id
                    ? 'border-accent-600 text-accent-600 dark:border-accent-400 dark:text-accent-400'
                    : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </div>

        {loading ? (
          <SkeletonCardGrid count={4} cols="md:grid-cols-2" />
        ) : tab === 'exams' ? (
          exams.length === 0 ? (
            <EmptyState
              icon={FilePlus2}
              title="Chưa có đề thi nào"
              description="Tạo đề bằng AI, tải file DOCX/PDF/TXT bóc tách nhanh bằng WASM hoặc tự soạn thủ công."
              action={
                <Link to="/exams/new" className="btn-accent">
                  <Plus className="h-4 w-4" /> Tạo đề thi đầu tiên
                </Link>
              }
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {exams.map((exam) => {
                const shareUrl = `${window.location.origin}/exam/${exam.share_code}`;
                return (
                  <div key={exam.id} className="card flex flex-col justify-between p-5">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="badge-accent font-mono tracking-wider">{exam.share_code}</span>
                          <button
                            type="button"
                            onClick={() => handleToggleExamPublish(exam)}
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                              exam.is_published !== false
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : 'border-zinc-200 bg-zinc-100 text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400'
                            }`}
                            title="Nhấn để bật/tắt phát hành đề (Optimistic UI)"
                          >
                            {exam.is_published !== false ? 'Đang mở' : 'Tạm đóng'}
                          </button>
                        </div>
                        <span className="text-xs text-zinc-500">{formatDateTime(exam.created_at)}</span>
                      </div>
                      <h3 className="mt-2.5 text-base font-semibold text-zinc-900 dark:text-zinc-100">{exam.title}</h3>
                      <div className="mt-2 flex flex-wrap gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                        <span>{exam.question_count ?? exam.questions?.length ?? 0} câu</span>
                        <span>•</span>
                        <span>{exam.duration_minutes ?? exam.settings?.duration_minutes ?? 45} phút</span>
                        <span>•</span>
                        <span>{exam.submission_count ?? 0} lượt nộp</span>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-zinc-200 pt-3.5 dark:border-zinc-800">
                      <button
                        type="button"
                        onClick={() => copyText(shareUrl, 'liên kết thi')}
                        className="btn-secondary px-2.5 py-1.5 text-xs"
                      >
                        <Copy className="h-3.5 w-3.5" /> Link
                      </button>
                      <button
                        type="button"
                        onClick={() => setQrExam(exam)}
                        className="btn-secondary px-2.5 py-1.5 text-xs"
                      >
                        <QrCode className="h-3.5 w-3.5" /> QR
                      </button>
                      <Link to={`/exams/${exam.id}/analytics`} className="btn-primary px-2.5 py-1.5 text-xs">
                        <BarChart3 className="h-3.5 w-3.5" /> Phân tích
                      </Link>
                      <Link to={`/exams/${exam.id}/edit`} className="btn-ghost px-2 py-1.5 text-xs" title="Sửa đề">
                        <Edit3 className="h-3.5 w-3.5" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleDuplicateExam(exam)}
                        className="btn-ghost px-2 py-1.5 text-xs"
                        title="Nhân bản"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteExam(exam)}
                        className="btn-ghost px-2 py-1.5 text-xs text-rose-600 dark:text-rose-400"
                        title="Xóa đề"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : tab === 'classes' ? (
          classes.length === 0 ? (
            <EmptyState
              icon={Users}
              title="Chưa có lớp học nào"
              description="Tạo lớp để cấp mã tham gia 6 ký tự và quản lý danh sách học sinh."
              action={
                <button type="button" onClick={() => setShowCreateClass(true)} className="btn-accent">
                  <Plus className="h-4 w-4" /> Tạo lớp học
                </button>
              }
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {classes.map((cls) => (
                <div key={cls.id} className="card flex flex-col justify-between p-5">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      {renamingClassId === cls.id ? (
                        <form
                          className="flex flex-1 gap-1.5"
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleRenameClass(cls);
                          }}
                        >
                          <input
                            className="input py-1 text-sm"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            autoFocus
                            onBlur={() => handleRenameClass(cls)}
                          />
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingClassId(cls.id);
                            setRenameDraft(cls.name);
                          }}
                          className="text-left text-base font-semibold text-zinc-900 hover:text-accent-600 dark:text-zinc-100 dark:hover:text-accent-400"
                          title="Nhấn để đổi tên nhanh (Optimistic UI)"
                        >
                          {cls.name}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteClass(cls)}
                        className="rounded p-1 text-zinc-400 hover:text-rose-600"
                        title="Xóa lớp"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <p className="mt-1 text-xs text-zinc-500">
                      {[cls.subject, cls.grade].filter(Boolean).join(' • ') || 'Lớp học chung'}
                    </p>
                    <div className="mt-3 flex items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950">
                      <span className="font-mono text-sm font-semibold tracking-widest">{cls.join_code}</span>
                      <button
                        type="button"
                        onClick={() => copyText(cls.join_code, 'mã lớp')}
                        className="text-xs font-medium text-accent-600 hover:underline dark:text-accent-400"
                      >
                        Sao chép
                      </button>
                    </div>
                  </div>
                  <div className="mt-4 flex items-center justify-between text-xs">
                    <span className="text-zinc-500">{cls.student_count ?? cls.students?.length ?? 0} học sinh</span>
                    <button
                      type="button"
                      onClick={() => openClassDetail(cls)}
                      className="font-semibold text-accent-600 hover:underline dark:text-accent-400"
                    >
                      Quản lý học sinh →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          <div className="space-y-4">
            <div className="flex justify-end">
              <button type="button" onClick={() => setShowBankModal(true)} className="btn-primary text-xs">
                <Plus className="h-3.5 w-3.5" /> Thêm câu hỏi vào ngân hàng
              </button>
            </div>
            {bank.length === 0 ? (
              <EmptyState icon={BookMarked} title="Ngân hàng câu hỏi đang trống" />
            ) : (
              <div className="space-y-3">
                {bank.map((q, idx) => (
                  <div key={q.id} className="card p-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="badge-neutral font-mono">#{idx + 1}</span>
                        {q.difficulty && <span className="badge-accent">{difficultyLabel(q.difficulty)}</span>}
                        {q.topic_tag && <span className="badge-neutral">{q.topic_tag}</span>}
                      </div>
                      <button
                        type="button"
                        onClick={() => setDeleteBankItem(q)}
                        className="rounded p-1 text-zinc-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <MathText text={q.content} block className="text-sm font-medium text-zinc-900 dark:text-zinc-100" />
                    <div className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
                      {q.options.map((o, oi) => (
                        <div
                          key={oi}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                            q.correct_index === oi
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                              : 'border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400'
                          }`}
                        >
                          <strong className="mr-1 font-mono">{optionLetter(oi)}.</strong>
                          <MathText text={o} />
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create Class Modal */}
      {showCreateClass && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4" onClick={() => setShowCreateClass(false)}>
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Tạo lớp học mới</h3>
              <button type="button" onClick={() => setShowCreateClass(false)} className="rounded p-1 text-zinc-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateClass} className="space-y-3">
              <div>
                <label className="label">Tên lớp</label>
                <input className="input" value={newClassName} onChange={(e) => setNewClassName(e.target.value)} placeholder="10A1 — Vật lý" required />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Môn học</label>
                  <input className="input" value={newClassSubject} onChange={(e) => setNewClassSubject(e.target.value)} placeholder="Vật lý" />
                </div>
                <div>
                  <label className="label">Khối</label>
                  <input className="input" value={newClassGrade} onChange={(e) => setNewClassGrade(e.target.value)} placeholder="10" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreateClass(false)} className="btn-secondary">
                  Hủy
                </button>
                <button type="submit" className="btn-accent">
                  Tạo lớp
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Class Detail / Students Modal */}
      {selectedClass && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4" onClick={() => setSelectedClass(null)}>
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h3 className="text-lg font-semibold">{selectedClass.name}</h3>
                <p className="text-xs text-zinc-500">
                  Mã tham gia: <strong className="font-mono">{selectedClass.join_code}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setSelectedClass(null)} className="rounded p-1 text-zinc-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            {(selectedClass.students || []).length === 0 ? (
              <p className="py-8 text-center text-sm text-zinc-500">Chưa có học sinh nào trong lớp này.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-500 dark:border-zinc-800">
                    <th className="pb-2">Học sinh</th>
                    <th className="pb-2">Tài khoản</th>
                    <th className="pb-2 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {(selectedClass.students || []).map((st) => (
                    <tr key={st.id}>
                      <td className="py-2.5 font-medium">{st.full_name || st.username}</td>
                      <td className="py-2.5 font-mono text-zinc-500">{st.username}</td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setResetStudentTarget({ classId: selectedClass.id, student: st });
                              setNewStudentPw('HocSinh@123');
                            }}
                            className="btn-secondary px-2 py-1 text-[11px]"
                          >
                            <KeyRound className="h-3 w-3" /> Reset MK
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveStudent(selectedClass.id, st.id)}
                            className="btn-ghost px-2 py-1 text-[11px] text-rose-600"
                          >
                            Gỡ
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Reset Student Password Modal */}
      {resetStudentTarget && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-zinc-950/60 p-4" onClick={() => setResetStudentTarget(null)}>
          <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-semibold">Đặt lại mật khẩu học sinh</h3>
            <p className="mt-1 text-xs text-zinc-500">
              {resetStudentTarget.student.full_name || resetStudentTarget.student.username}
            </p>
            <form onSubmit={handleResetStudentPassword} className="mt-4 space-y-3">
              <input className="input font-mono" value={newStudentPw} onChange={(e) => setNewStudentPw(e.target.value)} minLength={6} required />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setResetStudentTarget(null)} className="btn-secondary">
                  Hủy
                </button>
                <button type="submit" className="btn-primary">
                  Cập nhật
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Question Bank Modal */}
      {showBankModal && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4" onClick={() => setShowBankModal(false)}>
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-4 text-base font-semibold">Thêm câu hỏi vào ngân hàng</h3>
            <form onSubmit={handleCreateBankQuestion} className="space-y-3">
              <div>
                <label className="label">Nội dung câu hỏi (hỗ trợ KaTeX $...$)</label>
                <textarea className="input min-h-[80px]" value={bankContent} onChange={(e) => setBankContent(e.target.value)} required />
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {bankOptions.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setBankCorrect(idx)}
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-semibold ${
                        bankCorrect === idx ? 'border-emerald-500 bg-emerald-600 text-white' : 'border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800'
                      }`}
                    >
                      {optionLetter(idx)}
                    </button>
                    <input
                      className="input"
                      value={opt}
                      onChange={(e) => {
                        const next = [...bankOptions];
                        next[idx] = e.target.value;
                        setBankOptions(next);
                      }}
                      placeholder={`Phương án ${optionLetter(idx)}`}
                      required
                    />
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Chủ đề</label>
                  <input className="input" value={bankTopic} onChange={(e) => setBankTopic(e.target.value)} placeholder="Động lực học" />
                </div>
                <div>
                  <label className="label">Độ khó</label>
                  <select className="input" value={bankDiff} onChange={(e) => setBankDiff(e.target.value as Difficulty)}>
                    <option value="easy">Cơ bản</option>
                    <option value="medium">Thông hiểu</option>
                    <option value="hard">Vận dụng</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="label">Lời giải (tùy chọn)</label>
                <input className="input" value={bankExp} onChange={(e) => setBankExp(e.target.value)} />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowBankModal(false)} className="btn-secondary">
                  Hủy
                </button>
                <button type="submit" className="btn-accent">
                  Lưu câu hỏi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <QrModal
        open={Boolean(qrExam)}
        title={qrExam?.title || ''}
        shareCode={qrExam?.share_code || ''}
        url={qrExam ? `${window.location.origin}/exam/${qrExam.share_code}` : ''}
        subtitle="Học sinh quét mã QR hoặc nhập mã chia sẻ để vào phòng thi"
        onClose={() => setQrExam(null)}
      />

      <ConfirmModal
        open={Boolean(deleteExam)}
        title="Xóa đề thi?"
        description={`Xóa vĩnh viễn đề "${deleteExam?.title || ''}"?`}
        confirmLabel="Xóa đề"
        onConfirm={handleDeleteExam}
        onClose={() => setDeleteExam(null)}
      />
      <ConfirmModal
        open={Boolean(deleteClass)}
        title="Xóa lớp học?"
        description={`Xóa lớp "${deleteClass?.name || ''}"?`}
        confirmLabel="Xóa lớp"
        onConfirm={handleDeleteClass}
        onClose={() => setDeleteClass(null)}
      />
      <ConfirmModal
        open={Boolean(deleteBankItem)}
        title="Xóa câu hỏi?"
        description="Câu hỏi sẽ bị xóa khỏi ngân hàng câu hỏi của bạn."
        confirmLabel="Xóa"
        onConfirm={handleDeleteBankQuestion}
        onClose={() => setDeleteBankItem(null)}
      />
    </Layout>
  );
}
