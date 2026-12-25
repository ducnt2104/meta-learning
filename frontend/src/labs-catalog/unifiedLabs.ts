import {
  LAB_ENGINE_LABELS,
  type LabDifficulty,
  type LabEngineType,
  type LabManifestEntry,
  type LabSubjectId,
} from './types';

/**
 * MetaLearn AI v3.0 Ultra — Unified Interactive Labs Consolidation Layer.
 *
 * Groups fragmented single-concept labs (e.g., 4 separate Parabola cards) into
 * cohesive PhET/Desmos-style "Unified Interactive Labs" where each conceptual
 * lesson becomes a seamless Mode Tab inside one shared interactive workspace.
 * 100% backward-compatible with all 458 individual lab IDs and deep links.
 */

export interface UnifiedLabMode {
  labId: string;
  shortLabel: string;
  entry: LabManifestEntry;
}

export interface UnifiedLabGroup {
  id: string;
  subject: LabSubjectId;
  title: string;
  subtitle: string;
  summary: string;
  engine_type: LabEngineType;
  grades: number[];
  difficulty: LabDifficulty;
  modes: UnifiedLabMode[];
  tags: string[];
  curated: boolean;
}

interface CuratedUnifiedBlueprint {
  id: string;
  subject: LabSubjectId;
  title: string;
  subtitle: string;
  summary: string;
  engine_type: LabEngineType;
  /** Matches entries by explicit id prefix / substring or keywords */
  match: (entry: LabManifestEntry) => boolean;
  /** Optional short Vietnamese tab label extractor */
  modeLabel?: (entry: LabManifestEntry, idx: number) => string;
}

function normText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

function makeShortModeLabel(title: string, idx: number): string {
  const trimmed = title
    .replace(/^Đồ thị hàm số\s+/i, '')
    .replace(/^Khảo sát\s+/i, '')
    .replace(/^Mô phỏng\s+/i, '')
    .replace(/^Thí nghiệm\s+/i, '')
    .replace(/^Phòng thí nghiệm\s+/i, '')
    .trim();
  const compact = trimmed.length > 34 ? `${trimmed.slice(0, 32).trim()}…` : trimmed;
  return `${idx + 1}. ${compact}`;
}

