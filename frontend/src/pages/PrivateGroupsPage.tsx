import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  BarChart3,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  FilePlus2,
  FileText,
  FlaskConical,
  KeyRound,
  Lock,
  MessageSquare,
  Pin,
  Play,
  Plus,
  RefreshCw,
  Send,
  Settings,
  Shield,
  Sparkles,
  Timer,
  Trophy,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { MathText } from '@/components/MathText';
import { MediaBlockInserterModal } from '@/components/exams/MediaBlockInserterModal';
import { QuestionMediaBlocksRenderer } from '@/components/exams/QuestionMediaBlocksRenderer';
import { useAuth } from '@/contexts/AuthContext';
import { useEconomy } from '@/contexts/EconomyContext';
import { useToast } from '@/contexts/ToastContext';
import {
  addGroupDraftComment,
  contributeGroupSpace,
  createGroupExamDraft,
  createGroupMiniQuiz,
  createPrivateGroup,
  getGroupLeaderboard,
  getPrivateGroupDetail,
  groupPomodoroAction,
  joinPrivateGroupByCode,
  listGroupExamDrafts,
  listGroupMessages,
  listGroupMiniQuizzes,
  listMyPrivateGroups,
  managePrivateGroupMember,
  pinGroupMessage,
  postGroupMessage,
  submitGroupMiniQuiz,
  transitionGroupDraftStatus,
  updateGroupExamDraft,
  updatePrivateGroupSettings,
} from '@/lib/api';
import { formatDateTime, formatExactNumber } from '@/lib/format';
import { realtimeWs } from '@/lib/ws';
import type {
  GroupExamDraft,
  GroupMemberEntry,
  GroupMessageItem,
  GroupMiniQuizItem,
  PrivateGroup,
  Question,
  QuestionMediaBlock,
} from '@/types';
import { isTeacherOrAboveRole } from '@/types';

const DRAFT_STATUS_META: Record<
  GroupExamDraft['status'],
  { label: string; cls: string }
