import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Cpu,
  Edit3,
  FileUp,
  Lock,
  Plus,
  Save,
  ShieldAlert,
  Sparkles,
  Upload,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { EngineBadge } from '@/components/EngineBadge';
import { ExamQuestionEditor } from '@/components/ExamQuestionEditor';
import { ImportPreviewModal } from '@/components/ImportPreviewModal';
import { LoadingSpinner } from '@/components/EmptyState';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { api } from '@/lib/api';
import { createId } from '@/lib/id';
import { parseExamText } from '@/lib/wasm';
import type { Difficulty, Exam, Question, QuestionType } from '@/types';
import type {
  AntiCheatConfig,
  ExamMode,
  ImportPreviewResult,
  LeaderboardMode,
  QuestionBank,
  ReviewPolicy,
  ScoringRule,
  Visibility,
} from '@/types/v2';
import {
  DEFAULT_ANTI_CHEAT,
  DEFAULT_SCORING_RULE,
  LEADERBOARD_MODE_LABELS,
  REVIEW_POLICY_LABELS,
  VISIBILITY_LABELS,
} from '@/types/v2';

type CreatorTab = 'upload' | 'ai' | 'manual';

export function ExamCreatorPage() {
  const { id } = useParams<{ id: string }>();
  const isEditing = Boolean(id);
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<CreatorTab>(isEditing ? 'manual' : 'upload');

  // Core metadata & v2 config
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [grade, setGrade] = useState('');
  const [description, setDescription] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const [shuffleTfItems, setShuffleTfItems] = useState(false);
  const [requireLogin, setRequireLogin] = useState(false);
  const [askClassName, setAskClassName] = useState(true);
  const [maxAttempts, setMaxAttempts] = useState(0); // 0 = Unlimited
  const [visibility, setVisibility] = useState<Visibility>('LINK_ONLY');
  const [examMode, setExamMode] = useState<ExamMode>('EXAM');
  const [reviewPolicy, setReviewPolicy] = useState<ReviewPolicy>('IMMEDIATE_FULL');
  const [leaderboardMode, setLeaderboardMode] = useState<LeaderboardMode>('BEST_ATTEMPT');
  const [leaderboardPublic, setLeaderboardPublic] = useState(true);
  const [accessPassword, setAccessPassword] = useState('');
  const [availableFrom, setAvailableFrom] = useState('');
  const [availableTo, setAvailableTo] = useState('');
  const [antiCheat, setAntiCheat] = useState<AntiCheatConfig>(DEFAULT_ANTI_CHEAT);
  const [scoringRule, setScoringRule] = useState<ScoringRule>(DEFAULT_SCORING_RULE);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [banks, setBanks] = useState<QuestionBank[]>([]);

  // Import state
  const [rawPaste, setRawPaste] = useState('');
  const [useAiFallback, setUseAiFallback] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [importPreview, setImportPreview] = useState<ImportPreviewResult | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // AI tab
  const [aiTopic, setAiTopic] = useState('');
  const [aiCount, setAiCount] = useState(10);
  const [aiDifficulty, setAiDifficulty] = useState<Difficulty>('medium');
  const [generatingAi, setGeneratingAi] = useState(false);

  useEffect(() => {
    api
      .get<QuestionBank[]>('/api/banks')
      .then(setBanks)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!id) return;
    let active = true;
    (async () => {
      try {
        const res = await api.get<Exam>(`/api/exams/${id}`);
        if (!active) return;
        setTitle(res.title || '');
        setSubject(res.subject || '');
        setGrade(res.grade || '');
        setDescription(res.description || '');
        setDurationMinutes(res.duration_minutes ?? 45);
        setShuffleQuestions(res.shuffle_questions ?? true);
        setShuffleOptions(res.shuffle_options ?? true);
        setShuffleTfItems(res.shuffle_true_false_items ?? false);
        setRequireLogin(res.require_login ?? false);
        setAskClassName(res.ask_class_name ?? true);
        setMaxAttempts(res.max_attempts ?? 0);
        setVisibility(res.visibility || 'LINK_ONLY');
        setExamMode(res.exam_mode || 'EXAM');
        setReviewPolicy(res.review_policy || (res.show_result_immediately === false ? 'SCORE_ONLY' : 'IMMEDIATE_FULL'));
        setLeaderboardMode(res.leaderboard_mode || 'BEST_ATTEMPT');
        setLeaderboardPublic(res.leaderboard_public ?? true);
        setAvailableFrom(res.available_from ? res.available_from.slice(0, 16) : '');
        setAvailableTo(res.available_to ? res.available_to.slice(0, 16) : '');
        if (res.anti_cheat_config) setAntiCheat(res.anti_cheat_config);
        if (res.scoring_rule) setScoringRule(res.scoring_rule);
        setQuestions(res.questions || []);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Không tải được đề thi.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id, toast]);

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsing(true);
    try {
      if (!title.trim()) setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
      const fd = new FormData();
      fd.append('file', file);
      if (useAiFallback) fd.append('use_ai', 'true');
      const res = await api.post<ImportPreviewResult>('/api/exams/parse-file-v2', fd);
      setImportPreview(res);
      toast.success(`Đã bóc tách ${res.questions.length} câu hỏi từ "${file.name}" — hãy kiểm tra & lưu!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi đọc tệp đề thi.');
    } finally {
      setParsing(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleParsePasted = async () => {
    if (!rawPaste.trim()) {
      toast.warning('Hãy dán nội dung đề thi trước.');
      return;
    }
    setParsing(true);
    try {
      if (useAiFallback) {
        const res = await api.post<ImportPreviewResult>('/api/exams/parse-file-v2', {
          text: rawPaste,
          use_ai: true,
        });
        setImportPreview(res);
      } else {
        // Use server v2 parser for full Part I–IV A50 support, fall back to local WASM if offline
        try {
          const res = await api.post<ImportPreviewResult>('/api/exams/parse-file-v2', {
            text: rawPaste,
            use_ai: false,
          });
          setImportPreview(res);
        } catch {
          const local = await parseExamText(rawPaste);
          setImportPreview({
            questions: local.questions.map((q) => ({
              id: q.id || createId('q'),
              content: q.content,
              options: q.options.length >= 2 ? q.options : ['', '', '', ''],
              correct_index: q.correct_index ?? 0,
              explanation: q.explanation || '',
              topic_tag: q.topic_tag || subject,
              difficulty: q.difficulty || 'medium',
              question_type: 'MCQ_SINGLE',
              section: 'PART_I',
              points_centi: 25,
            })),
            confidence: local.confidence,
            warnings: local.warnings || [],
            structured_warnings: [],
            detected_answer_key_count: local.detected_answer_key_count,
            extracted_media_count: 0,
            source: 'wasm-local',
            media_assets: [],
          });
        }
      }
    } finally {
      setParsing(false);
    }
  };

  const handleGenerateAi = async () => {
    if (!aiTopic.trim()) {
      toast.warning('Nhập chủ đề để AI tạo đề.');
      return;
    }
    setGeneratingAi(true);
    try {
      const res = await api.post<{ title?: string; questions?: Question[] }>('/api/exams/generate-ai', {
        topic: aiTopic.trim(),
        count: aiCount,
        difficulty: aiDifficulty,
        duration_minutes: durationMinutes,
        subject: subject.trim() || undefined,
      });
      const list = res.questions || [];
      if (list.length === 0) {
        toast.warning('AI chưa trả về câu hỏi nào.');
        return;
      }
      if (!title.trim()) setTitle(res.title || `Kiểm tra: ${aiTopic.trim()}`);
      setQuestions((prev) => [
        ...prev,
        ...list.map((q) => ({
          ...q,
          id: q.id || createId('q'),
          question_type: q.question_type || 'MCQ_SINGLE',
          section: q.section || 'PART_I',
          points_centi: q.points_centi ?? 25,
        })),
      ]);
      toast.success(`Đã thêm ${list.length} câu hỏi!`);
      setActiveTab('manual');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi sinh đề AI.');
    } finally {
      setGeneratingAi(false);
    }
  };

  const addQuestionByType = (qt: QuestionType) => {
    const secMap = {
      MCQ_SINGLE: 'PART_I',
      TRUE_FALSE_GROUP: 'PART_II',
      SHORT_ANSWER: 'PART_III',
      ESSAY: 'PART_IV',
    } as const;
    const ptsMap = { MCQ_SINGLE: 25, TRUE_FALSE_GROUP: 100, SHORT_ANSWER: 50, ESSAY: 200 };
    setQuestions((prev) => [
      ...prev,
      {
        id: createId('q'),
        content: '',
        options: qt === 'MCQ_SINGLE' ? ['', '', '', ''] : [],
        correct_index: 0,
        explanation: '',
        topic_tag: subject,
        difficulty: 'medium',
        question_type: qt,
        section: secMap[qt],
        points_centi: ptsMap[qt],
        cognitive_level: 'UNDERSTAND',
        true_false_items:
          qt === 'TRUE_FALSE_GROUP'
            ? [
                { id: 'a', content: '', is_true: true },
                { id: 'b', content: '', is_true: false },
                { id: 'c', content: '', is_true: true },
                { id: 'd', content: '', is_true: false },
              ]
            : [],
        accepted_answers: [],
        numeric_tolerance: 0,
        rubric_criteria: qt === 'ESSAY' ? [{ id: createId('rub'), description: 'Lập luận đúng', max_score_centi: 100 }] : [],
        allow_essay_images: qt === 'ESSAY',
      },
    ]);
  };

  const handleSaveToBank = async (bankId: string, edited: Question[]) => {
    await api.post(`/api/banks/${bankId}/import-questions`, { questions: edited });
    toast.success(`Đã lưu ${edited.length} câu hỏi vào Ngân hàng!`);
  };

  const handleSaveExam = async () => {
    if (!title.trim()) {
      toast.warning('Vui lòng nhập tiêu đề đề thi.');
      return;
    }
    if (questions.length === 0) {
      toast.warning('Đề thi cần ít nhất 1 câu hỏi.');
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        title: title.trim(),
        subject: subject.trim(),
        grade: grade.trim(),
        description: description.trim(),
        duration_minutes: durationMinutes,
        shuffle_questions: shuffleQuestions,
        shuffle_options: shuffleOptions,
        shuffle_true_false_items: shuffleTfItems,
        show_result_immediately: reviewPolicy === 'IMMEDIATE_FULL',
        require_login: requireLogin,
        ask_class_name: askClassName,
        max_attempts: maxAttempts,
        visibility,
        exam_mode: examMode,
        review_policy: reviewPolicy,
        leaderboard_mode: leaderboardMode,
        leaderboard_public: leaderboardPublic,
        available_from: availableFrom ? new Date(availableFrom).toISOString() : '',
        available_to: availableTo ? new Date(availableTo).toISOString() : '',
        anti_cheat_config: antiCheat,
        scoring_rule: scoringRule,
        questions,
        is_published: true,
      };
      if (accessPassword.trim() || isEditing) {
        if (accessPassword.trim()) payload.access_password = accessPassword.trim();
      }
      if (isEditing && id) {
        await api.patch(`/api/exams/${id}`, payload);
        toast.success('Đã cập nhật đề thi Exam Engine v2!');
      } else {
        await api.post('/api/exams', payload);
        toast.success('Đã xuất bản đề thi mới chuẩn A50!');
      }
      navigate(user?.role === 'STUDENT' ? '/dashboard' : '/teacher');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể lưu đề thi.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Layout>
        <LoadingSpinner label="Đang tải nội dung đề thi..." />
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              to={user?.role === 'STUDENT' ? '/dashboard' : '/teacher'}
              className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Quay lại
            </Link>
            <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
              {isEditing ? 'Chỉnh sửa đề thi (A50)' : 'Tạo đề thi chuẩn THPT 2025+ (A50)'}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <EngineBadge />
            <button type="button" onClick={handleSaveExam} disabled={saving} className="btn-accent">
              <Save className="h-4 w-4" />
              {saving ? 'Đang lưu...' : isEditing ? 'Lưu thay đổi' : `Xuất bản (${questions.length} câu)`}
            </button>
          </div>
        </div>

        {/* Metadata & Full v2 Settings */}
        <div className="card space-y-5 p-5">
          <div className="grid gap-4 md:grid-cols-4">
            <div className="md:col-span-2">
              <label className="label">Tiêu đề đề thi</label>
              <input
                className="input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Đề thi thử THPT 2025 — Toán học (Mẫu A50)"
              />
            </div>
            <div>
              <label className="label">Môn học</label>
              <input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Toán học" />
            </div>
            <div>
              <label className="label">Thời lượng (phút)</label>
              <input
                type="number"
                min={1}
                max={300}
                className="input tabular-nums"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Math.max(1, Number(e.target.value) || 45))}
              />
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-4 text-xs">
            <div>
              <label className="label">Chế độ phòng</label>
              <select className="input text-xs" value={examMode} onChange={(e) => setExamMode(e.target.value as ExamMode)}>
                <option value="EXAM">Phòng thi (nghiêm ngặt)</option>
                <option value="PRACTICE">Luyện tập (gợi ý tức thì)</option>
              </select>
            </div>
            <div>
              <label className="label">Phạm vi hiển thị</label>
              <select className="input text-xs" value={visibility} onChange={(e) => setVisibility(e.target.value as Visibility)}>
                {(Object.keys(VISIBILITY_LABELS) as Visibility[]).map((v) => (
                  <option key={v} value={v}>
                    {VISIBILITY_LABELS[v]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Chính sách xem lại</label>
              <select className="input text-xs" value={reviewPolicy} onChange={(e) => setReviewPolicy(e.target.value as ReviewPolicy)}>
                {(Object.keys(REVIEW_POLICY_LABELS) as ReviewPolicy[]).map((r) => (
                  <option key={r} value={r}>
                    {REVIEW_POLICY_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Chế độ BXH Azota</label>
              <select className="input text-xs" value={leaderboardMode} onChange={(e) => setLeaderboardMode(e.target.value as LeaderboardMode)}>
                {(Object.keys(LEADERBOARD_MODE_LABELS) as LeaderboardMode[]).map((m) => (
                  <option key={m} value={m}>
                    {LEADERBOARD_MODE_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-4 text-xs">
            <div>
              <label className="label flex items-center gap-1">
                <Lock className="h-3 w-3" /> Mật khẩu vào thi (tùy chọn)
              </label>
              <input
                type="password"
                className="input text-xs"
                value={accessPassword}
                onChange={(e) => setAccessPassword(e.target.value)}
                placeholder={isEditing ? 'Để trống = giữ nguyên' : 'Không đặt mật khẩu'}
              />
            </div>
            <div>
              <label className="label">Số lượt làm (0 = Không giới hạn)</label>
              <input
                type="number"
                min={0}
                max={100}
                className="input font-mono text-xs"
                value={maxAttempts}
                onChange={(e) => setMaxAttempts(Math.max(0, Number(e.target.value) || 0))}
              />
            </div>
            <div>
              <label className="label">Mở đề từ</label>
              <input
                type="datetime-local"
                className="input text-xs"
                value={availableFrom}
                onChange={(e) => setAvailableFrom(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Đóng đề lúc</label>
              <input
                type="datetime-local"
                className="input text-xs"
                value={availableTo}
                onChange={(e) => setAvailableTo(e.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            {[
              { label: 'Trộn câu trong từng Phần', checked: shuffleQuestions, set: setShuffleQuestions },
              { label: 'Trộn phương án (giữ ghim)', checked: shuffleOptions, set: setShuffleOptions },
              { label: 'Trộn 4 ý a/b/c/d Đ-S', checked: shuffleTfItems, set: setShuffleTfItems },
              { label: 'Bắt buộc đăng nhập', checked: requireLogin, set: setRequireLogin },
              { label: 'Bắt buộc nhập lớp', checked: askClassName, set: setAskClassName },
              { label: 'Công khai BXH', checked: leaderboardPublic, set: setLeaderboardPublic },
            ].map((item) => (
              <label key={item.label} className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-200 px-3 py-1.5 dark:border-zinc-800">
                <input type="checkbox" checked={item.checked} onChange={(e) => item.set(e.target.checked)} />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          <details className="rounded-xl border border-zinc-200 px-4 py-3 text-xs dark:border-zinc-800">
            <summary className="flex cursor-pointer items-center gap-2 font-semibold text-zinc-700 dark:text-zinc-300">
              <ShieldAlert className="h-4 w-4 text-amber-500" />
              Cấu hình Giám sát thi (Anti-Cheat) & Bảng điểm Phần II Đúng/Sai
            </summary>
            <div className="mt-3 grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <p className="font-semibold">Giám sát thi</p>
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={antiCheat.enabled} onChange={(e) => setAntiCheat({ ...antiCheat, enabled: e.target.checked })} />
                    Bật Anti-Cheat
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={antiCheat.track_tab_switch} onChange={(e) => setAntiCheat({ ...antiCheat, track_tab_switch: e.target.checked })} />
                    Chuyển tab
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={antiCheat.track_blur} onChange={(e) => setAntiCheat({ ...antiCheat, track_blur: e.target.checked })} />
                    Mất focus cửa sổ
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={antiCheat.require_fullscreen} onChange={(e) => setAntiCheat({ ...antiCheat, require_fullscreen: e.target.checked })} />
                    Toàn màn hình
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={antiCheat.block_copy_context} onChange={(e) => setAntiCheat({ ...antiCheat, block_copy_context: e.target.checked })} />
                    Chặn copy / chuột phải
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <label className="inline-flex items-center gap-1.5">
                    Giới hạn vi phạm:
                    <input
                      type="number"
                      min={0}
                      max={50}
                      className="input w-16 py-1 font-mono text-xs"
                      value={antiCheat.max_violations ?? 0}
                      onChange={(e) => {
                        const v = Number(e.target.value) || 0;
                        setAntiCheat({ ...antiCheat, max_violations: v > 0 ? v : null });
                      }}
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={antiCheat.auto_submit_on_max}
                      onChange={(e) => setAntiCheat({ ...antiCheat, auto_submit_on_max: e.target.checked })}
                    />
                    Tự nộp bài khi vượt ngưỡng
                  </label>
                </div>
              </div>
              <div className="space-y-2">
                <p className="font-semibold">Thang điểm lũy tiến Phần II Đúng/Sai (chuẩn Bộ GD&ĐT: 0 / 0.1 / 0.25 / 0.5 / 1.0)</p>
                <div className="grid grid-cols-5 gap-1.5">
                  {[0, 1, 2, 3, 4].map((cnt) => (
                    <label key={cnt} className="space-y-1 text-center">
                      <span className="text-[10px] text-zinc-500">Đúng {cnt}/4</span>
                      <input
                        type="number"
                        step="0.05"
                        min="0"
                        className="input px-1 py-1 text-center font-mono text-xs"
                        value={scoringRule.true_false_points_centi[cnt] / 100}
                        onChange={(e) => {
                          const next = [...scoringRule.true_false_points_centi] as [number, number, number, number, number];
                          next[cnt] = Math.max(0, Math.round((Number(e.target.value) || 0) * 100));
                          setScoringRule({ true_false_points_centi: next });
                        }}
                      />
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </details>
        </div>

        {/* 3-Way Creator Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-zinc-200 dark:border-zinc-800">
          {[
            { id: 'upload' as CreatorTab, label: 'Import thông minh (.docx/.doc/.pdf/text)', icon: FileUp },
            { id: 'ai' as CreatorTab, label: 'Sinh đề bằng AI', icon: Sparkles },
            { id: 'manual' as CreatorTab, label: `Biên tập (${questions.length})`, icon: Edit3 },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                  activeTab === t.id
                    ? 'border-accent-600 text-accent-600 dark:border-accent-400 dark:text-accent-400'
                    : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400'
                }`}
              >
                <Icon className="h-4 w-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        {activeTab === 'upload' && (
          <div className="card space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Smart Document Parser v2 (XML + OMML → LaTeX + Ảnh)</h2>
                <p className="text-xs text-zinc-500">
                  Nhận diện đáp án tô màu đỏ (dải đỏ), in đậm, gạch chân, highlight, `*A.`, `[x]`, bảng đáp án cuối file (Phần I/II/III), và mở màn hình duyệt trước khi lưu!
                </p>
              </div>
              <input ref={fileRef} type="file" accept=".docx,.doc,.pdf,.txt" onChange={handleUploadFile} className="hidden" />
              <button type="button" onClick={() => fileRef.current?.click()} disabled={parsing} className="btn-primary text-xs">
                <Upload className="h-3.5 w-3.5" />
                {parsing ? 'Đang bóc tách...' : 'Chọn DOCX / DOC / PDF / TXT'}
              </button>
            </div>

            <textarea
              className="input min-h-[160px] font-mono text-xs leading-relaxed"
              value={rawPaste}
              onChange={(e) => setRawPaste(e.target.value)}
              placeholder={`PHẦN I. TRẮC NGHIỆM NHIỀU LỰA CHỌN\nCâu 1: ...\n*A. ...\nB. ...\nPHẦN II. ĐÚNG/SAI\nCâu 1: ...\na) ... [Đ]\nb) ... [S]\nPHẦN III. TRẢ LỜI NGẮN\nCâu 1: ...\nĐáp án: 12,5`}
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs">
                <input type="checkbox" checked={useAiFallback} onChange={(e) => setUseAiFallback(e.target.checked)} />
                Bật AI Fallback Parser (chạy theo chunk khi đề PDF / bố cục tự do)
              </label>
              <button type="button" onClick={handleParsePasted} disabled={parsing} className="btn-accent text-xs">
                <Cpu className="h-3.5 w-3.5" />
                Bóc tách & Mở màn hình duyệt
              </button>
            </div>
          </div>
        )}

        {activeTab === 'ai' && (
          <div className="card space-y-4 p-5">
            <textarea
              className="input min-h-[110px]"
              value={aiTopic}
              onChange={(e) => setAiTopic(e.target.value)}
              placeholder="Mô tả chủ đề, bài học hoặc yêu cầu kiến thức..."
            />
            <div className="flex flex-wrap items-end gap-4">
              <div>
                <label className="label">Số câu</label>
                <input type="number" min={3} max={30} className="input w-24" value={aiCount} onChange={(e) => setAiCount(Number(e.target.value) || 10)} />
              </div>
              <div>
                <label className="label">Độ khó</label>
                <select className="input w-40" value={aiDifficulty} onChange={(e) => setAiDifficulty(e.target.value as Difficulty)}>
                  <option value="easy">Nhận biết / Dễ</option>
                  <option value="medium">Thông hiểu</option>
                  <option value="hard">Vận dụng</option>
                </select>
              </div>
              <button type="button" onClick={handleGenerateAi} disabled={generatingAi} className="btn-accent">
                <Sparkles className="h-4 w-4" />
                {generatingAi ? 'Đang sinh câu hỏi...' : 'Tạo bộ câu hỏi AI'}
              </button>
            </div>
          </div>
        )}

        {/* Questions List */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Danh sách câu hỏi ({questions.length})</h2>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => addQuestionByType('MCQ_SINGLE')} className="btn-secondary text-xs">
                <Plus className="h-3.5 w-3.5" /> Phần I (MCQ)
              </button>
              <button type="button" onClick={() => addQuestionByType('TRUE_FALSE_GROUP')} className="btn-secondary text-xs">
                <Plus className="h-3.5 w-3.5" /> Phần II (Đ/S)
              </button>
              <button type="button" onClick={() => addQuestionByType('SHORT_ANSWER')} className="btn-secondary text-xs">
                <Plus className="h-3.5 w-3.5" /> Phần III (Ngắn)
              </button>
              <button type="button" onClick={() => addQuestionByType('ESSAY')} className="btn-secondary text-xs">
                <Plus className="h-3.5 w-3.5" /> Phần IV (Tự luận)
              </button>
            </div>
          </div>

          {questions.length === 0 ? (
            <div className="card-muted p-8 text-center text-sm text-zinc-500">
              Chưa có câu hỏi nào. Hãy Import DOCX/PDF/Text, sinh đề AI hoặc thêm câu hỏi theo từng Phần ở trên.
            </div>
          ) : (
            <div className="space-y-4">
              {questions.map((q, idx) => (
                <ExamQuestionEditor
                  key={q.id}
                  question={q}
                  index={idx}
                  onChange={(updated) => setQuestions((prev) => prev.map((item, i) => (i === idx ? updated : item)))}
                  onDelete={() => setQuestions((prev) => prev.filter((_, i) => i !== idx))}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      {importPreview && (
        <ImportPreviewModal
          preview={importPreview}
          banks={banks}
          onClose={() => setImportPreview(null)}
          onSaveToExam={(edited) => {
            setQuestions((prev) => [...prev, ...edited]);
            setActiveTab('manual');
            toast.success(`Đã đưa ${edited.length} câu hỏi vào đề thi!`);
          }}
          onSaveToBank={handleSaveToBank}
        />
      )}
    </Layout>
  );
}