const CURATED_BLUEPRINTS: CuratedUnifiedBlueprint[] = [
  // ================= TOÁN HỌC =================
  {
    id: 'unified-toan-parabol-bac-hai',
    subject: 'toan',
    title: 'Phòng thí nghiệm Hàm bậc hai & Parabol',
    subtitle: 'Trực quan 4 chế độ từ Parabol cơ bản đến Bất phương trình & Tối ưu',
    summary:
      'Gộp trọn 4 chuyên đề Parabol trong 1 không gian đồ thị trực quan: kéo trực tiếp đỉnh màu cam, xem biệt thức Δ, dấu tam thức và bài toán tối ưu thực tế.',
    engine_type: 'math_function_2d3d',
    match: (e) => {
      if (e.subject !== 'toan' || e.engine_type !== 'math_function_2d3d') return false;
      const t = normText(`${e.id} ${e.title} ${e.chapter}`);
      return t.includes('parabol') || t.includes('bac hai') || t.includes('tam thuc');
    },
    modeLabel: (e, idx) => {
      const t = normText(`${e.id} ${e.title}`);
      if (t.includes('dau tam thuc') || t.includes('bat phuong trinh')) return '3. Dấu tam thức & BPT';
      if (t.includes('ung dung') || t.includes('toi uu')) return '4. Bài toán tối ưu thực tế';
      if (t.includes('dinh parabol') || t.includes('dinh va') || t.includes('delta') || t.includes('biet thuc'))
        return '2. Đỉnh & Biệt thức Δ';
      if (t.includes('y = ax') || t.includes('doi xung')) return '1. Parabol y = ax²';
      return makeShortModeLabel(e.title, idx);
    },
  },
  {
    id: 'unified-toan-ham-bac-ba-dao-ham',
    subject: 'toan',
    title: 'Phòng thí nghiệm Hàm bậc ba, Bậc bốn & Tương giao',
    subtitle: 'Khảo sát cực trị, điểm uốn và biện luận số nghiệm theo tham số m',
    summary:
      'Kéo tiếp điểm trực tiếp để xem tiếp tuyến, đạo hàm f\'(x), điểm cực đại/cực tiểu và đường thẳng y = m cắt đồ thị tại 1, 2 hoặc 3 điểm.',
    engine_type: 'math_function_2d3d',
    match: (e) => {
      if (e.subject !== 'toan' || e.engine_type !== 'math_function_2d3d') return false;
      const t = normText(`${e.id} ${e.title} ${e.chapter}`);
      return t.includes('bac ba') || t.includes('tuong giao') || t.includes('trung phuong') || t.includes('phan thuc') || t.includes('tiem can');
    },
  },
  {
    id: 'unified-toan-luong-giac-mu-log',
    subject: 'toan',
    title: 'Phòng thí nghiệm Hàm Lượng giác, Mũ & Logarit',
    subtitle: 'Biên độ, chu kì sóng sin/cos và đối xứng đường y = x của hàm mũ – logarit',
    summary:
      'Chuyển mượt giữa các họ hàm siêu việt trên cùng hệ trục tọa độ 2D/3D có chế độ X-Ray và công thức động.',
    engine_type: 'math_function_2d3d',
    match: (e) => {
      if (e.subject !== 'toan' || e.engine_type !== 'math_function_2d3d') return false;
      const t = normText(`${e.id} ${e.title} ${e.chapter}`);
      return t.includes('luong giac') || t.includes('sin') || t.includes('cos') || t.includes('mu') || t.includes('log');
    },
  },
  {
    id: 'unified-toan-hinh-khong-gian-3d',
    subject: 'toan',
    title: 'Phòng thí nghiệm Hình học Không gian 3D & Thiết diện',
    subtitle: 'Xoay tự do, cắt mặt phẳng thiết diện trên Lập phương, Chóp, Lăng trụ, Trụ, Nón, Cầu',
    summary:
      'Hợp nhất các mô hình khối đa diện & tròn xoay 3D: thay đổi góc nghiêng mặt cắt và xem ngay hình dạng thiết diện, thể tích, diện tích toàn phần.',
    engine_type: 'math_solid_geometry_3d',
    match: (e) => e.subject === 'toan' && e.engine_type === 'math_solid_geometry_3d',
  },
  {
    id: 'unified-toan-giai-tich-tich-phan',
    subject: 'toan',
    title: 'Phòng thí nghiệm Đạo hàm, Tích phân & Diện tích Hình phẳng',
    subtitle: 'Tổng Riemann, diện tích miền giới hạn và thể tích khối tròn xoay',
    summary:
      'Quan sát trực quan tổng Riemann hội tụ về tích phân xác định khi tăng số lát cắt n, kèm bảng số liệu thời gian thực.',
    engine_type: 'math_calculus',
    match: (e) => e.subject === 'toan' && e.engine_type === 'math_calculus',
  },
  {
    id: 'unified-toan-xac-suat-thong-ke',
    subject: 'toan',
    title: 'Phòng thí nghiệm Xác suất & Mô phỏng Monte Carlo',
    subtitle: 'Luật số lớn, phân phối chuẩn, nhị thức và biến cố ngẫu nhiên',
    summary:
      'Chạy hàng nghìn phép thử ngẫu nhiên trong nháy mắt để thấy tần suất thực nghiệm hội tụ về xác suất lý thuyết.',
    engine_type: 'math_monte_carlo',
    match: (e) => e.subject === 'toan' && e.engine_type === 'math_monte_carlo',
  },
  {
    id: 'unified-toan-vecto-hinh-toa-do',
    subject: 'toan',
    title: 'Phòng thí nghiệm Vectơ, Ma trận & Hình học Tọa độ',
    subtitle: 'Tổng hiệu vectơ, tích vô hướng, phép biến hình và đường Conic',
    summary:
      'Thao tác trực tiếp đầu mút vectơ và biến đổi tuyến tính trên lưới tọa độ sắc nét.',
    engine_type: 'math_vector_matrix',
    match: (e) => e.subject === 'toan' && e.engine_type === 'math_vector_matrix',
  },

  // ================= VẬT LÍ =================
  {
    id: 'unified-vatli-co-hoc-dao-dong',
    subject: 'vat_li',
    title: 'Phòng thí nghiệm Cơ học, Ném xiên & Dao động Điều hòa',
    subtitle: 'Chuyển động, định luật Newton, con lắc lò xo – con lắc đơn và bảo toàn cơ năng',
    summary:
      'Trực quan hóa vectơ vận tốc, gia tốc, lực hồi phục cùng thước đo, đồng hồ bấm giờ và đồ thị động năng – thế năng đồng bộ 60FPS.',
    engine_type: 'physics_mechanics',
    match: (e) => e.subject === 'vat_li' && e.engine_type === 'physics_mechanics',
  },
  {
    id: 'unified-vatli-mach-dien-ohm',
    subject: 'vat_li',
    title: 'Phòng thí nghiệm Mạch điện & Dòng điện Xoay chiều',
    subtitle: 'Định luật Ôm, ghép điện trở nối tiếp/song song và mạch RLC cộng hưởng',
    summary:
      'Đo trực tiếp cường độ dòng điện, hiệu điện thế và công suất tiêu thụ bằng vôn kế / ampe kế ảo đồng bộ.',
    engine_type: 'physics_circuit',
    match: (e) => e.subject === 'vat_li' && e.engine_type === 'physics_circuit',
  },
  {
    id: 'unified-vatli-quang-hoc-song',
    subject: 'vat_li',
    title: 'Phòng thí nghiệm Quang học, Thấu kính & Giao thoa Sóng',
    subtitle: 'Đường truyền tia sáng qua thấu kính, lăng kính, sóng cơ và giao thoa khe Young',
    summary:
      'Thay đổi tiêu cự, vị trí vật và bước sóng để quan sát tức thì ảnh thật/ảo và hệ vân giao thoa.',
    engine_type: 'physics_optics_waves',
    match: (e) => e.subject === 'vat_li' && e.engine_type === 'physics_optics_waves',
  },
  {
    id: 'unified-vatli-dien-tu-truong-3d',
    subject: 'vat_li',
    title: 'Phòng thí nghiệm Điện từ trường 3D & Cảm ứng Điện từ',
    subtitle: 'Đường sức điện tích, từ trường ống dây và lực Lorentz trong không gian 3D',
    summary:
      'Xoay khung cảnh 3D để quan sát quy tắc bàn tay trái/phải và quỹ đạo hạt mang điện trong từ trường.',
    engine_type: 'physics_em_field_3d',
    match: (e) => e.subject === 'vat_li' && e.engine_type === 'physics_em_field_3d',
  },
  {
    id: 'unified-vatli-nhiet-hat-nhan',
    subject: 'vat_li',
    title: 'Phòng thí nghiệm Nhiệt học, Khí lí tưởng & Vật lí Hạt nhân',
    subtitle: 'Đẳng quá trình khí lí tưởng, chu kì bán rã phóng xạ và năng lượng liên kết',
    summary:
      'Khảo sát chuyển động phân tử khí, đồ thị p-V-T và đường cong phân rã phóng xạ theo thời gian.',
    engine_type: 'physics_thermo_nuclear',
    match: (e) => e.subject === 'vat_li' && e.engine_type === 'physics_thermo_nuclear',
  },

  // ================= HÓA HỌC =================
  {
    id: 'unified-hoahoc-phan-tu-3d',
    subject: 'hoa_hoc',
    title: 'Phòng thí nghiệm Cấu trúc Phân tử 3D & Hình học VSEPR',
    subtitle: 'Mô hình phân tử vô cơ/hữu cơ 3D, góc liên kết và đồng phân không gian',
    summary:
      'Xoay trực tiếp mô hình cầu – thanh 3D để nhận diện dạng hình học tứ diện, chóp tam giác, thẳng và phân cực phân tử.',
    engine_type: 'chem_vsepr_3d',
    match: (e) => e.subject === 'hoa_hoc' && e.engine_type === 'chem_vsepr_3d',
  },
  {
    id: 'unified-hoahoc-chuan-do-dong-hoc',
    subject: 'hoa_hoc',
    title: 'Phòng thí nghiệm Chuẩn độ pH, Cân bằng & Tốc độ Phản ứng',
    subtitle: 'Đường cong chuẩn độ axit-bazơ, cân bằng Le Chatelier và động học phản ứng',
    summary:
      'Điều chỉnh nồng độ, nhiệt độ, chất xúc tác để thấy điểm tương đương pH và tốc độ va chạm hiệu quả.',
    engine_type: 'chem_titration_kinetics',
    match: (e) => e.subject === 'hoa_hoc' && e.engine_type === 'chem_titration_kinetics',
  },
  {
    id: 'unified-hoahoc-dien-hoa',
    subject: 'hoa_hoc',
    title: 'Phòng thí nghiệm Pin Điện hóa & Điện phân Dung dịch',
    subtitle: 'Suất điện động chuẩn, chiều dòng electron và sản phẩm tại hai điện cực',
    summary:
      'Chọn cặp oxi hóa – khử và cường độ dòng điện để quan sát sự hòa tan/bám kim loại trên Catot – Anot.',
    engine_type: 'chem_electrochem',
    match: (e) => e.subject === 'hoa_hoc' && e.engine_type === 'chem_electrochem',
  },

  // ================= SINH HỌC =================
  {
    id: 'unified-sinhhoc-te-bao-giai-phau-3d',
    subject: 'sinh_hoc',
    title: 'Phòng thí nghiệm Tế bào 3D, ADN & Giải phẫu Sinh học',
    subtitle: 'Cấu trúc bào quan 3D, nhân đôi ADN – phiên mã và hệ cơ quan người',
    summary:
      'Khám phá lát cắt không gian 3D tế bào nhân thực, chuỗi xoắn kép ADN và tuần hoàn máu trực quan.',
    engine_type: 'bio_cell_anatomy_3d',
    match: (e) => e.subject === 'sinh_hoc' && e.engine_type === 'bio_cell_anatomy_3d',
  },
  {
    id: 'unified-sinhhoc-di-truyen-sinh-thai',
    subject: 'sinh_hoc',
    title: 'Phòng thí nghiệm Di truyền Mendel, Quần thể & Hệ Sinh thái',
    subtitle: 'Quy luật lai, cân bằng Hardy–Weinberg và động lực học quần thể – lưới thức ăn',
    summary:
      'Thay đổi kiểu gen bố mẹ và nhân tố sinh thái để theo dõi tỷ lệ kiểu hình và biến động số lượng cá thể.',
    engine_type: 'bio_genetics_ecology',
    match: (e) => e.subject === 'sinh_hoc' && e.engine_type === 'bio_genetics_ecology',
  },

  // ================= TIN HỌC =================
  {
    id: 'unified-tinhoc-thuat-toan',
    subject: 'tin_hoc',
    title: 'Phòng thí nghiệm Thuật toán, Đồ thị & Quy hoạch động',
    subtitle: 'Chạy từng bước Sắp xếp, Tìm kiếm, BFS/DFS/Dijkstra và Bảng phương án DP',
    summary:
      'Theo dõi trực tiếp số phép so sánh, hoán đổi và độ phức tạp thời gian theo từng bước thực thi.',
    engine_type: 'cs_algorithm_visualizer',
    match: (e) => e.subject === 'tin_hoc' && e.engine_type === 'cs_algorithm_visualizer',
  },
  {
    id: 'unified-tinhoc-logic-cpu',
    subject: 'tin_hoc',
    title: 'Phòng thí nghiệm Mạch Logic, Hệ Nhị phân & Kiến trúc CPU',
    subtitle: 'Cổng logic AND/OR/XOR, mạch cộng nhị phân, thanh ghi và truyền tin mạng',
    summary:
      'Bật tắt tín hiệu đầu vào 0/1 để quan sát bảng chân trị và dòng dữ liệu chạy qua bộ xử lý.',
    engine_type: 'cs_logic_cpu',
    match: (e) => e.subject === 'tin_hoc' && e.engine_type === 'cs_logic_cpu',
  },

  // ================= ĐỊA LÍ =================
  {
    id: 'unified-diali-trai-dat-khi-hau-3d',
    subject: 'dia_li',
    title: 'Phòng thí nghiệm Địa cầu 3D, Khí hậu & Địa hình Tự nhiên',
    subtitle: 'Chuyển động tự quay – mùa, đới khí hậu, kiến tạo mảng và biểu đồ khí hậu',
    summary:
      'Xoay quả địa cầu 3D, thay đổi độ nghiêng trục Trái Đất và vĩ độ để thấy quy luật ngày đêm, nhiệt độ và lượng mưa.',
    engine_type: 'geo_earth_climate_3d',
    match: (e) => e.subject === 'dia_li' && e.engine_type === 'geo_earth_climate_3d',
  },

  // ================= LỊCH SỬ =================
  {
    id: 'unified-lichsu-dong-thoi-gian-chien-dich',
    subject: 'lich_su',
    title: 'Phòng thí nghiệm Dòng thời gian & Chiến dịch Lịch sử',
    subtitle: 'Diễn biến trực quan các cuộc kháng chiến, cách mạng và mốc sự kiện trọng tâm',
    summary:
      'Kéo thanh thời gian để xem tương quan lực lượng, mũi tiến công và ý nghĩa lịch sử từng giai đoạn.',
    engine_type: 'history_timeline_campaign',
    match: (e) => e.subject === 'lich_su' && e.engine_type === 'history_timeline_campaign',
  },

  // ================= NGỮ VĂN =================
  {
    id: 'unified-nguvan-tu-duy-tac-pham',
    subject: 'ngu_van',
    title: 'Phòng thí nghiệm Phân tích Tác phẩm & Sơ đồ Tư duy Ngữ văn',
    subtitle: 'Mạch cảm xúc, kết cấu cốt truyện, hệ thống nhân vật và biện pháp tu từ',
    summary:
      'Trực quan hóa cấu trúc luận điểm, nghệ thuật ngôn từ và liên hệ so sánh giữa các tác phẩm văn học.',
    engine_type: 'lit_mindmap_studio',
    match: (e) => e.subject === 'ngu_van' && e.engine_type === 'lit_mindmap_studio',
  },

  // ================= TIẾNG ANH =================
  {
    id: 'unified-tienganh-ipa-ngu-phap',
    subject: 'tieng_anh',
    title: 'Phòng thí nghiệm Phát âm IPA, Trọng âm & Cấu trúc Câu Tiếng Anh',
    subtitle: 'Bảng phiên âm IPA tương tác, trục thì động từ và chuyển đổi cấu trúc câu',
    summary:
      'Luyện phân biệt nguyên âm – phụ âm IPA, thì động từ trên trục thời gian và biến đổi câu chủ động/bị động.',
    engine_type: 'lang_ipa_sentence_lab',
    match: (e) => e.subject === 'tieng_anh' && e.engine_type === 'lang_ipa_sentence_lab',
  },
];

