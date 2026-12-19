import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import {
  BellRing,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  FileText,
  GraduationCap,
  KeyRound,
  MessageSquare,
  Pin,
  Plus,
  RefreshCw,
  Send,
  Settings,
  ShieldBan,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { EmptyState } from '@/components/EmptyState';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { Exam, User } from '@/types';

interface ClassroomItem {
  id: string;
  name: string;
  subject: string;
  grade: string;
  description: string;
  school_year?: string;
  join_code: string;
  join_mode?: 'AUTO_JOIN' | 'APPROVAL_REQUIRED';
  teacher_id: string;
  teacher_name: string;
  co_teacher_ids?: string[];
  student_ids: string[];
  pending_student_ids?: string[];
}

interface ClassPost {
  id: string;
  author_name: string;
  author_role: string;
  kind: 'ANNOUNCEMENT' | 'DIRECTIVE' | 'MATERIAL';
  title: string;
  content: string;
  is_pinned: boolean;
  allow_comments: boolean;
  require_ack: boolean;
  acknowledgements: Array<{ user_id: string; user_name: string; acked_at: string }>;
  comments: Array<{ id: string; user_name: string; user_role: string; content: string; created_at: string }>;
  created_at: string;
}

interface ClassAssignment {
  id: string;
  kind: 'EXAM' | 'ESSAY';
  title: string;
  description: string;
  exam_id?: string | null;
  exam_share_code?: string | null;
  max_score_centi: number;
  due_at?: string | null;
  allow_late: boolean;
  target_student_ids?: string[];
  rubric_criteria?: Array<{ id: string; description: string; max_score_centi: number }>;
  created_at: string;
}

interface ClassSubmission {
  id: string;
  assignment_id: string;
  student_id: string;
  student_name: string;
  content: string;
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'LATE' | 'GRADED';
  score_centi?: number | null;
  max_score_centi: number;
  ai_feedback?: string | null;
  teacher_comment?: string | null;
  submitted_at: string;
}

interface GradebookRow {
  student: User;
  cells: Array<{ assignment_id: string; status: string; score: number | null; max_score: number; submitted_at: string | null }>;
}

const POST_LABELS: Record<ClassPost['kind'], string> = {
  ANNOUNCEMENT: 'Thông báo',
  DIRECTIVE: 'Yêu cầu',
  MATERIAL: 'Tài liệu',
};

const CELL_BADGE: Record<string, { label: string; cls: string }> = {
  ON_TIME: { label: 'Đúng hạn', cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' },
  GRADED: { label: 'Đã chấm', cls: 'bg-accent-50 text-accent-700 dark:bg-accent-950/60 dark:text-accent-300' },
  LATE: { label: 'Nộp muộn', cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300' },
  NOT_SUBMITTED: { label: 'Chưa làm', cls: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300' },
  NOT_ASSIGNED: { label: 'Không giao', cls: 'bg-zinc-100 text-zinc-400 dark:bg-zinc-800' },
};

type Tab = 'feed' | 'assignments' | 'gradebook' | 'members';

export function ClassroomPage() {
  const { classId } = useParams<{ classId: string }>();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [classes, setClasses] = useState<ClassroomItem[]>([]);
  const [activeClass, setActiveClass] = useState<ClassroomItem | null>(null);
  const [tab, setTab] = useState<Tab>('feed');

  // Create / Join class
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSubject, setNewSubject] = useState('');
  const [newGrade, setNewGrade] = useState('');
  const [joinCode, setJoinCode] = useState('');

  // Feed state
  const [posts, setPosts] = useState<ClassPost[]>([]);
  const [postKind, setPostKind] = useState<ClassPost['kind']>('ANNOUNCEMENT');
  const [postTitle, setPostTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [postRequireAck, setPostRequireAck] = useState(false);
  const [postPinned, setPostPinned] = useState(false);
  const [commentDraft, setCommentDraft] = useState<Record<string, string>>({});
  const [ackModal, setAckModal] = useState<{ title: string; acked: Array<{ user_name: string }>; pending: User[]; total: number } | null>(null);

  // Assignments state
  const [assignments, setAssignments] = useState<ClassAssignment[]>([]);
  const [mySubs, setMySubs] = useState<Record<string, ClassSubmission>>({});
  const [myExams, setMyExams] = useState<Exam[]>([]);
  const [asgKind, setAsgKind] = useState<'EXAM' | 'ESSAY'>('EXAM');
  const [asgTitle, setAsgTitle] = useState('');
  const [asgDesc, setAsgDesc] = useState('');
  const [asgExamId, setAsgExamId] = useState('');
  const [asgDue, setAsgDue] = useState('');
  const [asgAllowLate, setAsgAllowLate] = useState(true);
  const [submitDraft, setSubmitDraft] = useState<Record<string, string>>({});
  const [reviewAsg, setReviewAsg] = useState<ClassAssignment | null>(null);
  const [asgSubs, setAsgSubs] = useState<ClassSubmission[]>([]);
  const [gradeDraft, setGradeDraft] = useState<Record<string, { score: string; comment: string }>>({});

  // Gradebook & Members
  const [gradeRows, setGradeRows] = useState<GradebookRow[]>([]);
  const [gbAssignments, setGbAssignments] = useState<ClassAssignment[]>([]);
  const [members, setMembers] = useState<{ teacher?: User; co_teachers: User[]; students: User[]; pending_students: User[]; banned_students: User[] }>({
    co_teachers: [],
    students: [],
    pending_students: [],
    banned_students: [],
  });

  const isTeacherRole = user?.role === 'TEACHER' || user?.role === 'ADMIN';
  const isManager =
    !!activeClass &&
    !!user &&
    (user.role === 'ADMIN' || activeClass.teacher_id === user.id || (activeClass.co_teacher_ids || []).includes(user.id));

  const loadClasses = useCallback(async () => {
    try {
      const list = await api.get<ClassroomItem[]>('/api/classes');
      setClasses(Array.isArray(list) ? list : []);
      if (classId) {
        const match = list.find((c) => c.id === classId) || null;
        setActiveClass(match);
      } else if (list.length > 0) {
        setActiveClass(list[0]);
      } else {
        setActiveClass(null);
      }
    } catch {
      setClasses([]);
    }
  }, [classId]);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  const loadActiveDetails = useCallback(async (cid: string, mgr: boolean) => {
    const [pRes, aRes, mRes] = await Promise.allSettled([
      api.get<ClassPost[]>(`/api/classes/${cid}/posts`),
      api.get<{ assignments: ClassAssignment[]; my_submissions: Record<string, ClassSubmission> }>(`/api/classes/${cid}/assignments`),
      api.get<{ teacher?: User; co_teachers: User[]; students: User[]; pending_students: User[]; banned_students: User[] }>(`/api/classes/${cid}/members`),
    ]);
    if (pRes.status === 'fulfilled') setPosts(Array.isArray(pRes.value) ? pRes.value : []);
    if (aRes.status === 'fulfilled') {
      setAssignments(aRes.value.assignments || []);
      setMySubs(aRes.value.my_submissions || {});
    }
    if (mRes.status === 'fulfilled') setMembers(mRes.value);
    if (mgr) {
      api.get<{ assignments: ClassAssignment[]; rows: GradebookRow[] }>(`/api/classes/${cid}/gradebook`)
        .then((gb) => { setGbAssignments(gb.assignments || []); setGradeRows(gb.rows || []); })
        .catch(() => {});
      api.get<Exam[]>('/api/exams')
        .then((exs) => setMyExams(Array.isArray(exs) ? exs : []))
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!activeClass) return;
    loadActiveDetails(activeClass.id, isManager);
  }, [activeClass, isManager, loadActiveDetails]);

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      const c = await api.post<ClassroomItem>('/api/classes', { name: newName.trim(), subject: newSubject.trim(), grade: newGrade.trim() });
      toast.success(`Đã tạo lớp "${c.name}" (Mã: ${c.join_code})`);
      setShowCreate(false);
      setNewName('');
      setNewSubject('');
      setNewGrade('');
      await loadClasses();
      navigate(`/classes/${c.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi tạo lớp');
    }
  };

  const handleJoinClass = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    try {
      const c = await api.post<ClassroomItem>('/api/classes/join', { join_code: code });
      const pending = (c.pending_student_ids || []).includes(user?.id || '');
      toast.success(pending ? 'Đã gửi yêu cầu tham gia lớp — chờ giáo viên duyệt!' : `Đã tham gia lớp "${c.name}"!`);
      setJoinCode('');
      await loadClasses();
      if (!pending) navigate(`/classes/${c.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Mã lớp không hợp lệ');
    }
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClass || (!postTitle.trim() && !postContent.trim())) return;
    try {
      await api.post(`/api/classes/${activeClass.id}/posts`, {
        kind: postKind,
        title: postTitle.trim() || POST_LABELS[postKind],
        content: postContent.trim(),
        require_ack: postRequireAck,
        is_pinned: postPinned,
        allow_comments: true,
      });
      setPostTitle('');
      setPostContent('');
      setPostRequireAck(false);
      setPostPinned(false);
      toast.success('Đã đăng bài lên bảng tin lớp & bắn thông báo!');
      loadActiveDetails(activeClass.id, isManager);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi đăng bài');
    }
  };

  const handleAck = async (postId: string) => {
    if (!activeClass) return;
    await api.post(`/api/classes/${activeClass.id}/posts/${postId}/ack`);
    toast.success('Đã xác nhận đã đọc!');
    loadActiveDetails(activeClass.id, isManager);
  };

  const handleViewAck = async (post: ClassPost) => {
    if (!activeClass) return;
    const res = await api.get<{ total_students: number; acked: Array<{ user_name: string }>; pending: User[] }>(
      `/api/classes/${activeClass.id}/posts/${post.id}/ack-status`
    );
    setAckModal({ title: post.title, acked: res.acked || [], pending: res.pending || [], total: res.total_students });
  };

  const handleComment = async (postId: string) => {
    if (!activeClass || !commentDraft[postId]?.trim()) return;
    await api.post(`/api/classes/${activeClass.id}/posts/${postId}/comments`, { content: commentDraft[postId].trim() });
    setCommentDraft((d) => ({ ...d, [postId]: '' }));
    loadActiveDetails(activeClass.id, isManager);
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClass || !asgTitle.trim()) return;
    try {
      await api.post(`/api/classes/${activeClass.id}/assignments`, {
        kind: asgKind,
        title: asgTitle.trim(),
        description: asgDesc.trim(),
        exam_id: asgKind === 'EXAM' ? asgExamId : null,
        due_at: asgDue ? new Date(asgDue).toISOString() : null,
        allow_late: asgAllowLate,
        max_score: 10,
      });
      setAsgTitle('');
      setAsgDesc('');
      setAsgDue('');
      toast.success('Đã giao bài & gửi thông báo cho học sinh!');
      loadActiveDetails(activeClass.id, isManager);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi giao bài');
    }
  };

  const handleSubmitEssay = async (asgId: string) => {
    if (!activeClass || !submitDraft[asgId]?.trim()) return;
    try {
      await api.post(`/api/classes/${activeClass.id}/assignments/${asgId}/submit`, { content: submitDraft[asgId].trim() });
      toast.success('Đã nộp bài thành công!');
      setSubmitDraft((d) => ({ ...d, [asgId]: '' }));
      loadActiveDetails(activeClass.id, isManager);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi nộp bài');
    }
  };

  const handleOpenSubmissions = async (a: ClassAssignment) => {
    if (!activeClass) return;
    setReviewAsg(a);
    const list = await api.get<ClassSubmission[]>(`/api/classes/${activeClass.id}/assignments/${a.id}/submissions`);
    setAsgSubs(Array.isArray(list) ? list : []);
  };

  const handleGradeSub = async (subId: string) => {
    if (!activeClass || !reviewAsg) return;
    const g = gradeDraft[subId];
    if (!g) return;
    await api.post(`/api/classes/${activeClass.id}/assignments/${reviewAsg.id}/submissions/${subId}/grade`, {
      score: Number(g.score || 0),
      teacher_comment: g.comment || '',
    });
    toast.success('Đã chấm điểm & gửi thông báo cho học sinh!');
    handleOpenSubmissions(reviewAsg);
    loadActiveDetails(activeClass.id, isManager);
  };

  const handleRemind = async (asgId: string) => {
    if (!activeClass) return;
    const res = await api.post<{ reminded_count: number }>(`/api/classes/${activeClass.id}/assignments/${asgId}/remind`);
    toast.success(`Đã gửi nhắc nhở tới ${res.reminded_count} học sinh chưa nộp!`);
  };

  const exportGradebookExcel = () => {
    if (!activeClass) return;
    const rows = gradeRows.map((r) => {
      const obj: Record<string, string | number> = { 'Họ và tên': r.student.full_name, 'Tài khoản': r.student.username };
      gbAssignments.forEach((a) => {
        const cell = r.cells.find((c) => c.assignment_id === a.id);
        obj[a.title] = cell?.score !== null && cell?.score !== undefined ? cell.score : (CELL_BADGE[cell?.status || 'NOT_SUBMITTED']?.label || 'Chưa làm');
      });
      return obj;
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'SoDiemLop');
    XLSX.writeFile(wb, `so-diem-${activeClass.join_code}.xlsx`);
  };

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
              <GraduationCap className="h-6 w-6 text-accent-600" />
              Quản lý Lớp học LMS
            </h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Bảng tin yêu cầu có xác nhận đã đọc, giao đề/bài tập, ma trận nộp bài & nhắc nhở 1 chạm.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <form onSubmit={handleJoinClass} className="flex gap-1.5">
              <input className="input w-32 py-1.5 font-mono text-xs uppercase" placeholder="Mã lớp..." value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} />
              <button type="submit" className="btn-secondary text-xs"><KeyRound className="h-3.5 w-3.5" /> Tham gia</button>
            </form>
            {isTeacherRole && (
              <button type="button" onClick={() => setShowCreate((v) => !v)} className="btn-accent text-xs">
                <Plus className="h-3.5 w-3.5" /> Tạo lớp mới
              </button>
            )}
          </div>
        </div>

        {showCreate && (
          <form onSubmit={handleCreateClass} className="card grid gap-3 p-4 sm:grid-cols-4">
            <input className="input text-xs" placeholder="Tên lớp (vd: 12A1 Chuyên Tin)" value={newName} onChange={(e) => setNewName(e.target.value)} required />
            <input className="input text-xs" placeholder="Môn học" value={newSubject} onChange={(e) => setNewSubject(e.target.value)} />
            <input className="input text-xs" placeholder="Khối (vd: 12)" value={newGrade} onChange={(e) => setNewGrade(e.target.value)} />
            <button type="submit" className="btn-primary text-xs">Tạo lớp</button>
          </form>
        )}

        <div className="grid gap-5 lg:grid-cols-[240px_1fr]">
          {/* Class Selector Sidebar */}
          <aside className="space-y-2">
            {classes.length === 0 ? (
              <EmptyState icon={Users} title="Chưa có lớp học" description="Tham gia bằng mã lớp hoặc tạo lớp mới." />
            ) : (
              classes.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => { setActiveClass(c); navigate(`/classes/${c.id}`); }}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${activeClass?.id === c.id ? 'border-accent-500 bg-accent-50/70 dark:border-accent-600 dark:bg-accent-950/40' : 'border-zinc-200 bg-white hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900'}`}
                >
                  <p className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">{c.name}</p>
                  <p className="mt-0.5 text-[11px] text-zinc-500 font-mono">{c.join_code} • {c.student_ids?.length || 0} HS</p>
                </button>
              ))
            )}
          </aside>

          {/* Active Class Workspace */}
          {!activeClass ? (
            <EmptyState icon={GraduationCap} title="Chọn một lớp học để bắt đầu" />
          ) : (
            <div className="space-y-5">
              <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">{activeClass.name}</h2>
                  <p className="text-xs text-zinc-500">
                    GV: <strong>{activeClass.teacher_name}</strong> • Mã lớp:{' '}
                    <button type="button" onClick={() => { navigator.clipboard.writeText(activeClass.join_code); toast.success('Đã sao chép mã lớp!'); }} className="inline-flex items-center gap-1 font-mono font-bold text-accent-600 hover:underline dark:text-accent-400">
                      {activeClass.join_code} <Copy className="h-3 w-3" />
                    </button>
                    {activeClass.join_mode === 'APPROVAL_REQUIRED' && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">Cần duyệt</span>}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1 rounded-xl bg-zinc-100 p-1 text-xs font-medium dark:bg-zinc-800">
                  {([['feed', 'Bảng tin'], ['assignments', 'Bài tập & Đề'], ...(isManager ? [['gradebook', 'Sổ điểm']] : []), ['members', 'Thành viên']] as Array<[Tab, string]>).map(([k, lbl]) => (
                    <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-lg px-3 py-1.5 ${tab === k ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100' : 'text-zinc-500'}`}>{lbl}</button>
                  ))}
                </div>
              </div>

              {/* FEED TAB */}
              {tab === 'feed' && (
                <div className="space-y-4">
                  {isManager && (
                    <form onSubmit={handleCreatePost} className="card space-y-3 p-4">
                      <div className="flex flex-wrap gap-2">
                        <select className="input w-auto py-1.5 text-xs" value={postKind} onChange={(e) => setPostKind(e.target.value as ClassPost['kind'])}>
                          <option value="ANNOUNCEMENT">Thông báo</option>
                          <option value="DIRECTIVE">Yêu cầu cần xác nhận</option>
                          <option value="MATERIAL">Tài liệu học tập</option>
                        </select>
                        <input className="input flex-1 py-1.5 text-xs" placeholder="Tiêu đề bài đăng..." value={postTitle} onChange={(e) => setPostTitle(e.target.value)} />
                      </div>
                      <textarea className="input min-h-[70px] text-xs" placeholder="Nội dung thông báo / yêu cầu / link tài liệu..." value={postContent} onChange={(e) => setPostContent(e.target.value)} />
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex gap-4">
                          <label className="flex items-center gap-1.5"><input type="checkbox" checked={postRequireAck} onChange={(e) => setPostRequireAck(e.target.checked)} /> Yêu cầu HS bấm “Đã đọc”</label>
                          <label className="flex items-center gap-1.5"><input type="checkbox" checked={postPinned} onChange={(e) => setPostPinned(e.target.checked)} /> Ghim lên đầu</label>
                        </div>
                        <button type="submit" className="btn-accent text-xs"><Send className="h-3.5 w-3.5" /> Đăng bài</button>
                      </div>
                    </form>
                  )}

                  {posts.length === 0 ? (
                    <EmptyState icon={FileText} title="Chưa có thông báo nào trong lớp" />
                  ) : (
                    posts.map((p) => {
                      const iAcked = p.acknowledgements.some((a) => a.user_id === user?.id);
                      return (
                        <div key={p.id} className={`card space-y-3 p-4 ${p.is_pinned ? 'border-amber-300 dark:border-amber-800' : ''}`}>
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                {p.is_pinned && <Pin className="h-3.5 w-3.5 text-amber-500" />}
                                <span className="badge-accent text-[10px]">{POST_LABELS[p.kind]}</span>
                                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{p.title}</h3>
                              </div>
                              <p className="mt-0.5 text-[11px] text-zinc-500">{p.author_name} • {formatDateTime(p.created_at)}</p>
                            </div>
                            {isManager && (
                              <div className="flex gap-1">
                                <button type="button" onClick={async () => { await api.post(`/api/classes/${activeClass.id}/posts/${p.id}/pin`); loadActiveDetails(activeClass.id, isManager); }} className="btn-secondary px-2 py-1 text-[11px]" title="Ghim"><Pin className="h-3 w-3" /></button>
                                <button type="button" onClick={async () => { await api.delete(`/api/classes/${activeClass.id}/posts/${p.id}`); loadActiveDetails(activeClass.id, isManager); }} className="btn-secondary px-2 py-1 text-[11px] text-rose-600" title="Xóa"><Trash2 className="h-3 w-3" /></button>
                              </div>
                            )}
                          </div>
                          <p className="whitespace-pre-wrap text-sm text-zinc-700 dark:text-zinc-300">{p.content}</p>
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-2.5 text-xs dark:border-zinc-800">
                            {p.require_ack ? (
                              <div className="flex items-center gap-2">
                                {!isManager && (
                                  <button type="button" onClick={() => handleAck(p.id)} disabled={iAcked} className={`rounded-lg px-3 py-1 font-medium ${iAcked ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'btn-accent text-xs'}`}>
                                    <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />
                                    {iAcked ? 'Đã xác nhận đã đọc' : 'Đã đọc / Đã nắm rõ'}
                                  </button>
                                )}
                                {isManager && (
                                  <button type="button" onClick={() => handleViewAck(p)} className="text-xs font-medium text-accent-600 hover:underline dark:text-accent-400">
                                    Xem xác nhận ({p.acknowledgements.length}/{activeClass.student_ids?.length || 0} HS)
                                  </button>
                                )}
                              </div>
                            ) : <span />}
                            <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400"><MessageSquare className="h-3 w-3" /> {p.comments.length} bình luận</span>
                          </div>

                          {p.comments.length > 0 && (
                            <div className="space-y-1.5 rounded-lg bg-zinc-50 p-2.5 text-xs dark:bg-zinc-950">
                              {p.comments.map((cm) => (
                                <p key={cm.id}><strong>{cm.user_name}:</strong> {cm.content}</p>
                              ))}
                            </div>
                          )}
                          {p.allow_comments && (
                            <div className="flex gap-2">
                              <input className="input py-1 text-xs" placeholder="Viết bình luận hỏi đáp..." value={commentDraft[p.id] || ''} onChange={(e) => setCommentDraft((d) => ({ ...d, [p.id]: e.target.value }))} />
                              <button type="button" onClick={() => handleComment(p.id)} className="btn-secondary px-3 py-1 text-xs">Gửi</button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* ASSIGNMENTS TAB */}
              {tab === 'assignments' && (
                <div className="space-y-4">
                  {isManager && (
                    <form onSubmit={handleCreateAssignment} className="card space-y-3 p-4">
                      <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">Giao đề thi hoặc bài tập mới</p>
                      <div className="grid gap-2 sm:grid-cols-3">
                        <select className="input py-1.5 text-xs" value={asgKind} onChange={(e) => setAsgKind(e.target.value as 'EXAM' | 'ESSAY')}>
                          <option value="EXAM">Giao Đề thi có sẵn</option>
                          <option value="ESSAY">Giao Bài tập tự luận / Thực hành</option>
                        </select>
                        <input className="input py-1.5 text-xs sm:col-span-2" placeholder="Tiêu đề bài tập / đề giao..." value={asgTitle} onChange={(e) => setAsgTitle(e.target.value)} required />
                      </div>
                      {asgKind === 'EXAM' ? (
                        <select className="input py-1.5 text-xs" value={asgExamId} onChange={(e) => setAsgExamId(e.target.value)} required>
                          <option value="">-- Chọn đề thi của bạn --</option>
                          {myExams.map((ex) => <option key={ex.id} value={ex.id}>{ex.title} ({ex.share_code})</option>)}
                        </select>
                      ) : (
                        <textarea className="input min-h-[70px] text-xs" placeholder="Đề bài / hướng dẫn nộp bài (Markdown/Code)..." value={asgDesc} onChange={(e) => setAsgDesc(e.target.value)} />
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-3">
                          <label className="flex items-center gap-1.5">Hạn nộp: <input type="datetime-local" className="input w-auto py-1 text-xs" value={asgDue} onChange={(e) => setAsgDue(e.target.value)} /></label>
                          <label className="flex items-center gap-1.5"><input type="checkbox" checked={asgAllowLate} onChange={(e) => setAsgAllowLate(e.target.checked)} /> Cho phép nộp muộn</label>
                        </div>
                        <button type="submit" className="btn-accent text-xs"><ClipboardList className="h-3.5 w-3.5" /> Giao bài ngay</button>
                      </div>
                    </form>
                  )}

                  {assignments.length === 0 ? (
                    <EmptyState icon={ClipboardList} title="Chưa có bài tập hoặc đề được giao" />
                  ) : (
                    assignments.map((a) => {
                      const mySub = mySubs[a.id];
                      return (
                        <div key={a.id} className="card space-y-3 p-4">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={a.kind === 'EXAM' ? 'badge-accent' : 'badge-neutral'}>{a.kind === 'EXAM' ? 'Đề thi' : 'Tự luận'}</span>
                                <h3 className="text-sm font-semibold">{a.title}</h3>
                              </div>
                              <p className="mt-0.5 text-[11px] text-zinc-500">Hạn nộp: {a.due_at ? formatDateTime(a.due_at) : 'Không giới hạn'} • {a.allow_late ? 'Cho phép nộp muộn' : 'Khóa sau hạn'}</p>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {a.kind === 'EXAM' && a.exam_share_code && (
                                <Link to={`/exam/${a.exam_share_code}`} className="btn-accent px-3 py-1 text-xs">Vào làm đề</Link>
                              )}
                              {isManager && a.kind === 'ESSAY' && (
                                <button type="button" onClick={() => handleOpenSubmissions(a)} className="btn-secondary px-2.5 py-1 text-xs">Xem bài nộp</button>
                              )}
                              {isManager && (
                                <>
                                  <button type="button" onClick={() => handleRemind(a.id)} className="btn-secondary px-2.5 py-1 text-xs"><BellRing className="h-3.5 w-3.5" /> Nhắc nhở</button>
                                  <button type="button" onClick={async () => { await api.delete(`/api/classes/${activeClass.id}/assignments/${a.id}`); loadActiveDetails(activeClass.id, isManager); }} className="btn-secondary px-2 py-1 text-xs text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                                </>
                              )}
                            </div>
                          </div>
                          {a.description && <p className="text-xs text-zinc-600 dark:text-zinc-300">{a.description}</p>}
                          {a.kind === 'ESSAY' && !isManager && (
                            <div className="space-y-2 border-t border-zinc-100 pt-2.5 dark:border-zinc-800">
                              {mySub ? (
                                <div className="rounded-lg bg-emerald-50/70 p-2.5 text-xs dark:bg-emerald-950/40">
                                  <p className="font-semibold text-emerald-800 dark:text-emerald-300">
                                    Trạng thái: {mySub.status} {mySub.score_centi !== null && mySub.score_centi !== undefined ? `• Điểm: ${(mySub.score_centi / 100).toFixed(2)}/${(mySub.max_score_centi / 100).toFixed(2)}` : ''}
                                  </p>
                                  {mySub.teacher_comment && <p className="mt-1">Nhận xét GV: {mySub.teacher_comment}</p>}
                                  {mySub.ai_feedback && <p className="mt-1 italic text-zinc-600 dark:text-zinc-300">Gợi ý AI: {mySub.ai_feedback}</p>}
                                </div>
                              ) : (
                                <div className="flex gap-2">
                                  <textarea className="input min-h-[60px] flex-1 text-xs" placeholder="Nhập lời giải / code / link bài làm..." value={submitDraft[a.id] || ''} onChange={(e) => setSubmitDraft((d) => ({ ...d, [a.id]: e.target.value }))} />
                                  <button type="button" onClick={() => handleSubmitEssay(a.id)} className="btn-primary self-end text-xs">Nộp bài</button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* GRADEBOOK TAB */}
              {tab === 'gradebook' && isManager && (
                <div className="card space-y-4 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">Ma trận Sổ điểm & Theo dõi Nộp bài</h3>
                    <button type="button" onClick={exportGradebookExcel} className="btn-secondary text-xs"><Download className="h-3.5 w-3.5" /> Xuất Excel (.xlsx)</button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-zinc-200 dark:border-zinc-800">
                          <th className="py-2 pr-3 font-medium">Học sinh</th>
                          {gbAssignments.map((a) => (
                            <th key={a.id} className="px-2 py-2 text-center font-medium">{a.title}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                        {gradeRows.map((r) => (
                          <tr key={r.student.id}>
                            <td className="py-2.5 pr-3 font-medium">{r.student.full_name}</td>
                            {gbAssignments.map((a) => {
                              const cell = r.cells.find((c) => c.assignment_id === a.id);
                              const st = CELL_BADGE[cell?.status || 'NOT_SUBMITTED'];
                              return (
                                <td key={a.id} className="px-2 py-2 text-center">
                                  <span className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-semibold ${st.cls}`}>
                                    {cell?.score !== null && cell?.score !== undefined ? `${cell.score.toFixed(2)}đ` : st.label}
                                  </span>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* MEMBERS TAB */}
              {tab === 'members' && (
                <div className="card space-y-4 p-4 text-xs">
                  {isManager && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
                      <label className="flex items-center gap-2 font-medium">
                        <Settings className="h-3.5 w-3.5" /> Chế độ vào lớp:
                        <select
                          className="input w-auto py-1 text-xs"
                          value={activeClass.join_mode || 'AUTO_JOIN'}
                          onChange={async (e) => {
                            await api.patch(`/api/classes/${activeClass.id}/settings`, { join_mode: e.target.value });
                            toast.success('Đã cập nhật chế độ vào lớp!');
                            loadClasses();
                          }}
                        >
                          <option value="AUTO_JOIN">Tự động vào lớp</option>
                          <option value="APPROVAL_REQUIRED">Cần giáo viên duyệt</option>
                        </select>
                      </label>
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await api.post<{ join_code: string }>(`/api/classes/${activeClass.id}/regenerate-code`);
                          toast.success(`Mã lớp mới: ${r.join_code}`);
                          loadClasses();
                        }}
                        className="btn-secondary text-xs"
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Đổi mã lớp
                      </button>
                    </div>
                  )}

                  {isManager && members.pending_students.length > 0 && (
                    <div className="space-y-2">
                      <p className="font-semibold text-amber-700 dark:text-amber-400">Chờ duyệt ({members.pending_students.length})</p>
                      {members.pending_students.map((st) => (
                        <div key={st.id} className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-2 dark:border-amber-900 dark:bg-amber-950/30">
                          <span>{st.full_name} ({st.username})</span>
                          <div className="flex gap-1.5">
                            <button type="button" onClick={async () => { await api.post(`/api/classes/${activeClass.id}/pending/${st.id}/approve`); loadActiveDetails(activeClass.id, isManager); loadClasses(); }} className="btn-accent px-2 py-1 text-[11px]"><UserCheck className="h-3 w-3" /> Duyệt</button>
                            <button type="button" onClick={async () => { await api.post(`/api/classes/${activeClass.id}/pending/${st.id}/reject`); loadActiveDetails(activeClass.id, isManager); }} className="btn-secondary px-2 py-1 text-[11px]">Từ chối</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <p className="font-semibold">Danh sách học sinh ({members.students.length})</p>
                    {members.students.map((st) => (
                      <div key={st.id} className="flex items-center justify-between rounded-lg border border-zinc-200 px-3 py-2 dark:border-zinc-800">
                        <span>{st.full_name} <span className="text-zinc-400">({st.username})</span></span>
                        {isManager && (
                          <button type="button" onClick={async () => { await api.post(`/api/classes/${activeClass.id}/students/${st.id}/ban`); loadActiveDetails(activeClass.id, isManager); loadClasses(); }} className="text-rose-600 hover:underline inline-flex items-center gap-1"><ShieldBan className="h-3 w-3" /> Khóa</button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ACK STATUS MODAL */}
      {ackModal && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-zinc-950/60 p-4" onClick={() => setAckModal(null)}>
          <div className="w-full max-w-md space-y-3 rounded-2xl border border-zinc-200 bg-white p-5 text-xs shadow-2xl dark:border-zinc-800 dark:bg-zinc-900" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-sm">Xác nhận đã đọc: {ackModal.title} ({ackModal.acked.length}/{ackModal.total})</h3>
              <button type="button" onClick={() => setAckModal(null)}><X className="h-4 w-4" /></button>
            </div>
            <div>
              <p className="font-semibold text-emerald-700 dark:text-emerald-400">Đã đọc ({ackModal.acked.length})</p>
              <p className="text-zinc-600 dark:text-zinc-300">{ackModal.acked.map((a) => a.user_name).join(', ') || 'Chưa có ai'}</p>
            </div>
            <div>
              <p className="font-semibold text-rose-700 dark:text-rose-400">Chưa đọc ({ackModal.pending.length})</p>
              <p className="text-zinc-600 dark:text-zinc-300">{ackModal.pending.map((u) => u.full_name).join(', ') || 'Tất cả đã đọc!'}</p>
            </div>
          </div>
        </div>
      )}

      {/* SUBMISSIONS GRADING MODAL */}
      {reviewAsg && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-zinc-950/60 p-4" onClick={() => setReviewAsg(null)}>
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto space-y-3 rounded-2xl border border-zinc-200 bg-white p-5 text-xs shadow-2xl dark:border-zinc-800 dark:bg-zinc-900" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-sm">Bài nộp: {reviewAsg.title}</h3>
              <button type="button" onClick={() => setReviewAsg(null)}><X className="h-4 w-4" /></button>
            </div>
            {asgSubs.length === 0 ? (
              <p className="text-zinc-500">Chưa có học sinh nào nộp bài.</p>
            ) : (
              asgSubs.map((s) => (
                <div key={s.id} className="space-y-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
                  <p className="font-semibold">{s.student_name} <span className="font-normal text-zinc-500">({s.status})</span></p>
                  <pre className="whitespace-pre-wrap rounded bg-zinc-50 p-2 font-sans text-xs dark:bg-zinc-950">{s.content}</pre>
                  {s.ai_feedback && <p className="italic text-accent-700 dark:text-accent-300">Gợi ý AI: {s.ai_feedback}</p>}
                  <div className="flex flex-wrap gap-2">
                    <input type="number" step="0.25" min={0} max={10} placeholder="Điểm" className="input w-24 py-1 text-xs" value={gradeDraft[s.id]?.score ?? (s.score_centi != null ? (s.score_centi / 100).toString() : '')} onChange={(e) => setGradeDraft((d) => ({ ...d, [s.id]: { score: e.target.value, comment: d[s.id]?.comment ?? s.teacher_comment ?? '' } }))} />
                    <input placeholder="Nhận xét GV..." className="input flex-1 py-1 text-xs" value={gradeDraft[s.id]?.comment ?? s.teacher_comment ?? ''} onChange={(e) => setGradeDraft((d) => ({ ...d, [s.id]: { score: d[s.id]?.score ?? '', comment: e.target.value } }))} />
                    <button type="button" onClick={() => handleGradeSub(s.id)} className="btn-accent px-3 py-1 text-xs">Lưu điểm</button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </Layout>
  );
}
