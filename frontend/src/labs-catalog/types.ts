/**
 * MetaLearn AI — Interactive 2D/3D Lab Catalog Schema (data-driven, parametric).
 *
 * Every lab item is rendered by one of the 21 core engines (`LabEngineType`) inside
 * `LabWorkspaceShell`. Engines read `params[key]` (live slider values) and the item's
 * `scene` (engine-specific sub-mode), while the shell evaluates all readouts/charts
 * from safe math expressions (see `expr.ts`).
 */

export type LabSubjectId =
  | 'toan'
  | 'vat_li'
  | 'hoa_hoc'
  | 'sinh_hoc'
  | 'tin_hoc'
  | 'lich_su'
  | 'dia_li'
  | 'ngu_van'
  | 'tieng_anh';

export type LabEngineType =
  // Toán (5)
  | 'math_function_2d3d'
  | 'math_solid_geometry_3d'
  | 'math_calculus'
  | 'math_monte_carlo'
  | 'math_vector_matrix'
  // Vật lí (5)
  | 'physics_mechanics'
  | 'physics_circuit'
  | 'physics_optics_waves'
  | 'physics_em_field_3d'
  | 'physics_thermo_nuclear'
  // Hóa học (3)
  | 'chem_vsepr_3d'
  | 'chem_titration_kinetics'
  | 'chem_electrochem'
  // Sinh học (2)
  | 'bio_cell_anatomy_3d'
  | 'bio_genetics_ecology'
  // Tin học (2)
  | 'cs_algorithm_visualizer'
  | 'cs_logic_cpu'
  // Lịch sử – Địa lí (2)
  | 'history_timeline_campaign'
  | 'geo_earth_climate_3d'
  // Ngữ văn – Tiếng Anh (2)
  | 'lit_mindmap_studio'
  | 'lang_ipa_sentence_lab';

export type LabDifficulty = 'co_ban' | 'van_dung' | 'nang_cao';

export interface LabParamOption {
  value: number;
  label: string;
}

/** A live, user-adjustable parameter. All values are numeric (toggles = 0/1, selects = option value). */
export interface LabParamSpec {
  /** Identifier used by engines and expressions. Must match /^[a-zA-Z_][a-zA-Z0-9_]*$/ and not be a reserved name (x, t, pi, e, Math function names). */
  key: string;
  label: string;
  unit?: string;
  min: number;
  max: number;
  step: number;
  default: number;
  kind?: 'range' | 'toggle' | 'select';
  /** Required when kind === 'select'. `default` must equal one option value. */
  options?: LabParamOption[];
}

export interface LabStepCheck {
  param: string;
  op: 'gte' | 'lte' | 'approx' | 'eq';
  value: number;
  /** Used by 'approx' (absolute tolerance). */
  tolerance?: number;
}

export interface LabGuidedStep {
  id: string;
  /** Concrete, actionable instruction in Vietnamese (or English for tieng_anh where natural). */
  instruction: string;
  /** Optional auto-completion check against live params. If omitted, learner ticks it manually. */
  check?: LabStepCheck;
  hint?: string;
}

export interface LabFormula {
  label: string;
  /** KaTeX source (no surrounding $). */
  latex: string;
}

/** Live computed value shown next to the visualization. `expr` uses param keys. */
export interface LabReadout {
  label: string;
  expr: string;
  unit?: string;
  precision?: number;
}

export interface LabChartSeries {
  name: string;
  /** Function of `x` and param keys. */
  expr: string;
  color?: string;
}

export interface LabChartBar {
  label: string;
  /** Function of param keys. */
  expr: string;
  color?: string;
}

export interface LabChartSpec {
  kind: 'line' | 'area' | 'scatter' | 'bar';
  title?: string;
  x_label: string;
  y_label: string;
  /** For line/area/scatter: numeric domain or expression of params. */
  x_min?: number | string;
  x_max?: number | string;
  samples?: number;
  series?: LabChartSeries[];
  /** For bar charts. */
  bars?: LabChartBar[];
}

export interface LabLiveFormulasAndCharts {
  formulas: LabFormula[];
  readouts: LabReadout[];
  chart?: LabChartSpec;
}

export interface LabMicroQuiz {
  id: string;
  question: string;
  options: string[];
  answer_index: number;
  explanation: string;
}

export interface LabCatalogItem {
  /** Globally unique, e.g. `toan-12-cuc-tri-ham-bac-ba`. */
  id: string;
  subject: LabSubjectId;
  title: string;
  /** School grade 6–12 (10–12 THPT focus). */
  grade: number;
  chapter: string;
  difficulty: LabDifficulty;
  engine_type: LabEngineType;
  /** Engine-specific scene/sub-mode the engine renders (e.g. 'projectile', 'pendulum'). */
  scene: string;
  summary: string;
  tags: string[];
  estimated_minutes: number;
  preset_params: LabParamSpec[];
  guided_experiment_steps: LabGuidedStep[];
  live_formulas_and_charts: LabLiveFormulasAndCharts;
  interactive_micro_quiz: LabMicroQuiz[];
}