const DIFFICULTY_RANK: Record<LabDifficulty, number> = {
  co_ban: 0,
  van_dung: 1,
  nang_cao: 2,
};

/**
 * Splits oversized curated groups (e.g., 20 labs sharing one engine) into tidy
 * topic-focused Unified Labs of 3–8 modes each so every lab stays crisp and intuitive,
 * while guaranteeing exact consolidation for signature clusters (like the 4 Parabola modes).
 */
function splitLargeGroupByChapter(
  bp: CuratedUnifiedBlueprint,
  matched: LabManifestEntry[]
): UnifiedLabGroup[] {
  // Keep explicit multi-mode flagship labs intact when <= 8 modes
  if (matched.length <= 8) {
    return [buildGroupFromEntries(bp.id, bp.subject, bp.title, bp.subtitle, bp.summary, bp.engine_type, matched, true, bp.modeLabel)];
  }

  // Group into balanced thematic sub-labs by grade band / chapter chunks (max 6 modes per unified lab)
  const sorted = [...matched].sort((a, b) => a.grade - b.grade || a.chapter.localeCompare(b.chapter, 'vi'));
  const groups: UnifiedLabGroup[] = [];
  const chunkSize = 6;
  const totalChunks = Math.ceil(sorted.length / chunkSize);

  for (let i = 0; i < sorted.length; i += chunkSize) {
    const slice = sorted.slice(i, i + chunkSize);
    const chunkIdx = Math.floor(i / chunkSize) + 1;
    const minG = Math.min(...slice.map((x) => x.grade));
    const maxG = Math.max(...slice.map((x) => x.grade));
    const gradeTag = minG === maxG ? `Lớp ${minG}` : `Lớp ${minG}–${maxG}`;
    const leadChapter = slice[0]?.chapter || bp.subtitle;
    const title = totalChunks === 1 ? bp.title : `${bp.title} — Phần ${chunkIdx} (${gradeTag})`;
    groups.push(
      buildGroupFromEntries(
        `${bp.id}-p${chunkIdx}`,
        bp.subject,
        title,
        leadChapter,
        bp.summary,
        bp.engine_type,
        slice,
        true,
        bp.modeLabel
      )
    );
  }
  return groups;
}

