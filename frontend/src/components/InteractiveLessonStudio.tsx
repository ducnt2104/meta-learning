import React, { Suspense, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  BookOpen,
  Box,
  CheckCircle2,
  Edit3,
  Eye,
  FileText,
  Globe2,
  HelpCircle,
  Network,
  Plus,
  Save,
  Send,
  Share2,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { InteractiveMindmap } from '@/components/InteractiveMindmap';
import { MarkdownRichBlock } from '@/components/MarkdownRichBlock';
import { MathText } from '@/components/MathText';
import { useToast } from '@/contexts/ToastContext';
import {
  assignLessonToClasses,
  createLesson,
  publishLessonToLibrary,
  updateLesson,
} from '@/lib/api';
import { optionLetter } from '@/lib/format';
import type {
  EducationLevel,
  InteractiveLesson,
  MindmapNode,
} from '@/types';
import { EDUCATION_LEVEL_LABELS, GRADE_OPTIONS_BY_LEVEL } from '@/types';

const LazyThreeDLab = React.lazy(() => import('@/components/labs/ThreeDLabViewer'));
const LazyMathLab = React.lazy(() => import('@/components/labs/MathInteractiveLab'));
const LazyPhysicsLab = React.lazy(() => import('@/components/labs/PhysicsInteractiveLab'));
const LazyChemLab = React.lazy(() => import('@/components/labs/ChemistryPeriodicLab'));
const LazyAlgoLab = React.lazy(() => import('@/components/labs/AlgorithmStudioLab'));
const LazyHistoryLab = React.lazy(() => import('@/components/labs/HistoryTimelineLab'));

const CHART_COLORS = ['#4f46e5', '#10b981', '#f59e0b', '#0ea5e9', '#f43f5e', '#8b5cf6'];

export type StudioBlockKind =
  | 'markdown_formula'
  | 'mindmap_tree'
  | 'data_chart'
  | 'interactive_model'
  | 'quick_check';

export interface DataChartRow {
  label: string;
  value: number;
  value2?: number;
}

export interface StudioQuickQuestion {
  id: string;
  question_kind: 'mcq' | 'short';
  content: string;
  options: string[];
  correct_index: number;
  accepted_answer: string;
  explanation: string;
}

export interface StudioBlock {
  id: string;
  type: StudioBlockKind;
  title: string;
  // 1. markdown_formula
  markdown?: string;
  key_formulas?: string[];
  // 2. mindmap_tree
  root?: MindmapNode;
  // 3. data_chart
  chart_kind?: 'bar' | 'line' | 'pie';
  chart_rows?: DataChartRow[];
  series_name?: string;
  // 4. interactive_model
  model_preset?: string;
  // 5. quick_check
  questions?: StudioQuickQuestion[];
}

export interface StudioClassOption {
  id: string;
  name: string;
  join_code?: string;
}

export interface InteractiveLessonStudioProps {
  initialLesson?: InteractiveLesson | null;
  mode?: 'edit' | 'view';
  availableClasses?: StudioClassOption[];
  defaultClassId?: string;
  onSaved?: (lesson: InteractiveLesson) => void;
  onClose?: () => void;
}

const MODEL_PRESETS: Array<{
  id: string;
  label: string;
  group: '3D' | '2D';
  desc: string;
}> = [
  { id: '3d:geometry:pyramid', label: 'Hình chóp S.ABCD & Thiết diện (3D)', group: '3D', desc: 'Xoay 360° và kéo mặt phẳng cắt thiết diện' },
  { id: '3d:geometry:prism', label: 'Lăng trụ tam giác & Thiết diện (3D)', group: '3D', desc: 'Quan sát trực quan các đỉnh và mặt cắt' },
  { id: '3d:geometry:sphere', label: 'Hình cầu & Đường tròn cắt (3D)', group: '3D', desc: 'Tính bán kính thiết diện theo khoảng cách h' },
  { id: '3d:chemistry:h2o', label: 'Phân tử H₂O 104.5° (3D)', group: '3D', desc: 'Mô hình quả cầu — thanh nối CPK' },
  { id: '3d:chemistry:ch4', label: 'Phân tử Metan CH₄ 109.5° (3D)', group: '3D', desc: 'Cấu trúc tứ diện đều sp³' },
  { id: '3d:chemistry:benzene', label: 'Vòng Benzen C₆H₆ (3D)', group: '3D', desc: 'Liên kết đôi liên hợp vòng thơm' },
  { id: '3d:bio_astro:dna', label: 'Chuỗi xoắn kép ADN (3D)', group: '3D', desc: 'Cặp bazơ A–T, G≡C xoay trực quan' },
  { id: '3d:bio_astro:cell', label: 'Tế bào nhân thực (3D)', group: '3D', desc: 'Màng sinh chất, nhân, ti thể, không bào' },
  { id: '3d:bio_astro:solar', label: 'Hệ Mặt Trời quỹ đạo (3D)', group: '3D', desc: '8 hành tinh quay quanh Mặt Trời' },
  { id: '2d:math', label: 'Đồ thị hàm số & Lượng giác (2D)', group: '2D', desc: 'Tham số hóa hàm bậc 2, bậc 3, lượng giác' },
  { id: '2d:physics', label: 'Phòng thí nghiệm Vật lí (2D)', group: '2D', desc: 'Mạch điện, dao động, thấu kính, ném xiên, sóng cơ' },
  { id: '2d:chemistry', label: 'Bảng tuần hoàn 118 nguyên tố (2D)', group: '2D', desc: 'Tra cứu nguyên tố & cấu hình electron' },
  { id: '2d:algo', label: 'Mô phỏng Thuật toán & DP (2D)', group: '2D', desc: 'Quy hoạch động, đồ thị, sắp xếp từng bước' },
  { id: '2d:history', label: 'Dòng thời gian Lịch sử (2D)', group: '2D', desc: 'Mốc sự kiện tương tác & bản đồ kiến thức' },
];

const SUBJECT_OPTIONS = [
  'Toán học',
  'Vật lí',
  'Hóa học',
  'Sinh học',
  'Tin học',
  'Ngữ văn',
  'Lịch sử',
  'Địa lí',
  'Tiếng Anh',
  'Khoa học Tự nhiên',
];

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function createDefaultBlock(kind: StudioBlockKind): StudioBlock {
  const id = makeId('blk');
  switch (kind) {
    case 'markdown_formula':
      return {
        id,
        type: 'markdown_formula',
        title: 'Kiến thức trọng tâm & Công thức',
        markdown: '### Khái niệm cốt lõi\nTrình bày nội dung bài học rõ ràng, hỗ trợ công thức toán học như $E = mc^2$ hoặc:\n$$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$',
        key_formulas: ['F = m \\cdot a'],
      };
    case 'mindmap_tree':
      return {
        id,
        type: 'mindmap_tree',
        title: 'Sơ đồ tư duy bài học',
        root: {
          id: makeId('mm'),
          label: 'Chủ đề chính của bài',
          summary: 'Tóm tắt tổng quan nội dung bài giảng.',
          color_group: 'root',
          children: [
            { id: makeId('mm'), label: 'Ý chính 1', summary: 'Giải thích ngắn gọn ý 1.', color_group: 'emerald', children: [] },
            { id: makeId('mm'), label: 'Ý chính 2', summary: 'Giải thích ngắn gọn ý 2.', color_group: 'sky', children: [] },
          ],
        },
      };
    case 'data_chart':
      return {
        id,
        type: 'data_chart',
        title: 'Bảng số liệu & Biểu đồ minh họa',
        chart_kind: 'bar',
        series_name: 'Giá trị đo',
        chart_rows: [
          { label: 'Lần 1', value: 12 },
          { label: 'Lần 2', value: 19 },
          { label: 'Lần 3', value: 25 },
          { label: 'Lần 4', value: 31 },
        ],
      };
    case 'interactive_model':
      return {
        id,
        type: 'interactive_model',
        title: 'Mô hình trực quan tương tác',
        model_preset: '3d:geometry:pyramid',
      };
    case 'quick_check':
      return {
        id,
        type: 'quick_check',
        title: 'Câu hỏi kiểm tra nhanh',
        questions: [
          {
            id: makeId('q'),
            question_kind: 'mcq',
            content: 'Chọn khẳng định đúng nhất sau khi học phần trên:',
            options: ['Phương án A', 'Phương án B', 'Phương án C', 'Phương án D'],
            correct_index: 0,
            accepted_answer: '',
            explanation: 'Giải thích ngắn gọn vì sao phương án này đúng.',
          },
        ],
      };
  }
}

/** Normalize blocks returned from either v2 backend (`markdown_formula` / `mindmap_tree` / `data_chart` / `interactive_model` / `quick_check`) or legacy frontend schema. */
function hydrateBlocksFromLesson(lesson?: InteractiveLesson | null): StudioBlock[] {
  if (!lesson) return [createDefaultBlock('markdown_formula')];
  const rawBlocks = Array.isArray(lesson.blocks) ? (lesson.blocks as unknown as Array<Record<string, unknown>>) : [];
  if (rawBlocks.length === 0) {
    const fallback: StudioBlock[] = [];
    if (lesson.content_markdown) {
      fallback.push({
        id: makeId('blk'),
        type: 'markdown_formula',
        title: lesson.title || 'Nội dung bài học',
        markdown: lesson.content_markdown,
        key_formulas: [],
      });
    }
    if (lesson.mindmap_tree) {
      fallback.push({
        id: makeId('blk'),
        type: 'mindmap_tree',
        title: 'Sơ đồ tư duy',
        root: lesson.mindmap_tree,
      });
    }
    return fallback.length > 0 ? fallback : [createDefaultBlock('markdown_formula')];
  }

  return rawBlocks.map((rb, idx): StudioBlock => {
    const id = typeof rb.id === 'string' && rb.id ? rb.id : `blk_${idx}`;
    const t = String(rb.type || 'markdown_formula');
    const title = typeof rb.title === 'string' ? rb.title : '';

    if (t === 'mindmap_tree' || t === 'mindmap') {
      const root = (rb.root || rb.mindmap_tree) as MindmapNode | undefined;
      return {
        id,
        type: 'mindmap_tree',
        title: title || 'Sơ đồ tư duy',
        root: root || createDefaultBlock('mindmap_tree').root,
      };
    }

    if (t === 'data_chart') {
      const cfg = (rb.config && typeof rb.config === 'object' ? rb.config : {}) as Record<string, unknown>;
      const rows = Array.isArray(cfg.rows)
        ? (cfg.rows as DataChartRow[])
        : Array.isArray(rb.chart_rows)
        ? (rb.chart_rows as DataChartRow[])
        : createDefaultBlock('data_chart').chart_rows;
      const ck = String(rb.chart_kind || cfg.chart_kind || 'bar');
      return {
        id,
        type: 'data_chart',
        title: title || 'Bảng số liệu & Biểu đồ',
        chart_kind: ck === 'line' || ck === 'pie' ? ck : 'bar',
        series_name: typeof cfg.series_name === 'string' ? cfg.series_name : 'Giá trị',
        chart_rows: rows,
      };
    }

    if (t === 'interactive_model' || t === 'lab_embed') {
      const cfg = (rb.model_3d_config && typeof rb.model_3d_config === 'object' ? rb.model_3d_config : {}) as Record<string, unknown>;
      const preset =
        typeof cfg.preset === 'string'
          ? cfg.preset
          : typeof rb.library_slug === 'string' && rb.library_slug
          ? rb.library_slug
          : typeof rb.lab_id === 'string' && rb.lab_id
          ? rb.lab_id
          : '3d:geometry:pyramid';
      return {
        id,
        type: 'interactive_model',
        title: title || 'Mô hình tương tác',
        model_preset: preset,
      };
    }

    if (t === 'quick_check' || t === 'quiz') {
      const qs = Array.isArray(rb.questions)
        ? (rb.questions as Array<Record<string, unknown>>).map((q, qi): StudioQuickQuestion => ({
            id: typeof q.id === 'string' ? q.id : `q_${qi}`,
            question_kind: Array.isArray(q.options) && q.options.length > 0 ? 'mcq' : 'short',
            content: String(q.content || ''),
            options: Array.isArray(q.options) ? q.options.map(String) : ['A', 'B', 'C', 'D'],
            correct_index: typeof q.correct_index === 'number' ? q.correct_index : 0,
            accepted_answer: typeof q.accepted_answer === 'string' ? q.accepted_answer : '',
            explanation: String(q.explanation || ''),
          }))
        : createDefaultBlock('quick_check').questions;
      return {
        id,
        type: 'quick_check',
        title: title || 'Câu hỏi tương tác nhanh',
        questions: qs,
      };
    }

    return {
      id,
      type: 'markdown_formula',
      title: title || 'Văn bản & Công thức',
      markdown: String(rb.markdown ?? rb.content ?? ''),
      key_formulas: Array.isArray(rb.key_formulas) ? rb.key_formulas.map(String) : [],
    };
  });
}

function serializeBlocksForBackend(blocks: StudioBlock[]): unknown[] {
  return blocks.map((b) => {
    switch (b.type) {
      case 'markdown_formula':
        return {
          type: 'markdown_formula',
          id: b.id,
          title: b.title || null,
          markdown: b.markdown || '',
          key_formulas: (b.key_formulas || []).filter((f) => f.trim()),
        };
      case 'mindmap_tree':
        return {
          type: 'mindmap_tree',
          id: b.id,
          title: b.title || null,
          root: b.root || { id: 'root', label: 'Sơ đồ', children: [] },
        };
      case 'data_chart':
        return {
          type: 'data_chart',
          id: b.id,
          title: b.title || null,
          chart_kind: b.chart_kind || 'bar',
          config: {
            series_name: b.series_name || 'Giá trị',
            rows: b.chart_rows || [],
          },
        };
      case 'interactive_model': {
        const preset = b.model_preset || '3d:geometry:pyramid';
        const is3d = preset.startsWith('3d:');
        return {
          type: 'interactive_model',
          id: b.id,
          title: b.title || null,
          model_kind: is3d ? '3d_model' : '2d_sim',
          library_slug: preset,
          model_3d_config: { preset },
        };
      }
      case 'quick_check':
        return {
          type: 'quick_check',
          id: b.id,
          title: b.title || null,
          questions: (b.questions || []).map((q) => ({
            id: q.id,
            content: q.content,
            options: q.question_kind === 'mcq' ? q.options : [],
            correct_index: q.correct_index,
            accepted_answer: q.accepted_answer,
            explanation: q.explanation,
          })),
        };
    }
  });
}

function EmbeddedModelPlayer({ preset }: { preset: string }) {
  const parts = preset.split(':');
  if (parts[0] === '3d') {
    const dom = (parts[1] === 'chemistry' || parts[1] === 'bio_astro' ? parts[1] : 'geometry') as
      | 'geometry'
      | 'chemistry'
      | 'bio_astro';
    const model = parts[2] || undefined;
    return (
      <Suspense fallback={<div className="h-[340px] animate-pulse rounded-xl bg-surface-muted" />}>
        <LazyThreeDLab initialDomain={dom} initialModel={model} compact />
      </Suspense>
    );
  }
  const kind2d = parts[1] || 'math';
  return (
    <Suspense fallback={<div className="h-[300px] animate-pulse rounded-xl bg-surface-muted" />}>
      {kind2d === 'physics' ? (
        <LazyPhysicsLab />
      ) : kind2d === 'chemistry' ? (
        <LazyChemLab />
      ) : kind2d === 'algo' ? (
        <LazyAlgoLab />
      ) : kind2d === 'history' ? (
        <LazyHistoryLab />
      ) : (
        <LazyMathLab />
      )}
    </Suspense>
  );
}

function DataChartPreview({ block }: { block: StudioBlock }) {
  const rows = block.chart_rows || [];
  const kind = block.chart_kind || 'bar';
  const series = block.series_name || 'Giá trị';
  if (rows.length === 0) {
    return <p className="text-xs text-ink-muted">Chưa có dòng dữ liệu cho biểu đồ.</p>;
  }
  return (
    <div className="space-y-4">
      <div className="h-64 w-full rounded-xl border border-line bg-surface p-3">
        <ResponsiveContainer width="100%" height="100%">
          {kind === 'line' ? (
            <LineChart data={rows}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.35} />
              <XAxis dataKey="label" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="value" name={series} stroke="#4f46e5" strokeWidth={2.5} dot={{ r: 4 }} />
            </LineChart>
          ) : kind === 'pie' ? (
            <PieChart>
              <Pie data={rows} dataKey="value" nameKey="label" cx="50%" cy="50%" outerRadius={86} label>
                {rows.map((_, idx) => (
                  <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          ) : (
            <BarChart data={rows}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.35} />
              <XAxis dataKey="label" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="value" name={series} fill="#4f46e5" radius={[6, 6, 0, 0]} />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full text-left text-xs">
          <thead className="bg-surface-muted/80">
            <tr>
              <th className="px-3 py-2 font-semibold text-ink">Nhãn / Mốc</th>
              <th className="px-3 py-2 font-semibold text-ink">{series}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r, i) => (
              <tr key={i} className="bg-surface">
                <td className="px-3 py-1.5 text-ink-secondary">{r.label}</td>
                <td className="px-3 py-1.5 font-mono font-semibold text-ink">{r.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MindmapTreeEditor({
  root,
  onChange,
}: {
  root: MindmapNode;
  onChange: (next: MindmapNode) => void;
}) {
  const [parentId, setParentId] = useState(root.id);
  const [label, setLabel] = useState('');
  const [summary, setSummary] = useState('');

  const flat = useMemo(() => {
    const out: Array<{ id: string; label: string }> = [];
    const walk = (n: MindmapNode, p = '') => {
      out.push({ id: n.id, label: `${p}${n.label}` });
      for (const c of n.children || []) walk(c, `${p}— `);
    };
    walk(root);
    return out;
  }, [root]);

  const addNode = () => {
    if (!label.trim()) return;
    const item: MindmapNode = {
      id: makeId('mm'),
      label: label.trim(),
      summary: summary.trim() || undefined,
      children: [],
    };
    const insert = (n: MindmapNode): MindmapNode =>
      n.id === parentId ? { ...n, children: [...n.children, item] } : { ...n, children: n.children.map(insert) };
    onChange(insert(root));
    setLabel('');
    setSummary('');
  };

  const removeNode = (id: string) => {
    if (id === root.id) return;
    const strip = (n: MindmapNode): MindmapNode => ({
      ...n,
      children: n.children.filter((c) => c.id !== id).map(strip),
    });
    onChange(strip(root));
    if (parentId === id) setParentId(root.id);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[290px_1fr]">
      <div className="space-y-2.5 rounded-xl border border-line bg-surface-muted/40 p-3 text-xs">
        <div>
          <label className="label">Nút gốc (Chủ đề trung tâm)</label>
          <input
            className="input text-xs"
            value={root.label}
            onChange={(e) => onChange({ ...root, label: e.target.value })}
          />
        </div>
        <div>
          <label className="label">Thêm nhánh con vào</label>
          <select className="input text-xs" value={parentId} onChange={(e) => setParentId(e.target.value)}>
            {flat.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
        <input
          className="input text-xs"
          placeholder="Tên nhánh kiến thức..."
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <input
          className="input text-xs"
          placeholder="Tóm tắt ngắn khi bấm vào nhánh..."
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
        />
        <button type="button" onClick={addNode} className="btn-accent w-full min-h-[34px] text-xs">
          <Plus className="h-3.5 w-3.5" /> Thêm nhánh
        </button>

        <div className="max-h-36 space-y-1 overflow-y-auto border-t border-line pt-2">
          {flat.slice(1).map((f) => (
            <div key={f.id} className="flex items-center justify-between gap-2 rounded bg-surface px-2 py-1">
              <span className="truncate text-ink">{f.label}</span>
              <button type="button" onClick={() => removeNode(f.id)} className="text-ink-muted hover:text-status-danger">
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      </div>
      <InteractiveMindmap data={root} title={root.label} height={360} />
    </div>
  );
}

export function InteractiveLessonStudio({
  initialLesson,
  mode: initialMode = 'edit',
  availableClasses = [],
  defaultClassId,
  onSaved,
  onClose,
}: InteractiveLessonStudioProps) {
  const toast = useToast();
  const [viewMode, setViewMode] = useState<'edit' | 'preview'>(initialMode === 'view' ? 'preview' : 'edit');
  const readOnly = initialMode === 'view';

  const [lessonId, setLessonId] = useState<string | null>(initialLesson?.id || null);
  const [title, setTitle] = useState(initialLesson?.title || '');
  const [summary, setSummary] = useState(
    initialLesson?.summary || ((initialLesson as unknown as { description?: string })?.description ?? '')
  );
  const [educationLevel, setEducationLevel] = useState<EducationLevel>(
    (initialLesson?.education_level as EducationLevel) || 'THPT'
  );
  const [gradeLevel, setGradeLevel] = useState(initialLesson?.grade_level || 'Lớp 11');
  const [subject, setSubject] = useState(initialLesson?.subject || 'Toán học');
  const [chapter, setChapter] = useState(initialLesson?.chapter || '');
  const [blocks, setBlocks] = useState<StudioBlock[]>(() => hydrateBlocksFromLesson(initialLesson));

  const [saving, setSaving] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [anonymousPublish, setAnonymousPublish] = useState(false);
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>(() => {
    if (initialLesson?.assigned_class_ids?.length) return initialLesson.assigned_class_ids;
    return defaultClassId ? [defaultClassId] : [];
  });
  const [showAssignPanel, setShowAssignPanel] = useState(false);

  // Student QuickCheck interactive state
  const [mcqPicks, setMcqPicks] = useState<Record<string, number>>({});
  const [shortInputs, setShortInputs] = useState<Record<string, string>>({});
  const [checkedQs, setCheckedQs] = useState<Record<string, boolean>>({});

  const addBlock = (kind: StudioBlockKind) => {
    setBlocks((prev) => [...prev, createDefaultBlock(kind)]);
  };

  const updateBlock = (id: string, patch: Partial<StudioBlock>) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const removeBlock = (id: string) => {
    setBlocks((prev) => prev.filter((b) => b.id !== id));
  };

  const moveBlock = (idx: number, dir: -1 | 1) => {
    setBlocks((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const persistLesson = async (): Promise<InteractiveLesson | null> => {
    if (!title.trim()) {
      toast.warning('Vui lòng nhập tiêu đề bài giảng tương tác.');
      return null;
    }
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        summary: summary.trim(),
        description: summary.trim(),
        subject,
        education_level: educationLevel,
        grade_level: gradeLevel,
        chapter: chapter.trim(),
        blocks: serializeBlocksForBackend(blocks),
      } as unknown as Parameters<typeof createLesson>[0];

      const saved = lessonId ? await updateLesson(lessonId, payload) : await createLesson(payload);
      setLessonId(saved.id);
      toast.success(lessonId ? 'Đã lưu cập nhật bài giảng!' : 'Đã tạo bài giảng tương tác mới!');
      onSaved?.(saved);
      return saved;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể lưu bài giảng');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleAssignToClasses = async () => {
    if (selectedClassIds.length === 0) {
      toast.warning('Hãy chọn ít nhất 1 lớp để giao bài giảng.');
      return;
    }
    setAssigning(true);
    try {
      const saved = lessonId ? { id: lessonId } : await persistLesson();
      if (!saved?.id) return;
      await assignLessonToClasses(saved.id, selectedClassIds);
      toast.success(`Đã giao bài giảng cho ${selectedClassIds.length} lớp học!`);
      setShowAssignPanel(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể giao bài giảng cho lớp');
    } finally {
      setAssigning(false);
    }
  };

  const handlePublishLibrary = async () => {
    setPublishing(true);
    try {
      const saved = await persistLesson();
      if (!saved?.id) return;
      await publishLessonToLibrary(saved.id, anonymousPublish);
      toast.success('Đã xuất bản bài giảng lên Thư viện Tri thức chung!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể xuất bản lên Thư viện');
    } finally {
      setPublishing(false);
    }
  };

  const gradeOptions = GRADE_OPTIONS_BY_LEVEL[educationLevel] || [];

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="badge-accent">
              <BookOpen className="h-3 w-3" /> Bài giảng tương tác
            </span>
            {subject && <span className="badge-neutral">{subject}</span>}
            {gradeLevel && <span className="badge-neutral">{gradeLevel}</span>}
          </div>
          <h2 className="mt-1 truncate text-lg font-bold text-ink">
            {title || 'Soạn bài giảng tương tác mới'}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!readOnly && (
            <>
              <button
                type="button"
                onClick={() => setViewMode((m) => (m === 'edit' ? 'preview' : 'edit'))}
                className="btn-secondary text-xs"
              >
                {viewMode === 'edit' ? <Eye className="h-3.5 w-3.5" /> : <Edit3 className="h-3.5 w-3.5" />}
                {viewMode === 'edit' ? 'Xem trước như Học sinh' : 'Quay lại soạn thảo'}
              </button>
              <button type="button" onClick={persistLesson} disabled={saving} className="btn-primary text-xs">
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Đang lưu...' : 'Lưu bài giảng'}
              </button>
              {availableClasses.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAssignPanel((v) => !v)}
                  className="btn-accent text-xs"
                >
                  <Send className="h-3.5 w-3.5" /> Giao cho lớp
                </button>
              )}
              <button
                type="button"
                onClick={handlePublishLibrary}
                disabled={publishing}
                className="btn-secondary text-xs"
              >
                <Share2 className="h-3.5 w-3.5" />
                {publishing ? 'Đang xuất bản...' : 'Xuất bản lên Thư viện'}
              </button>
            </>
          )}
          {onClose && (
            <button type="button" onClick={onClose} className="btn-ghost text-xs">
              Đóng
            </button>
          )}
        </div>
      </div>

      {/* Assign to Classes Drawer */}
      {showAssignPanel && !readOnly && (
        <div className="card space-y-3 border-accent-300 bg-accent-50/40 p-4 text-xs dark:border-accent-800 dark:bg-accent-950/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-ink">Chọn lớp học để giao bài giảng này</p>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-ink-secondary">
              <input
                type="checkbox"
                checked={anonymousPublish}
                onChange={(e) => setAnonymousPublish(e.target.checked)}
              />
              Ẩn danh tác giả khi xuất bản Thư viện
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            {availableClasses.map((c) => {
              const checked = selectedClassIds.includes(c.id);
              return (
                <label
                  key={c.id}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 font-medium transition-colors ${
                    checked
                      ? 'border-accent-500 bg-accent-100/70 text-accent-900 dark:bg-accent-900/50 dark:text-accent-100'
                      : 'border-line bg-surface text-ink-secondary'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setSelectedClassIds((prev) =>
                        prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                      )
                    }
                  />
                  <span>{c.name}</span>
                </label>
              );
            })}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAssignPanel(false)} className="btn-secondary min-h-[34px] text-xs">
              Hủy
            </button>
            <button
              type="button"
              onClick={handleAssignToClasses}
              disabled={assigning}
              className="btn-accent min-h-[34px] text-xs"
            >
              {assigning ? 'Đang giao...' : 'Xác nhận giao bài'}
            </button>
          </div>
        </div>
      )}

      {/* Metadata Editor */}
      {!readOnly && viewMode === 'edit' && (
        <div className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label className="label">Tiêu đề bài giảng *</label>
            <input
              className="input"
              placeholder="Ví dụ: Dao động điều hòa & Biểu diễn vectơ quay"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div>
            <label className="label">Cấp học</label>
            <select
              className="input"
              value={educationLevel}
              onChange={(e) => {
                const lv = e.target.value as EducationLevel;
                setEducationLevel(lv);
                setGradeLevel(GRADE_OPTIONS_BY_LEVEL[lv]?.[0] || '');
              }}
            >
              {(Object.keys(EDUCATION_LEVEL_LABELS) as EducationLevel[]).map((lv) => (
                <option key={lv} value={lv}>
                  {EDUCATION_LEVEL_LABELS[lv]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Khối lớp</label>
            <select className="input" value={gradeLevel} onChange={(e) => setGradeLevel(e.target.value)}>
              {gradeOptions.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Môn học</label>
            <select className="input" value={subject} onChange={(e) => setSubject(e.target.value)}>
              {SUBJECT_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Chuyên đề / Chương</label>
            <input
              className="input"
              placeholder="Ví dụ: Chương 1 — Dao động cơ"
              value={chapter}
              onChange={(e) => setChapter(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Mô tả mục tiêu học tập</label>
            <input
              className="input"
              placeholder="Học sinh nắm được công thức, quan sát mô hình 3D và trả lời câu hỏi nhanh..."
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-secondary sm:col-span-2 lg:col-span-4">
            <input
              type="checkbox"
              checked={anonymousPublish}
              onChange={(e) => setAnonymousPublish(e.target.checked)}
            />
            Ẩn danh tác giả khi xuất bản bài giảng lên Thư viện Tri thức chung
          </label>
        </div>
      )}

      {/* Blocks Stream */}
      <div className="space-y-4">
        {blocks.map((block, idx) => (
          <div key={block.id} className="card space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span className="badge-neutral font-mono">Khối {idx + 1}</span>
                {viewMode === 'edit' && !readOnly ? (
                  <input
                    className="input max-w-md py-1 text-sm font-semibold"
                    value={block.title}
                    onChange={(e) => updateBlock(block.id, { title: e.target.value })}
                    placeholder="Tiêu đề khối nội dung..."
                  />
                ) : (
                  <h3 className="text-base font-bold text-ink">{block.title}</h3>
                )}
              </div>

              {viewMode === 'edit' && !readOnly && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveBlock(idx, -1)}
                    className="btn-ghost px-2 py-1"
                    title="Đưa lên"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === blocks.length - 1}
                    onClick={() => moveBlock(idx, 1)}
                    className="btn-ghost px-2 py-1"
                    title="Đưa xuống"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeBlock(block.id)}
                    className="btn-ghost px-2 py-1 text-status-danger"
                    title="Xóa khối"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* 1. MARKDOWN + KATEX */}
            {block.type === 'markdown_formula' &&
              (viewMode === 'edit' && !readOnly ? (
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="space-y-2">
                    <label className="label">Nội dung Markdown & Công thức ($...$ / $$...$$)</label>
                    <textarea
                      className="input min-h-[180px] font-mono text-xs"
                      value={block.markdown || ''}
                      onChange={(e) => updateBlock(block.id, { markdown: e.target.value })}
                    />
                  </div>
                  <div className="rounded-xl border border-line bg-surface-muted/40 p-4">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                      Xem trước trực tiếp
                    </p>
                    <MarkdownRichBlock markdown={block.markdown || ''} />
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <MarkdownRichBlock markdown={block.markdown || ''} />
                  {(block.key_formulas || []).length > 0 && (
                    <div className="rounded-xl border border-line bg-surface-muted/60 p-3.5">
                      <p className="mb-1.5 text-xs font-semibold uppercase text-ink-muted">Công thức trọng tâm</p>
                      {(block.key_formulas || []).map((f, fi) => (
                        <MathText key={fi} text={f.includes('$') ? f : `$$${f}$$`} block />
                      ))}
                    </div>
                  )}
                </div>
              ))}

            {/* 2. MINDMAP TREE */}
            {block.type === 'mindmap_tree' &&
              (viewMode === 'edit' && !readOnly ? (
                <MindmapTreeEditor
                  root={block.root || { id: 'root', label: 'Chủ đề chính', children: [] }}
                  onChange={(next) => updateBlock(block.id, { root: next })}
                />
              ) : (
                <InteractiveMindmap data={block.root} title={block.title} height={400} />
              ))}

            {/* 3. DATA CHART */}
            {block.type === 'data_chart' &&
              (viewMode === 'edit' && !readOnly ? (
                <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
                  <div className="space-y-3 rounded-xl border border-line bg-surface-muted/40 p-3 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="label">Loại biểu đồ</label>
                        <select
                          className="input text-xs"
                          value={block.chart_kind || 'bar'}
                          onChange={(e) =>
                            updateBlock(block.id, { chart_kind: e.target.value as 'bar' | 'line' | 'pie' })
                          }
                        >
                          <option value="bar">Biểu đồ Cột (Bar)</option>
                          <option value="line">Biểu đồ Đường (Line)</option>
                          <option value="pie">Biểu đồ Tròn (Pie)</option>
                        </select>
                      </div>
                      <div>
                        <label className="label">Tên chuỗi dữ liệu</label>
                        <input
                          className="input text-xs"
                          value={block.series_name || ''}
                          onChange={(e) => updateBlock(block.id, { series_name: e.target.value })}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <p className="font-medium text-ink-muted">Bảng dữ liệu (sửa trực tiếp)</p>
                      {(block.chart_rows || []).map((row, ri) => (
                        <div key={ri} className="flex items-center gap-1.5">
                          <input
                            className="input flex-1 py-1 text-xs"
                            value={row.label}
                            onChange={(e) => {
                              const next = [...(block.chart_rows || [])];
                              next[ri] = { ...row, label: e.target.value };
                              updateBlock(block.id, { chart_rows: next });
                            }}
                          />
                          <input
                            type="number"
                            className="input w-20 py-1 font-mono text-xs"
                            value={row.value}
                            onChange={(e) => {
                              const next = [...(block.chart_rows || [])];
                              next[ri] = { ...row, value: Number(e.target.value) };
                              updateBlock(block.id, { chart_rows: next });
                            }}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateBlock(block.id, {
                                chart_rows: (block.chart_rows || []).filter((_, j) => j !== ri),
                              })
                            }
                            className="p-1 text-ink-muted hover:text-status-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          updateBlock(block.id, {
                            chart_rows: [
                              ...(block.chart_rows || []),
                              { label: `Mục ${(block.chart_rows?.length || 0) + 1}`, value: 10 },
                            ],
                          })
                        }
                        className="btn-secondary w-full min-h-[32px] text-xs"
                      >
                        <Plus className="h-3.5 w-3.5" /> Thêm dòng dữ liệu
                      </button>
                    </div>
                  </div>
                  <DataChartPreview block={block} />
                </div>
              ) : (
                <DataChartPreview block={block} />
              ))}

            {/* 4. INTERACTIVE MODEL 2D/3D */}
            {block.type === 'interactive_model' && (
              <div className="space-y-3">
                {viewMode === 'edit' && !readOnly && (
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {MODEL_PRESETS.map((p) => {
                      const active = (block.model_preset || '3d:geometry:pyramid') === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => updateBlock(block.id, { model_preset: p.id })}
                          className={`rounded-xl border p-2.5 text-left text-xs transition-colors ${
                            active
                              ? 'border-accent-500 bg-accent-50/70 dark:bg-accent-950/40'
                              : 'border-line bg-surface hover:bg-surface-muted/60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-semibold text-ink">{p.label}</span>
                            <span className={p.group === '3D' ? 'badge-accent' : 'badge-neutral'}>{p.group}</span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-ink-muted">{p.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                )}
                <EmbeddedModelPlayer preset={block.model_preset || '3d:geometry:pyramid'} />
              </div>
            )}

            {/* 5. QUICK CHECK QUESTIONS */}
            {block.type === 'quick_check' && (
              <div className="space-y-4">
                {(block.questions || []).map((q, qi) => {
                  const key = `${block.id}_${q.id}`;
                  const checked = Boolean(checkedQs[key]);
                  const picked = mcqPicks[key];
                  const typed = shortInputs[key] || '';
                  const isShortCorrect =
                    q.question_kind === 'short' &&
                    typed.trim().toLowerCase().replace('.', ',') ===
                      q.accepted_answer.trim().toLowerCase().replace('.', ',');
                  const isMcqCorrect = q.question_kind === 'mcq' && picked === q.correct_index;

                  if (viewMode === 'edit' && !readOnly) {
                    const patchQ = (patch: Partial<StudioQuickQuestion>) => {
                      const next = (block.questions || []).map((item) =>
                        item.id === q.id ? { ...item, ...patch } : item
                      );
                      updateBlock(block.id, { questions: next });
                    };

                    return (
                      <div key={q.id} className="space-y-2.5 rounded-xl border border-line bg-surface-muted/40 p-3.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-ink">Câu hỏi nhanh #{qi + 1}</span>
                          <div className="flex items-center gap-2">
                            <select
                              className="input w-auto py-1 text-xs"
                              value={q.question_kind}
                              onChange={(e) =>
                                patchQ({ question_kind: e.target.value as 'mcq' | 'short' })
                              }
                            >
                              <option value="mcq">Trắc nghiệm A/B/C/D</option>
                              <option value="short">Trả lời ngắn</option>
                            </select>
                            <button
                              type="button"
                              onClick={() =>
                                updateBlock(block.id, {
                                  questions: (block.questions || []).filter((x) => x.id !== q.id),
                                })
                              }
                              className="text-status-danger"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <textarea
                          className="input min-h-[60px] text-xs"
                          placeholder="Nội dung câu hỏi (hỗ trợ công thức $...$)..."
                          value={q.content}
                          onChange={(e) => patchQ({ content: e.target.value })}
                        />
                        {q.question_kind === 'mcq' ? (
                          <div className="grid gap-2 sm:grid-cols-2">
                            {q.options.map((opt, oi) => (
                              <div key={oi} className="flex items-center gap-1.5">
                                <input
                                  type="radio"
                                  name={`corr_${key}`}
                                  checked={q.correct_index === oi}
                                  onChange={() => patchQ({ correct_index: oi })}
                                  title="Chọn làm đáp án đúng"
                                />
                                <span className="font-mono font-bold">{optionLetter(oi)}.</span>
                                <input
                                  className="input flex-1 py-1 text-xs"
                                  value={opt}
                                  onChange={(e) => {
                                    const opts = [...q.options];
                                    opts[oi] = e.target.value;
                                    patchQ({ options: opts });
                                  }}
                                />
                              </div>
                            ))}
                          </div>
                        ) : (
                          <input
                            className="input text-xs"
                            placeholder="Đáp án đúng chấp nhận (vd: 4,5 hoặc 120)..."
                            value={q.accepted_answer}
                            onChange={(e) => patchQ({ accepted_answer: e.target.value })}
                          />
                        )}
                        <input
                          className="input text-xs"
                          placeholder="Lời giải thích hiện ngay khi học sinh kiểm tra..."
                          value={q.explanation}
                          onChange={(e) => patchQ({ explanation: e.target.value })}
                        />
                      </div>
                    );
                  }

                  return (
                    <div key={q.id} className="space-y-3 rounded-xl border border-line bg-surface-muted/30 p-4">
                      <div className="reading-prose font-medium text-ink">
                        <span className="mr-1.5 font-mono text-xs text-accent-600">Câu {qi + 1}.</span>
                        <MathText text={q.content} />
                      </div>
                      {q.question_kind === 'mcq' ? (
                        <div className="grid gap-2 sm:grid-cols-2">
                          {q.options.map((opt, oi) => {
                            const selected = picked === oi;
                            const isCorr = q.correct_index === oi;
                            let cls = 'border-line bg-surface text-ink-secondary hover:bg-surface-muted';
                            if (checked && isCorr) {
                              cls = 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200';
                            } else if (checked && selected && !isCorr) {
                              cls = 'border-rose-500 bg-rose-50 text-rose-900 dark:bg-rose-950/50 dark:text-rose-200';
                            } else if (selected) {
                              cls = 'border-accent-500 bg-accent-50 text-accent-900 dark:bg-accent-950/50 dark:text-accent-100';
                            }
                            return (
                              <button
                                key={oi}
                                type="button"
                                onClick={() => setMcqPicks((p) => ({ ...p, [key]: oi }))}
                                className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors ${cls}`}
                              >
                                <span className="font-mono font-semibold">{optionLetter(oi)}.</span>
                                <MathText text={opt} className="flex-1" />
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          <input
                            className="input max-w-xs"
                            placeholder="Nhập câu trả lời của bạn..."
                            value={typed}
                            onChange={(e) => setShortInputs((s) => ({ ...s, [key]: e.target.value }))}
                          />
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setCheckedQs((c) => ({ ...c, [key]: true }))}
                          className="btn-accent min-h-[34px] text-xs"
                        >
                          Kiểm tra đáp án
                        </button>
                        {checked && (
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                              isMcqCorrect || isShortCorrect ? 'text-status-success' : 'text-status-danger'
                            }`}
                          >
                            {isMcqCorrect || isShortCorrect ? (
                              <>
                                <CheckCircle2 className="h-4 w-4" /> Chính xác!
                              </>
                            ) : (
                              <>
                                <XCircle className="h-4 w-4" /> Chưa chính xác
                                {q.question_kind === 'short' && q.accepted_answer ? ` (Đáp án: ${q.accepted_answer})` : ''}
                              </>
                            )}
                          </span>
                        )}
                      </div>

                      {checked && q.explanation && (
                        <div className="rounded-lg border border-line bg-surface p-3 text-sm text-ink-secondary">
                          <strong className="text-ink">Giải thích:</strong> <MathText text={q.explanation} />
                        </div>
                      )}
                    </div>
                  );
                })}

                {viewMode === 'edit' && !readOnly && (
                  <button
                    type="button"
                    onClick={() =>
                      updateBlock(block.id, {
                        questions: [
                          ...(block.questions || []),
                          {
                            id: makeId('q'),
                            question_kind: 'mcq',
                            content: '',
                            options: ['', '', '', ''],
                            correct_index: 0,
                            accepted_answer: '',
                            explanation: '',
                          },
                        ],
                      })
                    }
                    className="btn-secondary min-h-[34px] text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" /> Thêm câu hỏi nhanh
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Add Block Toolbar */}
      {!readOnly && viewMode === 'edit' && (
        <div className="card p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Thêm khối nội dung tương tác mới
          </p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['markdown_formula', 'Văn bản & Công thức', FileText],
                ['mindmap_tree', 'Sơ đồ tư duy', Network],
                ['data_chart', 'Bảng & Biểu đồ', BarChart3],
                ['interactive_model', 'Mô hình 2D / 3D', Box],
                ['quick_check', 'Câu hỏi nhanh', HelpCircle],
              ] as const
            ).map(([kind, label, Icon]) => (
              <button
                key={kind}
                type="button"
                onClick={() => addBlock(kind)}
                className="btn-secondary text-xs"
              >
                <Icon className="h-3.5 w-3.5 text-accent-600" />
                {label}
              </button>
            ))}
          </div>
          {lessonId && (
            <p className="mt-3 flex items-center gap-1.5 text-[11px] text-ink-muted">
              <Globe2 className="h-3.5 w-3.5 text-emerald-600" />
              Bài giảng đã lưu trên hệ thống — sẵn sàng giao cho lớp hoặc xuất bản lên Thư viện.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export default InteractiveLessonStudio;
