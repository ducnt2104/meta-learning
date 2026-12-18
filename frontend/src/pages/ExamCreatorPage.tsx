import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Cpu,
  Edit3,
  FileUp,
  Plus,
  Save,
  Sparkles,
  Upload,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { EngineBadge } from '@/components/EngineBadge';
import { ExamQuestionEditor } from '@/components/ExamQuestionEditor';
import { LoadingSpinner } from '@/components/EmptyState';
import { useToast } from '@/contexts/ToastContext';
import { api } from '@/lib/api';
import { createId } from '@/lib/id';
import { parseExamText } from '@/lib/wasm';
import type { Difficulty, Exam, ExamSettings, Question, WasmParseResult } from '@/types';

type CreatorTab = 'ai' | 'upload' | 'manual';

const DEFAULT_SETTINGS: ExamSettings = {
  duration_minutes: 45,
  shuffle_questions: true,
  shuffle_options: true,
  show_result_immediately: true,
  require_login: false,
  require_class_name: true,
  max_attempts: 1,
  anti_cheat_enabled: true,
};

export function ExamCreatorPage() {
  const { id } = useParams<{ id: string }>();
  const isEditing = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();

  const [loading, setLoading] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<CreatorTab>(isEditing ? 'manual' : 'upload');

  // Core Exam fields
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [settings, setSettings] = useState<ExamSettings>(DEFAULT_SETTINGS);
  const [questions, setQuestions] = useState<Question[]>([]);

  // AI tab state
  const [aiTopic, setAiTopic] = useState('');
  const [aiCount, setAiCount] = useState(10);
  const [aiDifficulty, setAiDifficulty] = useState<Difficulty>('medium');
  const [generatingAi, setGeneratingAi] = useState(false);

  // Upload / WASM Instant Paste-to-Exam tab state
  const [rawPaste, setRawPaste] = useState('');
  const [parsing, setParsing] = useState(false);
  const [livePreview, setLivePreview] = useState<{
    count: number;
    confidence: number;
    keys: number;
    elapsedMs: number;
    items: Question[];
  } | null>(null);
  const [parseMeta, setParseMeta] = useState<{
    confidence: number;
    keys: number;
    warnings: string[];
    elapsedMs: number;
    source: 'wasm-local' | 'server';
  } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Real-time WASM Worker parse preview as teacher pastes Word/Zalo/PDF text
  useEffect(() => {
    const trimmed = rawPaste.trim();
    if (!trimmed || trimmed.length < 15) {
      setLivePreview(null);
      return;
    }
    let active = true;
    const t = setTimeout(async () => {
      const t0 = performance.now();
      const parsed = await parseExamText(trimmed);
      const elapsed = performance.now() - t0;
      if (!active) return;
      setLivePreview({
        count: parsed.questions.length,
        confidence: parsed.confidence,
        keys: parsed.detected_answer_key_count,
        elapsedMs: elapsed,
        items: parsed.questions.slice(0, 3).map((q) => ({
          id: q.id || createId('q'),
          content: q.content,
          options: q.options.length >= 2 ? q.options : ['', '', '', ''],
          correct_index: q.correct_index ?? 0,
          explanation: q.explanation || '',
          topic_tag: q.topic_tag || subject,
          difficulty: q.difficulty || 'medium',
        })),
      });
    }, 120);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [rawPaste, subject]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    (async () => {
      try {
        const res = await api.get<Exam>(`/api/exams/${id}`);
        if (!active) return;
        setTitle(res.title || '');
        setSubject(res.subject || '');
        setDescription(res.description || '');
        setSettings({
          duration_minutes: res.duration_minutes ?? res.settings?.duration_minutes ?? DEFAULT_SETTINGS.duration_minutes,
          shuffle_questions: res.shuffle_questions ?? res.settings?.shuffle_questions ?? DEFAULT_SETTINGS.shuffle_questions,
          shuffle_options: res.shuffle_options ?? res.settings?.shuffle_options ?? DEFAULT_SETTINGS.shuffle_options,
          show_result_immediately:
            res.show_result_immediately ?? res.settings?.show_result_immediately ?? DEFAULT_SETTINGS.show_result_immediately,
          require_login: res.require_login ?? res.settings?.require_login ?? DEFAULT_SETTINGS.require_login,
          require_class_name:
            res.ask_class_name ?? res.settings?.require_class_name ?? DEFAULT_SETTINGS.require_class_name,
          max_attempts: res.max_attempts ?? res.settings?.max_attempts ?? DEFAULT_SETTINGS.max_attempts,
          anti_cheat_enabled: res.settings?.anti_cheat_enabled ?? true,
        });
        setQuestions(res.questions || []);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Không tải được đề thi');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id, toast]);

  const applyParsedResult = (parsed: WasmParseResult, elapsedMs: number, source: 'wasm-local' | 'server') => {
    const mapped: Question[] = parsed.questions.map((q) => ({
      id: q.id || createId('q'),
      content: q.content,
      options: q.options.length >= 2 ? q.options : ['', '', '', ''],
      correct_index: q.correct_index ?? 0,
      explanation: q.explanation || '',
      topic_tag: q.topic_tag || subject,
      difficulty: q.difficulty || 'medium',
    }));
    setQuestions((prev) => [...prev, ...mapped]);
    setParseMeta({
      confidence: parsed.confidence,
      keys: parsed.detected_answer_key_count,
      warnings: parsed.warnings || [],
      elapsedMs,
      source,
    });
    toast.success(`Đã bóc tách ${mapped.length} câu hỏi trong ${elapsedMs.toFixed(1)}ms!`);
  };

  const handleParsePasted = async () => {
    if (!rawPaste.trim()) {
      toast.warning('Hãy dán nội dung đề thi vào khung văn bản trước.');
      return;
    }
    setParsing(true);
    try {
      const t0 = performance.now();
      const parsed = await parseExamText(rawPaste);
      const elapsed = performance.now() - t0;
      applyParsedResult(parsed, elapsed, 'wasm-local');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi bóc tách văn bản');
    } finally {
      setParsing(false);
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsing(true);
    try {
      const lower = file.name.toLowerCase();
      if (!title.trim()) setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));

      if (lower.endsWith('.txt')) {
        const text = await file.text();
        setRawPaste(text);
        const t0 = performance.now();
        const parsed = await parseExamText(text);
        const elapsed = performance.now() - t0;
        applyParsedResult(parsed, elapsed, 'wasm-local');
      } else {
        // Binary .docx / .pdf -> server extracts raw text + optional parsed questions
        const t0 = performance.now();
        const fd = new FormData();
        fd.append('file', file);
        const res = await api.post<{
          raw_text?: string;
          text?: string;
          questions?: Question[];
          confidence?: number;
          warnings?: string[];
        }>('/api/exams/parse-file', fd);
        const elapsed = performance.now() - t0;

        if (res.raw_text || res.text) {
          const text = res.raw_text || res.text || '';
          setRawPaste(text);
          const localParsed = await parseExamText(text);
          if (localParsed.questions.length > 0) {
            applyParsedResult(localParsed, elapsed, 'wasm-local');
            return;
          }
        }
        if (res.questions && res.questions.length > 0) {
          const mapped = res.questions.map((q) => ({
            ...q,
            id: q.id || createId('q'),
            correct_index: q.correct_index ?? 0,
          }));
          setQuestions((prev) => [...prev, ...mapped]);
          setParseMeta({
            confidence: res.confidence ?? 0.85,
            keys: mapped.filter((q) => q.correct_index !== null).length,
            warnings: res.warnings || [],
            elapsedMs: elapsed,
            source: 'server',
          });
          toast.success(`Máy chủ đã trích xuất ${mapped.length} câu hỏi từ "${file.name}"!`);
        } else {
          toast.warning('Chưa tách được câu hỏi tự động. Hãy kiểm tra văn bản đã trích xuất.');
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi đọc tệp đề thi');
    } finally {
      setParsing(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleGenerateAi = async () => {
    if (!aiTopic.trim()) {
      toast.warning('Nhập chủ đề hoặc nội dung để AI tạo đề.');
      return;
    }
    setGeneratingAi(true);
    try {
      const res = await api.post<{ title?: string; questions?: Question[]; exam?: Exam }>('/api/exams/generate-ai', {
        topic: aiTopic.trim(),
        count: aiCount,
        difficulty: aiDifficulty,
        duration_minutes: settings.duration_minutes,
        subject: subject.trim() || undefined,
      });
      const list = res.questions || res.exam?.questions || [];
      if (list.length === 0) {
        toast.warning('AI chưa trả về câu hỏi nào. Hãy thử mô tả chủ đề cụ thể hơn.');
        return;
      }
      if (!title.trim()) setTitle(res.title || `Kiểm tra: ${aiTopic.trim()}`);
      setQuestions((prev) => [
        ...prev,
        ...list.map((q) => ({ ...q, id: q.id || createId('q'), correct_index: q.correct_index ?? 0 })),
      ]);
      toast.success(`AI đã sinh ${list.length} câu hỏi trắc nghiệm!`);
      setActiveTab('manual');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể sinh đề bằng AI');
    } finally {
      setGeneratingAi(false);
    }
  };

  const addEmptyQuestion = () => {
    setQuestions((prev) => [
      ...prev,
      {
        id: createId('q'),
        content: '',
        options: ['', '', '', ''],
        correct_index: 0,
        explanation: '',
        topic_tag: subject,
        difficulty: 'medium',
      },
    ]);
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
      const payload = {
        title: title.trim(),
        subject: subject.trim(),
        description: description.trim(),
        duration_minutes: settings.duration_minutes,
        shuffle_questions: settings.shuffle_questions,
        shuffle_options: settings.shuffle_options,
        show_result_immediately: settings.show_result_immediately,
        require_login: settings.require_login,
        ask_class_name: settings.require_class_name,
        max_attempts: settings.max_attempts,
        questions: questions.map((q) => ({
          id: q.id,
          content: q.content,
          options: q.options,
          correct_index: q.correct_index ?? 0,
          explanation: q.explanation || '',
          topic_tag: q.topic_tag || subject.trim(),
          difficulty: q.difficulty || 'medium',
          image_url: q.image_url || null,
        })),
        is_published: true,
      };
      if (isEditing && id) {
        await api.patch(`/api/exams/${id}`, payload);
        toast.success('Đã cập nhật đề thi!');
      } else {
        await api.post('/api/exams', payload);
        toast.success('Đã xuất bản đề thi mới!');
      }
      navigate('/teacher');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể lưu đề thi');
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
            <Link to="/teacher" className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400">
              <ArrowLeft className="h-3.5 w-3.5" /> Quay lại danh sách đề
            </Link>
            <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
              {isEditing ? 'Chỉnh sửa đề thi' : 'Tạo đề thi Azota-Plus'}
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

        {/* Metadata & Settings */}
        <div className="card grid gap-5 p-5 lg:grid-cols-[1.4fr_1fr]">
          <div className="space-y-3">
            <div>
              <label className="label">Tiêu đề đề thi</label>
              <input
                className="input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Kiểm tra 15 phút Vật lý 10 — Định luật Ôm"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label">Môn học</label>
                <input
                  className="input"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Vật lý / Toán / Hóa học"
                />
              </div>
              <div>
                <label className="label">Thời lượng (phút)</label>
                <input
                  type="number"
                  min={1}
                  max={240}
                  className="input tabular-nums"
                  value={settings.duration_minutes}
                  onChange={(e) => setSettings({ ...settings, duration_minutes: Math.max(1, Number(e.target.value) || 15) })}
                />
              </div>
            </div>
            <div>
              <label className="label">Mô tả / Hướng dẫn thí sinh</label>
              <input
                className="input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Học sinh không sử dụng tài liệu..."
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 border-t border-zinc-200 pt-4 text-xs sm:grid-cols-2 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0 dark:border-zinc-800">
            {[
              { key: 'shuffle_questions', label: 'Đảo thứ tự câu hỏi' },
              { key: 'shuffle_options', label: 'Đảo phương án A/B/C/D' },
              { key: 'show_result_immediately', label: 'Hiện điểm ngay sau nộp' },
              { key: 'require_login', label: 'Bắt buộc đăng nhập' },
              { key: 'require_class_name', label: 'Bắt buộc nhập tên lớp' },
              { key: 'anti_cheat_enabled', label: 'Cảnh báo chuyển tab' },
            ].map((item) => (
              <label key={item.key} className="flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-200 px-3 py-2 dark:border-zinc-800">
                <input
                  type="checkbox"
                  checked={Boolean(settings[item.key as keyof ExamSettings])}
                  onChange={(e) => setSettings({ ...settings, [item.key]: e.target.checked })}
                  className="h-4 w-4 rounded border-zinc-300 text-accent-600 focus:ring-accent-500"
                />
                <span>{item.label}</span>
              </label>
            ))}
            <div className="flex items-center justify-between rounded-lg border border-zinc-200 px-3 py-2 sm:col-span-2 dark:border-zinc-800">
              <span>Số lần làm tối đa</span>
              <input
                type="number"
                min={1}
                max={20}
                className="w-16 rounded border border-zinc-200 bg-white px-2 py-0.5 text-center font-mono dark:border-zinc-700 dark:bg-zinc-950"
                value={settings.max_attempts}
                onChange={(e) => setSettings({ ...settings, max_attempts: Math.max(1, Number(e.target.value) || 1) })}
              />
            </div>
          </div>
        </div>

        {/* 3-Way Creator Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-zinc-200 dark:border-zinc-800">
          {[
            { id: 'upload' as CreatorTab, label: 'Dán văn bản (Word / Zalo / PDF)', icon: FileUp },
            { id: 'ai' as CreatorTab, label: 'Sinh đề bằng AI', icon: Sparkles },
            { id: 'manual' as CreatorTab, label: `Biên tập thủ công (${questions.length})`, icon: Edit3 },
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
                    : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                <Icon className="h-4 w-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Tab: Upload / WASM */}
        {activeTab === 'upload' && (
          <div className="card space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  Bóc tách đề thi tự động tốc độ cao
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Hỗ trợ `.txt`, `.docx`, `.pdf`. Văn bản thô & `.txt` được phân tích trực tiếp trên trình duyệt (&lt;200ms). Nhận diện `Câu 1:`, `*A.`, `[x]`, `Đáp án: B`, bảng đáp án cuối đề.
                </p>
              </div>
              <input ref={fileRef} type="file" accept=".txt,.docx,.pdf" onChange={handleUploadFile} className="hidden" />
              <button type="button" onClick={() => fileRef.current?.click()} disabled={parsing} className="btn-primary text-xs">
                <Upload className="h-3.5 w-3.5" />
                {parsing ? 'Đang xử lý...' : 'Chọn file DOCX / PDF / TXT'}
              </button>
            </div>

            <textarea
              className="input min-h-[180px] font-mono text-xs leading-relaxed"
              value={rawPaste}
              onChange={(e) => setRawPaste(e.target.value)}
              placeholder={`Ví dụ dán nhanh:\nCâu 1: Công thức định luật Ôm là gì?\n*A. I = U/R\nB. I = U.R\nC. I = R/U\nD. U = I/R\nLời giải: Cường độ dòng điện tỉ lệ thuận với hiệu điện thế.`}
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={handleParsePasted} disabled={parsing} className="btn-accent text-xs">
                  <Cpu className="h-3.5 w-3.5" />
                  Đưa {livePreview?.count || ''} câu vào đề thi
                </button>
                {livePreview && (
                  <span className="badge-success font-mono">
                    Live WASM: {livePreview.count} câu • {livePreview.elapsedMs.toFixed(1)} ms
                  </span>
                )}
              </div>
              {parseMeta && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="badge-success">
                    <CheckCircle2 className="h-3 w-3" /> Độ tin cậy: {Math.round(parseMeta.confidence * 100)}%
                  </span>
                  <span className="badge-neutral">Khớp đáp án: {parseMeta.keys}</span>
                  <span className="badge-accent font-mono">{parseMeta.elapsedMs.toFixed(1)} ms</span>
                </div>
              )}
            </div>

            {livePreview && livePreview.items.length > 0 && (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 space-y-2 dark:border-zinc-800 dark:bg-zinc-950/50">
                <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Xem trước tức thì (tối đa 3 câu đầu • nhận diện {livePreview.keys} đáp án đúng):
                </p>
                {livePreview.items.map((pq, i) => (
                  <div key={pq.id} className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-900">
                    <p className="font-medium text-zinc-900 dark:text-zinc-100">
                      Câu {i + 1}: {pq.content.slice(0, 140)}{pq.content.length > 140 ? '…' : ''}
                    </p>
                    <p className="mt-0.5 text-zinc-500">
                      {pq.options.filter(Boolean).length} phương án • Đáp án: {String.fromCharCode(65 + (pq.correct_index ?? 0))}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {parseMeta && parseMeta.warnings.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
                <p className="font-semibold">Lưu ý nhận diện:</p>
                <ul className="mt-1 list-disc pl-4">
                  {parseMeta.warnings.slice(0, 6).map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Tab: AI Generator */}
        {activeTab === 'ai' && (
          <div className="card space-y-4 p-5">
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">Sinh đề trắc nghiệm bằng Gemini AI</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Nhập chủ đề, yêu cầu kiến thức hoặc đoạn nội dung bài học; AI trả về câu hỏi kèm công thức LaTeX & lời giải.
              </p>
            </div>
            <textarea
              className="input min-h-[120px]"
              value={aiTopic}
              onChange={(e) => setAiTopic(e.target.value)}
              placeholder="Ví dụ: Chương 2 Động lực học chất điểm (3 định luật Newton, lực ma sát), tập trung dạng bài tính toán cơ bản đến khá..."
            />
            <div className="flex flex-wrap items-end gap-4">
              <div>
                <label className="label">Số câu hỏi</label>
                <input
                  type="number"
                  min={3}
                  max={40}
                  className="input w-24 tabular-nums"
                  value={aiCount}
                  onChange={(e) => setAiCount(Math.min(40, Math.max(3, Number(e.target.value) || 10)))}
                />
              </div>
              <div>
                <label className="label">Độ khó mục tiêu</label>
                <select className="input w-40" value={aiDifficulty} onChange={(e) => setAiDifficulty(e.target.value as Difficulty)}>
                  <option value="easy">Cơ bản</option>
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

        {/* Questions List Preview & Manual Editing */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              Danh sách câu hỏi ({questions.length})
            </h2>
            <button type="button" onClick={addEmptyQuestion} className="btn-secondary text-xs">
              <Plus className="h-3.5 w-3.5" /> Thêm câu hỏi thủ công
            </button>
          </div>

          {questions.length === 0 ? (
            <div className="card-muted p-8 text-center text-sm text-zinc-500">
              Chưa có câu hỏi nào. Hãy tải file, sinh đề bằng AI hoặc nhấn &ldquo;Thêm câu hỏi thủ công&rdquo;.
            </div>
          ) : (
            <div className="space-y-4">
              {questions.map((q, idx) => (
                <ExamQuestionEditor
                  key={q.id}
                  question={q}
                  index={idx}
                  onChange={(updated) =>
                    setQuestions((prev) => prev.map((item, i) => (i === idx ? updated : item)))
                  }
                  onDelete={() => setQuestions((prev) => prev.filter((_, i) => i !== idx))}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </Layout>
  );
}