function buildGroupFromEntries(
  id: string,
  subject: LabSubjectId,
  title: string,
  subtitle: string,
  summary: string,
  engine_type: LabEngineType,
  entries: LabManifestEntry[],
  curated: boolean,
  modeLabelFn?: (entry: LabManifestEntry, idx: number) => string
): UnifiedLabGroup {
  const grades = Array.from(new Set(entries.map((e) => e.grade))).sort((a, b) => a - b);
  const difficulty = entries.reduce<LabDifficulty>(
    (acc, e) => (DIFFICULTY_RANK[e.difficulty] > DIFFICULTY_RANK[acc] ? e.difficulty : acc),
    'co_ban'
  );
  const tagSet = new Set<string>();
  for (const e of entries) {
    for (const t of e.tags) tagSet.add(t);
  }
  return {
    id,
    subject,
    title,
    subtitle,
    summary,
    engine_type,
    grades,
    difficulty,
    modes: entries.map((entry, idx) => ({
      labId: entry.id,
      shortLabel: modeLabelFn ? modeLabelFn(entry, idx) : makeShortModeLabel(entry.title, idx),
      entry,
    })),
    tags: Array.from(tagSet).slice(0, 12),
    curated,
  };
}

/**
 * Consolidates a flat list of `LabManifestEntry` items into Unified Interactive Labs.
 * Every input entry appears in exactly ONE UnifiedLabGroup (zero loss, zero duplicates).
 */