/** Props every engine component receives from `LabWorkspaceShell`. */
export interface LabEngineProps {
  item: LabCatalogItem;
  params: Record<string, number>;
  setParam: (key: string, value: number) => void;
  reduceMotion: boolean;
  isDark: boolean;
  /** Optional engine → shell event channel (e.g. 'sim_completed'). */
  onEngineEvent?: (event: string, payload?: Record<string, unknown>) => void;
}

export interface LabSubjectMeta {
  id: LabSubjectId;
  label: string;
  shortLabel: string;
  color: string;
  engines: LabEngineType[];
}

export interface LabManifestEntry {
  id: string;
  subject: LabSubjectId;
  title: string;
  grade: number;
  chapter: string;
  difficulty: LabDifficulty;
  engine_type: LabEngineType;
  scene: string;
  summary: string;
  tags: string[];
  estimated_minutes: number;
}

export const LAB_DIFFICULTY_LABELS: Record<LabDifficulty, string> = {
  co_ban: 'Cơ bản',
  van_dung: 'Vận dụng',
  nang_cao: 'Nâng cao',
};

export const LAB_SUBJECTS: LabSubjectMeta[] = [
  {
    id: 'toan',
    label: 'Toán học',
    shortLabel: 'Toán',
    color: '#6366F1',
    engines: ['math_function_2d3d', 'math_solid_geometry_3d', 'math_calculus', 'math_monte_carlo', 'math_vector_matrix'],
  },
  {
    id: 'vat_li',
    label: 'Vật lí',
    shortLabel: 'Lí',
    color: '#0EA5E9',
    engines: ['physics_mechanics', 'physics_circuit', 'physics_optics_waves', 'physics_em_field_3d', 'physics_thermo_nuclear'],
  },
  {
    id: 'hoa_hoc',
    label: 'Hóa học',
    shortLabel: 'Hóa',
    color: '#F59E0B',
    engines: ['chem_vsepr_3d', 'chem_titration_kinetics', 'chem_electrochem'],
  },
  {
    id: 'sinh_hoc',
    label: 'Sinh học',
    shortLabel: 'Sinh',
    color: '#10B981',
    engines: ['bio_cell_anatomy_3d', 'bio_genetics_ecology'],
  },
  {
    id: 'tin_hoc',
    label: 'Tin học',
    shortLabel: 'Tin',
    color: '#06B6D4',
    engines: ['cs_algorithm_visualizer', 'cs_logic_cpu'],
  },
  {
    id: 'lich_su',
    label: 'Lịch sử',
    shortLabel: 'Sử',
    color: '#E11D48',
    engines: ['history_timeline_campaign'],
  },
  {
    id: 'dia_li',
    label: 'Địa lí',
    shortLabel: 'Địa',
    color: '#84CC16',
    engines: ['geo_earth_climate_3d'],
  },
  {
    id: 'ngu_van',
    label: 'Ngữ văn',
    shortLabel: 'Văn',
    color: '#A855F7',
    engines: ['lit_mindmap_studio'],
  },
  {
    id: 'tieng_anh',
    label: 'Tiếng Anh',
    shortLabel: 'Anh',
    color: '#F43F5E',
    engines: ['lang_ipa_sentence_lab'],
  },
];

export const LAB_ENGINE_LABELS: Record<LabEngineType, string> = {
  math_function_2d3d: 'Đồ thị hàm số 2D/3D',
  math_solid_geometry_3d: 'Hình học không gian 3D',
  math_calculus: 'Giải tích: Đạo hàm & Tích phân',
  math_monte_carlo: 'Xác suất & Mô phỏng Monte Carlo',
  math_vector_matrix: 'Vectơ & Ma trận',
  physics_mechanics: 'Cơ học & Dao động',
  physics_circuit: 'Mạch điện DC/AC',
  physics_optics_waves: 'Quang học & Sóng',
  physics_em_field_3d: 'Điện từ trường 3D',
  physics_thermo_nuclear: 'Nhiệt học & Hạt nhân',
  chem_vsepr_3d: 'Cấu trúc phân tử 3D',
  chem_titration_kinetics: 'Chuẩn độ & Động học',
  chem_electrochem: 'Điện hóa học',
  bio_cell_anatomy_3d: 'Tế bào & Giải phẫu',
  bio_genetics_ecology: 'Di truyền & Sinh thái',
  cs_algorithm_visualizer: 'Trực quan hóa thuật toán',
  cs_logic_cpu: 'Mạch logic & CPU',
  history_timeline_campaign: 'Dòng thời gian & Chiến dịch',
  geo_earth_climate_3d: 'Trái Đất & Khí hậu 3D',
  lit_mindmap_studio: 'Phân tích tác phẩm văn học',
  lang_ipa_sentence_lab: 'Ngữ âm IPA & Câu',
};

export function getLabSubjectMeta(id: LabSubjectId): LabSubjectMeta {
  return LAB_SUBJECTS.find((s) => s.id === id) ?? LAB_SUBJECTS[0];
}

export function toManifestEntry(item: LabCatalogItem): LabManifestEntry {
  return {
    id: item.id,
    subject: item.subject,
    title: item.title,
    grade: item.grade,
    chapter: item.chapter,
    difficulty: item.difficulty,
    engine_type: item.engine_type,
    scene: item.scene,
    summary: item.summary,
    tags: item.tags,
    estimated_minutes: item.estimated_minutes,
  };
}
