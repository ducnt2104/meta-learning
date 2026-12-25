import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  AlertTriangle,
  BellRing,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Globe,
  GraduationCap,
  KeyRound,
  MessageCircle,
  MessageSquare,
  Palette,
  Pin,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldBan,
  ShieldCheck,
  Trash2,
  Trophy,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { EmptyState } from '@/components/EmptyState';
import { QrModal } from '@/components/QrModal';
import { MarkdownRichBlock } from '@/components/MarkdownRichBlock';
import { CommunityNavTabs } from '@/components/community/CommunityNavTabs';

const LazyInteractiveLessonStudio = React.lazy(() => import('@/components/InteractiveLessonStudio'));
import { useAuth } from '@/contexts/AuthContext';
import { useNotifications } from '@/contexts/NotificationContext';
import { useToast } from '@/contexts/ToastContext';
import {
  addStudentToClass,
  api,
  checkClassCode,
  deleteLesson,
  disbandClass,
  getExamsSummary,
  importClassStudentsFile,
  listLessons,
  searchStudentsForClass,
  unbanClassStudent,
} from '@/lib/api';
import { joinModeLabel, matchesExactDisbandName } from '@/lib/communityHelpers';
import { exportGradebookToXlsx } from '@/lib/export';
import { realtimeWs } from '@/lib/ws';
import { formatDateTime } from '@/lib/format';
import type {
  CodeAvailabilityResponse,
  Exam,
  InteractiveLesson,
  StudentSearchHit,
  User,
} from '@/types';

type ClassJoinModeOption = 'AUTO_JOIN' | 'APPROVAL_REQUIRED' | 'INVITE_ONLY';

function toClassJoinModeOption(raw?: string | null): ClassJoinModeOption {
  const upper = (raw || '').toUpperCase();
  if (upper === 'APPROVAL' || upper === 'APPROVAL_REQUIRED') return 'APPROVAL_REQUIRED';
  if (upper === 'INVITE_ONLY') return 'INVITE_ONLY';
  return 'AUTO_JOIN';
}

interface ClassroomItem {
  id: string;
  name: string;
  subject: string;
  grade: string;
  description: string;
  school_year?: string;
  join_code: string;
  custom_slug?: string | null;
  cover_image?: string | null;
  theme_color?: string | null;
  show_leaderboard?: boolean;
  is_public?: boolean;
  is_disbanded?: boolean;
  join_mode?: ClassJoinModeOption | 'OPEN' | 'APPROVAL' | string;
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
  cells: Array<{
    assignment_id: string;
    status: string;
    score: number | null;
    max_score: number;
    submitted_at: string | null;
  }>;
}

const POST_LABELS: Record<ClassPost['kind'], string> = {
  ANNOUNCEMENT: 'Thông báo',
  DIRECTIVE: 'Yêu cầu xác nhận',
  MATERIAL: 'Tài liệu',
};

