import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  BookMarked,
  Copy,
  Edit3,
  FilePlus2,
  FileSpreadsheet,
  KeyRound,
  Lock,
  Plus,
  Printer,
  QrCode,
  Search,
  Trash2,
  Unlock,
  UserPlus,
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
import { api, exportExamPrint } from '@/lib/api';
import { readSpreadsheetAsCsv, triggerDownload } from '@/lib/export';
import { difficultyLabel, formatDateTime, optionLetter } from '@/lib/format';
import type { ClassItem, Difficulty, Exam, Question, User } from '@/types';

type Tab = 'exams' | 'classes' | 'students' | 'bank';

interface TeacherStats {
  total_classes: number;
  total_students: number;
  active_students: number;
  total_exams: number;
  total_submissions: number;
  total_bank_questions: number;
}

interface TeacherStudentRow extends User {
  class_ids: string[];
  class_names: string[];
}

export function TeacherDashboardPage() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('exams');
  const [loading, setLoading] = useState(true);

  const [exams, setExams] = useState<Exam[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [bank, setBank] = useState<Question[]>([]);
  const [stats, setStats] = useState<TeacherStats | null>(null);
  const [students, setStudents] = useState<TeacherStudentRow[]>([]);
  const [studentClassFilter, setStudentClassFilter] = useState('');
  const [studentStatusFilter, setStudentStatusFilter] = useState<'all' | 'active' | 'locked'>('all');
  const [studentSearch, setStudentSearch] = useState('');
  const [printingExamId, setPrintingExamId] = useState<string | null>(null);

  // Teacher-scoped student modals
  const [showCreateStudent, setShowCreateStudent] = useState(false);
  const [createStuClassId, setCreateStuClassId] = useState('');
  const [createStuUsername, setCreateStuUsername] = useState('');
  const [createStuFullName, setCreateStuFullName] = useState('');
  const [createStuEmail, setCreateStuEmail] = useState('');
  const [createStuPassword, setCreateStuPassword] = useState('');
  const [showBulkStudent, setShowBulkStudent] = useState(false);
  const [bulkClassId, setBulkClassId] = useState('');
  const [bulkCsvText, setBulkCsvText] = useState('');
  const [bulkResult, setBulkResult] = useState<{
    created: number;
    skipped: number;
    errors: Array<{ row: number; username: string; message: string }>;
  } | null>(null);
  const [editStudentTarget, setEditStudentTarget] = useState<TeacherStudentRow | null>(null);
  const [editStuFullName, setEditStuFullName] = useState('');
  const [editStuEmail, setEditStuEmail] = useState('');

  // Modals
  const [qrExam, setQrExam] = useState<Exam | null>(null);
  const [deleteExam, setDeleteExam] = useState<Exam | null>(null);
  const [deleteClass, setDeleteClass] = useState<ClassItem | null>(null);
  const [deleteBankItem, setDeleteBankItem] = useState<Question | null>(null);

  // Class create / detail / rename
  const [showCreateClass, setShowCreateClass] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newClassSubject, setNewClassSubject] = useState('');
  const [newClassGrade, setNewClassGrade] = useState('');
  const [selectedClass, setSelectedClass] = useState<ClassItem | null>(null);
  const [renamingClassId, setRenamingClassId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Reset student password modal
  const [resetStudentTarget, setResetStudentTarget] = useState<{
    classId: string;
    student: User;
  } | null>(null);
  const [newStudentPw, setNewStudentPw] = useState('');

  // Question bank modal
  const [showBankModal, setShowBankModal] = useState(false);
  const [bankContent, setBankContent] = useState('');
  const [bankOptions, setBankOptions] = useState(['', '', '', '']);
  const [bankCorrect, setBankCorrect] = useState(0);
  const [bankTopic, setBankTopic] = useState('');
  const [bankDiff, setBankDiff] = useState<Difficulty>('medium');
  const [bankExp, setBankExp] = useState('');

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
    setExams((curr) =>
      curr.map((e) => (e.id === exam.id ? { ...e, is_published: nextPublished } : e))
    );
    try {
      await api.patch(`/api/exams/${exam.id}`, { is_published: nextPublished });
      toast.success(nextPublished ? 'Đã mở phát hành đề thi' : 'Đã tạm đóng đề thi');
    } catch {
      setExams(prev);
      toast.error('Không thể cập nhật trạng thái đề — đã hoàn tác.');
    }
  };

  const handlePrintExam = async (exam: Exam) => {
    setPrintingExamId(exam.id);
    try {
      const blob = await exportExamPrint(exam.id, 'docx');
      triggerDownload(blob, `de-in-giay-${exam.share_code || exam.id}.docx`);
      toast.success('Đã tải tệp Word đề in giấy chuẩn Bộ GD&ĐT!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không xuất được đề in giấy.');
    } finally {
      setPrintingExamId(null);
    }
  };

  const loadStudents = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (studentClassFilter) qs.set('class_id', studentClassFilter);
      if (studentStatusFilter === 'active') qs.set('is_active', 'true');
      if (studentStatusFilter === 'locked') qs.set('is_active', 'false');
      if (studentSearch.trim()) qs.set('search', studentSearch.trim());
      const res = await api.get<TeacherStudentRow[]>(`/api/teacher/students?${qs.toString()}`);
      setStudents(Array.isArray(res) ? res : []);
    } catch {
      setStudents([]);
    }
  }, [studentClassFilter, studentStatusFilter, studentSearch]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [eRes, cRes, bRes, sRes] = await Promise.allSettled([
        api.get<Exam[] | { exams?: Exam[] }>('/api/exams'),
        api.get<ClassItem[] | { classes?: ClassItem[] }>('/api/classes'),
        api.get<Question[] | { questions?: Question[] }>('/api/question-bank'),
        api.get<TeacherStats>('/api/teacher/stats'),
      ]);
      if (eRes.status === 'fulfilled') {
        setExams(Array.isArray(eRes.value) ? eRes.value : eRes.value?.exams || []);
      }
      if (cRes.status === 'fulfilled') {
        const list = Array.isArray(cRes.value) ? cRes.value : cRes.value?.classes || [];
        setClasses(list);
        if (list.length > 0) {
          setCreateStuClassId((prev) => prev || list[0].id);
          setBulkClassId((prev) => prev || list[0].id);
        }
      }
      if (bRes.status === 'fulfilled') {
        setBank(Array.isArray(bRes.value) ? bRes.value : bRes.value?.questions || []);
      }
      if (sRes.status === 'fulfilled') setStats(sRes.value);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (tab === 'students') {
      const t = setTimeout(loadStudents, 150);
      return () => clearTimeout(t);
    }
  }, [tab, loadStudents]);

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
    if (newStudentPw.trim().length < 6) {
      toast.warning('Mật khẩu mới cần ít nhất 6 ký tự.');
      return;
    }
    try {
      const endpoint = resetStudentTarget.classId
        ? `/api/classes/${resetStudentTarget.classId}/students/${resetStudentTarget.student.id}/reset-password`
        : `/api/teacher/students/${resetStudentTarget.student.id}/reset-password`;
      await api.post(endpoint, { new_password: newStudentPw.trim(), password: newStudentPw.trim() });
      toast.success(
        `Đã đặt lại mật khẩu cho ${resetStudentTarget.student.full_name || resetStudentTarget.student.username}`
      );
      setResetStudentTarget(null);
      setNewStudentPw('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi đặt lại mật khẩu');
    }
  };

  const handleCreateStudentInClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createStuClassId) {
      toast.warning('Vui lòng chọn lớp học trước.');
      return;
    }
    if (createStuPassword.trim().length < 6) {
      toast.warning('Mật khẩu khởi tạo cần ít nhất 6 ký tự.');
      return;
    }
    try {
      await api.post(`/api/teacher/classes/${createStuClassId}/students`, {
        username: createStuUsername.trim(),
        full_name: createStuFullName.trim(),
        email: createStuEmail.trim(),
        password: createStuPassword.trim(),
      });
      toast.success('Đã tạo tài khoản học sinh và thêm vào lớp!');
      setShowCreateStudent(false);
      setCreateStuUsername('');
      setCreateStuFullName('');
      setCreateStuEmail('');
      setCreateStuPassword('');
      await Promise.all([loadAll(), loadStudents()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể tạo tài khoản học sinh.');
    }
  };

  const handleBulkFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const csv = await readSpreadsheetAsCsv(file);
      setBulkCsvText(csv);
      toast.success(`Đã đọc tệp "${file.name}" — kiểm tra rồi bấm Nhập danh sách.`);
    } catch {
      toast.error('Không đọc được tệp CSV/Excel.');
    } finally {
      e.target.value = '';
    }
  };

  const handleBulkImportStudents = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkClassId) {
      toast.warning('Vui lòng chọn lớp học nhận danh sách học sinh.');
      return;
    }
    const lines = bulkCsvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed = lines
      .filter((line, idx) => !(idx === 0 && /username|tai.?khoan/i.test(line)))
      .map((line) => {
        const parts = line.split(/[,;\t]/).map((s) => s.trim().replace(/^"|"$/g, ''));
        return {
          username: parts[0] || '',
          full_name: parts[1] || parts[0] || '',
          email: parts[2] || '',
          password: parts[3] || '',
        };
      })
      .filter((item) => item.username);
    if (parsed.length === 0) {
      toast.warning('Chưa có dòng dữ liệu học sinh hợp lệ.');
      return;
    }
    try {
      const res = await api.post<{
        created: number;
        skipped: number;
        errors: Array<{ row: number; username: string; message: string }>;
      }>(`/api/teacher/classes/${bulkClassId}/students/bulk`, { students: parsed });
      setBulkResult(res);
      toast.success(`Đã tạo & thêm ${res.created} học sinh (bỏ qua ${res.skipped}).`);
      await Promise.all([loadAll(), loadStudents()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi nhập hàng loạt học sinh.');
    }
  };

  const handleToggleStudentActive = async (stu: TeacherStudentRow) => {
    const nextActive = !stu.is_active;
    try {
      await api.patch(`/api/teacher/students/${stu.id}`, { is_active: nextActive });
      toast.success(
        nextActive ? `Đã mở khóa tài khoản ${stu.username}` : `Đã khóa tài khoản ${stu.username}`
      );
      await Promise.all([loadAll(), loadStudents()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không cập nhật được trạng thái tài khoản.');
    }
  };

  const handleSaveEditStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editStudentTarget) return;
    try {
      await api.patch(`/api/teacher/students/${editStudentTarget.id}`, {
        full_name: editStuFullName.trim(),
        email: editStuEmail.trim(),
      });
      toast.success('Đã cập nhật thông tin học sinh!');
      setEditStudentTarget(null);
      await loadStudents();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không cập nhật được thông tin.');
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
            <h1 className="text-2xl font-semibold text-ink">Không gian Giáo viên</h1>
            <p className="mt-1 text-sm text-ink-muted">
              Quản lý đề thi A50, lớp học, học sinh và ngân hàng câu hỏi của bạn.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                if (classes.length === 0) {
                  toast.warning('Hãy tạo ít nhất 1 lớp học trước khi tạo học sinh.');
                  setShowCreateClass(true);
                  return;
                }
                setCreateStuPassword('');
                setShowCreateStudent(true);
              }}
              className="btn-secondary text-xs"
            >
              <UserPlus className="h-3.5 w-3.5" /> Tạo học sinh
            </button>
            <button
              type="button"
              onClick={() => setShowCreateClass(true)}
              className="btn-secondary text-xs"
            >
              <Users className="h-3.5 w-3.5" /> Tạo lớp mới
            </button>
            <Link to="/exams/new" className="btn-accent text-xs">
              <FilePlus2 className="h-3.5 w-3.5" /> Tạo đề thi mới
            </Link>
          </div>
        </div>

        {/* Scoped KPI Summary */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: 'Lớp phụ trách', value: stats?.total_classes ?? classes.length },
            {
              label: 'Học sinh trong lớp',
              value: stats ? `${stats.active_students}/${stats.total_students}` : '0',
            },
            { label: 'Đề thi đã tạo', value: stats?.total_exams ?? exams.length },
            { label: 'Lượt nộp bài', value: stats?.total_submissions ?? 0 },
          ].map((kpi) => (
            <div key={kpi.label} className="card p-4">
              <p className="text-xs text-ink-muted">{kpi.label}</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-ink">{kpi.value}</p>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-line">
          {[
            { id: 'exams' as Tab, label: `Đề thi (${exams.length})`, icon: FilePlus2 },
            { id: 'classes' as Tab, label: `Lớp học (${classes.length})`, icon: Users },
            {
              id: 'students' as Tab,
              label: `Học sinh lớp tôi (${stats?.total_students ?? students.length})`,
              icon: UserPlus,
            },
            { id: 'bank' as Tab, label: `Câu hỏi nhanh (${bank.length})`, icon: BookMarked },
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
                    : 'border-transparent text-ink-muted hover:text-ink'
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
              description="Nhập nhanh từ Word/Excel/PDF, sinh đề bằng AI hoặc soạn mới chuẩn A50."
              action={
                <Link to="/exams/new" className="btn-accent">
                  <Plus className="h-4 w-4" /> Tạo đề thi đầu tiên
                </Link>
              }
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {exams.map((exam) => {
                const shareUrl = `${window.location.origin}/exam/${encodeURIComponent(exam.share_code)}`;
                const duration = exam.duration_minutes ?? exam.settings?.duration_minutes ?? 45;
                return (
                  <div key={exam.id} className="card flex flex-col justify-between p-5">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="badge-accent max-w-[200px] truncate font-mono tracking-wider">
                            {exam.share_code}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleToggleExamPublish(exam)}
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                              exam.is_published !== false
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : 'border-line bg-surface-muted text-ink-muted'
                            }`}
                            title="Nhấn để bật hoặc tạm đóng đề thi"
                          >
                            {exam.is_published !== false ? 'Đang mở' : 'Tạm đóng'}
                          </button>
                        </div>
                        <span className="text-xs text-ink-muted">
                          {formatDateTime(exam.created_at)}
                        </span>
                      </div>
                      <h3 className="mt-2.5 text-base font-semibold text-ink">{exam.title}</h3>
                      <div className="mt-2 flex flex-wrap gap-2 text-xs text-ink-muted">
                        <span>{exam.question_count ?? exam.questions?.length ?? 0} câu</span>
                        <span>•</span>
                        <span>{duration === 0 ? 'Không giới hạn' : `${duration} phút`}</span>
                        <span>•</span>
                        <span>{exam.submission_count ?? 0} lượt nộp</span>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-line pt-3.5">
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
                      <Link
                        to={`/exams/${exam.id}/analytics`}
                        className="btn-primary px-2.5 py-1.5 text-xs"
                      >
                        <BarChart3 className="h-3.5 w-3.5" /> Phân tích
                      </Link>
                      <button
                        type="button"
                        onClick={() => handlePrintExam(exam)}
                        disabled={printingExamId === exam.id}
                        className="btn-ghost px-2 py-1.5 text-xs"
                        title="Xuất đề in giấy (.docx)"
                      >
                        <Printer className="h-3.5 w-3.5" />
                      </button>
                      <Link
                        to={`/exams/${exam.id}/edit`}
                        className="btn-ghost px-2 py-1.5 text-xs"
                        title="Sửa đề"
                      >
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
              description="Tạo lớp để cấp mã tham gia, giao bài giảng tương tác và quản lý học sinh."
              action={
                <button
                  type="button"
                  onClick={() => setShowCreateClass(true)}
                  className="btn-accent"
                >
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
                          className="text-left text-base font-semibold text-ink hover:text-accent-600 dark:hover:text-accent-400"
                          title="Nhấn để đổi tên nhanh"
                        >
                          {cls.name}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteClass(cls)}
                        className="rounded p-1 text-ink-muted hover:text-rose-600"
                        title="Xóa lớp"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">
                      {[cls.subject, cls.grade_level || cls.grade].filter(Boolean).join(' • ') ||
                        'Lớp học chung'}
                    </p>
                    <div className="mt-3 flex items-center justify-between rounded-lg border border-line bg-surface-muted/60 px-3 py-2">
                      <span className="truncate font-mono text-sm font-semibold tracking-wider text-ink">
                        {cls.join_code}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText(cls.join_code, 'mã lớp')}
                        className="shrink-0 text-xs font-medium text-accent-600 hover:underline dark:text-accent-400"
                      >
                        Sao chép
                      </button>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-ink-muted">
                      {cls.student_count ?? cls.students?.length ?? 0} học sinh
                    </span>
                    <div className="flex items-center gap-3">
                      <Link
                        to={`/classes/${cls.id}`}
                        className="font-medium text-ink-secondary hover:underline"
                      >
                        Vào lớp học
                      </Link>
                      <button
                        type="button"
                        onClick={() => openClassDetail(cls)}
                        className="font-semibold text-accent-600 hover:underline dark:text-accent-400"
                      >
                        Danh sách HS →
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : tab === 'students' ? (
          <div className="space-y-4">
            <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex flex-1 flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] flex-1">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-ink-muted" />
                  <input
                    className="input py-1.5 pl-8 text-xs"
                    placeholder="Tìm tên, tài khoản hoặc email học sinh..."
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                  />
                </div>
                <select
                  className="input w-auto py-1.5 text-xs"
                  value={studentClassFilter}
                  onChange={(e) => setStudentClassFilter(e.target.value)}
                >
                  <option value="">Tất cả lớp của tôi</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  className="input w-auto py-1.5 text-xs"
                  value={studentStatusFilter}
                  onChange={(e) =>
                    setStudentStatusFilter(e.target.value as 'all' | 'active' | 'locked')
                  }
                >
                  <option value="all">Mọi trạng thái</option>
                  <option value="active">Đang hoạt động</option>
                  <option value="locked">Đã khóa</option>
                </select>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (classes.length === 0) {
                      toast.warning('Tạo lớp học trước khi nhập học sinh.');
                      setShowCreateClass(true);
                      return;
                    }
                    setBulkResult(null);
                    setShowBulkStudent(true);
                  }}
                  className="btn-secondary text-xs"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" /> Nhập CSV / Excel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (classes.length === 0) {
                      toast.warning('Tạo lớp học trước khi tạo học sinh.');
                      setShowCreateClass(true);
                      return;
                    }
                    setCreateStuPassword('');
                    setShowCreateStudent(true);
                  }}
                  className="btn-accent text-xs"
                >
                  <UserPlus className="h-3.5 w-3.5" /> Tạo học sinh
                </button>
              </div>
            </div>

            {students.length === 0 ? (
              <EmptyState
                icon={Users}
                title="Chưa có học sinh nào trong lớp"
                description="Thêm học sinh trực tiếp, nhập tệp CSV/Excel hoặc chia sẻ mã lớp cho học sinh tham gia."
              />
            ) : (
              <div className="card overflow-x-auto p-4">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-line text-ink-muted">
                      <th className="pb-2 pr-3">Học sinh</th>
                      <th className="pb-2 pr-3">Tài khoản / Email</th>
                      <th className="pb-2 pr-3">Lớp học</th>
                      <th className="pb-2 pr-3">Trạng thái</th>
                      <th className="pb-2 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {students.map((stu) => (
                      <tr key={stu.id}>
                        <td className="py-2.5 pr-3 font-medium text-ink">
                          {stu.full_name || stu.username}
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="font-mono text-ink-secondary">{stu.username}</div>
                          {stu.email && <div className="text-[11px] text-ink-muted">{stu.email}</div>}
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="flex flex-wrap gap-1">
                            {(stu.class_names || []).map((cn, idx) => (
                              <span key={idx} className="badge-neutral text-[10px]">
                                {cn}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={
                              stu.is_active ? 'badge-success text-[10px]' : 'badge-danger text-[10px]'
                            }
                          >
                            {stu.is_active ? 'Hoạt động' : 'Đã khóa'}
                          </span>
                        </td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditStudentTarget(stu);
                                setEditStuFullName(stu.full_name || '');
                                setEditStuEmail(stu.email || '');
                              }}
                              className="btn-secondary px-2 py-1 text-[11px]"
                            >
                              <Edit3 className="h-3 w-3" /> Sửa
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setResetStudentTarget({ classId: stu.class_ids?.[0] || '', student: stu });
                                setNewStudentPw('');
                              }}
                              className="btn-secondary px-2 py-1 text-[11px]"
                            >
                              <KeyRound className="h-3 w-3" /> Đổi MK
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleStudentActive(stu)}
                              className={`btn-ghost px-2 py-1 text-[11px] ${
                                stu.is_active ? 'text-amber-600' : 'text-emerald-600'
                              }`}
                            >
                              {stu.is_active ? (
                                <Lock className="h-3 w-3" />
                              ) : (
                                <Unlock className="h-3 w-3" />
                              )}
                              {stu.is_active ? 'Khóa' : 'Mở'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link to="/banks" className="btn-secondary text-xs">
                <BookMarked className="h-3.5 w-3.5" /> Mở Ngân hàng & Ma trận đầy đủ
              </Link>
              <button
                type="button"
                onClick={() => setShowBankModal(true)}
                className="btn-primary text-xs"
              >
                <Plus className="h-3.5 w-3.5" /> Thêm câu hỏi nhanh
              </button>
            </div>
            {bank.length === 0 ? (
              <EmptyState
                icon={BookMarked}
                title="Chưa có câu hỏi lưu nhanh"
                description="Thêm câu hỏi trực tiếp hoặc mở mục Ngân hàng & Ma trận để nhập hàng loạt từ tệp."
              />
            ) : (
              <div className="space-y-3">
                {bank.map((q, idx) => (
                  <div key={q.id} className="card p-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="badge-neutral font-mono">#{idx + 1}</span>
                        {q.difficulty && (
                          <span className="badge-accent">{difficultyLabel(q.difficulty)}</span>
                        )}
                        {q.topic_tag && <span className="badge-neutral">{q.topic_tag}</span>}
                      </div>
                      <button
                        type="button"
                        onClick={() => setDeleteBankItem(q)}
                        className="rounded p-1 text-ink-muted hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <MathText text={q.content} block className="reading-prose font-medium text-ink" />
                    <div className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
                      {(q.options || []).map((o, oi) => (
                        <div
                          key={oi}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                            q.correct_index === oi
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                              : 'border-line bg-surface-muted/40 text-ink-secondary'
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
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4"
          onClick={() => setShowCreateClass(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-line bg-surface p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold text-ink">Tạo lớp học mới</h3>
              <button
                type="button"
                onClick={() => setShowCreateClass(false)}
                className="rounded p-1 text-ink-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateClass} className="space-y-3">
              <div>
                <label className="label">Tên lớp</label>
                <input
                  className="input"
                  value={newClassName}
                  onChange={(e) => setNewClassName(e.target.value)}
                  placeholder="10A1 — Vật lý"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Môn học</label>
                  <input
                    className="input"
                    value={newClassSubject}
                    onChange={(e) => setNewClassSubject(e.target.value)}
                    placeholder="Vật lý"
                  />
                </div>
                <div>
                  <label className="label">Khối</label>
                  <input
                    className="input"
                    value={newClassGrade}
                    onChange={(e) => setNewClassGrade(e.target.value)}
                    placeholder="Lớp 10"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateClass(false)}
                  className="btn-secondary"
                >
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
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4"
          onClick={() => setSelectedClass(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-line bg-surface p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h3 className="text-lg font-semibold text-ink">{selectedClass.name}</h3>
                <p className="text-xs text-ink-muted">
                  Mã tham gia: <strong className="font-mono">{selectedClass.join_code}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClass(null)}
                className="rounded p-1 text-ink-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {(selectedClass.students || []).length === 0 ? (
              <p className="py-8 text-center text-sm text-ink-muted">
                Chưa có học sinh nào trong lớp này.
              </p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-ink-muted">
                    <th className="pb-2">Học sinh</th>
                    <th className="pb-2">Tài khoản</th>
                    <th className="pb-2 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {(selectedClass.students || []).map((st) => (
                    <tr key={st.id}>
                      <td className="py-2.5 font-medium text-ink">{st.full_name || st.username}</td>
                      <td className="py-2.5 font-mono text-ink-muted">{st.username}</td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setResetStudentTarget({ classId: selectedClass.id, student: st });
                              setNewStudentPw('');
                            }}
                            className="btn-secondary px-2 py-1 text-[11px]"
                          >
                            <KeyRound className="h-3 w-3" /> Đổi MK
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

      {/* Create Student Modal */}
      {showCreateStudent && (
        <div
          className="fixed inset-0 z-[88] flex items-center justify-center bg-zinc-950/50 p-4"
          onClick={() => setShowCreateStudent(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-line bg-surface p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold text-ink">Tạo tài khoản học sinh mới</h3>
              <button
                type="button"
                onClick={() => setShowCreateStudent(false)}
                className="rounded p-1 text-ink-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateStudentInClass} className="space-y-3">
              <div>
                <label className="label">Thêm vào lớp</label>
                <select
                  className="input"
                  value={createStuClassId}
                  onChange={(e) => setCreateStuClassId(e.target.value)}
                  required
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.join_code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Họ và tên</label>
                <input
                  className="input"
                  value={createStuFullName}
                  onChange={(e) => setCreateStuFullName(e.target.value)}
                  placeholder="Nhập họ và tên học sinh"
                  required
                />
              </div>
              <div>
                <label className="label">Tên đăng nhập</label>
                <input
                  className="input font-mono"
                  value={createStuUsername}
                  onChange={(e) => setCreateStuUsername(e.target.value)}
                  placeholder="Nhập tên tài khoản"
                  minLength={3}
                  required
                />
              </div>
              <div>
                <label className="label">Email (tùy chọn)</label>
                <input
                  type="email"
                  className="input"
                  value={createStuEmail}
                  onChange={(e) => setCreateStuEmail(e.target.value)}
                  placeholder="email@truong.edu.vn"
                />
              </div>
              <div>
                <label className="label">Mật khẩu khởi tạo (tối thiểu 6 ký tự)</label>
                <input
                  type="password"
                  className="input font-mono"
                  value={createStuPassword}
                  onChange={(e) => setCreateStuPassword(e.target.value)}
                  placeholder="Nhập mật khẩu ban đầu cho học sinh"
                  minLength={6}
                  required
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateStudent(false)}
                  className="btn-secondary"
                >
                  Hủy
                </button>
                <button type="submit" className="btn-accent">
                  Tạo & Thêm vào lớp
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Import Students Modal */}
      {showBulkStudent && (
        <div
          className="fixed inset-0 z-[88] flex items-center justify-center bg-zinc-950/50 p-4"
          onClick={() => setShowBulkStudent(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-line bg-surface p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-semibold text-ink">
                Nhập danh sách học sinh hàng loạt (CSV / Excel)
              </h3>
              <button
                type="button"
                onClick={() => setShowBulkStudent(false)}
                className="rounded p-1 text-ink-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleBulkImportStudents} className="space-y-3 text-xs">
              <div>
                <label className="label">Lớp học nhận học sinh</label>
                <select
                  className="input"
                  value={bulkClassId}
                  onChange={(e) => setBulkClassId(e.target.value)}
                  required
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.join_code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-ink-muted">
                  Mỗi dòng gồm: <code>tài_khoản, họ_tên, email, mật_khẩu</code> (nếu để trống mật khẩu, hệ thống sẽ tự tạo mật khẩu ngẫu nhiên an toàn).
                </p>
                <label className="btn-secondary cursor-pointer px-2.5 py-1 text-[11px]">
                  <FileSpreadsheet className="h-3.5 w-3.5" /> Chọn file CSV/XLSX
                  <input
                    type="file"
                    accept=".csv,.xlsx,.xls,.txt"
                    className="hidden"
                    onChange={handleBulkFileUpload}
                  />
                </label>
              </div>
              <textarea
                className="input min-h-[150px] font-mono text-xs"
                value={bulkCsvText}
                onChange={(e) => setBulkCsvText(e.target.value)}
                placeholder="ten_dang_nhap, Ho va Ten, email@truong.edu.vn, mat_khau_tam"
              />
              {bulkResult && (
                <div className="rounded-lg border border-line bg-surface-muted/50 p-3">
                  <p className="font-semibold text-ink">
                    Kết quả: tạo mới {bulkResult.created}, bỏ qua {bulkResult.skipped}.
                  </p>
                  {bulkResult.errors.slice(0, 8).map((er, i) => (
                    <p key={i} className="text-rose-600 dark:text-rose-400">
                      Dòng {er.row} ({er.username}): {er.message}
                    </p>
                  ))}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowBulkStudent(false)}
                  className="btn-secondary"
                >
                  Đóng
                </button>
                <button type="submit" className="btn-accent">
                  Nhập danh sách
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Student Info Modal */}
      {editStudentTarget && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-zinc-950/60 p-4"
          onClick={() => setEditStudentTarget(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-line bg-surface p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-ink">Cập nhật thông tin học sinh</h3>
            <p className="mt-0.5 font-mono text-xs text-ink-muted">{editStudentTarget.username}</p>
            <form onSubmit={handleSaveEditStudent} className="mt-4 space-y-3">
              <div>
                <label className="label">Họ và tên</label>
                <input
                  className="input"
                  value={editStuFullName}
                  onChange={(e) => setEditStuFullName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="label">Email</label>
                <input
                  type="email"
                  className="input"
                  value={editStuEmail}
                  onChange={(e) => setEditStuEmail(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditStudentTarget(null)}
                  className="btn-secondary"
                >
                  Hủy
                </button>
                <button type="submit" className="btn-primary">
                  Lưu
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Student Password Modal */}
      {resetStudentTarget && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-zinc-950/60 p-4"
          onClick={() => setResetStudentTarget(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-line bg-surface p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-ink">Đặt lại mật khẩu học sinh</h3>
            <p className="mt-1 text-xs text-ink-muted">
              {resetStudentTarget.student.full_name || resetStudentTarget.student.username}
            </p>
            <form onSubmit={handleResetStudentPassword} className="mt-4 space-y-3">
              <input
                type="password"
                className="input font-mono"
                value={newStudentPw}
                onChange={(e) => setNewStudentPw(e.target.value)}
                placeholder="Nhập mật khẩu mới (tối thiểu 6 ký tự)"
                minLength={6}
                required
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetStudentTarget(null)}
                  className="btn-secondary"
                >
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
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4"
          onClick={() => setShowBankModal(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-line bg-surface p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="mb-4 text-base font-semibold text-ink">Thêm câu hỏi vào ngân hàng</h3>
            <form onSubmit={handleCreateBankQuestion} className="space-y-3">
              <div>
                <label className="label">Nội dung câu hỏi (hỗ trợ công thức `$...$`)</label>
                <textarea
                  className="input min-h-[80px]"
                  value={bankContent}
                  onChange={(e) => setBankContent(e.target.value)}
                  required
                />
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {bankOptions.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setBankCorrect(idx)}
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-semibold ${
                        bankCorrect === idx
                          ? 'border-emerald-500 bg-emerald-600 text-white'
                          : 'border-line bg-surface-muted text-ink'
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
                  <input
                    className="input"
                    value={bankTopic}
                    onChange={(e) => setBankTopic(e.target.value)}
                    placeholder="Động lực học"
                  />
                </div>
                <div>
                  <label className="label">Độ khó</label>
                  <select
                    className="input"
                    value={bankDiff}
                    onChange={(e) => setBankDiff(e.target.value as Difficulty)}
                  >
                    <option value="easy">Cơ bản</option>
                    <option value="medium">Thông hiểu</option>
                    <option value="hard">Vận dụng</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="label">Lời giải (tùy chọn)</label>
                <input
                  className="input"
                  value={bankExp}
                  onChange={(e) => setBankExp(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowBankModal(false)}
                  className="btn-secondary"
                >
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
        url={qrExam ? `${window.location.origin}/exam/${encodeURIComponent(qrExam.share_code)}` : ''}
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