> = {
  draft: { label: 'Nháp', cls: 'bg-zinc-500/15 text-ink-secondary' },
  pending_review: { label: 'Chờ duyệt', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  approved: { label: 'Đã duyệt', cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300' },
  published: { label: 'Đã xuất bản', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
};

export function PrivateGroupsPage({ embedded = false }: { embedded?: boolean }) {
  const { user } = useAuth();
  const { refreshWallet } = useEconomy();
  const toast = useToast();
  const canUseTeacherStudio = isTeacherOrAboveRole(user?.role);

  const [groups, setGroups] = useState<PrivateGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeGroup, setActiveGroup] = useState<PrivateGroup | null>(null);
  const [myRole, setMyRole] = useState<string>('member');
  const [innerTab, setInnerTab] = useState<'chat' | 'vault' | 'pomodoro' | 'quiz' | 'members'>('chat');

  // Create & Join Modals
  const [showCreate, setShowCreate] = useState(false);
  const [createKind, setCreateKind] = useState<'teacher_exam_studio' | 'student_study_group'>(
    canUseTeacherStudio ? 'teacher_exam_studio' : 'student_study_group'
  );
  const [createName, setCreateName] = useState('');
  const [createSubject, setCreateSubject] = useState('Toán học');
  const [createDesc, setCreateDesc] = useState('');
  const [createPolicy, setCreatePolicy] = useState<'approval' | 'auto'>('approval');
  const [inviteInput, setInviteInput] = useState('');

  // Group Chat state
  const [messages, setMessages] = useState<GroupMessageItem[]>([]);
  const [msgInput, setMsgInput] = useState('');
  const [attachLabTitle, setAttachLabTitle] = useState('');

  // Teacher Exam Vault state
  const [drafts, setDrafts] = useState<GroupExamDraft[]>([]);
  const [activeDraft, setActiveDraft] = useState<GroupExamDraft | null>(null);
  const [newDraftTitle, setNewDraftTitle] = useState('');
  const [newQuestionStem, setNewQuestionStem] = useState('');
  const [newQuestionOpts, setNewQuestionOpts] = useState(['', '', '', '']);
  const [newQuestionCorrect, setNewQuestionCorrect] = useState(0);
  const [newQuestionMediaBlocks, setNewQuestionMediaBlocks] = useState<QuestionMediaBlock[]>([]);
  const [mediaInserterOpen, setMediaInserterOpen] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentQid, setCommentQid] = useState('');

  // Student Mini-Quiz & Leaderboard & Space Upgrade
  const [quizzes, setQuizzes] = useState<GroupMiniQuizItem[]>([]);
  const [quizTitle, setQuizTitle] = useState('');
  const [quizQ, setQuizQ] = useState('');
  const [quizOpts, setQuizOpts] = useState(['', '', '', '']);
  const [quizAns, setQuizAns] = useState(0);
  const [takingQuiz, setTakingQuiz] = useState<GroupMiniQuizItem | null>(null);
  const [quizSelections, setQuizSelections] = useState<Array<number | null>>([]);
  const [leaderboard, setLeaderboard] = useState<GroupMemberEntry[]>([]);
  const [contributeAmt, setContributeAmt] = useState(100);
  const [pomoTopic, setPomoTopic] = useState('Ôn luyện chuyên đề cùng nhóm');
  const [pomoNowMs, setPomoNowMs] = useState(() => Date.now());

  const loadGroups = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listMyPrivateGroups();
      const list = res.items || [];
      setGroups(list);
      if (list.length > 0 && !selectedId) {
        setSelectedId(list[0].id);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tải được danh sách Nhóm kín.');
    } finally {
      setLoading(false);
    }
  }, [selectedId, toast]);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  const loadGroupWorkspace = useCallback(async (gid: string) => {
    try {
      const detail = await getPrivateGroupDetail(gid);
      setActiveGroup(detail.group);
      setMyRole(detail.my_group_role);
      const isStudio = detail.group.kind === 'teacher_exam_studio';
      const [msgRes, lbRes, extraRes] = await Promise.all([
        listGroupMessages(gid),
        getGroupLeaderboard(gid),
        isStudio ? listGroupExamDrafts(gid) : listGroupMiniQuizzes(gid),
      ]);
      setMessages(msgRes.items || []);
      setLeaderboard(lbRes.items || []);
      if (isStudio) {
        const dList = (extraRes as { items: GroupExamDraft[] }).items || [];
        setDrafts(dList);
        if (dList.length > 0) setActiveDraft((prev) => dList.find((x) => x.id === prev?.id) || dList[0]);
        else setActiveDraft(null);
      } else {
        setQuizzes((extraRes as { items: GroupMiniQuizItem[] }).items || []);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể mở nhóm kín này.');
    }
  }, [toast]);

  useEffect(() => {
    if (selectedId) void loadGroupWorkspace(selectedId);
  }, [selectedId, loadGroupWorkspace]);

  // Live Pomodoro countdown & realtime group WS events
  useEffect(() => {
    const t = setInterval(() => setPomoNowMs(Date.now()), 1000);
    const unsubMsg = realtimeWs.on<{ group_id?: string; message?: GroupMessageItem }>(
      'group:message',
      (p) => {
        if (p?.group_id === selectedId && p.message) {
          setMessages((prev) =>
            prev.some((m) => m.id === p.message!.id) ? prev : [...prev, p.message!]
          );
        }
      }
    );
    const unsubPomo = realtimeWs.on<{ group_id?: string; pomodoro?: PrivateGroup['pomodoro'] }>(
      'group:pomodoro',
      (p) => {
        if (p?.group_id === selectedId && p.pomodoro) {
          setActiveGroup((prev) => (prev ? { ...prev, pomodoro: p.pomodoro! } : prev));
        }
      }
    );
    return () => {
      clearInterval(t);
      unsubMsg();
      unsubPomo();
    };
  }, [selectedId]);

  const isManager = myRole === 'lead' || myRole === 'deputy' || myRole === 'admin';

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createName.trim().length < 3) return;
    try {
      const created = await createPrivateGroup({
        kind: createKind,
        name: createName.trim(),
        subject: createSubject,
        description: createDesc.trim(),
        join_policy: createPolicy,
      });
      toast.success(`Đã tạo nhóm kín "${created.name}"! Mã mời: ${created.invite_code}`);
      setShowCreate(false);
      setCreateName('');
      setCreateDesc('');
      setGroups((prev) => [created, ...prev]);
      setSelectedId(created.id);
      setInnerTab(created.kind === 'teacher_exam_studio' ? 'vault' : 'chat');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tạo được nhóm kín.');
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteInput.trim()) return;
    try {
      const res = await joinPrivateGroupByCode(inviteInput.trim().toUpperCase());
      toast.success(res.message);
      setInviteInput('');
      if (res.group) {
        setGroups((prev) => [res.group!, ...prev.filter((g) => g.id !== res.group!.id)]);
        setSelectedId(res.group.id);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tham gia được bằng mã mời này.');
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || (!msgInput.trim() && !attachLabTitle.trim())) return;
    try {
      const attachments = attachLabTitle.trim()
        ? [
            {
              kind: 'share_card',
              title: attachLabTitle.trim(),
              subtitle: 'Thẻ học liệu / Mô phỏng đính kèm',
              url: `/library?q=${encodeURIComponent(attachLabTitle.trim())}`,
            },
          ]
        : [];
      const sent = await postGroupMessage(activeGroup.id, {
        content: msgInput.trim() || `Chia sẻ học liệu: ${attachLabTitle.trim()}`,
        attachments,
      });
      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      setMsgInput('');
      setAttachLabTitle('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không gửi được tin nhắn.');
    }
  };

  const handleCreateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !newDraftTitle.trim()) return;
    try {
      const created = await createGroupExamDraft(activeGroup.id, {
        title: newDraftTitle.trim(),
        subject: activeGroup.subject,
        grade: activeGroup.grade,
        duration_minutes: 45,
        questions: [],
      });
      setDrafts((prev) => [created, ...prev]);
      setActiveDraft(created);
      setNewDraftTitle('');
      toast.success('Đã tạo Đề Nháp Mật mới!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi tạo đề nháp.');
    }
  };

  const handleAppendQuestionToDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !activeDraft || !newQuestionStem.trim()) return;
    const opts = newQuestionOpts.map((o) => o.trim()).filter(Boolean);
    if (opts.length < 2) {
      toast.warning('Nhập ít nhất 2 phương án trả lời.');
      return;
    }
    const nextQ: Question = {
      id: `dq-${Date.now()}`,
      content: newQuestionStem.trim(),
      options: opts,
      correct_index: Math.min(newQuestionCorrect, opts.length - 1),
      question_type: 'MCQ_SINGLE',
      section: 'PART_I',
      points_centi: 25,
      media_blocks: newQuestionMediaBlocks,
    };
    try {
      const updated = await updateGroupExamDraft(activeGroup.id, activeDraft.id, {
        questions: [...activeDraft.questions, nextQ],
        change_summary: `Bổ sung câu ${activeDraft.questions.length + 1}`,
      });
      setActiveDraft(updated);
      setDrafts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      setNewQuestionStem('');
      setNewQuestionOpts(['', '', '', '']);
      setNewQuestionMediaBlocks([]);
      toast.success('Đã lưu câu hỏi và ghi lịch sử phiên bản!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi lưu câu hỏi.');
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !activeDraft || !commentText.trim()) return;
    const qid = commentQid || activeDraft.questions[0]?.id || 'general';
    try {
      const c = await addGroupDraftComment(activeGroup.id, activeDraft.id, {
        question_id: qid,
        content: commentText.trim(),
      });
      setActiveDraft((prev) =>
        prev ? { ...prev, comments: [...prev.comments, { ...c, author_id: user?.id || '', resolved: false }] } : prev
      );
      setCommentText('');
      toast.success('Đã gửi bình luận góp ý cho câu hỏi.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không gửi được góp ý.');
    }
  };

  const handleTransitionStatus = async (status: GroupExamDraft['status']) => {
    if (!activeGroup || !activeDraft) return;
    try {
      const res = await transitionGroupDraftStatus(activeGroup.id, activeDraft.id, status);
      if (res.draft) {
        setActiveDraft(res.draft);
        setDrafts((prev) => prev.map((d) => (d.id === res.draft!.id ? res.draft! : d)));
      }
      if (status === 'published' && res.published_share_code) {
        toast.success(`Đã xuất bản đề thi ra Phòng thi! Mã phòng: ${res.published_share_code}`);
      } else {
        toast.success(`Đã chuyển trạng thái sang "${DRAFT_STATUS_META[status].label}".`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không chuyển được trạng thái đề.');
    }
  };

  const handlePomodoro = async (action: 'start' | 'join' | 'leave' | 'stop' | 'complete') => {
    if (!activeGroup) return;
    try {
      const pomo = await groupPomodoroAction(activeGroup.id, {
        action,
        duration_minutes: 25,
        topic: pomoTopic,
      });
      setActiveGroup((prev) => (prev ? { ...prev, pomodoro: pomo } : prev));
      if (action === 'complete') {
        toast.success('Hoàn thành phiên học chung! Cả nhóm nhận điểm nỗ lực tuần.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi đồng bộ đồng hồ học chung.');
    }
  };

  const handleCreateMiniQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !quizTitle.trim() || !quizQ.trim()) return;
    const opts = quizOpts.map((o) => o.trim()).filter(Boolean);
    if (opts.length < 2) return;
    try {
      const created = await createGroupMiniQuiz(activeGroup.id, {
        title: quizTitle.trim(),
        subject: activeGroup.subject,
        questions: [{ content: quizQ.trim(), options: opts, correct_index: Math.min(quizAns, opts.length - 1) }],
      });
      setQuizzes((prev) => [created, ...prev]);
      setQuizTitle('');
      setQuizQ('');
      setQuizOpts(['', '', '', '']);
      toast.success('Đã tạo Đố nhanh trong nhóm!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tạo được Đố nhanh.');
    }
  };

  const handleSubmitMiniQuiz = async () => {
    if (!activeGroup || !takingQuiz) return;
    try {
      const res = await submitGroupMiniQuiz(activeGroup.id, takingQuiz.id, {
        answers: quizSelections,
        duration_sec: 30,
      });
      toast.success(`Đúng ${res.score}/${res.total} câu · Nhận +${res.earned_weekly_points} điểm nỗ lực tuần!`);
      setTakingQuiz(null);
      void loadGroupWorkspace(activeGroup.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi nộp Đố nhanh.');
    }
  };

  const handleContributeSpace = async () => {
    if (!activeGroup) return;
    try {
      const res = await contributeGroupSpace(activeGroup.id, contributeAmt);
      toast.success(`Đã đóng góp ${contributeAmt} MLC nâng cấp Không gian Nhóm lên Cấp ${res.space_level}!`);
      void refreshWallet();
      void loadGroupWorkspace(activeGroup.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể đóng góp nâng cấp nhóm.');
    }
  };

  const pomoRemainingSec = useMemo(() => {
    if (!activeGroup?.pomodoro?.active) return 0;
    return Math.max(0, Math.floor((activeGroup.pomodoro.ends_at_ms - pomoNowMs) / 1000));
  }, [activeGroup?.pomodoro, pomoNowMs]);

  const content = (
    <div className="space-y-5 text-xs">
      {/* Header & Join Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-ink">
            <Lock className="h-5 w-5 text-accent-600" />
            Nhóm Kín ({canUseTeacherStudio ? 'Hội đồng Ra đề & Nhóm Học tập' : 'Nhóm Học tập'})
          </h1>
          <p className="mt-0.5 text-xs text-ink-muted">
            Không gian bảo mật cao: chỉ thành viên được mời hoặc duyệt mới truy cập được nội dung.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleJoinByCode} className="flex items-center gap-1.5">
            <input
              className="input h-9 w-36 font-mono text-xs uppercase"
              placeholder="Mã mời nhóm..."
              value={inviteInput}
              onChange={(e) => setInviteInput(e.target.value.toUpperCase())}
            />
            <button type="submit" className="btn-secondary h-9 px-3 text-xs">
              <KeyRound className="h-3.5 w-3.5" /> Tham gia
            </button>
          </form>
          <button type="button" onClick={() => setShowCreate(true)} className="btn-accent h-9 px-3.5 text-xs">
            <Plus className="h-4 w-4" /> Tạo Nhóm kín
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left Sidebar: My Private Groups */}
        <aside className="card space-y-2 p-3 lg:col-span-3">
          <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
            Nhóm của bạn ({groups.length})
          </p>
          {loading ? (
            <p className="py-6 text-center text-ink-muted">Đang tải...</p>
          ) : groups.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line p-4 text-center text-ink-muted">
              Chưa tham gia nhóm kín nào. Nhập mã mời hoặc tạo nhóm mới!
            </p>
          ) : (
            <div className="space-y-1.5">
              {groups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(g.id);
                    setInnerTab(g.kind === 'teacher_exam_studio' ? 'vault' : 'chat');
                  }}
                  className={`w-full rounded-xl border p-2.5 text-left transition-all ${
                    selectedId === g.id
                      ? 'border-accent-500 bg-accent-500/10'
                      : 'border-line bg-surface hover:bg-surface-muted/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        g.kind === 'teacher_exam_studio'
                          ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {g.kind === 'teacher_exam_studio' ? 'Tổ Ra đề GV' : 'Nhóm Học tập'}
                    </span>
                    <span className="text-[10px] text-ink-muted">Cấp {g.space_level}</span>
                  </div>
                  <p className="mt-1 truncate font-bold text-ink">{g.name}</p>
                  <p className="text-[10px] text-ink-muted">
                    {g.members.length}/{g.max_members} thành viên · Mã {g.invite_code}
                  </p>
                </button>
              ))}
            </div>
          )}
        </aside>

        {/* Right Workspace */}
        <section className="card p-4 lg:col-span-9">
          {!activeGroup ? (
            <div className="py-16 text-center text-ink-muted">
              Chọn một nhóm kín bên trái hoặc tạo mới để bắt đầu.
            </div>
          ) : (
            <div className="space-y-4">
              {/* Group Top Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-ink">{activeGroup.name}</h2>
                    <span className="rounded-full bg-surface-muted px-2 py-0.5 font-mono text-[11px] font-bold text-accent-600">
                      Mã mời: {activeGroup.invite_code}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(activeGroup.invite_code);
                        toast.success('Đã sao chép mã mời nhóm!');
                      }}
                      className="rounded p-1 text-ink-muted hover:text-ink"
                      title="Sao chép mã mời"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    {activeGroup.description || 'Không gian học tập & làm việc kín'} · Không gian Cấp{' '}
                    <strong className="text-ink">{activeGroup.space_level}</strong>
                  </p>
                </div>

                {/* Inner Navigation Tabs */}
                <div className="flex flex-wrap gap-1.5">
                  {activeGroup.kind === 'teacher_exam_studio' && (
                    <button
                      type="button"
                      onClick={() => setInnerTab('vault')}
                      className={`rounded-lg px-3 py-1.5 font-semibold ${
                        innerTab === 'vault' ? 'bg-accent-600 text-white' : 'bg-surface-muted text-ink-secondary'
                      }`}
                    >
                      <FileText className="mr-1 inline h-3.5 w-3.5" />
                      Kho Đề Nháp Mật ({drafts.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setInnerTab('chat')}
                    className={`rounded-lg px-3 py-1.5 font-semibold ${
                      innerTab === 'chat' ? 'bg-accent-600 text-white' : 'bg-surface-muted text-ink-secondary'
                    }`}
                  >
                    <MessageSquare className="mr-1 inline h-3.5 w-3.5" />
                    Chat nhóm
                  </button>
                  <button
                    type="button"
                    onClick={() => setInnerTab('pomodoro')}
                    className={`rounded-lg px-3 py-1.5 font-semibold ${
                      innerTab === 'pomodoro' ? 'bg-accent-600 text-white' : 'bg-surface-muted text-ink-secondary'
                    }`}
                  >
                    <Timer className="mr-1 inline h-3.5 w-3.5" />
                    Học chung Pomodoro
                  </button>
                  {activeGroup.kind === 'student_study_group' && (
                    <button
                      type="button"
                      onClick={() => setInnerTab('quiz')}
                      className={`rounded-lg px-3 py-1.5 font-semibold ${
                        innerTab === 'quiz' ? 'bg-accent-600 text-white' : 'bg-surface-muted text-ink-secondary'
                      }`}
                    >
                      <Trophy className="mr-1 inline h-3.5 w-3.5" />
                      Đố nhanh & BXH
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setInnerTab('members')}
                    className={`rounded-lg px-3 py-1.5 font-semibold ${
                      innerTab === 'members' ? 'bg-accent-600 text-white' : 'bg-surface-muted text-ink-secondary'
                    }`}
                  >
                    <Settings className="mr-1 inline h-3.5 w-3.5" />
                    Quản trị ({activeGroup.members.length})
                  </button>
                </div>
              </div>

              {/* TAB: TEACHER PRIVATE EXAM VAULT */}
              {innerTab === 'vault' && activeGroup.kind === 'teacher_exam_studio' && (
                <div className="grid gap-4 lg:grid-cols-12">
                  <div className="space-y-2.5 lg:col-span-4">
                    <form onSubmit={handleCreateDraft} className="flex gap-1.5">
                      <input
                        className="input flex-1 text-xs"
                        placeholder="Tên đề nháp mật mới..."
                        value={newDraftTitle}
                        onChange={(e) => setNewDraftTitle(e.target.value)}
                      />
                      <button type="submit" className="btn-accent px-2.5">
                        <FilePlus2 className="h-4 w-4" />
                      </button>
                    </form>
                    <div className="space-y-1.5">
                      {drafts.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setActiveDraft(d)}
                          className={`w-full rounded-xl border p-2.5 text-left ${
                            activeDraft?.id === d.id
                              ? 'border-accent-500 bg-accent-500/10'
                              : 'border-line bg-surface-muted/35'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                DRAFT_STATUS_META[d.status].cls
                              }`}
                            >
                              {DRAFT_STATUS_META[d.status].label}
                            </span>
                            <span className="font-mono text-[10px] text-ink-muted">v{d.current_version}</span>
                          </div>
                          <p className="mt-1 truncate font-bold text-ink">{d.title}</p>
                          <p className="text-[10px] text-ink-muted">
                            {d.questions.length} câu · {d.comments.length} góp ý
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-4 lg:col-span-8">
                    {!activeDraft ? (
                      <p className="rounded-xl border border-dashed border-line py-10 text-center text-ink-muted">
                        Tạo hoặc chọn một Đề Nháp Mật để cả Tổ chuyên môn cùng biên soạn & phản biện.
                      </p>
                    ) : (
                      <>
                        {/* Workflow Status Bar */}
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-muted/40 p-3">
                          <div>
                            <p className="font-bold text-ink">{activeDraft.title}</p>
                            <p className="text-[11px] text-ink-muted">
                              Phiên bản v{activeDraft.current_version} · Tạo bởi {activeDraft.creator_name}
                              {activeDraft.published_share_code && (
                                <span className="ml-2 font-mono font-bold text-emerald-600">
                                  Mã phòng thi: {activeDraft.published_share_code}
                                </span>
                              )}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {activeDraft.status === 'draft' && (
                              <button
                                type="button"
                                onClick={() => void handleTransitionStatus('pending_review')}
                                className="btn-secondary px-2.5 py-1 text-[11px]"
                              >
                                Gửi Tổ trưởng duyệt
                              </button>
                            )}
                            {isManager && activeDraft.status === 'pending_review' && (
                              <button
                                type="button"
                                onClick={() => void handleTransitionStatus('approved')}
                                className="btn-secondary px-2.5 py-1 text-[11px] text-sky-600"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" /> Duyệt đề
                              </button>
                            )}
                            {isManager && activeDraft.status !== 'published' && (
                              <button
                                type="button"
                                onClick={() => void handleTransitionStatus('published')}
                                className="btn-accent px-3 py-1 text-[11px]"
                              >
                                Xuất bản ra Phòng thi
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Questions List */}
                        <div className="space-y-2">
                          {activeDraft.questions.map((q, idx) => (
                            <div key={q.id} className="space-y-2 rounded-xl border border-line bg-surface p-3">
                              <p className="font-bold text-ink">
                                Câu {idx + 1}: <MathText text={q.content} />
                              </p>
                              {Array.isArray(q.media_blocks) && q.media_blocks.length > 0 && (
                                <QuestionMediaBlocksRenderer blocks={q.media_blocks} examSafe={false} />
                              )}
                              <div className="grid gap-1 sm:grid-cols-2">
                                {q.options.map((opt, oi) => (
                                  <span
                                    key={oi}
                                    className={`rounded-lg px-2 py-1 text-[11px] ${
                                      oi === q.correct_index
                                        ? 'bg-emerald-500/15 font-semibold text-emerald-700 dark:text-emerald-300'
                                        : 'bg-surface-muted/50 text-ink-secondary'
                                    }`}
                                  >
                                    {String.fromCharCode(65 + oi)}. {opt}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Quick Add Question Form */}
                        {activeDraft.status !== 'published' && (
                          <form onSubmit={handleAppendQuestionToDraft} className="space-y-2 rounded-xl border border-line bg-surface-muted/30 p-3">
                            <p className="font-bold text-ink">Đóng góp câu hỏi mới vào đề mật</p>
                            <textarea
                              rows={2}
                              className="input text-xs"
                              placeholder="Nội dung câu hỏi (hỗ trợ công thức $...$)..."
                              value={newQuestionStem}
                              onChange={(e) => setNewQuestionStem(e.target.value)}
                            />
                            <div className="grid gap-1.5 sm:grid-cols-2">
                              {newQuestionOpts.map((v, i) => (
                                <input
                                  key={i}
                                  className="input text-xs"
                                  placeholder={`Đáp án ${String.fromCharCode(65 + i)}`}
                                  value={v}
                                  onChange={(e) => {
                                    const next = [...newQuestionOpts];
                                    next[i] = e.target.value;
                                    setNewQuestionOpts(next);
                                  }}
                                />
                              ))}
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <label className="flex items-center gap-1.5 text-[11px]">
                                  Đáp án đúng:
                                  <select
                                    value={newQuestionCorrect}
                                    onChange={(e) => setNewQuestionCorrect(Number(e.target.value))}
                                    className="input h-7 w-16 text-xs"
                                  >
                                    {[0, 1, 2, 3].map((i) => (
                                      <option key={i} value={i}>
                                        {String.fromCharCode(65 + i)}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                                <button
                                  type="button"
                                  onClick={() => setMediaInserterOpen(true)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-accent-500/40 bg-accent-600/10 px-2.5 py-1 text-[11px] font-semibold text-accent-700 hover:bg-accent-600/20 dark:text-accent-300"
                                >
                                  <BarChart3 className="h-3.5 w-3.5" />
                                  Chèn Biểu đồ / Sơ đồ / 3D ({newQuestionMediaBlocks.length})
                                </button>
                              </div>
                              <button type="submit" className="btn-accent px-3 py-1.5 text-xs">
                                Thêm câu hỏi
                              </button>
                            </div>
                            <MediaBlockInserterModal
                              open={mediaInserterOpen}
                              onClose={() => setMediaInserterOpen(false)}
                              onInsert={(blk) =>
                                setNewQuestionMediaBlocks((prev) => [...prev, blk])
                              }
                            />
                          </form>
                        )}

                        {/* Per-Question Comments & Version History */}
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="space-y-2 rounded-xl border border-line p-3">
                            <p className="font-bold text-ink">Bình luận góp ý ({activeDraft.comments.length})</p>
                            <form onSubmit={handleAddComment} className="space-y-1.5">
                              <select
                                value={commentQid}
                                onChange={(e) => setCommentQid(e.target.value)}
                                className="input h-8 text-xs"
                              >
                                <option value="">Góp ý chung / Câu đầu tiên</option>
                                {activeDraft.questions.map((q, idx) => (
                                  <option key={q.id} value={q.id}>
                                    Câu {idx + 1}
                                  </option>
                                ))}
                              </select>
                              <div className="flex gap-1.5">
                                <input
                                  className="input flex-1 text-xs"
                                  placeholder="Nhập góp ý sửa đề..."
                                  value={commentText}
                                  onChange={(e) => setCommentText(e.target.value)}
                                />
                                <button type="submit" className="btn-secondary px-2.5">
                                  Gửi
                                </button>
                              </div>
                            </form>
                            <div className="max-h-36 space-y-1 overflow-y-auto">
                              {activeDraft.comments.map((c) => (
                                <div key={c.id} className="rounded-lg bg-surface-muted/50 px-2.5 py-1.5 text-[11px]">
                                  <span className="font-bold text-ink">{c.author_name}: </span>
                                  <span>{c.content}</span>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="space-y-2 rounded-xl border border-line p-3">
                            <p className="font-bold text-ink">Lịch sử phiên bản ({activeDraft.versions.length})</p>
                            <div className="max-h-48 space-y-1 overflow-y-auto">
                              {[...activeDraft.versions].reverse().map((v) => (
                                <div key={v.version} className="rounded-lg bg-surface-muted/50 px-2.5 py-1.5 text-[11px]">
                                  <p className="font-bold text-ink">
                                    v{v.version} · {v.editor_name}
                                  </p>
                                  <p className="text-ink-muted">
                                    {v.summary} · {formatDateTime(v.created_at)}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* TAB: GROUP REALTIME CHAT */}
              {innerTab === 'chat' && (
                <div className="space-y-3">
                  <div className="h-[360px] space-y-2 overflow-y-auto rounded-xl border border-line bg-surface-muted/25 p-3">
                    {messages.length === 0 ? (
                      <p className="py-12 text-center text-ink-muted">
                        Chưa có tin nhắn nào. Bắt đầu trao đổi công thức Toán ($x^2+y^2=r^2$) hoặc chia sẻ mô phỏng!
                      </p>
                    ) : (
                      messages.map((m) => (
                        <div
                          key={m.id}
                          className={`rounded-xl border p-2.5 ${
                            m.is_pinned
                              ? 'border-amber-400 bg-amber-50/50 dark:bg-amber-950/20'
                              : 'border-line bg-surface'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-ink">{m.sender_name}</span>
                              {m.is_pinned && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">
                                  <Pin className="h-2.5 w-2.5" /> Đã ghim
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[10px] text-ink-muted">
                              <span>{formatDateTime(m.created_at)}</span>
                              {isManager && (
                                <button
                                  type="button"
                                  onClick={() => void pinGroupMessage(activeGroup.id, m.id).then(() => loadGroupWorkspace(activeGroup.id))}
                                  className="hover:text-accent-600"
                                  title="Ghim tin nhắn"
                                >
                                  <Pin className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="mt-1 text-xs text-ink">
                            <MathText text={m.content} />
                          </div>
                          {m.attachments && m.attachments.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {m.attachments.map((att, idx) => (
                                <Link
                                  key={idx}
                                  to={att.url || '/library'}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-accent-300/60 bg-accent-500/10 px-2.5 py-1 text-[11px] font-semibold text-accent-700 dark:text-accent-300"
                                >
                                  <FlaskConical className="h-3.5 w-3.5" />
                                  {att.title || 'Thẻ học liệu'}
                                </Link>
                              ))}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  <form onSubmit={handleSendMessage} className="space-y-2">
                    <div className="flex gap-2">
                      <input
                        className="input flex-1 text-xs"
                        placeholder="Nhắn tin nhóm (hỗ trợ công thức $...$ như $\\Delta = b^2 - 4ac$)..."
                        value={msgInput}
                        onChange={(e) => setMsgInput(e.target.value)}
                      />
                      <button type="submit" className="btn-accent px-4">
                        <Send className="h-3.5 w-3.5" /> Gửi
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <FlaskConical className="h-3.5 w-3.5 text-ink-muted" />
                      <input
                        className="input h-8 flex-1 text-[11px]"
                        placeholder="Đính kèm nhanh thẻ Mô phỏng / Câu sai (tùy chọn)..."
                        value={attachLabTitle}
                        onChange={(e) => setAttachLabTitle(e.target.value)}
                      />
                    </div>
                  </form>
                </div>
              )}

              {/* TAB: CO-STUDY POMODORO ROOM */}
              {innerTab === 'pomodoro' && (
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-4 rounded-2xl border border-line bg-surface-muted/35 p-5 text-center">
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-accent-600/15 px-3 py-1 text-xs font-bold text-accent-600">
                      <Clock className="h-3.5 w-3.5" />
                      Phòng Học Chung Pomodoro (Đồng bộ cả nhóm)
                    </div>
                    <p className="font-mono text-4xl font-extrabold tabular-nums text-ink">
                      {activeGroup.pomodoro.active
                        ? `${String(Math.floor(pomoRemainingSec / 60)).padStart(2, '0')}:${String(
                            pomoRemainingSec % 60
                          ).padStart(2, '0')}`
                        : '25:00'}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {activeGroup.pomodoro.active
                        ? `Đang học: ${activeGroup.pomodoro.topic} · Chủ trì: ${activeGroup.pomodoro.host_name || 'Thành viên'}`
                        : 'Sẵn sàng bắt đầu phiên học tập trung 25 phút cùng bạn bè'}
                    </p>
                    {!activeGroup.pomodoro.active && (
                      <input
                        className="input text-center text-xs"
                        value={pomoTopic}
                        onChange={(e) => setPomoTopic(e.target.value)}
                        placeholder="Chủ đề phiên tập trung..."
                      />
                    )}
                    <div className="flex flex-wrap justify-center gap-2">
                      {!activeGroup.pomodoro.active ? (
                        <button
                          type="button"
                          onClick={() => void handlePomodoro('start')}
                          className="btn-accent px-4 py-2 text-xs"
                        >
                          <Play className="h-3.5 w-3.5" /> Bắt đầu phiên 25 phút
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => void handlePomodoro('join')}
                            className="btn-accent px-3 py-1.5 text-xs"
                          >
                            Tham gia học cùng
                          </button>
                          <button
                            type="button"
                            onClick={() => void handlePomodoro('complete')}
                            className="btn-secondary px-3 py-1.5 text-xs text-emerald-600"
                          >
                            Hoàn tất & Nhận điểm
                          </button>
                          <button
                            type="button"
                            onClick={() => void handlePomodoro('stop')}
                            className="btn-ghost px-3 py-1.5 text-xs text-rose-600"
                          >
                            Dừng
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="space-y-3 rounded-2xl border border-line p-4">
                    <h3 className="font-bold text-ink">
                      Bạn bè đang học ({activeGroup.pomodoro.participant_ids.length})
                    </h3>
                    <div className="space-y-1.5">
                      {activeGroup.members.map((m) => {
                        const studying = activeGroup.pomodoro.participant_ids.includes(m.user_id);
                        return (
                          <div
                            key={m.user_id}
                            className="flex items-center justify-between rounded-xl border border-line bg-surface-muted/30 px-3 py-2"
                          >
                            <span className="font-semibold text-ink">{m.full_name}</span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                studying
                                  ? 'bg-emerald-500/15 text-emerald-600'
                                  : 'bg-zinc-500/15 text-ink-muted'
                              }`}
                            >
                              {studying ? 'Đang tập trung' : 'Nghỉ giải lao'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: STUDENT MINI-QUIZ & WEEKLY LEADERBOARD */}
              {innerTab === 'quiz' && (
                <div className="grid gap-4 lg:grid-cols-12">
                  <div className="space-y-3 lg:col-span-7">
                    {takingQuiz ? (
                      <div className="space-y-3 rounded-xl border border-accent-400 bg-accent-500/5 p-4">
                        <div className="flex items-center justify-between">
                          <h3 className="font-bold text-ink">{takingQuiz.title}</h3>
                          <button type="button" onClick={() => setTakingQuiz(null)} className="btn-ghost p-1">
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                        {takingQuiz.questions.map((q, qi) => (
                          <div key={q.id} className="space-y-1.5 rounded-xl border border-line bg-surface p-3">
                            <p className="font-semibold text-ink">
                              Câu {qi + 1}: <MathText text={q.content} />
                            </p>
                            <div className="grid gap-1.5 sm:grid-cols-2">
                              {q.options.map((opt, oi) => (
                                <button
                                  key={oi}
                                  type="button"
                                  onClick={() => {
                                    const next = [...quizSelections];
                                    next[qi] = oi;
                                    setQuizSelections(next);
                                  }}
                                  className={`rounded-lg border px-2.5 py-1.5 text-left text-xs ${
                                    quizSelections[qi] === oi
                                      ? 'border-accent-600 bg-accent-600 text-white'
                                      : 'border-line bg-surface-muted/40 text-ink'
                                  }`}
                                >
                                  {String.fromCharCode(65 + oi)}. {opt}
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                        <button type="button" onClick={() => void handleSubmitMiniQuiz()} className="btn-accent">
                          Nộp bài Đố nhanh
                        </button>
                      </div>
                    ) : (
                      <>
                        <form onSubmit={handleCreateMiniQuiz} className="space-y-2 rounded-xl border border-line bg-surface-muted/35 p-3">
                          <p className="font-bold text-ink">Tạo câu Đố nhanh cho nhóm</p>
                          <input
                            className="input text-xs"
                            placeholder="Chủ đề đố nhanh..."
                            value={quizTitle}
                            onChange={(e) => setQuizTitle(e.target.value)}
                          />
                          <input
                            className="input text-xs"
                            placeholder="Câu hỏi..."
                            value={quizQ}
                            onChange={(e) => setQuizQ(e.target.value)}
                          />
                          <div className="grid grid-cols-2 gap-1.5">
                            {quizOpts.map((v, i) => (
                              <input
                                key={i}
                                className="input text-xs"
                                placeholder={`Phương án ${String.fromCharCode(65 + i)}`}
                                value={v}
                                onChange={(e) => {
                                  const next = [...quizOpts];
                                  next[i] = e.target.value;
                                  setQuizOpts(next);
                                }}
                              />
                            ))}
                          </div>
                          <div className="flex items-center justify-between">
                            <label className="flex items-center gap-1.5 text-[11px]">
                              Đáp án đúng:
                              <select
                                value={quizAns}
                                onChange={(e) => setQuizAns(Number(e.target.value))}
                                className="input h-7 w-16 text-xs"
                              >
                                {[0, 1, 2, 3].map((i) => (
                                  <option key={i} value={i}>
                                    {String.fromCharCode(65 + i)}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <button type="submit" className="btn-accent px-3 py-1.5 text-xs">
                              Đăng Đố nhanh
                            </button>
                          </div>
                        </form>

                        <div className="space-y-2">
                          {quizzes.map((qz) => (
                            <div
                              key={qz.id}
                              className="flex items-center justify-between rounded-xl border border-line bg-surface p-3"
                            >
                              <div>
                                <p className="font-bold text-ink">{qz.title}</p>
                                <p className="text-[11px] text-ink-muted">
                                  {qz.questions.length} câu · {qz.attempts.length} lượt thử sức · Tạo bởi {qz.creator_name}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setTakingQuiz(qz);
                                  setQuizSelections(Array(qz.questions.length).fill(null));
                                }}
                                className="btn-accent px-3 py-1.5 text-xs"
                              >
                                Thử sức
                              </button>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Weekly Effort Leaderboard + Space MLC Sink */}
                  <div className="space-y-3 lg:col-span-5">
                    <div className="space-y-2 rounded-xl border border-line p-3.5">
                      <h3 className="flex items-center gap-1.5 font-bold text-ink">
                        <Award className="h-4 w-4 text-amber-500" />
                        BXH Nỗ lực tuần của nhóm
                      </h3>
                      {leaderboard.map((m, idx) => (
                        <div
                          key={m.user_id}
                          className="flex items-center justify-between rounded-lg bg-surface-muted/40 px-2.5 py-1.5"
                        >
                          <span className="font-semibold text-ink">
                            #{idx + 1} {m.full_name}
                          </span>
                          <span className="font-mono font-bold text-accent-600">{m.weekly_points} điểm</span>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-2 rounded-xl border border-amber-300/60 bg-amber-50/40 p-3.5 dark:border-amber-800/60 dark:bg-amber-950/25">
                      <h4 className="flex items-center gap-1.5 font-bold text-ink">
                        <Sparkles className="h-4 w-4 text-amber-500" />
                        Nâng cấp Không gian Nhóm (Cấp {activeGroup.space_level})
                      </h4>
                      <p className="text-[11px] text-ink-muted">
                        Quỹ đã đóng góp: <strong>{formatExactNumber(activeGroup.space_mlc_pool)} MLC</strong> (mỗi 500 MLC thăng 1 cấp không gian).
                      </p>
                      <div className="flex gap-2">
                        <select
                          value={contributeAmt}
                          onChange={(e) => setContributeAmt(Number(e.target.value))}
                          className="input h-8 flex-1 text-xs"
                        >
                          <option value={50}>50 MLC</option>
                          <option value={100}>100 MLC</option>
                          <option value={250}>250 MLC</option>
                          <option value={500}>500 MLC</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => void handleContributeSpace()}
                          className="btn-accent h-8 px-3 text-xs"
                        >
                          <Coins className="h-3.5 w-3.5" /> Đóng góp
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: GROUP MANAGEMENT & MEMBERS */}
              {innerTab === 'members' && (
                <div className="space-y-4">
                  {isManager && (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface-muted/35 p-3">
                      <button
                        type="button"
                        onClick={() =>
                          void updatePrivateGroupSettings(activeGroup.id, { rotate_invite_code: true }).then((g) => {
                            setActiveGroup(g);
                            toast.success(`Đã đổi mã mời mới: ${g.invite_code}`);
                          })
                        }
                        className="btn-secondary text-xs"
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Đổi mã mời mới
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void updatePrivateGroupSettings(activeGroup.id, {
                            admin_only_chat: !activeGroup.admin_only_chat,
                          }).then((g) => {
                            setActiveGroup(g);
                            toast.success(
                              g.admin_only_chat
                                ? 'Đã bật chế độ Chỉ quản trị nhóm được nhắn tin.'
                                : 'Đã mở nhắn tin cho toàn bộ thành viên.'
                            );
                          })
                        }
                        className="btn-secondary text-xs"
                      >
                        <Shield className="h-3.5 w-3.5" />
                        {activeGroup.admin_only_chat ? 'Tắt chế độ chỉ QTV nhắn tin' : 'Bật chỉ QTV nhắn tin'}
                      </button>
                    </div>
                  )}

                  {isManager && activeGroup.pending_requests.length > 0 && (
                    <div className="space-y-2">
                      <p className="font-bold text-ink">
                        Yêu cầu chờ duyệt ({activeGroup.pending_requests.length})
                      </p>
                      {activeGroup.pending_requests.map((p) => (
                        <div
                          key={p.user_id}
                          className="flex items-center justify-between rounded-xl border border-amber-300/60 bg-amber-50/40 p-2.5 dark:bg-amber-950/20"
                        >
                          <div>
                            <p className="font-semibold text-ink">{p.full_name}</p>
                            <p className="text-[11px] text-ink-muted">@{p.username}</p>
                          </div>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                void managePrivateGroupMember(activeGroup.id, p.user_id, 'approve').then((g) => {
                                  setActiveGroup(g);
                                  toast.success(`Đã duyệt ${p.full_name} vào nhóm.`);
                                })
                              }
                              className="btn-accent px-2.5 py-1 text-[11px]"
                            >
                              <UserCheck className="h-3.5 w-3.5" /> Duyệt
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void managePrivateGroupMember(activeGroup.id, p.user_id, 'reject').then((g) =>
                                  setActiveGroup(g)
                                )
                              }
                              className="btn-ghost px-2 py-1 text-[11px] text-rose-600"
                            >
                              Từ chối
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <p className="font-bold text-ink">Danh sách thành viên ({activeGroup.members.length})</p>
                    {activeGroup.members.map((m) => (
                      <div
                        key={m.user_id}
                        className="flex items-center justify-between rounded-xl border border-line bg-surface p-2.5"
                      >
                        <div>
                          <p className="font-semibold text-ink">
                            {m.full_name}{' '}
                            <span className="ml-1 rounded bg-surface-muted px-1.5 py-0.5 text-[10px] font-bold text-accent-600">
                              {m.group_role === 'lead'
                                ? 'Trưởng nhóm'
                                : m.group_role === 'deputy'
                                ? 'Phó nhóm'
                                : 'Thành viên'}
                            </span>
                          </p>
                          <p className="text-[11px] text-ink-muted">
                            {m.weekly_points} điểm tuần · Đóng góp {formatExactNumber(m.contributed_mlc)} MLC
                          </p>
                        </div>
                        {isManager && m.user_id !== activeGroup.owner_id && (
                          <div className="flex gap-1.5">
                            {myRole === 'lead' && (
                              <button
                                type="button"
                                onClick={() =>
                                  void managePrivateGroupMember(
                                    activeGroup.id,
                                    m.user_id,
                                    m.group_role === 'deputy' ? 'demote_member' : 'promote_deputy'
                                  ).then(setActiveGroup)
                                }
                                className="btn-secondary px-2 py-1 text-[11px]"
                              >
                                {m.group_role === 'deputy' ? 'Hạ thành viên' : 'Bổ nhiệm Phó nhóm'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                void managePrivateGroupMember(activeGroup.id, m.user_id, 'kick').then((g) => {
                                  setActiveGroup(g);
                                  toast.info(`Đã mời ${m.full_name} ra khỏi nhóm.`);
                                })
                              }
                              className="btn-ghost px-2 py-1 text-[11px] text-rose-600"
                            >
                              <UserMinus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Create Group Modal */}
      {showCreate && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-zinc-950/60 p-4"
          onClick={() => setShowCreate(false)}
        >
          <div className="card w-full max-w-md space-y-3 p-5" onClick={(e) => e.stopPropagation()}>
            <h3 className="flex items-center gap-2 text-base font-bold text-ink">
              <Users className="h-4 w-4 text-accent-600" />
              Tạo Nhóm kín mới
            </h3>
            <form onSubmit={handleCreateGroup} className="space-y-3">
              <div>
                <label className="label">Loại nhóm kín</label>
                <select
                  className="input text-xs"
                  value={createKind}
                  onChange={(e) =>
                    setCreateKind(e.target.value as 'teacher_exam_studio' | 'student_study_group')
                  }
                >
                  {canUseTeacherStudio && (
                    <option value="teacher_exam_studio">
                      Hội đồng / Tổ Chuyên môn Ra đề (Chỉ Giáo viên)
                    </option>
                  )}
                  <option value="student_study_group">Nhóm Học tập Kín (Cùng bạn bè)</option>
                </select>
              </div>
              <div>
                <label className="label">Tên nhóm</label>
                <input
                  className="input text-xs"
                  placeholder="VD: Tổ Toán 12 - Biên soạn Đề GK2"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="label">Môn học</label>
                  <input
                    className="input text-xs"
                    value={createSubject}
                    onChange={(e) => setCreateSubject(e.target.value)}
                  />
                </div>
                <div>
                  <label className="label">Cơ chế vào nhóm</label>
                  <select
                    className="input text-xs"
                    value={createPolicy}
                    onChange={(e) => setCreatePolicy(e.target.value as 'approval' | 'auto')}
                  >
                    <option value="approval">Trưởng nhóm duyệt</option>
                    <option value="auto">Tự động vào bằng mã mời</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="label">Mô tả</label>
                <textarea
                  rows={2}
                  className="input text-xs"
                  value={createDesc}
                  onChange={(e) => setCreateDesc(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setShowCreate(false)} className="btn-secondary text-xs">
                  Hủy
                </button>
                <button type="submit" className="btn-accent text-xs">
                  Tạo nhóm
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );

  if (embedded) return content;
  return <Layout>{content}</Layout>;
}