const CELL_BADGE: Record<string, { label: string; cls: string }> = {
  ON_TIME: { label: 'Đúng hạn', cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' },
  GRADED: { label: 'Đã chấm', cls: 'bg-accent-50 text-accent-700 dark:bg-accent-950/60 dark:text-accent-300' },
  LATE: { label: 'Nộp muộn', cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300' },
  NOT_SUBMITTED: { label: 'Chưa làm', cls: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300' },
  NOT_ASSIGNED: { label: 'Không giao', cls: 'bg-surface-muted text-ink-muted' },
};

const COVER_PRESETS = [
  { id: 'indigo', label: 'Chàm Học thuật', color: '#4f46e5', gradient: 'from-indigo-600 via-indigo-700 to-sky-700' },
  { id: 'cattien', label: 'Đại ngàn Cát Tiên', color: '#065f46', gradient: 'from-emerald-700 via-teal-700 to-amber-600' },
  { id: 'ocean', label: 'Đại dương Xanh', color: '#0369a1', gradient: 'from-sky-700 via-blue-700 to-cyan-600' },
  { id: 'sunset', label: 'Hoàng hôn Ấm', color: '#c2410c', gradient: 'from-orange-600 via-rose-600 to-amber-500' },
  { id: 'violet', label: 'Sáng tạo Tím', color: '#7c3aed', gradient: 'from-violet-600 via-purple-700 to-indigo-700' },
];

const UNAMBIGUOUS_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function generateRandomClassCode(len = 10): string {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += UNAMBIGUOUS_ALPHABET[Math.floor(Math.random() * UNAMBIGUOUS_ALPHABET.length)];
  }
  return out;
}

type Tab = 'feed' | 'lessons' | 'assignments' | 'members' | 'leaderboard';

export function ClassroomPage({ embedded = false }: { embedded?: boolean }) {
  const { classId } = useParams<{ classId: string }>();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { refreshCommunityBadges } = useNotifications();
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
  const [newDesc, setNewDesc] = useState('');
  const [newCustomCode, setNewCustomCode] = useState('');
  const [newThemeColor, setNewThemeColor] = useState('#4f46e5');
  const [newShowLeaderboard, setNewShowLeaderboard] = useState(true);
  const [newIsPublic, setNewIsPublic] = useState(false);
  const [newJoinMode, setNewJoinMode] = useState<ClassJoinModeOption>('AUTO_JOIN');
  const [createCodeCheck, setCreateCodeCheck] = useState<CodeAvailabilityResponse | null>(null);
  const [joinCode, setJoinCode] = useState(() => searchParams.get('join') || '');

  // Customize active class modal
  const [showCustomize, setShowCustomize] = useState(false);
  const [editClassForm, setEditClassForm] = useState({
    name: '',
    subject: '',
    grade: '',
    description: '',
    cover_image: '',
    theme_color: '#4f46e5',
    custom_slug: '',
    show_leaderboard: true,
    is_public: false,
    join_mode: 'AUTO_JOIN' as ClassJoinModeOption,
  });
  const [editCodeCheck, setEditCodeCheck] = useState<CodeAvailabilityResponse | null>(null);
  const [savingCustomize, setSavingCustomize] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);

  // Disband class modal (OWNER / ADMIN only, exact name confirmation)
  const [showDisbandModal, setShowDisbandModal] = useState(false);
  const [disbandInput, setDisbandInput] = useState('');
  const [disbanding, setDisbanding] = useState(false);

  // Feed state
  const [posts, setPosts] = useState<ClassPost[]>([]);
  const [postKind, setPostKind] = useState<ClassPost['kind']>('ANNOUNCEMENT');
  const [postTitle, setPostTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [postRequireAck, setPostRequireAck] = useState(false);
  const [postPinned, setPostPinned] = useState(false);
  const [commentDraft, setCommentDraft] = useState<Record<string, string>>({});
  const [ackModal, setAckModal] = useState<{
    title: string;
    acked: Array<{ user_name: string }>;
    pending: User[];
    total: number;
  } | null>(null);

  // Interactive Lessons tab state
  const [lessons, setLessons] = useState<InteractiveLesson[]>([]);
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioMode, setStudioMode] = useState<'edit' | 'view'>('edit');
  const [studioLesson, setStudioLesson] = useState<InteractiveLesson | null>(null);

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

  // Members, Progress & 3-Method Student Addition
  const [gradeRows, setGradeRows] = useState<GradebookRow[]>([]);
  const [gbAssignments, setGbAssignments] = useState<ClassAssignment[]>([]);
  const gradebookScrollRef = useRef<HTMLDivElement | null>(null);
  const [members, setMembers] = useState<{
    teacher?: User;
    co_teachers: User[];
    students: User[];
    pending_students: User[];
    banned_students: User[];
  }>({
    co_teachers: [],
    students: [],
    pending_students: [],
    banned_students: [],
  });
  const gradeRowByStudentId = useMemo(() => {
    const m = new Map<string, GradebookRow>();
    for (const r of gradeRows) m.set(r.student.id, r);
    return m;
  }, [gradeRows]);
  const shouldVirtualizeGradebook = members.students.length > 20;
  const gradebookVirtualizer = useVirtualizer({
    count: shouldVirtualizeGradebook ? members.students.length : 0,
    getScrollElement: () => gradebookScrollRef.current,
    estimateSize: () => 56,
    overscan: 8,
  });
  const [studentQuery, setStudentQuery] = useState('');
  const [searchHits, setSearchHits] = useState<StudentSearchHit[]>([]);
  const [searchingStudents, setSearchingStudents] = useState(false);
  const [directIdentifier, setDirectIdentifier] = useState('');
  const [addingStudent, setAddingStudent] = useState(false);
  const [importingFile, setImportingFile] = useState(false);
  const [importSummary, setImportSummary] = useState<{
    imported: number;
    invited: number;
    skipped: number;
  } | null>(null);
  const importFileRef = useRef<HTMLInputElement | null>(null);

  const isTeacherRole = user?.role === 'TEACHER' || user?.role === 'ADMIN';
  const isOwnerOrAdmin =
    !!activeClass && !!user && (user.role === 'ADMIN' || activeClass.teacher_id === user.id);
  const isManager =
    !!activeClass &&
    !!user &&
    (user.role === 'ADMIN' ||
      activeClass.teacher_id === user.id ||
      (activeClass.co_teacher_ids || []).includes(user.id));

  // Debounced live class code check (Create)
  useEffect(() => {
    const raw = newCustomCode.trim();
    if (!raw) {
      setCreateCodeCheck(null);
      return;
    }
    let active = true;
    const t = window.setTimeout(() => {
      checkClassCode(raw)
        .then((res) => {
          if (active) setCreateCodeCheck(res);
        })
        .catch(() => {
          if (active) setCreateCodeCheck(null);
        });
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [newCustomCode]);

  // Debounced live class code check (Customize)
  useEffect(() => {
    const raw = editClassForm.custom_slug.trim();
    if (!showCustomize || !raw || !activeClass) {
      setEditCodeCheck(null);
      return;
    }
    let active = true;
    const t = window.setTimeout(() => {
      checkClassCode(raw, activeClass.id)
        .then((res) => {
          if (active) setEditCodeCheck(res);
        })
        .catch(() => {
          if (active) setEditCodeCheck(null);
        });
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [editClassForm.custom_slug, showCustomize, activeClass]);

  // Debounced student search
  useEffect(() => {
    const q = studentQuery.trim();
    if (q.length < 2) {
      setSearchHits([]);
      return;
    }
    let active = true;
    setSearchingStudents(true);
    const t = window.setTimeout(() => {
      searchStudentsForClass(q)
        .then((res) => {
          if (active) setSearchHits(Array.isArray(res) ? res : []);
        })
        .catch(() => {
          if (active) setSearchHits([]);
        })
        .finally(() => {
          if (active) setSearchingStudents(false);
        });
    }, 260);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [studentQuery]);

  const loadClasses = useCallback(async () => {
    try {
      const list = await api.get<ClassroomItem[]>('/api/classes');
      const safe = Array.isArray(list) ? list : [];
      setClasses(safe);
      if (classId) {
        const match = safe.find((c) => c.id === classId) || null;
        setActiveClass(match);
      } else if (safe.length > 0) {
        setActiveClass((prev) => (prev && safe.some((c) => c.id === prev.id) ? safe.find((c) => c.id === prev.id)! : safe[0]));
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

  useEffect(() => {
    const unsub = realtimeWs.on<{ target_id?: string; name?: string }>(
      'community:disbanded',
      (payload) => {
        if (payload?.name) {
          toast.info(`Lớp học "${payload.name}" đã được giải tán.`);
        }
        void loadClasses();
      }
    );
    return () => unsub();
  }, [loadClasses, toast]);

  const loadActiveDetails = useCallback(async (cid: string, mgr: boolean) => {
    const [pRes, aRes, mRes, lRes] = await Promise.allSettled([
      api.get<ClassPost[]>(`/api/classes/${cid}/posts`),
      api.get<{ assignments: ClassAssignment[]; my_submissions: Record<string, ClassSubmission> }>(
        `/api/classes/${cid}/assignments`
      ),
      api.get<{
        teacher?: User;
        co_teachers: User[];
        students: User[];
        pending_students: User[];
        banned_students: User[];
      }>(`/api/classes/${cid}/members`),
      listLessons(),
    ]);

    if (pRes.status === 'fulfilled') setPosts(Array.isArray(pRes.value) ? pRes.value : []);
    if (aRes.status === 'fulfilled') {
      setAssignments(Array.isArray(aRes.value?.assignments) ? aRes.value.assignments : []);
      setMySubs(aRes.value?.my_submissions || {});
    }
    if (mRes.status === 'fulfilled') {
      setMembers({
        teacher: mRes.value.teacher,
        co_teachers: Array.isArray(mRes.value.co_teachers) ? mRes.value.co_teachers : [],
        students: Array.isArray(mRes.value.students) ? mRes.value.students : [],
        pending_students: Array.isArray(mRes.value.pending_students) ? mRes.value.pending_students : [],
        banned_students: Array.isArray(mRes.value.banned_students) ? mRes.value.banned_students : [],
      });
    }
    if (lRes.status === 'fulfilled') {
      const raw = lRes.value;
      const allLessons = Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : [];
      const classLessons = allLessons.filter(
        (ls) =>
          (Array.isArray(ls.assigned_class_ids) && ls.assigned_class_ids.includes(cid)) ||
          mgr
      );
      setLessons(classLessons);
    }

    api
      .get<{ assignments: ClassAssignment[]; rows: GradebookRow[] }>(`/api/classes/${cid}/gradebook`)
      .then((gb) => {
        setGbAssignments(Array.isArray(gb?.assignments) ? gb.assignments : []);
        setGradeRows(Array.isArray(gb?.rows) ? gb.rows : []);
      })
      .catch(() => {
        setGbAssignments([]);
        setGradeRows([]);
      });

    if (mgr) {
      getExamsSummary({ limit: 50, include_questions: false })
        .then((res) => setMyExams(res.items))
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
      const c = await api.post<ClassroomItem>('/api/classes', {
        name: newName.trim(),
        subject: newSubject.trim(),
        grade: newGrade.trim(),
        description: newDesc.trim(),
        custom_slug: newCustomCode.trim() || undefined,
        join_code: newCustomCode.trim() || undefined,
        theme_color: newThemeColor,
        show_leaderboard: newShowLeaderboard,
        is_public: newIsPublic,
        join_mode: newJoinMode,
      });
      toast.success(`Đã tạo lớp "${c.name}" (Mã: ${c.join_code})`);
      setShowCreate(false);
      setNewName('');
      setNewSubject('');
      setNewGrade('');
      setNewDesc('');
      setNewCustomCode('');
      setNewIsPublic(false);
      setNewJoinMode('AUTO_JOIN');
      await loadClasses();
      navigate(`/classes/${c.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi tạo lớp');
    }
  };

  const openCustomizeModal = () => {
    if (!activeClass) return;
    setEditClassForm({
      name: activeClass.name || '',
      subject: activeClass.subject || '',
      grade: activeClass.grade || '',
      description: activeClass.description || '',
      cover_image: activeClass.cover_image || '',
      theme_color: activeClass.theme_color || '#4f46e5',
      custom_slug: activeClass.custom_slug || activeClass.join_code || '',
      show_leaderboard: activeClass.show_leaderboard !== false,
      is_public: Boolean(activeClass.is_public),
      join_mode: toClassJoinModeOption(activeClass.join_mode),
    });
    setEditCodeCheck(null);
    setShowCustomize(true);
  };

  const handleSaveCustomize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClass) return;
    setSavingCustomize(true);
    try {
      await api.patch(`/api/classes/${activeClass.id}/settings`, {
        name: editClassForm.name.trim() || activeClass.name,
        subject: editClassForm.subject.trim(),
        grade: editClassForm.grade.trim(),
        description: editClassForm.description.trim(),
        cover_image: editClassForm.cover_image.trim() || null,
        theme_color: editClassForm.theme_color,
        custom_slug: editClassForm.custom_slug.trim() || undefined,
        show_leaderboard: editClassForm.show_leaderboard,
        is_public: editClassForm.is_public,
        join_mode: editClassForm.join_mode,
      });
      toast.success('Đã cập nhật tùy chỉnh lớp học!');
      setShowCustomize(false);
      await loadClasses();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể lưu tùy chỉnh lớp học');
    } finally {
      setSavingCustomize(false);
    }
  };

  const handleDisbandClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClass || !matchesExactDisbandName(disbandInput, activeClass.name)) return;
    setDisbanding(true);
    try {
      await disbandClass(activeClass.id, disbandInput.trim());
      toast.success(`Đã giải tán lớp "${activeClass.name}".`);
      setShowDisbandModal(false);
      setShowCustomize(false);
      setDisbandInput('');
      setActiveClass(null);
      await loadClasses();
      navigate('/classes');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể giải tán lớp học.');
    } finally {
      setDisbanding(false);
    }
  };

  const handleJoinClass = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinCode.trim();
    if (!code) return;
    try {
      const c = await api.post<ClassroomItem>('/api/classes/join', { join_code: code });
      const pending = (c.pending_student_ids || []).includes(user?.id || '');
      toast.success(
        pending ? 'Đã gửi yêu cầu tham gia lớp — chờ giáo viên duyệt!' : `Đã tham gia lớp "${c.name}"!`
      );
      setJoinCode('');
      await loadClasses();
      if (!pending) navigate(`/classes/${c.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Mã lớp không hợp lệ');
    }
  };

  const handleAddStudentByIdentifier = async (identifier: string) => {
    if (!activeClass || !identifier.trim()) return;
    setAddingStudent(true);
    try {
      const res = await addStudentToClass(activeClass.id, identifier.trim());
      const targetName = res.request?.user_name || res.student?.full_name || identifier.trim();
      if (res.invited !== false) {
        toast.success(
          `Đã gửi lời mời tới ${targetName} — đang chờ học sinh xác nhận (xác nhận 2 chiều).`
        );
      } else {
        toast.success(`Đã thêm học sinh ${targetName} vào lớp!`);
      }
      setDirectIdentifier('');
      setStudentQuery('');
      setSearchHits([]);
      void refreshCommunityBadges();
      loadActiveDetails(activeClass.id, isManager);
      loadClasses();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tìm thấy hoặc không thể gửi lời mời.');
    } finally {
      setAddingStudent(false);
    }
  };

  const handleImportStudentsFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeClass) return;
    setImportingFile(true);
    setImportSummary(null);
    try {
      const res = await importClassStudentsFile(activeClass.id, file);
      const skippedCount = Array.isArray(res.skipped)
        ? res.skipped.length
        : typeof res.skipped_count === 'number'
        ? res.skipped_count
        : typeof res.skipped === 'number'
        ? res.skipped
        : 0;
      const importedCount = typeof res.imported_count === 'number' ? res.imported_count : 0;
      const invitedCount = typeof res.invited_count === 'number' ? res.invited_count : 0;
      setImportSummary({ imported: importedCount, invited: invitedCount, skipped: skippedCount });
      if (invitedCount > 0) {
        toast.success(
          `Đã gửi lời mời (xác nhận 2 chiều) tới ${invitedCount} tài khoản sẵn có, tạo mới ${importedCount} học sinh (bỏ qua ${skippedCount}).`
        );
        void refreshCommunityBadges();
      } else {
        toast.success(`Đã nhập ${importedCount} học sinh vào lớp (bỏ qua ${skippedCount}).`);
      }
      loadActiveDetails(activeClass.id, isManager);
      loadClasses();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể nhập tệp danh sách học sinh.');
    } finally {
      setImportingFile(false);
      if (importFileRef.current) importFileRef.current.value = '';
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
      toast.success('Đã đăng bài lên bảng tin lớp!');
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
    setAckModal({
      title: post.title,
      acked: res.acked || [],
      pending: res.pending || [],
      total: res.total_students,
    });
  };

  const handleComment = async (postId: string) => {
    if (!activeClass || !commentDraft[postId]?.trim()) return;
    await api.post(`/api/classes/${activeClass.id}/posts/${postId}/comments`, {
      content: commentDraft[postId].trim(),
    });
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
      toast.success('Đã giao bài tập cho lớp!');
      loadActiveDetails(activeClass.id, isManager);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi giao bài');
    }
  };

  const handleSubmitEssay = async (asgId: string) => {
    if (!activeClass || !submitDraft[asgId]?.trim()) return;
    try {
      await api.post(`/api/classes/${activeClass.id}/assignments/${asgId}/submit`, {
        content: submitDraft[asgId].trim(),
      });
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
    const list = await api.get<ClassSubmission[]>(
      `/api/classes/${activeClass.id}/assignments/${a.id}/submissions`
    );
    setAsgSubs(Array.isArray(list) ? list : []);
  };

  const handleGradeSub = async (subId: string) => {
    if (!activeClass || !reviewAsg) return;
    const g = gradeDraft[subId];
    if (!g) return;
    await api.post(
      `/api/classes/${activeClass.id}/assignments/${reviewAsg.id}/submissions/${subId}/grade`,
      {
        score: Number(g.score || 0),
        teacher_comment: g.comment || '',
      }
    );
    toast.success('Đã chấm điểm & gửi thông báo cho học sinh!');
    handleOpenSubmissions(reviewAsg);
    loadActiveDetails(activeClass.id, isManager);
  };

  const handleRemind = async (asgId: string) => {
    if (!activeClass) return;
    const res = await api.post<{ reminded_count: number }>(
      `/api/classes/${activeClass.id}/assignments/${asgId}/remind`
    );
    toast.success(`Đã gửi nhắc nhở tới ${res.reminded_count} học sinh chưa nộp!`);
  };

  const exportGradebookExcel = async () => {
    if (!activeClass) return;
    try {
      const studentAverageScores: number[] = [];
      const rows = gradeRows.map((r) => {
        const obj: Record<string, string | number> = {
          'Họ và tên': r.student.full_name,
          'Tài khoản': r.student.username,
        };
        const numericScores: number[] = [];
        gbAssignments.forEach((a) => {
          const cell = r.cells.find((c) => c.assignment_id === a.id);
          if (cell?.score !== null && cell?.score !== undefined && Number.isFinite(cell.score)) {
            obj[a.title] = cell.score;
            numericScores.push(cell.score);
          } else {
            obj[a.title] = CELL_BADGE[cell?.status || 'NOT_SUBMITTED']?.label || 'Chưa làm';
          }
        });
        if (numericScores.length > 0) {
          const avg =
            Math.round(
              (numericScores.reduce((sum, v) => sum + v, 0) / numericScores.length) * 100
            ) / 100;
          obj['Điểm trung bình'] = avg;
          studentAverageScores.push(avg);
        } else {
          obj['Điểm trung bình'] = '—';
        }
        return obj;
      });
      const XLSX = await import('xlsx');
      await exportGradebookToXlsx({
        detailRows: rows,
        studentAverageScores,
        totalStudents: Math.max(members.students.length, gradeRows.length),
        className: activeClass.name,
        filenameBase: `tien-do-${activeClass.join_code}`,
        xlsxMod: XLSX,
      });
      toast.success('Đã xuất bảng điểm Excel gồm 3 bảng: Chi tiết, Tổng quan & Phổ điểm!');
    } catch {
      toast.error('Không thể xuất tệp Excel lúc này. Vui lòng thử lại.');
    }
  };

  // Compute class leaderboard from gradebook rows
  const leaderboardEntries = useMemo(() => {
    return gradeRows
      .map((row) => {
        const scored = row.cells.filter((c) => typeof c.score === 'number');
        const totalScore = scored.reduce((s, c) => s + (c.score || 0), 0);
        const avgScore = scored.length > 0 ? totalScore / scored.length : 0;
        const completed = row.cells.filter(
          (c) => c.status === 'ON_TIME' || c.status === 'GRADED' || c.status === 'LATE'
        ).length;
        return {
          student: row.student,
          avgScore,
          totalScore,
          completed,
          totalAssignments: gbAssignments.length,
        };
      })
      .sort((a, b) => b.avgScore - a.avgScore || b.completed - a.completed);
  }, [gradeRows, gbAssignments.length]);

  const activeCoverPreset =
    COVER_PRESETS.find((p) => p.color.toLowerCase() === (activeClass?.theme_color || '').toLowerCase()) ||
    COVER_PRESETS[0];

  const showLeaderboardTab = activeClass?.show_leaderboard !== false;
  const inviteUrl = activeClass ? `${window.location.origin}/classes?join=${encodeURIComponent(activeClass.join_code)}` : '';

  const visibleTabs: Array<[Tab, string]> = [
    ['feed', 'Bảng tin & Thông báo'],
    ['lessons', 'Bài học tương tác'],
    ['assignments', 'Bài tập & Đề thi'],
    ['members', 'Thành viên & Tiến độ'],
    ...(showLeaderboardTab ? ([['leaderboard', 'Bảng xếp hạng lớp']] as Array<[Tab, string]>) : []),
  ];

  const pageBody = (
    <>
      <div className="space-y-6">
        {!embedded && <CommunityNavTabs activeTab="classes" />}
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-ink">
              <GraduationCap className="h-6 w-6 text-accent-600" />
              Lớp học
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              Không gian lớp học trực tuyến: thông báo xác nhận đã đọc, bài giảng tương tác, bài tập và theo dõi tiến độ.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <form onSubmit={handleJoinClass} className="flex gap-1.5">
              <input
                className="input w-44 py-1.5 font-mono text-xs"
                placeholder="Nhập mã / đường dẫn lớp..."
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
              />
              <button
                type="submit"
                data-tour-id={isTeacherRole ? undefined : 'classroom-create-btn'}
                className="btn-secondary text-xs"
              >
                <KeyRound className="h-3.5 w-3.5" /> Tham gia
              </button>
            </form>
            {isTeacherRole && (
              <button
                type="button"
                data-tour-id="classroom-create-btn"
                onClick={() => setShowCreate((v) => !v)}
                className="btn-accent text-xs"
              >
                <Plus className="h-3.5 w-3.5" /> Tạo lớp mới
              </button>
            )}
          </div>
        </div>

        {/* Create Class Form */}
        {showCreate && (
          <form onSubmit={handleCreateClass} className="card space-y-4 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Tạo lớp học mới</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-ink-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                className="input text-xs"
                placeholder="Tên lớp (vd: 12A1 Chuyên Toán) *"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
              />
              <input
                className="input text-xs"
                placeholder="Môn học"
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
              />
              <input
                className="input text-xs"
                placeholder="Khối lớp (vd: Lớp 12)"
                value={newGrade}
                onChange={(e) => setNewGrade(e.target.value)}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <div className="flex gap-1.5">
                  <input
                    className="input flex-1 font-mono text-xs"
                    placeholder="Mã lớp / URI tùy chỉnh (không giới hạn độ dài)..."
                    value={newCustomCode}
                    onChange={(e) => setNewCustomCode(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setNewCustomCode(generateRandomClassCode(10))}
                    className="btn-secondary min-h-[36px] shrink-0 px-2.5 text-xs"
                  >
                    Sinh mã 10 ký tự
                  </button>
                </div>
                {createCodeCheck && (
                  <p className={`text-[11px] ${createCodeCheck.available ? 'text-status-success' : 'text-status-danger'}`}>
                    {createCodeCheck.available
                      ? `Mã "${createCodeCheck.normalized}" khả dụng!`
                      : `Mã đã được sử dụng. Gợi ý: ${(createCodeCheck.suggestions || []).slice(0, 3).join(', ')}`}
                  </p>
                )}
              </div>

              <input
                className="input text-xs"
                placeholder="Mô tả ngắn về lớp học..."
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-surface-muted/40 px-3 py-2 text-xs text-ink-secondary">
                <input
                  type="checkbox"
                  checked={newIsPublic}
                  onChange={(e) => setNewIsPublic(e.target.checked)}
                />
                <span>
                  <strong className="text-ink">Hiển thị công khai</strong> — cho phép học sinh tìm thấy trong mục Khám phá
                </span>
              </label>
              <label className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-muted/40 px-3 py-2 text-xs text-ink-secondary">
                <span className="font-medium text-ink">Chế độ tham gia:</span>
                <select
                  className="input w-auto py-1 text-xs"
                  value={newJoinMode}
                  onChange={(e) => setNewJoinMode(e.target.value as ClassJoinModeOption)}
                >
                  <option value="AUTO_JOIN">Mở tự do</option>
                  <option value="APPROVAL_REQUIRED">Cần duyệt</option>
                  <option value="INVITE_ONLY">Chỉ theo lời mời</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-medium text-ink-secondary">Màu chủ đạo:</span>
                {COVER_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setNewThemeColor(p.color)}
                    className={`h-6 w-6 rounded-full border-2 ${
                      newThemeColor === p.color ? 'scale-110 border-ink' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: p.color }}
                    title={p.label}
                  />
                ))}
                <label className="ml-2 flex cursor-pointer items-center gap-1.5 text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={newShowLeaderboard}
                    onChange={(e) => setNewShowLeaderboard(e.target.checked)}
                  />
                  Bật bảng xếp hạng lớp
                </label>
              </div>
              <button type="submit" className="btn-primary text-xs">
                Tạo lớp học
              </button>
            </div>
          </form>
        )}

        <div className="grid gap-5 lg:grid-cols-[250px_1fr]">
          {/* Class Selector Sidebar */}
          <aside className="space-y-2">
            {classes.length === 0 ? (
              <EmptyState icon={Users} title="Chưa có lớp học" description="Tham gia bằng mã lớp hoặc tạo lớp mới." />
            ) : (
              classes.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setActiveClass(c);
                    setStudioOpen(false);
                    navigate(`/classes/${c.id}`);
                  }}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${
                    activeClass?.id === c.id
                      ? 'border-accent-500 bg-accent-50/70 dark:border-accent-600 dark:bg-accent-950/40'
                      : 'border-line bg-surface hover:border-line-strong'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: c.theme_color || '#4f46e5' }}
                    />
                    <p className="truncate text-sm font-semibold text-ink">{c.name}</p>
                  </div>
                  <p className="mt-1 truncate font-mono text-[11px] text-ink-muted">
                    {c.join_code} • {c.student_ids?.length || 0} học sinh
                  </p>
                </button>
              ))
            )}
          </aside>

          {/* Active Class Workspace */}
          {!activeClass ? (
            <EmptyState icon={GraduationCap} title="Chọn một lớp học để bắt đầu" />
          ) : (
            <div className="space-y-5">
              {/* Custom Class Banner Header */}
              <div
                className={`relative overflow-hidden rounded-2xl border border-line bg-gradient-to-r p-5 text-white shadow-sm ${activeCoverPreset.gradient}`}
                style={
                  activeClass.cover_image
                    ? {
                        backgroundImage: `linear-gradient(to right, rgba(15,23,42,0.78), rgba(15,23,42,0.45)), url(${activeClass.cover_image})`,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                      }
                    : undefined
                }
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-white/85">
                      {activeClass.subject && <span className="rounded-full bg-white/15 px-2.5 py-0.5">{activeClass.subject}</span>}
                      {activeClass.grade && <span className="rounded-full bg-white/15 px-2.5 py-0.5">{activeClass.grade}</span>}
                      {activeClass.is_public && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/90 px-2 py-0.5 font-semibold text-slate-950">
                          <Globe className="h-3 w-3" /> Công khai
                        </span>
                      )}
                      <span className="rounded-full bg-white/20 px-2 py-0.5 font-medium text-white">
                        {joinModeLabel(activeClass.join_mode)}
                      </span>
                    </div>
                    <h2 className="text-xl font-bold">{activeClass.name}</h2>
                    {activeClass.description && (
                      <p className="max-w-2xl text-xs text-white/90">{activeClass.description}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-white/90">
                      <span>GV: <strong>{activeClass.teacher_name}</strong></span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(activeClass.join_code);
                          toast.success('Đã sao chép mã lớp!');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 font-mono font-bold hover:bg-white/25"
                      >
                        Mã: {activeClass.join_code} <Copy className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Link
                      to={`/chat?channel=${encodeURIComponent(`class:${activeClass.id}`)}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white/20 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm hover:bg-white/30"
                    >
                      <MessageCircle className="h-3.5 w-3.5" /> Chat lớp
                    </Link>
                    <button
                      type="button"
                      onClick={() => setShowQrModal(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white/20 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm hover:bg-white/30"
                    >
                      <QrCode className="h-3.5 w-3.5" /> Mã QR & Link mời
                    </button>
                    {isManager && (
                      <button
                        type="button"
                        onClick={openCustomizeModal}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-100"
                      >
                        <Palette className="h-3.5 w-3.5" /> Tùy chỉnh lớp
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* 5 Tabs Bar */}
              <div className="flex flex-wrap gap-1 rounded-xl bg-surface-muted p-1 text-xs font-medium">
                {visibleTabs.map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setTab(k);
                      setStudioOpen(false);
                    }}
                    className={`rounded-lg px-3.5 py-2 transition-colors ${
                      tab === k ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              {/* TAB 1: FEED & ANNOUNCEMENTS */}
              {tab === 'feed' && (
                <div className="space-y-4">
                  {isManager && (
                    <form onSubmit={handleCreatePost} className="card space-y-3 p-4">
                      <div className="flex flex-wrap gap-2">
                        <select
                          className="input w-auto py-1.5 text-xs"
                          value={postKind}
                          onChange={(e) => setPostKind(e.target.value as ClassPost['kind'])}
                        >
                          <option value="ANNOUNCEMENT">Thông báo</option>
                          <option value="DIRECTIVE">Yêu cầu cần xác nhận</option>
                          <option value="MATERIAL">Tài liệu học tập</option>
                        </select>
                        <input
                          className="input flex-1 py-1.5 text-xs"
                          placeholder="Tiêu đề bài đăng..."
                          value={postTitle}
                          onChange={(e) => setPostTitle(e.target.value)}
                        />
                      </div>
                      <textarea
                        className="input min-h-[76px] text-xs"
                        placeholder="Nội dung thông báo / yêu cầu (hỗ trợ công thức $...$ và Markdown)..."
                        value={postContent}
                        onChange={(e) => setPostContent(e.target.value)}
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex gap-4 text-ink-secondary">
                          <label className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={postRequireAck}
                              onChange={(e) => setPostRequireAck(e.target.checked)}
                            />
                            Yêu cầu HS bấm “Đã đọc”
                          </label>
                          <label className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={postPinned}
                              onChange={(e) => setPostPinned(e.target.checked)}
                            />
                            Ghim lên đầu
                          </label>
                        </div>
                        <button type="submit" className="btn-accent text-xs">
                          <Send className="h-3.5 w-3.5" /> Đăng bài
                        </button>
                      </div>
                    </form>
                  )}

                  {posts.length === 0 ? (
                    <EmptyState icon={FileText} title="Chưa có thông báo nào trong lớp" />
                  ) : (
                    posts.map((p) => {
                      const iAcked = p.acknowledgements.some((a) => a.user_id === user?.id);
                      return (
                        <div
                          key={p.id}
                          className={`card space-y-3 p-4 ${p.is_pinned ? 'border-amber-300 dark:border-amber-800' : ''}`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                {p.is_pinned && <Pin className="h-3.5 w-3.5 text-amber-500" />}
                                <span className="badge-accent text-[10px]">{POST_LABELS[p.kind]}</span>
                                <h3 className="text-sm font-semibold text-ink">{p.title}</h3>
                              </div>
                              <p className="mt-0.5 text-[11px] text-ink-muted">
                                {p.author_name} • {formatDateTime(p.created_at)}
                              </p>
                            </div>
                            {isManager && (
                              <div className="flex gap-1">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await api.post(`/api/classes/${activeClass.id}/posts/${p.id}/pin`);
                                    loadActiveDetails(activeClass.id, isManager);
                                  }}
                                  className="btn-secondary min-h-[30px] px-2 py-1 text-[11px]"
                                  title="Ghim"
                                >
                                  <Pin className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await api.delete(`/api/classes/${activeClass.id}/posts/${p.id}`);
                                    loadActiveDetails(activeClass.id, isManager);
                                  }}
                                  className="btn-secondary min-h-[30px] px-2 py-1 text-[11px] text-status-danger"
                                  title="Xóa"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            )}
                          </div>
                          <MarkdownRichBlock markdown={p.content} />
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-xs">
                            {p.require_ack ? (
                              <div className="flex items-center gap-2">
                                {!isManager && (
                                  <button
                                    type="button"
                                    onClick={() => handleAck(p.id)}
                                    disabled={iAcked}
                                    className={`rounded-lg px-3 py-1 font-medium ${
                                      iAcked
                                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                                        : 'btn-accent min-h-[32px] text-xs'
                                    }`}
                                  >
                                    <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />
                                    {iAcked ? 'Đã xác nhận đã đọc' : 'Đã đọc / Đã nắm rõ'}
                                  </button>
                                )}
                                {isManager && (
                                  <button
                                    type="button"
                                    onClick={() => handleViewAck(p)}
                                    className="text-xs font-medium text-accent-600 hover:underline"
                                  >
                                    Xem xác nhận ({p.acknowledgements.length}/{activeClass.student_ids?.length || 0} HS)
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span />
                            )}
                            <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                              <MessageSquare className="h-3 w-3" /> {p.comments.length} bình luận
                            </span>
                          </div>

                          {p.comments.length > 0 && (
                            <div className="space-y-1.5 rounded-lg bg-surface-muted/60 p-2.5 text-xs">
                              {p.comments.map((cm) => (
                                <p key={cm.id}>
                                  <strong className="text-ink">{cm.user_name}:</strong>{' '}
                                  <span className="text-ink-secondary">{cm.content}</span>
                                </p>
                              ))}
                            </div>
                          )}
                          {p.allow_comments && (
                            <div className="flex gap-2">
                              <input
                                className="input py-1 text-xs"
                                placeholder="Viết bình luận hỏi đáp..."
                                value={commentDraft[p.id] || ''}
                                onChange={(e) => setCommentDraft((d) => ({ ...d, [p.id]: e.target.value }))}
                              />
                              <button
                                type="button"
                                onClick={() => handleComment(p.id)}
                                className="btn-secondary min-h-[34px] px-3 py-1 text-xs"
                              >
                                Gửi
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* TAB 2: INTERACTIVE LESSONS STUDIO */}
              {tab === 'lessons' && (
                <div className="space-y-4">
                  {studioOpen ? (
                    <Suspense
                      fallback={
                        <div className="card space-y-3 p-6">
                          <div className="h-6 w-56 animate-pulse rounded bg-surface-muted" />
                          <div className="h-64 w-full animate-pulse rounded-xl bg-surface-muted" />
                        </div>
                      }
                    >
                      <LazyInteractiveLessonStudio
                        initialLesson={studioLesson}
                        mode={studioMode}
                        availableClasses={classes.map((c) => ({ id: c.id, name: c.name, join_code: c.join_code }))}
                        defaultClassId={activeClass.id}
                        onSaved={() => {
                          loadActiveDetails(activeClass.id, isManager);
                        }}
                        onClose={() => {
                          setStudioOpen(false);
                          setStudioLesson(null);
                          loadActiveDetails(activeClass.id, isManager);
                        }}
                      />
                    </Suspense>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-base font-semibold text-ink">Bài học tương tác của lớp</h3>
                          <p className="text-xs text-ink-muted">
                            Kết hợp văn bản công thức, sơ đồ tư duy, biểu đồ dữ liệu, mô hình 2D/3D và câu hỏi nhanh.
                          </p>
                        </div>
                        {isManager && (
                          <button
                            type="button"
                            onClick={() => {
                              setStudioLesson(null);
                              setStudioMode('edit');
                              setStudioOpen(true);
                            }}
                            className="btn-accent text-xs"
                          >
                            <Plus className="h-3.5 w-3.5" /> Soạn bài học tương tác mới
                          </button>
                        )}
                      </div>

                      {lessons.length === 0 ? (
                        <EmptyState
                          icon={BookOpen}
                          title="Chưa có bài học tương tác nào"
                          description={
                            isManager
                              ? 'Tạo bài giảng tương tác đầu tiên với mô hình 3D, sơ đồ tư duy và câu hỏi kiểm tra ngay trong lớp.'
                              : 'Giáo viên chưa giao bài học tương tác nào cho lớp này.'
                          }
                          action={
                            isManager ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setStudioLesson(null);
                                  setStudioMode('edit');
                                  setStudioOpen(true);
                                }}
                                className="btn-accent text-xs"
                              >
                                <Plus className="h-3.5 w-3.5" /> Tạo bài giảng đầu tiên
                              </button>
                            ) : undefined
                          }
                        />
                      ) : (
                        <div className="grid gap-4 sm:grid-cols-2">
                          {lessons.map((ls) => {
                            const isAssignedHere = Array.isArray(ls.assigned_class_ids)
                              ? ls.assigned_class_ids.includes(activeClass.id)
                              : false;
                            return (
                              <div key={ls.id} className="card flex flex-col justify-between space-y-3 p-4">
                                <div>
                                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                    <span className="badge-accent">{ls.subject || 'Bài học'}</span>
                                    {ls.grade_level && <span className="badge-neutral">{ls.grade_level}</span>}
                                    {isAssignedHere && <span className="badge-success">Đã giao lớp này</span>}
                                  </div>
                                  <h4 className="mt-2 text-base font-semibold text-ink">{ls.title}</h4>
                                  {(ls.summary || (ls as unknown as { description?: string }).description) && (
                                    <p className="mt-1 line-clamp-2 text-xs text-ink-muted">
                                      {ls.summary || (ls as unknown as { description?: string }).description}
                                    </p>
                                  )}
                                  <p className="mt-2 text-[11px] text-ink-muted">
                                    {Array.isArray(ls.blocks) ? ls.blocks.length : 0} khối tương tác •{' '}
                                    {formatDateTime(ls.updated_at || ls.created_at)}
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setStudioLesson(ls);
                                      setStudioMode('view');
                                      setStudioOpen(true);
                                    }}
                                    className="btn-accent min-h-[34px] px-3 py-1 text-xs"
                                  >
                                    <BookOpen className="h-3.5 w-3.5" /> Học bài tương tác
                                  </button>
                                  {isManager && (
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setStudioLesson(ls);
                                          setStudioMode('edit');
                                          setStudioOpen(true);
                                        }}
                                        className="btn-secondary min-h-[34px] px-2.5 py-1 text-xs"
                                      >
                                        <Edit3 className="h-3.5 w-3.5" /> Sửa
                                      </button>
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          await deleteLesson(ls.id);
                                          toast.success('Đã xóa bài học tương tác.');
                                          loadActiveDetails(activeClass.id, isManager);
                                        }}
                                        className="btn-secondary min-h-[34px] px-2 py-1 text-xs text-status-danger"
                                        title="Xóa bài học"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* TAB 3: ASSIGNMENTS & EXAMS */}
              {tab === 'assignments' && (
                <div className="space-y-4">
                  {isManager && (
                    <form onSubmit={handleCreateAssignment} className="card space-y-3 p-4">
                      <p className="text-xs font-semibold text-ink">Giao đề thi hoặc bài tập mới</p>
                      <div className="grid gap-2 sm:grid-cols-3">
                        <select
                          className="input py-1.5 text-xs"
                          value={asgKind}
                          onChange={(e) => setAsgKind(e.target.value as 'EXAM' | 'ESSAY')}
                        >
                          <option value="EXAM">Giao Đề thi có sẵn</option>
                          <option value="ESSAY">Giao Bài tập tự luận / Thực hành</option>
                        </select>
                        <input
                          className="input py-1.5 text-xs sm:col-span-2"
                          placeholder="Tiêu đề bài tập / đề giao..."
                          value={asgTitle}
                          onChange={(e) => setAsgTitle(e.target.value)}
                          required
                        />
                      </div>
                      {asgKind === 'EXAM' ? (
                        <select
                          className="input py-1.5 text-xs"
                          value={asgExamId}
                          onChange={(e) => setAsgExamId(e.target.value)}
                          required
                        >
                          <option value="">-- Chọn đề thi của bạn --</option>
                          {myExams.map((ex) => (
                            <option key={ex.id} value={ex.id}>
                              {ex.title} ({ex.share_code})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <textarea
                          className="input min-h-[70px] text-xs"
                          placeholder="Đề bài / hướng dẫn nộp bài..."
                          value={asgDesc}
                          onChange={(e) => setAsgDesc(e.target.value)}
                        />
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-3 text-ink-secondary">
                          <label className="flex items-center gap-1.5">
                            Hạn nộp:
                            <input
                              type="datetime-local"
                              className="input w-auto py-1 text-xs"
                              value={asgDue}
                              onChange={(e) => setAsgDue(e.target.value)}
                            />
                          </label>
                          <label className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={asgAllowLate}
                              onChange={(e) => setAsgAllowLate(e.target.checked)}
                            />
                            Cho phép nộp muộn
                          </label>
                        </div>
                        <button type="submit" className="btn-accent text-xs">
                          <ClipboardList className="h-3.5 w-3.5" /> Giao bài ngay
                        </button>
                      </div>
                    </form>
                  )}

                  {assignments.length === 0 ? (
                    <EmptyState icon={ClipboardList} title="Chưa có bài tập hoặc đề thi nào được giao" />
                  ) : (
                    assignments.map((a) => {
                      const mySub = mySubs[a.id];
                      return (
                        <div key={a.id} className="card space-y-3 p-4">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={a.kind === 'EXAM' ? 'badge-accent' : 'badge-neutral'}>
                                  {a.kind === 'EXAM' ? 'Đề thi' : 'Tự luận'}
                                </span>
                                <h3 className="text-sm font-semibold text-ink">{a.title}</h3>
                              </div>
                              <p className="mt-0.5 text-[11px] text-ink-muted">
                                Hạn nộp: {a.due_at ? formatDateTime(a.due_at) : 'Không giới hạn'} •{' '}
                                {a.allow_late ? 'Cho phép nộp muộn' : 'Khóa sau hạn'}
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {a.kind === 'EXAM' && a.exam_share_code && (
                                <Link to={`/exam/${a.exam_share_code}`} className="btn-accent min-h-[32px] px-3 py-1 text-xs">
                                  Vào làm đề
                                </Link>
                              )}
                              {isManager && a.kind === 'ESSAY' && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenSubmissions(a)}
                                  className="btn-secondary min-h-[32px] px-2.5 py-1 text-xs"
                                >
                                  Xem bài nộp
                                </button>
                              )}
                              {isManager && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleRemind(a.id)}
                                    className="btn-secondary min-h-[32px] px-2.5 py-1 text-xs"
                                  >
                                    <BellRing className="h-3.5 w-3.5" /> Nhắc nhở
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await api.delete(`/api/classes/${activeClass.id}/assignments/${a.id}`);
                                      loadActiveDetails(activeClass.id, isManager);
                                    }}
                                    className="btn-secondary min-h-[32px] px-2 py-1 text-xs text-status-danger"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                          {a.description && <p className="text-xs text-ink-secondary">{a.description}</p>}
                          {a.kind === 'ESSAY' && !isManager && (
                            <div className="space-y-2 border-t border-line pt-2.5">
                              {mySub ? (
                                <div className="rounded-lg bg-emerald-50/70 p-2.5 text-xs dark:bg-emerald-950/40">
                                  <p className="font-semibold text-emerald-800 dark:text-emerald-300">
                                    Trạng thái: {mySub.status}
                                    {mySub.score_centi !== null && mySub.score_centi !== undefined
                                      ? ` • Điểm: ${(mySub.score_centi / 100).toFixed(2)}/${(mySub.max_score_centi / 100).toFixed(2)}`
                                      : ''}
                                  </p>
                                  {mySub.teacher_comment && <p className="mt-1">Nhận xét GV: {mySub.teacher_comment}</p>}
                                  {mySub.ai_feedback && <p className="mt-1 italic text-ink-secondary">Gợi ý AI: {mySub.ai_feedback}</p>}
                                </div>
                              ) : (
                                <div className="flex gap-2">
                                  <textarea
                                    className="input min-h-[60px] flex-1 text-xs"
                                    placeholder="Nhập lời giải / bài làm..."
                                    value={submitDraft[a.id] || ''}
                                    onChange={(e) => setSubmitDraft((d) => ({ ...d, [a.id]: e.target.value }))}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleSubmitEssay(a.id)}
                                    className="btn-primary self-end text-xs"
                                  >
                                    Nộp bài
                                  </button>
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

              {/* TAB 4: MEMBERS, 3-METHOD STUDENT ADDITION & PROGRESS */}
              {tab === 'members' && (
                <div className="space-y-5 text-xs">
                  {/* 3 Student Addition Methods (Manager only) */}
                  {isManager && (
                    <div className="grid gap-4 lg:grid-cols-3">
                      {/* Method 1: Live search & Two-Way Consent Invite by username / email */}
                      <div className="card space-y-2.5 p-4">
                        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                          <UserPlus className="h-4 w-4 text-accent-600" />
                          1. Gửi lời mời (Xác nhận 2 chiều)
                        </h3>
                        <p className="text-[11px] leading-relaxed text-ink-muted">
                          Học sinh sẽ nhận lời mời và tự bấm <strong>Chấp nhận</strong> trong mục{' '}
                          <Link to="/community?tab=requests" className="font-semibold text-accent-600 hover:underline">
                            Lời mời & Yêu cầu
                          </Link>
                          .
                        </p>
                        <div className="relative">
                          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink-muted" />
                          <input
                            className="input py-1.5 pl-8 text-xs"
                            placeholder="Tìm tên, username hoặc email..."
                            value={studentQuery}
                            onChange={(e) => setStudentQuery(e.target.value)}
                          />
                        </div>
                        {searchingStudents && <p className="text-[11px] text-ink-muted">Đang tìm kiếm...</p>}
                        {searchHits.length > 0 && (
                          <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-line bg-surface-muted/40 p-1.5">
                            {searchHits.map((hit) => (
                              <div key={hit.id} className="flex items-center justify-between gap-2 rounded bg-surface px-2 py-1.5">
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-ink">{hit.full_name}</p>
                                  <p className="truncate text-[10px] text-ink-muted">
                                    @{hit.username} • {hit.email_masked}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  disabled={addingStudent}
                                  onClick={() => handleAddStudentByIdentifier(hit.username)}
                                  className="btn-accent min-h-[28px] shrink-0 px-2 py-0.5 text-[11px]"
                                >
                                  Mời
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="flex gap-1.5 pt-1">
                          <input
                            className="input flex-1 py-1.5 text-xs"
                            placeholder="Hoặc nhập chính xác username/email"
                            value={directIdentifier}
                            onChange={(e) => setDirectIdentifier(e.target.value)}
                          />
                          <button
                            type="button"
                            disabled={addingStudent || !directIdentifier.trim()}
                            onClick={() => handleAddStudentByIdentifier(directIdentifier)}
                            className="btn-primary min-h-[34px] px-2.5 text-xs"
                          >
                            Gửi lời mời
                          </button>
                        </div>
                      </div>

                      {/* Method 2: Invite Link / Class Code / QR + Approval Mode */}
                      <div className="card space-y-2.5 p-4">
                        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                          <QrCode className="h-4 w-4 text-emerald-600" />
                          2. Link mời / Mã lớp / Mã QR
                        </h3>
                        <div className="flex items-center justify-between rounded-lg border border-line bg-surface-muted/50 px-3 py-2">
                          <span className="truncate font-mono text-sm font-bold text-ink">{activeClass.join_code}</span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(inviteUrl);
                              toast.success('Đã sao chép đường dẫn mời vào lớp!');
                            }}
                            className="text-accent-600 hover:underline"
                          >
                            Copy link
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button type="button" onClick={() => setShowQrModal(true)} className="btn-accent min-h-[34px] flex-1 text-xs">
                            <QrCode className="h-3.5 w-3.5" /> Mở mã QR
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const r = await api.post<{ join_code: string }>(
                                `/api/classes/${activeClass.id}/regenerate-code`
                              );
                              toast.success(`Đã đổi mã lớp mới: ${r.join_code}`);
                              loadClasses();
                            }}
                            className="btn-secondary min-h-[34px] px-2.5 text-xs"
                            title="Sinh mã lớp mới"
                          >
                            <RefreshCw className="h-3.5 w-3.5" /> Đổi mã
                          </button>
                        </div>
                        <label className="flex items-center justify-between gap-2 pt-1 text-ink-secondary">
                          <span className="inline-flex items-center gap-1 font-medium">
                            <Settings className="h-3.5 w-3.5" /> Duyệt vào lớp:
                          </span>
                          <select
                            className="input w-auto py-1 text-xs"
                            value={toClassJoinModeOption(activeClass.join_mode)}
                            onChange={async (e) => {
                              await api.patch(`/api/classes/${activeClass.id}/settings`, {
                                join_mode: e.target.value,
                              });
                              toast.success('Đã cập nhật chế độ vào lớp!');
                              loadClasses();
                            }}
                          >
                            <option value="AUTO_JOIN">Mở tự do</option>
                            <option value="APPROVAL_REQUIRED">Cần GV duyệt</option>
                            <option value="INVITE_ONLY">Chỉ theo lời mời</option>
                          </select>
                        </label>
                      </div>

                      {/* Method 3: Bulk Excel / CSV Import */}
                      <div className="card space-y-2.5 p-4">
                        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                          <FileSpreadsheet className="h-4 w-4 text-amber-600" />
                          3. Nhập hàng loạt Excel / CSV
                        </h3>
                        <p className="text-[11px] leading-relaxed text-ink-muted">
                          Tải lên tệp <code>.xlsx</code> hoặc <code>.csv</code> gồm cột <strong>username</strong>, <strong>email</strong> hoặc <strong>full_name</strong> để thêm cả lớp trong 1 chạm.
                        </p>
                        <input
                          ref={importFileRef}
                          type="file"
                          accept=".xlsx,.xls,.csv"
                          onChange={handleImportStudentsFile}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={importingFile}
                          onClick={() => importFileRef.current?.click()}
                          className="btn-secondary w-full min-h-[38px] text-xs"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          {importingFile ? 'Đang nhập danh sách...' : 'Chọn tệp Excel / CSV'}
                        </button>
                        {importSummary && (
                          <p className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                            {importSummary.invited > 0
                              ? `Đã gửi ${importSummary.invited} lời mời 2 chiều, tạo mới ${importSummary.imported} học sinh (bỏ qua ${importSummary.skipped}).`
                              : `Đã thêm ${importSummary.imported} học sinh (bỏ qua ${importSummary.skipped}).`}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Pending Approvals */}
                  {isManager && members.pending_students.length > 0 && (
                    <div className="card space-y-2 p-4">
                      <p className="font-semibold text-status-warning">
                        Yêu cầu chờ duyệt ({members.pending_students.length})
                      </p>
                      {members.pending_students.map((st) => (
                        <div
                          key={st.id}
                          className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-2 dark:border-amber-900 dark:bg-amber-950/30"
                        >
                          <span className="text-ink">
                            {st.full_name} <span className="text-ink-muted">({st.username})</span>
                          </span>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await api.post(`/api/classes/${activeClass.id}/pending/${st.id}/approve`);
                                loadActiveDetails(activeClass.id, isManager);
                                loadClasses();
                              }}
                              className="btn-accent min-h-[30px] px-2.5 py-1 text-[11px]"
                            >
                              <UserCheck className="h-3 w-3" /> Duyệt
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await api.post(`/api/classes/${activeClass.id}/pending/${st.id}/reject`);
                                loadActiveDetails(activeClass.id, isManager);
                              }}
                              className="btn-secondary min-h-[30px] px-2.5 py-1 text-[11px]"
                            >
                              Từ chối
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Member Progress & Gradebook Matrix */}
                  <div className="card space-y-4 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-ink">
                          Danh sách Thành viên & Tiến độ ({members.students.length} học sinh)
                        </h3>
                        <p className="text-[11px] text-ink-muted">
                          Theo dõi trạng thái nộp bài, điểm số từng học sinh và quản lý thành viên lớp.
                        </p>
                      </div>
                      {isManager && gradeRows.length > 0 && (
                        <button type="button" onClick={exportGradebookExcel} className="btn-secondary min-h-[34px] text-xs">
                          <Download className="h-3.5 w-3.5" /> Xuất Excel (.xlsx)
                        </button>
                      )}
                    </div>

                    {members.students.length === 0 ? (
                      <EmptyState icon={Users} title="Lớp chưa có học sinh nào" description="Dùng 1 trong 3 cách phía trên để thêm học sinh vào lớp." />
                    ) : (
                      <div
                        ref={gradebookScrollRef}
                        className={shouldVirtualizeGradebook ? 'max-h-[62vh] overflow-auto' : 'overflow-x-auto'}
                      >
                        <table className="w-full text-left text-xs">
                          <thead className={shouldVirtualizeGradebook ? 'sticky top-0 z-10 bg-surface' : ''}>
                            <tr className="border-b border-line text-ink-muted">
                              <th className="py-2 pr-3 font-medium">Học sinh</th>
                              {gbAssignments.map((a) => (
                                <th key={a.id} className="px-2 py-2 text-center font-medium">
                                  {a.title}
                                </th>
                              ))}
                              {isManager && <th className="py-2 pl-2 text-right font-medium">Thao tác</th>}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-line">
                            {shouldVirtualizeGradebook ? (() => {
                              const vItems = gradebookVirtualizer.getVirtualItems();
                              const paddingTop = vItems.length > 0 ? vItems[0].start : 0;
                              const paddingBottom =
                                vItems.length > 0
                                  ? Math.max(0, gradebookVirtualizer.getTotalSize() - vItems[vItems.length - 1].end)
                                  : 0;
                              const colSpan = 1 + gbAssignments.length + (isManager ? 1 : 0);
                              return (
                                <>
                                  {paddingTop > 0 && (
                                    <tr aria-hidden="true">
                                      <td colSpan={colSpan} style={{ height: `${paddingTop}px`, padding: 0, border: 0 }} />
                                    </tr>
                                  )}
                                  {vItems.map((vRow) => {
                                    const st = members.students[vRow.index];
                                    if (!st) return null;
                                    const row = gradeRowByStudentId.get(st.id);
                                    return (
                                      <tr key={st.id} data-index={vRow.index} ref={gradebookVirtualizer.measureElement}>
                                        <td className="py-2.5 pr-3">
                                          <p className="font-semibold text-ink">{st.full_name}</p>
                                          <p className="text-[11px] text-ink-muted">@{st.username}</p>
                                        </td>
                                        {gbAssignments.map((a) => {
                                          const cell = row?.cells.find((c) => c.assignment_id === a.id);
                                          const stBadge = CELL_BADGE[cell?.status || 'NOT_SUBMITTED'] || CELL_BADGE.NOT_SUBMITTED;
                                          return (
                                            <td key={a.id} className="px-2 py-2 text-center">
                                              <span className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-semibold ${stBadge.cls}`}>
                                                {cell?.score !== null && cell?.score !== undefined
                                                  ? `${cell.score.toFixed(2)}đ`
                                                  : stBadge.label}
                                              </span>
                                            </td>
                                          );
                                        })}
                                        {isManager && (
                                          <td className="py-2.5 pl-2 text-right">
                                            <button
                                              type="button"
                                              onClick={async () => {
                                                await api.post(`/api/classes/${activeClass.id}/students/${st.id}/ban`);
                                                toast.info(`Đã tạm khóa học sinh ${st.full_name}`);
                                                loadActiveDetails(activeClass.id, isManager);
                                                loadClasses();
                                              }}
                                              className="inline-flex items-center gap-1 text-status-danger hover:underline"
                                            >
                                              <ShieldBan className="h-3.5 w-3.5" /> Khóa
                                            </button>
                                          </td>
                                        )}
                                      </tr>
                                    );
                                  })}
                                  {paddingBottom > 0 && (
                                    <tr aria-hidden="true">
                                      <td colSpan={colSpan} style={{ height: `${paddingBottom}px`, padding: 0, border: 0 }} />
                                    </tr>
                                  )}
                                </>
                              );
                            })() : members.students.map((st) => {
                              const row = gradeRowByStudentId.get(st.id);
                              return (
                                <tr key={st.id}>
                                  <td className="py-2.5 pr-3">
                                    <p className="font-semibold text-ink">{st.full_name}</p>
                                    <p className="text-[11px] text-ink-muted">@{st.username}</p>
                                  </td>
                                  {gbAssignments.map((a) => {
                                    const cell = row?.cells.find((c) => c.assignment_id === a.id);
                                    const stBadge = CELL_BADGE[cell?.status || 'NOT_SUBMITTED'] || CELL_BADGE.NOT_SUBMITTED;
                                    return (
                                      <td key={a.id} className="px-2 py-2 text-center">
                                        <span className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-semibold ${stBadge.cls}`}>
                                          {cell?.score !== null && cell?.score !== undefined
                                            ? `${cell.score.toFixed(2)}đ`
                                            : stBadge.label}
                                        </span>
                                      </td>
                                    );
                                  })}
                                  {isManager && (
                                    <td className="py-2.5 pl-2 text-right">
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          await api.post(`/api/classes/${activeClass.id}/students/${st.id}/ban`);
                                          toast.info(`Đã tạm khóa học sinh ${st.full_name}`);
                                          loadActiveDetails(activeClass.id, isManager);
                                          loadClasses();
                                        }}
                                        className="inline-flex items-center gap-1 text-status-danger hover:underline"
                                      >
                                        <ShieldBan className="h-3.5 w-3.5" /> Khóa
                                      </button>
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* Banned Students with Unban Action */}
                    {isManager && members.banned_students.length > 0 && (
                      <div className="space-y-2 border-t border-line pt-4">
                        <p className="font-semibold text-status-danger">
                          Học sinh đang bị khóa ({members.banned_students.length})
                        </p>
                        {members.banned_students.map((st) => (
                          <div
                            key={st.id}
                            className="flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50/40 px-3 py-2 dark:border-rose-900/60 dark:bg-rose-950/20"
                          >
                            <span className="text-ink">
                              {st.full_name} <span className="text-ink-muted">(@{st.username})</span>
                            </span>
                            <button
                              type="button"
                              onClick={async () => {
                                await unbanClassStudent(activeClass.id, st.id);
                                toast.success(`Đã mở khóa học sinh ${st.full_name}!`);
                                loadActiveDetails(activeClass.id, isManager);
                                loadClasses();
                              }}
                              className="btn-secondary min-h-[30px] px-2.5 py-1 text-[11px] text-status-success"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" /> Mở khóa
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 5: CLASS LEADERBOARD */}
              {tab === 'leaderboard' && showLeaderboardTab && (
                <div className="card space-y-4 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="flex items-center gap-2 text-base font-bold text-ink">
                        <Trophy className="h-5 w-5 text-amber-500" />
                        Bảng xếp hạng lớp {activeClass.name}
                      </h3>
                      <p className="text-xs text-ink-muted">
                        Xếp hạng theo điểm trung bình và mức độ hoàn thành các bài tập & đề thi của lớp.
                      </p>
                    </div>
                  </div>

                  {leaderboardEntries.length === 0 ? (
                    <EmptyState
                      icon={Trophy}
                      title="Chưa có dữ liệu xếp hạng"
                      description="Khi học sinh hoàn thành đề thi hoặc bài tập được chấm điểm, bảng xếp hạng lớp sẽ tự động cập nhật tại đây."
                    />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-line text-xs text-ink-muted">
                            <th className="py-2 pr-3 font-medium">Hạng</th>
                            <th className="py-2 pr-3 font-medium">Học sinh</th>
                            <th className="px-3 py-2 text-center font-medium">Bài hoàn thành</th>
                            <th className="py-2 pl-3 text-right font-medium">Điểm trung bình</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {leaderboardEntries.map((entry, idx) => (
                            <tr key={entry.student.id}>
                              <td className="py-3 pr-3 font-mono font-bold text-ink">
                                {idx === 0 ? '🥇 #1' : idx === 1 ? '🥈 #2' : idx === 2 ? '🥉 #3' : `#${idx + 1}`}
                              </td>
                              <td className="py-3 pr-3">
                                <p className="font-semibold text-ink">{entry.student.full_name}</p>
                                <p className="text-xs text-ink-muted">@{entry.student.username}</p>
                              </td>
                              <td className="px-3 py-3 text-center font-mono text-xs text-ink-secondary">
                                {entry.completed}/{entry.totalAssignments}
                              </td>
                              <td className="py-3 pl-3 text-right font-mono text-base font-bold text-accent-600 tabular-nums">
                                {entry.avgScore.toFixed(2)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* QR INVITE MODAL */}
      {activeClass && (
        <QrModal
          open={showQrModal}
          title={activeClass.name}
          shareCode={activeClass.join_code}
          url={inviteUrl}
          subtitle={`Quét mã QR hoặc nhập mã ${activeClass.join_code} để tham gia lớp học`}
          onClose={() => setShowQrModal(false)}
        />
      )}

      {/* CUSTOMIZE CLASS MODAL */}
      {showCustomize && activeClass && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-zinc-950/60 p-4"
          onClick={() => setShowCustomize(false)}
        >
          <form
            onSubmit={handleSaveCustomize}
            className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl border border-line bg-surface p-6 text-xs shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">Tùy chỉnh giao diện & Mã lớp</h3>
              <button type="button" onClick={() => setShowCustomize(false)} className="text-ink-muted">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="label">Tên lớp học</label>
                <input
                  className="input"
                  value={editClassForm.name}
                  onChange={(e) => setEditClassForm({ ...editClassForm, name: e.target.value })}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Môn học</label>
                  <input
                    className="input"
                    value={editClassForm.subject}
                    onChange={(e) => setEditClassForm({ ...editClassForm, subject: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label">Khối lớp</label>
                  <input
                    className="input"
                    value={editClassForm.grade}
                    onChange={(e) => setEditClassForm({ ...editClassForm, grade: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <label className="label">Mô tả lớp học</label>
                <textarea
                  className="input min-h-[64px]"
                  value={editClassForm.description}
                  onChange={(e) => setEditClassForm({ ...editClassForm, description: e.target.value })}
                />
              </div>
              <div>
                <label className="label">Mã lớp / Đường dẫn tùy chỉnh (không giới hạn độ dài)</label>
                <div className="flex gap-1.5">
                  <input
                    className="input flex-1 font-mono"
                    value={editClassForm.custom_slug}
                    onChange={(e) => setEditClassForm({ ...editClassForm, custom_slug: e.target.value })}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setEditClassForm({ ...editClassForm, custom_slug: generateRandomClassCode(10) })
                    }
                    className="btn-secondary min-h-[38px] shrink-0 px-2.5 text-xs"
                  >
                    Sinh mã mới
                  </button>
                </div>
                {editCodeCheck && (
                  <p className={`mt-1 text-[11px] ${editCodeCheck.available ? 'text-status-success' : 'text-status-danger'}`}>
                    {editCodeCheck.available
                      ? `Mã "${editCodeCheck.normalized}" hợp lệ và khả dụng.`
                      : `Mã đã tồn tại. Gợi ý: ${(editCodeCheck.suggestions || []).slice(0, 3).join(', ')}`}
                  </p>
                )}
              </div>
              <div>
                <label className="label">URL ảnh bìa lớp (tùy chọn)</label>
                <input
                  className="input"
                  placeholder="https://... (để trống để dùng nền gradient)"
                  value={editClassForm.cover_image}
                  onChange={(e) => setEditClassForm({ ...editClassForm, cover_image: e.target.value })}
                />
              </div>
              <div>
                <label className="label">Màu chủ đạo lớp học</label>
                <div className="flex flex-wrap gap-2">
                  {COVER_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setEditClassForm({ ...editClassForm, theme_color: p.color })}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
                        editClassForm.theme_color === p.color
                          ? 'border-accent-500 bg-accent-50 font-semibold text-accent-700 dark:bg-accent-950/60 dark:text-accent-300'
                          : 'border-line text-ink-secondary'
                      }`}
                    >
                      <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: p.color }} />
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-surface-muted/40 p-2.5 text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={editClassForm.is_public}
                    onChange={(e) => setEditClassForm({ ...editClassForm, is_public: e.target.checked })}
                  />
                  Hiển thị công khai trên Khám phá
                </label>
                <div>
                  <label className="label">Chế độ tham gia</label>
                  <select
                    className="input py-1.5"
                    value={editClassForm.join_mode}
                    onChange={(e) =>
                      setEditClassForm({
                        ...editClassForm,
                        join_mode: e.target.value as ClassJoinModeOption,
                      })
                    }
                  >
                    <option value="AUTO_JOIN">Mở tự do</option>
                    <option value="APPROVAL_REQUIRED">Cần duyệt</option>
                    <option value="INVITE_ONLY">Chỉ theo lời mời</option>
                  </select>
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-ink-secondary">
                <input
                  type="checkbox"
                  checked={editClassForm.show_leaderboard}
                  onChange={(e) => setEditClassForm({ ...editClassForm, show_leaderboard: e.target.checked })}
                />
                Hiển thị tab Bảng xếp hạng lớp cho học sinh
              </label>

              {isOwnerOrAdmin && (
                <div className="rounded-xl border border-rose-500/35 bg-rose-500/5 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-rose-700 dark:text-rose-300">Vùng nguy hiểm</p>
                      <p className="text-[11px] text-ink-muted">
                        Giải tán lớp sẽ ẩn khỏi Khám phá và thông báo tới toàn bộ thành viên.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDisbandInput('');
                        setShowDisbandModal(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Giải tán lớp
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-line pt-3">
              <button type="button" onClick={() => setShowCustomize(false)} className="btn-secondary">
                Hủy
              </button>
              <button type="submit" disabled={savingCustomize} className="btn-accent">
                {savingCustomize ? 'Đang lưu...' : 'Lưu tùy chỉnh'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DISBAND CLASS MODAL (OWNER / ADMIN ONLY) */}
      {showDisbandModal && activeClass && isOwnerOrAdmin && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-zinc-950/65 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận giải tán lớp học"
          onClick={() => setShowDisbandModal(false)}
        >
          <form
            onSubmit={handleDisbandClass}
            onClick={(e) => e.stopPropagation()}
            className="card w-full max-w-md space-y-4 p-5 text-xs shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-600">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-rose-700 dark:text-rose-300">
                    Giải tán lớp học
                  </h3>
                  <p className="mt-0.5 text-ink-muted">
                    Hành động này không thể hoàn tác và sẽ thông báo tới tất cả học sinh trong lớp.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDisbandModal(false)}
                className="rounded-lg p-1 text-ink-muted hover:text-ink"
                aria-label="Đóng"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="label">
                Nhập chính xác tên lớp{' '}
                <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono font-bold text-ink">
                  {activeClass.name}
                </code>{' '}
                để mở khóa nút giải tán:
              </label>
              <input
                className="input font-semibold"
                placeholder={activeClass.name}
                value={disbandInput}
                onChange={(e) => setDisbandInput(e.target.value)}
                autoComplete="off"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowDisbandModal(false)}
                className="btn-secondary text-xs"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={!matchesExactDisbandName(disbandInput, activeClass.name) || disbanding}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {disbanding ? 'Đang giải tán...' : 'Xác nhận giải tán lớp'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ACK STATUS MODAL */}
      {ackModal && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-zinc-950/60 p-4"
          onClick={() => setAckModal(null)}
        >
          <div
            className="w-full max-w-md space-y-3 rounded-2xl border border-line bg-surface p-5 text-xs shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-ink">
                Xác nhận đã đọc: {ackModal.title} ({ackModal.acked.length}/{ackModal.total})
              </h3>
              <button type="button" onClick={() => setAckModal(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <p className="font-semibold text-status-success">Đã đọc ({ackModal.acked.length})</p>
              <p className="text-ink-secondary">
                {ackModal.acked.map((a) => a.user_name).join(', ') || 'Chưa có ai'}
              </p>
            </div>
            <div>
              <p className="font-semibold text-status-danger">Chưa đọc ({ackModal.pending.length})</p>
              <p className="text-ink-secondary">
                {ackModal.pending.map((u) => u.full_name).join(', ') || 'Tất cả đã đọc!'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* SUBMISSIONS GRADING MODAL */}
      {reviewAsg && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-zinc-950/60 p-4"
          onClick={() => setReviewAsg(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-2xl space-y-3 overflow-y-auto rounded-2xl border border-line bg-surface p-5 text-xs shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-ink">Bài nộp: {reviewAsg.title}</h3>
              <button type="button" onClick={() => setReviewAsg(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            {asgSubs.length === 0 ? (
              <p className="text-ink-muted">Chưa có học sinh nào nộp bài.</p>
            ) : (
              asgSubs.map((s) => (
                <div key={s.id} className="space-y-2 rounded-xl border border-line p-3">
                  <p className="font-semibold text-ink">
                    {s.student_name} <span className="font-normal text-ink-muted">({s.status})</span>
                  </p>
                  <pre className="whitespace-pre-wrap rounded bg-surface-muted p-2 font-sans text-xs text-ink">
                    {s.content}
                  </pre>
                  {s.ai_feedback && <p className="italic text-accent-600">Gợi ý AI: {s.ai_feedback}</p>}
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="number"
                      step="0.25"
                      min={0}
                      max={10}
                      placeholder="Điểm"
                      className="input w-24 py-1 text-xs"
                      value={
                        gradeDraft[s.id]?.score ?? (s.score_centi != null ? (s.score_centi / 100).toString() : '')
                      }
                      onChange={(e) =>
                        setGradeDraft((d) => ({
                          ...d,
                          [s.id]: { score: e.target.value, comment: d[s.id]?.comment ?? s.teacher_comment ?? '' },
                        }))
                      }
                    />
                    <input
                      placeholder="Nhận xét GV..."
                      className="input flex-1 py-1 text-xs"
                      value={gradeDraft[s.id]?.comment ?? s.teacher_comment ?? ''}
                      onChange={(e) =>
                        setGradeDraft((d) => ({
                          ...d,
                          [s.id]: { score: d[s.id]?.score ?? '', comment: e.target.value },
                        }))
                      }
                    />
                    <button
                      type="button"
                      onClick={() => handleGradeSub(s.id)}
                      className="btn-accent min-h-[34px] px-3 py-1 text-xs"
                    >
                      Lưu điểm
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </>
  );

  return embedded ? pageBody : <Layout>{pageBody}</Layout>;
}