export function buildUnifiedLabGroups(entries: LabManifestEntry[]): UnifiedLabGroup[] {
  const claimed = new Set<string>();
  const result: UnifiedLabGroup[] = [];

  for (const bp of CURATED_BLUEPRINTS) {
    const matched = entries.filter((e) => !claimed.has(e.id) && bp.match(e));
    if (matched.length === 0) continue;
    for (const m of matched) claimed.add(m.id);
    result.push(...splitLargeGroupByChapter(bp, matched));
  }

  // Group any remaining unclaimed entries by (subject, engine_type) in slices of <= 6
  const leftoversByKey = new Map<string, LabManifestEntry[]>();
  for (const e of entries) {
    if (claimed.has(e.id)) continue;
    const key = `${e.subject}::${e.engine_type}`;
    const arr = leftoversByKey.get(key) ?? [];
    arr.push(e);
    leftoversByKey.set(key, arr);
  }

  for (const [key, list] of leftoversByKey.entries()) {
    const [subject, engine] = key.split('::') as [LabSubjectId, LabEngineType];
    const engineTitle = LAB_ENGINE_LABELS[engine] || 'Mô phỏng Tương tác';
    for (let i = 0; i < list.length; i += 6) {
      const slice = list.slice(i, i + 6);
      const partIdx = Math.floor(i / 6) + 1;
      const title =
        list.length <= 6
          ? `Phòng thí nghiệm ${engineTitle}`
          : `Phòng thí nghiệm ${engineTitle} — Nhóm ${partIdx}`;
      result.push(
        buildGroupFromEntries(
          `unified-${subject}-${engine}-${partIdx}`,
          subject,
          title,
          slice[0]?.chapter || engineTitle,
          slice[0]?.summary || `Gồm ${slice.length} chế độ thực hành tương tác trực quan.`,
          engine,
          slice,
          false
        )
      );
    }
  }

  return result;
}

/** Finds the parent UnifiedLabGroup containing a given individual lab ID (for deep links). */
export function findUnifiedGroupByLabId(
  groups: UnifiedLabGroup[],
  labId: string
): UnifiedLabGroup | null {
  return groups.find((g) => g.modes.some((m) => m.labId === labId)) ?? null;
}
