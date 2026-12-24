import type { LabCatalogItem } from './types';

/**
 * Danh mục 56 mô phỏng tương tác môn Ngữ văn (GDPT 2018, Lớp 6–12).
 * Toàn bộ sử dụng engine `lit_mindmap_studio` với 5 cảnh chuyên biệt:
 * `narrative_arc`, `character_web`, `poem_rhythm`, `rhetoric_analyzer`, `essay_blueprint`.
 */
export const NGU_VAN_LABS: LabCatalogItem[] = [
  // =========================================================================
  // NHÓM 1: VĂN HỌC DÂN GIAN & VĂN HỌC TRUNG ĐẠI (18 mô phỏng)
  // =========================================================================
  {
    id: 'ngu-van-06-thanh-giong',
    subject: 'ngu_van',
    title: 'Truyền thuyết Thánh Gióng — Tiến trình kỳ ảo & chủ đề đánh giặc cứu nước',
    grade: 6,
    chapter: 'Văn học dân gian — Truyền thuyết',
    difficulty: 'co_ban',
    engine_type: 'lit_mindmap_studio',
    scene: 'narrative_arc',
    summary:
      'Khảo sát đường cong sự kiện kì ảo từ lúc cậu bé làng Phù Đổng cất tiếng nói đòi đánh giặc Ân đến lúc nhổ tre ngà và bay về trời, lượng hóa sức mạnh cộng đồng tạo nên người anh hùng.',
    tags: ['thánh gióng', 'truyền thuyết', 'văn học dân gian', 'chi tiết kì ảo', 'lớp 6'],
    estimated_minutes: 10,
    preset_params: [
      {
        key: 'chang_truyen',
        label: 'Chặng cốt truyện',
        min: 1,
        max: 5,
        step: 1,
        default: 2,
        kind: 'select',
        options: [
          { value: 1, label: '1. Ra đời kì lạ ở làng Phù Đổng' },
          { value: 2, label: '2. Cất tiếng nói & vươn vai tráng sĩ' },
          { value: 3, label: '3. Cưỡi ngựa sắt đánh tan giặc Ân' },
          { value: 4, label: '4. Nhổ tre ngà & bay về trời' },
          { value: 5, label: '5. Dấu tích ao hồ, tre đằng ngà' },
        ],
      },
      {
        key: 'cuong_do_ky_ao',
        label: 'Mật độ chi tiết kì ảo',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'suc_manh_cong_dong',
        label: 'Đóng góp của cộng đồng (gạo, cà, rèn sắt)',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Chặng cốt truyện sang chặng 3 (Đánh tan giặc Ân) để quan sát đỉnh cao kịch tính của truyền thuyết.',
        check: { param: 'chang_truyen', op: 'eq', value: 3 },
        hint: 'Chọn mục "3. Cưỡi ngựa sắt đánh tan giặc Ân" ở menu chặng cốt truyện.',
      },
      {
        id: 's2',
        instruction: 'Tăng Đóng góp của cộng đồng lên từ 8 điểm trở lên để thấy tầm vóc anh hùng bắt nguồn từ sức dân.',
        check: { param: 'suc_manh_cong_dong', op: 'gte', value: 8 },
        hint: 'Kéo thanh trượt Đóng góp của cộng đồng ≥ 8.',
      },
      {
        id: 's3',
        instruction: 'Đối chiếu chi tiết Gióng cởi giáp sắt bay về trời với khát vọng đánh giặc vô tư, không màng danh lợi của nhân dân.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số tầm vóc anh hùng truyền thuyết',
          latex: 'H = 0.45 \\cdot K_{\\text{kì ảo}} + 0.55 \\cdot C_{\\text{cộng đồng}}',
        },
        {
          label: 'Cường độ kịch tính theo chặng sự kiện',
          latex: 'T(x) = H \\cdot \\exp\\!\\left(-0.35(x - 3.2)^2\\right)',
        },
      ],
      readouts: [
        { label: 'Tầm vóc anh hùng H', expr: '0.45 * cuong_do_ky_ao + 0.55 * suc_manh_cong_dong', unit: 'điểm', precision: 1 },
        { label: 'Kịch tính tại chặng chọn', expr: '(0.45 * cuong_do_ky_ao + 0.55 * suc_manh_cong_dong) * exp(-0.35 * (chang_truyen - 3.2)^2)', unit: 'điểm', precision: 2 },
        { label: 'Tỉ trọng sức mạnh cộng đồng', expr: '(0.55 * suc_manh_cong_dong) / (0.45 * cuong_do_ky_ao + 0.55 * suc_manh_cong_dong) * 100', unit: '%', precision: 1 },
      ],
      chart: {
        kind: 'area',
        title: 'Đường cong kịch tính truyền thuyết Thánh Gióng',
        x_label: 'Chặng cốt truyện (1–5)',
        y_label: 'Cường độ sử thi – kì ảo',
        x_min: 1,
        x_max: 5,
        samples: 24,
        series: [
          {
            name: 'Đường cong kịch tính',
            expr: '(0.45 * cuong_do_ky_ao + 0.55 * suc_manh_cong_dong) * exp(-0.35 * (x - 3.2)^2)',
            color: '#A855F7',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-06-thanh-giong-1',
        question: 'Chi tiết bà con làng xóm góp gạo nuôi Gióng lớn nhanh như thổi mang ý nghĩa biểu tượng nào sâu sắc nhất?',
        options: [
          'Thể hiện sự giàu có, trù phú của làng Phù Đổng thời Hùng Vương',
          'Khẳng định người anh hùng đánh giặc sinh ra từ nhân dân và mang sức mạnh đoàn kết của cả cộng đồng',
          'Giải thích lí do Gióng có thể sử dụng vũ khí bằng sắt thay vì tre gỗ',
          'Nhấn mạnh phép màu hoàn toàn siêu nhiên tách rời đời sống con người',
        ],
        answer_index: 1,
        explanation:
          'Gióng lớn lên bằng cơm cà của hàng xóm thể hiện tư tưởng dân gian: sức mạnh đánh giặc ngoại xâm không phải của riêng một cá nhân mà được nuôi dưỡng từ lòng yêu nước và sự đồng lòng của toàn dân.',
      },
    ],
  },

  {
    id: 'ngu-van-06-tam-cam',
    subject: 'ngu_van',
    title: 'Cổ tích Tấm Cám — Chuỗi hóa thân và xung đột thiện – ác',
    grade: 6,
    chapter: 'Văn học dân gian — Truyện cổ tích thần kì',
    difficulty: 'co_ban',
    engine_type: 'lit_mindmap_studio',
    scene: 'character_web',
    summary:
      'Phân tích mạng lưới quan hệ nhân vật xoay quanh Tấm, mẹ con dì ghẻ, ông Bụt và nhà vua, cùng sự chuyển biến từ thụ động khóc chờ trợ lực sang chủ động đấu tranh qua 4 lần hóa thân.',
    tags: ['tấm cám', 'cổ tích', 'hóa thân', 'xung đột thiện ác', 'nhân vật'],
    estimated_minutes: 11,
    preset_params: [
      {
        key: 'lan_hoa_than',
        label: 'Chặng hóa thân của Tấm',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Chim vàng anh (nhắc nhở)' },
          { value: 2, label: '2. Cây xoan đào (che mát)' },
          { value: 3, label: '3. Khung cửi (cảnh cáo quyết liệt)' },
          { value: 4, label: '4. Quả thị (trở lại làm người)' },
        ],
      },
      {
        key: 'muc_xung_dot',
        label: 'Mức độ xung đột gia đình – xã hội',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5,
      },
      {
        key: 'tinh_chu_dong',
        label: 'Tính chủ động đấu tranh của Tấm',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 4,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Chặng hóa thân sang mức 4 (Quả thị) để quan sát bước ngoặt Tấm trở về đời thực nhờ miếng trầu têm cánh phượng.',
        check: { param: 'lan_hoa_than', op: 'eq', value: 4 },
        hint: 'Chọn "4. Quả thị (trở lại làm người)".',
      },
      {
        id: 's2',
        instruction: 'Nâng Tính chủ động đấu tranh của Tấm lên ít nhất 8 điểm để thấy quy luật tự lực không còn phụ thuộc vào ông Bụt.',
        check: { param: 'tinh_chu_dong', op: 'gte', value: 8 },
        hint: 'Kéo thanh trượt Tính chủ động ≥ 8.',
      },
      {
        id: 's3',
        instruction: 'So sánh bản chất xung đột ở phần đầu (trong gia đình phụ quyền) và phần sau (giành lại sự sống, hạnh phúc và vị thế).',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số sức sống bất diệt của cái thiện',
          latex: 'S_{\\text{thiện}} = 1.4 \\cdot n_{\\text{hóa thân}} + 0.6 \\cdot P_{\\text{chủ động}}',
        },
      ],
      readouts: [
        { label: 'Sức sống cái thiện', expr: '1.4 * lan_hoa_than + 0.6 * tinh_chu_dong', unit: 'điểm', precision: 1 },
        { label: 'Độ căng xung đột thực tế', expr: 'clamp(muc_xung_dot * (0.7 + 0.1 * lan_hoa_than), 1, 12)', unit: 'điểm', precision: 2 },
        { label: 'Mức phụ thuộc trợ lực siêu nhiên', expr: 'max(0, 100 - 18 * lan_hoa_than - 4 * tinh_chu_dong)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Phân bố động lực trong mạng lưới nhân vật Tấm Cám',
        x_label: 'Trục lực lượng',
        y_label: 'Cường độ tác động',
        bars: [
          { label: 'Trợ lực Bụt', expr: 'max(1, 9 - 2 * lan_hoa_than)', color: '#0EA5E9' },
          { label: 'Chủ động Tấm', expr: 'tinh_chu_dong', color: '#10B981' },
          { label: 'Âm mưu dì ghẻ', expr: 'muc_xung_dot', color: '#EF4444' },
          { label: 'Sức hóa thân', expr: '2.2 * lan_hoa_than', color: '#A855F7' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-06-tam-cam-1',
        question: 'Sự chuyển biến quan trọng nhất trong chuỗi hóa thân của Tấm (chim vàng anh → xoan đào → khung cửi → quả thị) là gì?',
        options: [
          'Tấm ngày càng nhờ cậy nhiều hơn vào phép màu của ông Bụt',
          'Tấm chấp nhận số phận cam chịu và rời bỏ cuộc sống trần gian',
          'Tấm không còn thụ động khóc lóc mà kiên cường, quyết liệt tự đấu tranh giành lại sự sống và hạnh phúc',
          'Mâu thuẫn giữa Tấm và mẹ con Cám dần được hóa giải êm đẹp',
        ],
        answer_index: 2,
        explanation:
          'Ở nửa sau truyện, ông Bụt không còn xuất hiện. Qua 4 lần hóa thân, tiếng nói của Tấm ngày càng mạnh mẽ và quyết liệt, thể hiện sức sống mãnh liệt của cái thiện trước cái ác.',
      },
    ],
  },

  {
    id: 'ngu-van-10-dam-san',
    subject: 'ngu_van',
    title: 'Sử thi Đăm Săn (Chiến thắng Mtao Mxây) — Tầm vóc anh hùng Tây Nguyên',
    grade: 10,
    chapter: 'Thần thoại và Sử thi',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'narrative_arc',
    summary:
      'Mô phỏng diễn biến 4 hiệp giao đấu giữa Đăm Săn và Mtao Mxây cùng nghệ thuật so sánh – phóng đại đặc trưng của sử thi anh hùng Ê-đê.',
    tags: ['đăm săn', 'mtao mxây', 'sử thi', 'tây nguyên', 'phóng đại', 'lớp 10'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'hiep_dau',
        label: 'Diễn biến trận chiến',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Khiêu chiến dưới chân cầu thang' },
          { value: 2, label: '2. Đăm Săn múa khiên rung chuyển núi đồi' },
          { value: 3, label: '3. Ăn trầu Hơ Nhị & đánh thủng giáp sắt' },
          { value: 4, label: '4. Thu phục tôi tớ & mở tiệc ăn mừng' },
        ],
      },
      {
        key: 'do_phong_dai',
        label: 'Mức độ phóng đại sử thi',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'tieng_chieng_le_hoi',
        label: 'Âm vang cộng đồng & lễ hội chiến thắng',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Diễn biến trận chiến ở hiệp 2 (Đăm Săn múa khiên) để đối chiếu lối múa "chạy lạch xạch như quả mướp khô" của Mtao Mxây với khí thế vượt đồi tranh của Đăm Săn.',
        check: { param: 'hiep_dau', op: 'eq', value: 2 },
        hint: 'Chọn mục 2 ở danh sách diễn biến trận chiến.',
      },
      {
        id: 's2',
        instruction: 'Tăng Mức độ phóng đại sử thi lên từ 8.5 điểm trở lên để cảm nhận bút pháp kì vĩ hóa không gian Tây Nguyên.',
        check: { param: 'do_phong_dai', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Mức độ phóng đại sử thi ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Giải thích vì sao Đăm Săn ba lần hỏi tôi tớ Mtao Mxây và họ đều tình nguyện đi theo chàng về buôn làng.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Khí thế anh hùng Đăm Săn qua các hiệp',
          latex: 'A_{\\text{ĐS}}(x) = (0.65 \\cdot P + 0.35 \\cdot L) \\cdot (0.5 + 0.16 x)',
        },
        {
          label: 'Chênh lệch uy danh cộng đồng',
          latex: '\\Delta U = A_{\\text{ĐS}}(h) - A_{\\text{MM}}(h)',
        },
      ],
      readouts: [
        { label: 'Khí thế Đăm Săn', expr: '(0.65 * do_phong_dai + 0.35 * tieng_chieng_le_hoi) * (0.5 + 0.16 * hiep_dau)', unit: 'điểm', precision: 2 },
        { label: 'Thế thủ Mtao Mxây', expr: 'max(0.5, 6.2 - 1.45 * hiep_dau)', unit: 'điểm', precision: 2 },
        { label: 'Uy tín thu phục cộng đồng', expr: 'min(100, 20 * hiep_dau + 2.2 * tieng_chieng_le_hoi)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'line',
        title: 'Tương quan thế trận Đăm Săn và Mtao Mxây',
        x_label: 'Hiệp giao đấu (1–4)',
        y_label: 'Uy lực & khí thế',
        x_min: 1,
        x_max: 4,
        samples: 24,
        series: [
          {
            name: 'Khí thế Đăm Săn',
            expr: '(0.65 * do_phong_dai + 0.35 * tieng_chieng_le_hoi) * (0.5 + 0.16 * x)',
            color: '#10B981',
          },
          {
            name: 'Thế thủ Mtao Mxây',
            expr: 'max(0.5, 6.2 - 1.45 * x)',
            color: '#F59E0B',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-10-dam-san-1',
        question: 'Vì sao Đăm Săn không đâm lén khi Mtao Mxây bước xuống cầu thang dù đang nắm thế chủ động?',
        options: [
          'Vì trọng danh dự, tuân thủ lối đánh quang minh chính đại của người anh hùng sử thi',
          'Vì chàng không mang theo vũ khí bên mình lúc mới tới nhà Mtao Mxây',
          'Vì sợ thần linh nổi giận khi tấn công kẻ địch ngay trong sân nhà',
          'Vì muốn chờ Hơ Nhị ném miếng trầu tiếp sức trước khi ra đòn',
        ],
        answer_index: 0,
        explanation:
          'Đăm Săn tuyên bố "Ta không đâm người khi ngươi đang đi xuống", thể hiện phẩm chất quân tử, trọng danh dự và thái độ đường hoàng của người anh hùng cộng đồng Ê-đê.',
      },
    ],
  },

  {
    id: 'ngu-van-07-ca-dao',
    subject: 'ngu_van',
    title: 'Ca dao than thân & yêu thương tình nghĩa — Biểu tượng và ẩn dụ dân gian',
    grade: 7,
    chapter: 'Văn học dân gian — Ca dao, dân ca',
    difficulty: 'co_ban',
    engine_type: 'lit_mindmap_studio',
    scene: 'rhetoric_analyzer',
    summary:
      'Giải mã hệ thống mô-típ mở đầu "Thân em như...", các biểu tượng chiếc khăn, ngọn đèn, cây đa – bến nước và sắc thái trữ tình của thể thơ lục bát dân gian.',
    tags: ['ca dao', 'than thân', 'yêu thương tình nghĩa', 'ẩn dụ', 'lục bát'],
    estimated_minutes: 10,
    preset_params: [
      {
        key: 'nhom_chu_de',
        label: 'Chùm ca dao khảo sát',
        min: 1,
        max: 3,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Ca dao than thân ("Thân em như...")' },
          { value: 2, label: '2. Ca dao yêu thương tình nghĩa ("Khăn thương nhớ ai...")' },
          { value: 3, label: '3. Ca dao nghĩa tình gia đình – quê hương' },
        ],
      },
      {
        key: 'mat_do_an_du',
        label: 'Mật độ hình ảnh ẩn dụ & so sánh',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5,
      },
      {
        key: 'nhip_luc_bat',
        label: 'Kiểu tổ chức nhịp điệu',
        min: 1,
        max: 3,
        step: 1,
        default: 2,
        kind: 'select',
        options: [
          { value: 1, label: 'Nhịp chẵn 2/2/2 êm ái' },
          { value: 2, label: 'Thể vãn 4 chữ dồn dập ("Khăn thương nhớ ai")' },
          { value: 3, label: 'Lục bát biến thể giàu âm hưởng đối đáp' },
        ],
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Chùm ca dao sang mục 2 (Yêu thương tình nghĩa) để khảo sát 6 lần lặp cấu trúc "Khăn thương nhớ ai" cùng hình ảnh ngọn đèn và đôi mắt.',
        check: { param: 'nhom_chu_de', op: 'eq', value: 2 },
        hint: 'Chọn mục 2 ở danh sách chùm ca dao.',
      },
      {
        id: 's2',
        instruction: 'Tăng Mật độ hình ảnh ẩn dụ & so sánh lên từ 8 điểm trở lên để đánh giá độ hàm súc của biểu tượng dân gian.',
        check: { param: 'mat_do_an_du', op: 'gte', value: 8 },
        hint: 'Kéo thanh trượt Mật độ ẩn dụ ≥ 8.',
      },
      {
        id: 's3',
        instruction: 'Phân biệt ý nghĩa kép (vừa xót xa thân phận, vừa khẳng định phẩm giá) trong mô-típ "Thân em như tấm lụa đào / Như củ ấu gai".',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số hàm súc biểu tượng dân gian',
          latex: 'E_{\\text{biểu tượng}} = 0.6 \\cdot M_{\\text{ẩn dụ}} + 1.2 \\cdot R_{\\text{nhịp}}',
        },
      ],
      readouts: [
        { label: 'Độ hàm súc biểu tượng', expr: '0.6 * mat_do_an_du + 1.2 * nhip_luc_bat', unit: 'điểm', precision: 2 },
        { label: 'Cường độ trữ tình', expr: 'clamp(4.5 + 0.45 * mat_do_an_du + 0.5 * nhom_chu_de, 1, 10)', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'bar',
        title: 'Phân bố phương tiện tu từ trong ca dao',
        x_label: 'Biện pháp nghệ thuật',
        y_label: 'Mức độ nổi bật',
        bars: [
          { label: 'So sánh', expr: 'clamp(mat_do_an_du * (1.1 - 0.15 * nhom_chu_de), 1, 10)', color: '#6366F1' },
          { label: 'Ẩn dụ', expr: 'clamp(mat_do_an_du * 0.95, 1, 10)', color: '#A855F7' },
          { label: 'Điệp cấu trúc', expr: 'clamp(3.5 + 2 * nhip_luc_bat, 1, 10)', color: '#EC4899' },
          { label: 'Hoán dụ – Biểu tượng', expr: 'clamp(3 + 0.6 * mat_do_an_du + 0.5 * nhom_chu_de, 1, 10)', color: '#10B981' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-07-ca-dao-1',
        question: 'Trong bài ca dao "Khăn thương nhớ ai...", vì sao hình ảnh chiếc khăn xuất hiện lặp đi lặp lại 6 lần trước khi nhắc đến ngọn đèn và đôi mắt?',
        options: [
          'Để mô tả nghề dệt lụa truyền thống ở vùng đồng bằng Bắc Bộ',
          'Vì chiếc khăn là đồ vật đắt giá nhất trong gia đình người xưa',
          'Để tạo nhịp điệu nhanh nhằm kết thúc bài ca dao thật gọn',
          'Vì chiếc khăn là kỉ vật trao duyên gần gũi, chuyển hóa thành biểu tượng nỗi nhớ giăng mắc không nguôi',
        ],
        answer_index: 3,
        explanation:
          'Chiếc khăn là vật trao duyên quen thuộc; phép điệp ngữ kết hợp nhân hóa "rơi xuống đất", "vắt lên vai", "chùi nước mắt" diễn tả nỗi nhớ thương triền miên, ngổn ngang và sâu kín.',
      },
    ],
  },

  {
    id: 'ngu-van-07-nam-quoc-son-ha',
    subject: 'ngu_van',
    title: 'Nam quốc sơn hà (Lý Thường Kiệt) — Bản tuyên ngôn độc lập đầu tiên & nhịp tứ tuyệt',
    grade: 7,
    chapter: 'Thơ trung đại — Cảm hứng yêu nước',
    difficulty: 'co_ban',
    engine_type: 'lit_mindmap_studio',
    scene: 'poem_rhythm',
    summary:
      'Phân tích kết cấu Khai – Thừa – Chuyển – Hợp của bài thất ngôn tứ tuyệt chữ Hán, cách ngắt nhịp 4/3 hùng tráng và giá trị khẳng định chủ quyền quốc gia thiêng liêng.',
    tags: ['nam quốc sơn hà', 'lý thường kiệt', 'thất ngôn tứ tuyệt', 'tuyên ngôn độc lập'],
    estimated_minutes: 10,
    preset_params: [
      {
        key: 'kieu_ngat_nhip',
        label: 'Cách ngắt nhịp diễn ngâm',
        min: 1,
        max: 2,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Nhịp 4/3 chuẩn mực, đĩnh đạc' },
          { value: 2, label: '2. Nhịp 2/2/3 nhấn mạnh khí thế' },
        ],
      },
      {
        key: 'cuong_do_khang_dinh',
        label: 'Sức nặng giọng điệu khẳng định chủ quyền',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'ty_le_thanh_trac',
        label: 'Tỉ lệ điểm nhấn thanh trắc ở câu 3–4',
        unit: '%',
        min: 20,
        max: 80,
        step: 5,
        default: 45,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Tăng Sức nặng giọng điệu khẳng định lên từ 9 điểm trở lên để cảm nhận âm hưởng đanh thép của bản tuyên ngôn độc lập.',
        check: { param: 'cuong_do_khang_dinh', op: 'gte', value: 9 },
        hint: 'Kéo thanh trượt Sức nặng giọng điệu ≥ 9.',
      },
      {
        id: 's2',
        instruction: 'Nâng Tỉ lệ điểm nhấn thanh trắc lên ≥ 60% để quan sát sự chuyển điệu mạnh mẽ ở câu Chuyển ("Như hà nghịch lỗ...") và câu Hợp ("Nhữ đẳng hành khan...").',
        check: { param: 'ty_le_thanh_trac', op: 'gte', value: 60 },
        hint: 'Kéo thanh trượt Tỉ lệ thanh trắc ≥ 60%.',
      },
      {
        id: 's3',
        instruction: 'Giải thích vì sao tác giả dùng chữ "Đế" (Nam đế cư) chứ không dùng chữ "Vương" khi khẳng định chủ quyền nước Nam.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Cường độ hùng biện theo 4 câu Khai–Thừa–Chuyển–Hợp',
          latex: 'V(x) = 0.7 \\cdot G + 0.04 \\cdot T_{\\text{trắc}} \\cdot (x - 1) + 0.4 \\cdot N',
        },
      ],
      readouts: [
        { label: 'Khí thế câu Hợp (câu 4)', expr: '0.7 * cuong_do_khang_dinh + 0.12 * ty_le_thanh_trac + 0.4 * kieu_ngat_nhip', unit: 'điểm', precision: 2 },
        { label: 'Độ trang trọng chính luận', expr: 'clamp(0.85 * cuong_do_khang_dinh + 1.2 * (2 - kieu_ngat_nhip), 1, 10)', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'line',
        title: 'Biến thiên khí thế qua 4 câu thơ Nam quốc sơn hà',
        x_label: 'Câu thơ (1: Khai → 4: Hợp)',
        y_label: 'Cường độ khẳng định',
        x_min: 1,
        x_max: 4,
        samples: 24,
        series: [
          {
            name: 'Âm hưởng hào khí',
            expr: '0.7 * cuong_do_khang_dinh + 0.04 * ty_le_thanh_trac * (x - 1) + 0.4 * kieu_ngat_nhip',
            color: '#E11D48',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-07-nam-quoc-son-ha-1',
        question: 'Cụm từ "Nam đế cư" và "tiệt nhiên định phận tại thiên thư" trong hai câu đầu bài thơ khẳng định điều gì?',
        options: [
          'Sự phụ thuộc của triều đại phương Nam vào thiên tử phương Bắc',
          'Chủ quyền độc lập ngang hàng và ranh giới lãnh thổ đã được định sẵn như chân lí bất di bất dịch',
          'Kế hoạch quân sự cụ thể trên phòng tuyến sông Như Nguyệt',
          'Lời kêu gọi hòa hoãn với quân xâm lược nhà Tống',
        ],
        answer_index: 1,
        explanation:
          'Xưng "Đế" đặt vua nước Nam ngang hàng với hoàng đế Trung Hoa, còn "thiên thư" (sách trời) khẳng định độc lập chủ quyền là chân lí hiển nhiên không thế lực nào được xâm phạm.',
      },
    ],
  },

  {
    id: 'ngu-van-08-hich-tuong-si',
    subject: 'ngu_van',
    title: 'Hịch tướng sĩ (Trần Quốc Tuấn) — Kết cấu chính luận khích lệ lòng yêu nước',
    grade: 8,
    chapter: 'Văn nghị luận trung đại',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'essay_blueprint',
    summary:
      'Khảo sát nghệ thuật lập luận chặt chẽ kết hợp giữa lí lẽ sắc bén, dẫn chứng lịch sử trung thần nghĩa sĩ, văn biền ngẫu nhịp nhàng và cảm xúc căm thù giặc sục sôi.',
    tags: ['hịch tướng sĩ', 'trần quốc tuấn', 'chính luận trung đại', 'biền ngẫu', 'lớp 8'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'do_sac_ben_ly_le',
        label: 'Độ sắc bén của hệ thống lí lẽ',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'cam_xuc_cam_thu',
        label: 'Cường độ cảm xúc yêu nước – căm thù giặc',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5,
      },
      {
        key: 'so_dan_chung_su_gia',
        label: 'Số tấm gương trung thần nêu dẫn chứng',
        unit: 'gương',
        min: 1,
        max: 8,
        step: 1,
        default: 4,
      },
      {
        key: 'che_do_bien_ngau',
        label: 'Kích hoạt cấu trúc đối xứng biền ngẫu',
        min: 0,
        max: 1,
        step: 1,
        default: 0,
        kind: 'toggle',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Tăng Số tấm gương trung thần lên từ 6 gương trở lên (Kỉ Tín, Do Vu, Dự Nhượng, Thân Khoái, Kính Đức, Cảo Khanh...) để thấy sức thuyết phục của phần mở đầu.',
        check: { param: 'so_dan_chung_su_gia', op: 'gte', value: 6 },
        hint: 'Kéo thanh trượt Số tấm gương ≥ 6.',
      },
      {
        id: 's2',
        instruction: 'Bật công tắc Cấu trúc đối xứng biền ngẫu để đo sự cộng hưởng giữa nhịp văn sóng đôi và sức hiệu triệu.',
        check: { param: 'che_do_bien_ngau', op: 'eq', value: 1 },
        hint: 'Đánh dấu vào ô Kích hoạt cấu trúc đối xứng biền ngẫu.',
      },
      {
        id: 's3',
        instruction: 'Phân tích nghệ thuật nói quá và nhịp điệu dồn dập trong câu "Ta thường tới bữa quên ăn, nửa đêm vỗ gối; ruột đau như cắt, nước mắt đầm đìa...".',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Sức thuyết phục bài hịch cổ động',
          latex: 'P_{\\text{hịch}} = 0.45 \\cdot L + 0.4 \\cdot C + 0.15 \\cdot (1.25 \\cdot N_{\\text{gương}}) + 1.2 \\cdot B_{\\text{biền ngẫu}}',
        },
      ],
      readouts: [
        { label: 'Tổng sức thuyết phục', expr: 'clamp(0.45 * do_sac_ben_ly_le + 0.4 * cam_xuc_cam_thu + 0.1875 * so_dan_chung_su_gia + 1.2 * che_do_bien_ngau, 1, 12)', unit: 'điểm', precision: 2 },
        { label: 'Cân bằng Lí – Tình', expr: '100 - abs(do_sac_ben_ly_le - cam_xuc_cam_thu) * 8', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Trọng lực 4 phần kết cấu bài Hịch tướng sĩ',
        x_label: 'Phần bố cục',
        y_label: 'Sức nặng lập luận',
        bars: [
          { label: '1. Nêu gương trung thần', expr: '1.1 * so_dan_chung_su_gia', color: '#0EA5E9' },
          { label: '2. Tố cáo giặc & nỗi lòng', expr: '0.95 * cam_xuc_cam_thu + 0.8 * che_do_bien_ngau', color: '#E11D48' },
          { label: '3. Phê phán thói cầu an', expr: '0.9 * do_sac_ben_ly_le + 0.6 * che_do_bien_ngau', color: '#F59E0B' },
          { label: '4. Kêu gọi rèn Binh thư', expr: '0.55 * do_sac_ben_ly_le + 0.45 * cam_xuc_cam_thu + 1.1 * che_do_bien_ngau', color: '#10B981' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-08-hich-tuong-si-1',
        question: 'Trong phần phê phán thói ăn chơi hưởng lạc của các tì tướng, Trần Quốc Tuấn đã đặt ra hai viễn cảnh đối lập nào để thức tỉnh họ?',
        options: [
          'Cảnh giàu sang ở kinh đô và cảnh nghèo khó nơi biên ải',
          'Cảnh xuất gia tu hành và cảnh làm quan triều đình',
          'Viễn cảnh mất nước, nhà tan, tiếng nhơ muôn đời nếu ham vui vs. viễn cảnh chiến thắng, vinh hiển nếu rèn luyện Binh thư yếu lược',
          'Sự khác biệt giữa quân thủy và quân bộ Đại Việt',
        ],
        answer_index: 2,
        explanation:
          'Bằng lối lập luận tương phản sắc sảo ("Chẳng những thái ấp của ta không còn..." đối lập với "Chẳng những thái ấp của ta mãi mãi vững bền..."), tác giả chỉ ra con đường sinh tử rõ ràng để khích lệ ý chí chiến đấu.',
      },
    ],
  },

  {
    id: 'ngu-van-10-binh-ngo-dai-cao',
    subject: 'ngu_van',
    title: 'Bình Ngô đại cáo (Nguyễn Trãi) — Bố cục 4 phần & tư tưởng nhân nghĩa',
    grade: 10,
    chapter: 'Văn nghị luận trung đại — Nguyễn Trãi',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'essay_blueprint',
    summary:
      'Khám phá "thiên cổ hùng văn" qua 5 phương diện xác lập chủ quyền dân tộc, cốt lõi tư tưởng nhân nghĩa "yên dân – trừ bạo" và bố cục 4 phần mẫu mực của thể cáo.',
    tags: ['bình ngô đại cáo', 'nguyễn trãi', 'nhân nghĩa', 'thể cáo', 'lớp 10'],
    estimated_minutes: 14,
    preset_params: [
      {
        key: 'tru_cot_doc_lap',
        label: 'Số trụ cột xác lập độc lập (văn hiến, lãnh thổ, phong tục, lịch sử, hào kiệt)',
        unit: 'trụ cột',
        min: 1,
        max: 5,
        step: 1,
        default: 3,
      },
      {
        key: 'do_sau_nhan_nghia',
        label: 'Chiều sâu tư tưởng "Yên dân – Trừ bạo"',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'cuong_do_ban_cao_trang',
        label: 'Sức đanh thép bản cáo trạng tội ác giặc Minh',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5,
      },
      {
        key: 'am_huong_hung_ca',
        label: 'Âm hưởng sử thi khởi nghĩa Lam Sơn',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Tăng Số trụ cột xác lập độc lập lên đủ 5 trụ cột để thấy bước phát triển vượt bậc của Nguyễn Trãi so với Nam quốc sơn hà.',
        check: { param: 'tru_cot_doc_lap', op: 'eq', value: 5 },
        hint: 'Kéo thanh trượt Số trụ cột lên mức tối đa 5.',
      },
      {
        id: 's2',
        instruction: 'Nâng Chiều sâu tư tưởng "Yên dân – Trừ bạo" lên ≥ 8.5 điểm để làm nổi bật luận đề chính nghĩa chi phối toàn bài cáo.',
        check: { param: 'do_sau_nhan_nghia', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Chiều sâu tư tưởng ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'So sánh cách nêu các triều đại sánh ngang (Triệu, Đinh, Lí, Trần — Hán, Đường, Tống, Nguyên) trong Bình Ngô đại cáo.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Tầm vóc tư tưởng Bản tuyên ngôn độc lập lần 2',
          latex: 'D_{\\text{cáo}} = 0.8 \\cdot N_{\\text{trụ cột}} + 0.35 \\cdot I_{\\text{nhân nghĩa}} + 0.25 \\cdot H_{\\text{hùng ca}}',
        },
      ],
      readouts: [
        { label: 'Tầm vóc tư tưởng', expr: '0.8 * tru_cot_doc_lap + 0.35 * do_sau_nhan_nghia + 0.25 * am_huong_hung_ca', unit: 'điểm', precision: 2 },
        { label: 'Độ toàn diện chủ quyền', expr: 'tru_cot_doc_lap * 20', unit: '%', precision: 0 },
        { label: 'Sức công phá luận chiến', expr: '0.5 * cuong_do_ban_cao_trang + 0.5 * do_sau_nhan_nghia', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'bar',
        title: 'Phân bổ sức nặng 4 phần Bình Ngô đại cáo',
        x_label: 'Phần bố cục',
        y_label: 'Cường độ tư tưởng – nghệ thuật',
        bars: [
          { label: 'P1. Luận đề chính nghĩa', expr: '0.5 * do_sau_nhan_nghia + tru_cot_doc_lap', color: '#6366F1' },
          { label: 'P2. Cáo trạng tội ác', expr: 'cuong_do_ban_cao_trang', color: '#EF4444' },
          { label: 'P3. Quá trình khởi nghĩa', expr: 'am_huong_hung_ca', color: '#F59E0B' },
          { label: 'P4. Tuyên bố thái bình', expr: '0.6 * do_sau_nhan_nghia + 0.4 * am_huong_hung_ca', color: '#10B981' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-10-binh-ngo-dai-cao-1',
        question: 'So với Nam quốc sơn hà, Bình Ngô đại cáo của Nguyễn Trãi đã bổ sung những yếu tố nền tảng nào khi khẳng định nền độc lập dân tộc?',
        options: [
          'Bổ sung nền văn hiến lâu đời, phong tục tập quán riêng và truyền thống lịch sử các triều đại sánh ngang phương Bắc',
          'Chỉ tập trung vào sức mạnh quân đội và vũ khí hiện đại của nghĩa quân Lam Sơn',
          'Lược bỏ yếu tố lãnh thổ để nhấn mạnh duy nhất yếu tố hào kiệt',
          'Dựa hoàn toàn vào sắc phong của triều đình phương Bắc',
        ],
        answer_index: 0,
        explanation:
          'Nếu Nam quốc sơn hà xác lập chủ quyền trên lãnh thổ và chủ quyền đế vương, thì Nguyễn Trãi mở rộng toàn diện thêm văn hiến, phong tục Bắc – Nam khác biệt, lịch sử các triều đại độc lập và hào kiệt đời nào cũng có.',
      },
    ],
  },

  {
    id: 'ngu-van-09-nam-xuong',
    subject: 'ngu_van',
    title: 'Chuyện người con gái Nam Xương (Nguyễn Dữ) — Chi tiết chiếc bóng & bi kịch phong kiến',
    grade: 9,
    chapter: 'Truyện truyền kì trung đại',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'narrative_arc',
    summary:
      'Phân tích nghệ thuật tổ chức cốt truyện quanh chi tiết chiếc bóng (vừa thắt nút vừa mở nút), bi kịch của người phụ nữ đức hạnh dưới chế độ nam quyền và yếu tố kì ảo ở đoạn kết.',
    tags: ['người con gái nam xương', 'nguyễn dữ', 'vũ nương', 'chiếc bóng', 'truyền kì', 'lớp 9'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'giai_doan_truyen',
        label: 'Chặng biến cố cốt truyện',
        min: 1,
        max: 5,
        step: 1,
        default: 2,
        kind: 'select',
        options: [
          { value: 1, label: '1. Vũ Nương tiễn chồng & chăm mẹ chồng' },
          { value: 2, label: '2. Trỏ bóng trên tường dỗ bé Đản' },
          { value: 3, label: '3. Trương Sinh đa nghi, mắng nhiếc xua đuổi' },
          { value: 4, label: '4. Trầm mình xuống bến Hoàng Giang' },
          { value: 5, label: '5. Đàn giải oan kì ảo & lời từ biệt' },
        ],
      },
      {
        key: 'muc_do_nghi_ngo',
        label: 'Mức độ đa nghi – gia trưởng của Trương Sinh',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5,
      },
      {
        key: 'yeu_to_ky_ao',
        label: 'Hiển thị lớp nghĩa kì ảo (Linh Phi – Phan Lang)',
        min: 0,
        max: 1,
        step: 1,
        default: 0,
        kind: 'toggle',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Chặng biến cố sang mục 3 để thấy lời nói ngây thơ của bé Đản kết hợp tính đa nghi của Trương Sinh đẩy bi kịch lên đỉnh điểm.',
        check: { param: 'giai_doan_truyen', op: 'eq', value: 3 },
        hint: 'Chọn mục "3. Trương Sinh đa nghi, mắng nhiếc xua đuổi".',
      },
      {
        id: 's2',
        instruction: 'Bật công tắc Lớp nghĩa kì ảo để đánh giá tính chất "giải oan mà vẫn không thể trở về nhân gian" ở đoạn kết.',
        check: { param: 'yeu_to_ky_ao', op: 'eq', value: 1 },
        hint: 'Đánh dấu vào công tắc Hiển thị lớp nghĩa kì ảo.',
      },
      {
        id: 's3',
        instruction: 'Giải thích vì sao Nguyễn Dữ không cho Vũ Nương trở về sống lại với Trương Sinh dù nỗi oan đã được minh bạch.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Đường cong áp lực bi kịch oan khuất',
          latex: 'B(x) = (0.7 \\cdot N_{\\text{nghi}} + 2.5) \\cdot \\exp\\!\\left(-0.42(x - 3.6)^2\\right) - 1.2 \\cdot K_{\\text{kì ảo}} \\cdot \\text{step}(x - 4.5)',
        },
      ],
      readouts: [
        { label: 'Mức áp lực bi kịch', expr: 'max(0.5, (0.7 * muc_do_nghi_ngo + 2.5) * exp(-0.42 * (giai_doan_truyen - 3.6)^2) - 1.2 * yeu_to_ky_ao * step(giai_doan_truyen - 4.5))', unit: 'điểm', precision: 2 },
        { label: 'Giá trị nhân đạo – giải oan', expr: '6.5 + 2.5 * yeu_to_ky_ao + 0.1 * muc_do_nghi_ngo', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'area',
        title: 'Biểu đồ bi kịch Vũ Nương từ thắt nút đến giải oan',
        x_label: 'Chặng biến cố (1–5)',
        y_label: 'Cường độ bi kịch',
        x_min: 1,
        x_max: 5,
        samples: 28,
        series: [
          {
            name: 'Đường cong bi kịch',
            expr: 'max(0.5, (0.7 * muc_do_nghi_ngo + 2.5) * exp(-0.42 * (x - 3.6)^2) - 1.2 * yeu_to_ky_ao * step(x - 4.5))',
            color: '#A855F7',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-09-nam-xuong-1',
        question: 'Chi tiết "chiếc bóng" trên vách tường đóng vai trò kết cấu nào trong Chuyện người con gái Nam Xương?',
        options: [
          'Chỉ là chi tiết trang trí tạo không khí huyền bí cho truyện truyền kì',
          'Chỉ nhằm khắc họa sự thông minh của bé Đản khi còn nhỏ',
          'Đóng vai trò giải thích nguyên nhân cuộc chiến tranh phong kiến',
          'Vừa là chi tiết thắt nút (gây hiểu lầm dẫn tới cái chết oan) vừa là chi tiết mở nút (giúp Trương Sinh nhận ra sự thật quá muộn)',
        ],
        answer_index: 3,
        explanation:
          'Chiếc bóng là sáng tạo nghệ thuật xuất sắc của Nguyễn Dữ: nó bắt nguồn từ tình yêu thương nhớ chồng của Vũ Nương, trở thành nguyên nhân trực tiếp dẫn tới nỗi oan khuất (thắt nút), và cuối cùng chính chiếc bóng trên tường lại hóa giải nỗi oan (mở nút).',
      },
    ],
  },

  {
    id: 'ngu-van-10-kieu-trao-duyen',
    subject: 'ngu_van',
    title: 'Truyện Kiều — Trao duyên (Nguyễn Du) — Đường cong tâm lí trao kỷ vật',
    grade: 10,
    chapter: 'Truyện thơ Nôm — Nguyễn Du',
    difficulty: 'nang_cao',
    engine_type: 'lit_mindmap_studio',
    scene: 'narrative_arc',
    summary:
      'Theo dõi sát 34 câu thơ Trao duyên từ lời cậy nhờ đầy lí trí, khoảnh khắc giằng xé khi trao chiếc vành – bức tờ mây cho đến cơn độc thoại gọi tên Kim Trọng trong bi kịch tan vỡ.',
    tags: ['truyện kiều', 'trao duyên', 'nguyễn du', 'tâm lí nhân vật', 'lục bát'],
    estimated_minutes: 14,
    preset_params: [
      {
        key: 'chang_tam_ly',
        label: 'Chặng diễn biến tâm lí Thúy Kiều',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Cậy nhờ Thúy Vân (12 câu đầu)' },
          { value: 2, label: '2. Trao kỉ vật "của chung" (14 câu giữa)' },
          { value: 3, label: '3. Dự cảm hồn oan & trao xong duyên' },
          { value: 4, label: '4. Hướng về Kim Trọng, tự nhận phụ bạc (8 câu cuối)' },
        ],
      },
      {
        key: 'muc_giang_xe',
        label: 'Độ giằng xé giữa Hiếu và Tình',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'ty_le_doc_thoai',
        label: 'Tỉ lệ độc thoại nội tâm',
        unit: '%',
        min: 10,
        max: 100,
        step: 5,
        default: 35,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Chặng 2 (Trao kỉ vật) để quan sát sự mâu thuẫn đau đớn trong cụm từ "Duyên này thì giữ, vật này của chung".',
        check: { param: 'chang_tam_ly', op: 'eq', value: 2 },
        hint: 'Chọn mục 2 ở menu Chặng diễn biến tâm lí.',
      },
      {
        id: 's2',
        instruction: 'Tăng Tỉ lệ độc thoại nội tâm lên ≥ 80% để mô phỏng 8 câu cuối khi Kiều quên hẳn sự có mặt của Thúy Vân mà đối diện trực tiếp với nỗi đau mất tình yêu.',
        check: { param: 'ty_le_doc_thoai', op: 'gte', value: 80 },
        hint: 'Kéo thanh trượt Tỉ lệ độc thoại nội tâm ≥ 80%.',
      },
      {
        id: 's3',
        instruction: 'Phân tích giá trị biểu cảm của hai cặp từ "cậy – chịu" và "lạy – thưa" ở hai câu thơ mở đầu đoạn trích.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Cường độ bi kịch nội tâm theo câu thơ',
          latex: 'E_{\\text{đau}}(x) = 0.45 \\cdot G + 0.05 \\cdot D_{\\text{độc thoại}} \\cdot \\left(\\frac{x}{34}\\right)^{1.3}',
        },
      ],
      readouts: [
        { label: 'Mức đau đớn tại chặng chọn', expr: '0.45 * muc_giang_xe + 0.05 * ty_le_doc_thoai * (chang_tam_ly / 4)^1.3', unit: 'điểm', precision: 2 },
        { label: 'Tỉ lệ lí trí còn kiểm soát', expr: 'clamp(100 - ty_le_doc_thoai * 0.7 - 5 * chang_tam_ly, 5, 95)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'area',
        title: 'Đường cong tâm lí Thúy Kiều qua 34 câu Trao duyên',
        x_label: 'Câu thơ trong đoạn trích (1–34)',
        y_label: 'Cường độ bi kịch & độc thoại',
        x_min: 1,
        x_max: 34,
        samples: 34,
        series: [
          {
            name: 'Cường độ bi kịch nội tâm',
            expr: '0.45 * muc_giang_xe + 0.05 * ty_le_doc_thoai * (x / 34)^1.3',
            color: '#EC4899',
          },
          {
            name: 'Sự chủ động lí trí',
            expr: 'max(1, 8.5 - 0.19 * x - 0.02 * ty_le_doc_thoai)',
            color: '#6366F1',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-10-kieu-trao-duyen-1',
        question: 'Trong hai câu "Cậy em, em có chịu lời / Ngồi lên cho chị lạy rồi sẽ thưa", vì sao Nguyễn Du chọn từ "cậy" và "chịu" thay cho "nhờ" và "nhận"?',
        options: [
          'Để tạo vần trắc phù hợp với âm luật câu sáu của thể lục bát',
          'Vì "cậy" hàm chứa sự gửi gắm tha thiết tin tưởng, còn "chịu" thể hiện sự nài ép tế nhị khiến Thúy Vân khó lòng từ chối',
          'Vì Thúy Kiều muốn thể hiện quyền uy của người chị cả trong gia đình',
          'Vì đó là phương ngữ vùng Nghệ Tĩnh được Nguyễn Du đưa vào ngẫu nhiên',
        ],
        answer_index: 1,
        explanation:
          '"Cậy" mang sắc thái tin cậy gửi gắm sinh mệnh, "chịu" hàm ý chấp nhận phần thiệt thòi vì thương chị; kết hợp hành động "lạy – thưa" đảo trật tự chị – em cho thấy sự hệ trọng thiêng liêng của việc trao duyên.',
      },
    ],
  },

  {
    id: 'ngu-van-09-kieu-ngung-bich',
    subject: 'ngu_van',
    title: 'Truyện Kiều — Kiều ở lầu Ngưng Bích (Nguyễn Du) — Tả cảnh ngụ tình & "Buồn trông"',
    grade: 9,
    chapter: 'Truyện thơ Nôm — Nguyễn Du',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'rhetoric_analyzer',
    summary:
      'Phân tích tuyệt bút tả cảnh ngụ tình của Nguyễn Du: không gian "khóa xuân" cô lập, nỗi nhớ Kim Trọng – cha mẹ và 4 tầng điệp ngữ "Buồn trông" dâng trào dự cảm giông bão.',
    tags: ['kiều ở lầu ngưng bích', 'tả cảnh ngụ tình', 'buồn trông', 'từ láy', 'lớp 9'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'tang_canh_buon_trong',
        label: 'Tầng cảnh trong 8 câu "Buồn trông"',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Cửa bể chiều hôm — cánh buồm thấp thoáng' },
          { value: 2, label: '2. Ngọn nước mới sa — cánh hoa trôi man mác' },
          { value: 3, label: '3. Nội cỏ rầu rầu — chân mây mặt đất xanh xanh' },
          { value: 4, label: '4. Gió cuốn mặt duềnh — ầm ầm tiếng sóng' },
        ],
      },
      {
        key: 'do_sau_tam_canh',
        label: 'Độ hòa quyện cảnh vật và tâm trạng',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
      {
        key: 'mat_do_tu_lay',
        label: 'Hiệu ứng hệ thống từ láy (thấp thoáng, man mác, rầu rầu, ầm ầm)',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Tầng cảnh lên tầng 4 ("ầm ầm tiếng sóng kêu quanh ghế ngồi") để quan sát bước chuyển từ tĩnh sang động, từ xa đến gần, từ màu sắc đến âm thanh hãi hùng.',
        check: { param: 'tang_canh_buon_trong', op: 'eq', value: 4 },
        hint: 'Chọn mục 4 ở danh sách tầng cảnh "Buồn trông".',
      },
      {
        id: 's2',
        instruction: 'Tăng Hiệu ứng hệ thống từ láy lên ≥ 8.5 điểm để cảm nhận sắc thái tăng tiến của nỗi buồn cô đơn thành nỗi kinh hoàng.',
        check: { param: 'mat_do_tu_lay', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Hiệu ứng từ láy ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Lí giải sự hợp lí tâm lí khi ở lầu Ngưng Bích, Thúy Kiều nhớ Kim Trọng trước rồi mới nhớ đến cha mẹ.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Cường độ tăng tiến 4 tầng "Buồn trông"',
          latex: 'S_{\\text{buồn}}(x) = (0.45 \\cdot T_{\\text{tâm cảnh}} + 0.55 \\cdot L_{\\text{từ láy}}) \\cdot (0.55 + 0.16 x^2 / 4)',
        },
      ],
      readouts: [
        { label: 'Cường độ tâm cảnh tại tầng chọn', expr: '(0.45 * do_sau_tam_canh + 0.55 * mat_do_tu_lay) * (0.55 + 0.04 * tang_canh_buon_trong^2)', unit: 'điểm', precision: 2 },
        { label: 'Mức dự cảm sóng gió số phận', expr: 'clamp(22 * tang_canh_buon_trong + 1.2 * mat_do_tu_lay, 10, 100)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'area',
        title: 'Biểu đồ tăng tiến cảm xúc qua 4 cặp câu "Buồn trông"',
        x_label: 'Tầng cảnh "Buồn trông" (1 → 4)',
        y_label: 'Cường độ nỗi buồn & dự cảm',
        x_min: 1,
        x_max: 4,
        samples: 24,
        series: [
          {
            name: 'Cường độ tăng tiến tâm trạng',
            expr: '(0.45 * do_sau_tam_canh + 0.55 * mat_do_tu_lay) * (0.55 + 0.04 * x^2)',
            color: '#8B5CF6',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-09-kieu-ngung-bich-1',
        question: 'Trong 8 câu thơ cuối đoạn trích Kiều ở lầu Ngưng Bích, nghệ thuật tổ chức 4 bức tranh "Buồn trông" vận động theo quy luật nào?',
        options: [
          'Từ không gian gần trong phòng ra không gian xa ngoài chân trời',
          'Từ nỗi buồn u sầu dần chuyển sang niềm vui hi vọng ngày đoàn tụ',
          'Từ xa đến gần, từ màu sắc nhạt nhòa đến âm thanh dữ dội, từ nỗi buồn man mác đến nỗi kinh hoàng trước sóng gió số phận',
          'Liệt kê ngẫu nhiên cảnh biển lúc bình minh và lúc hoàng hôn',
        ],
        answer_index: 2,
        explanation:
          'Bốn cặp câu mở đầu bằng điệp ngữ "Buồn trông" tạo âm hưởng trầm buồn dâng dần: từ cánh buồm xa xăm, cánh hoa trôi vô định, nội cỏ úa tàn đến tiếng sóng ầm ầm bủa vây ngay quanh ghế ngồi.',
      },
    ],
  },

  {
    id: 'ngu-van-09-chi-em-thuy-kieu',
    subject: 'ngu_van',
    title: 'Truyện Kiều — Chị em Thúy Kiều (Nguyễn Du) — Ước lệ tượng trưng & phép đòn bẩy',
    grade: 9,
    chapter: 'Truyện thơ Nôm — Nguyễn Du',
    difficulty: 'co_ban',
    engine_type: 'lit_mindmap_studio',
    scene: 'character_web',
    summary:
      'Khảo sát nghệ thuật khắc họa chân dung hai chị em Thúy Vân và Thúy Kiều bằng bút pháp ước lệ thiên nhiên, thủ pháp đòn bẩy và dự báo số phận qua thái độ thiên nhiên ("thua – nhường" vs "ghen – hờn").',
    tags: ['chị em thúy kiều', 'ước lệ tượng trưng', 'đòn bẩy', 'chân dung nhân vật', 'nguyễn du'],
    estimated_minutes: 10,
    preset_params: [
      {
        key: 'he_so_uoc_le',
        label: 'Mật độ hình ảnh ước lệ thiên nhiên (trăng, hoa, mây, tuyết)',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'trong_so_tai_nang',
        label: 'Tỉ trọng khắc họa tài năng (cầm, kì, thi, họa)',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5,
      },
      {
        key: 'hieu_ung_don_bay',
        label: 'Bật thủ pháp đòn bẩy (tả Vân trước để tôn Kiều)',
        min: 0,
        max: 1,
        step: 1,
        default: 0,
        kind: 'toggle',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Bật Thủ pháp đòn bẩy để thấy việc tả Thúy Vân tuyệt mĩ trước (4 câu) đã nâng tầm vẻ đẹp "sắc sảo mặn mà" của Thúy Kiều (12 câu) như thế nào.',
        check: { param: 'hieu_ung_don_bay', op: 'eq', value: 1 },
        hint: 'Đánh dấu vào ô Bật thủ pháp đòn bẩy.',
      },
      {
        id: 's2',
        instruction: 'Tăng Tỉ trọng khắc họa tài năng lên ≥ 8.5 điểm để đối chiếu chân dung thiên về "sắc" (Thúy Vân) và chân dung toàn diện "tài – sắc – tình" (Thúy Kiều).',
        check: { param: 'trong_so_tai_nang', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Tỉ trọng tài năng ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Đối chiếu phản ứng của thiên nhiên trước hai chị em: "Mây thua – tuyết nhường" dự báo điều gì, còn "hoa ghen – liễu hờn" dự báo điều gì?',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số nổi bật chân dung Thúy Kiều qua phép đòn bẩy',
          latex: 'I_{\\text{Kiều}} = 0.5 \\cdot U + 0.5 \\cdot T_{\\text{tài}} + 1.8 \\cdot D_{\\text{đòn bẩy}}',
        },
      ],
      readouts: [
        { label: 'Điểm nổi bật Thúy Kiều', expr: '0.5 * he_so_uoc_le + 0.5 * trong_so_tai_nang + 1.8 * hieu_ung_don_bay', unit: 'điểm', precision: 2 },
        { label: 'Độ hài hòa dự cảm Thúy Vân', expr: '0.8 * he_so_uoc_le + 1.5', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'bar',
        title: 'So sánh cấu trúc chân dung Thúy Vân và Thúy Kiều',
        x_label: 'Phương diện khắc họa',
        y_label: 'Mức độ nhấn mạnh',
        bars: [
          { label: 'Sắc đẹp Thúy Vân', expr: '0.85 * he_so_uoc_le', color: '#0EA5E9' },
          { label: 'Sắc đẹp Thúy Kiều', expr: '0.9 * he_so_uoc_le + 1.2 * hieu_ung_don_bay', color: '#A855F7' },
          { label: 'Tài hoa Thúy Kiều', expr: 'trong_so_tai_nang', color: '#EC4899' },
          { label: 'Dự cảm số phận', expr: '0.4 * he_so_uoc_le + 0.5 * trong_so_tai_nang + 0.9 * hieu_ung_don_bay', color: '#F59E0B' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-09-chi-em-thuy-kieu-1',
        question: 'Điểm khác biệt cốt lõi giữa hai câu thơ "Mây thua nước tóc tuyết nhường màu da" (Thúy Vân) và "Hoa ghen thua thắm liễu hờn kém xanh" (Thúy Kiều) là gì?',
        options: [
          'Thiên nhiên "thua, nhường" dự báo cuộc đời bình lặng của Thúy Vân, còn "ghen, hờn" dự báo số phận éo le, sóng gió của Thúy Kiều',
          'Thúy Vân được miêu tả chi tiết bằng nhiều câu thơ hơn Thúy Kiều',
          'Nguyễn Du chỉ sử dụng ước lệ thiên nhiên cho Thúy Vân, còn Thúy Kiều tả thực hoàn toàn',
          'Cả hai câu đều chỉ có tác dụng khen ngợi dung mạo mà không hàm ý về tính cách hay số phận',
        ],
        answer_index: 0,
        explanation:
          'Bút pháp tả chân dung của Nguyễn Du mang tính dự cảm: vẻ đẹp đoan trang của Vân hòa hợp với tạo hóa nên êm đềm, còn vẻ đẹp sắc sảo cùng tài tình tuyệt đỉnh của Kiều khiến tạo hóa "ghen hờn", báo trước thuyết "hồng nhan bạc mệnh".',
      },
    ],
  },

  {
    id: 'ngu-van-10-chi-khi-anh-hung',
    subject: 'ngu_van',
    title: 'Truyện Kiều — Chí khí anh hùng (Từ Hải) — Khuynh hướng lí tưởng hóa anh hùng',
    grade: 10,
    chapter: 'Truyện thơ Nôm — Nguyễn Du',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'character_web',
    summary:
      'Phân tích hình tượng Từ Hải trong cuộc chia tay Thúy Kiều: không gian vũ trụ "bốn phương", hình ảnh chim bằng, lời hẹn "mười vạn tinh binh" và tư thế lên đường dứt khoát.',
    tags: ['chí khí anh hùng', 'từ hải', 'truyện kiều', 'lí tưởng hóa', 'nguyễn du'],
    estimated_minutes: 11,
    preset_params: [
      {
        key: 'tam_voc_vu_tru',
        label: 'Tầm vóc không gian vũ trụ ("bốn phương", "trời bể")',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'tinh_quyet_doan',
        label: 'Tính quyết đoán hành động ("Quyết lời dứt áo ra đi")',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
      {
        key: 'do_tri_ky_kieu_tu',
        label: 'Sự đồng điệu tri kỉ Từ Hải – Thúy Kiều',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Tăng Tầm vóc không gian vũ trụ lên ≥ 9 điểm để cảm nhận bút pháp kì vĩ hóa của Nguyễn Du dành riêng cho Từ Hải.',
        check: { param: 'tam_voc_vu_tru', op: 'gte', value: 9 },
        hint: 'Kéo thanh trượt Tầm vóc không gian vũ trụ ≥ 9.',
      },
      {
        id: 's2',
        instruction: 'Nâng Tính quyết đoán hành động lên ≥ 8.5 điểm để đối chiếu vẻ đẹp dứt khoát không vướng bận "tình nhi nữ thường tình".',
        check: { param: 'tinh_quyet_doan', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Tính quyết đoán ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Phân tích lí do Từ Hải gọi Kiều là "tâm phúc tương tri" và từ chối để nàng đi theo ngay lúc gây dựng cơ đồ.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số lí tưởng hóa hình tượng anh hùng',
          latex: 'I_{\\text{Từ Hải}} = 0.45 \\cdot V_{\\text{vũ trụ}} + 0.35 \\cdot Q_{\\text{quyết đoán}} + 0.2 \\cdot K_{\\text{tri kỉ}}',
        },
      ],
      readouts: [
        { label: 'Tầm vóc lí tưởng Từ Hải', expr: '0.45 * tam_voc_vu_tru + 0.35 * tinh_quyet_doan + 0.2 * do_tri_ky_kieu_tu', unit: 'điểm', precision: 2 },
        { label: 'Mức vượt thoát khuôn khổ thường tình', expr: 'clamp((tam_voc_vu_tru + tinh_quyet_doan) * 5, 10, 100)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: '4 phương diện cấu tạo hình tượng Từ Hải',
        x_label: 'Phẩm chất anh hùng',
        y_label: 'Cường độ thể hiện',
        bars: [
          { label: 'Chí bốn phương', expr: 'tam_voc_vu_tru', color: '#6366F1' },
          { label: 'Khí phách dứt khoát', expr: 'tinh_quyet_doan', color: '#E11D48' },
          { label: 'Tình tri kỉ', expr: 'do_tri_ky_kieu_tu', color: '#10B981' },
          { label: 'Hào khí ước lệ chim bằng', expr: '0.6 * tam_voc_vu_tru + 0.4 * tinh_quyet_doan', color: '#F59E0B' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-10-chi-khi-anh-hung-1',
        question: 'Hình ảnh "Cánh bằng tiện gió cất bay" ở cuối đoạn trích Chí khí anh hùng biểu trưng cho điều gì?',
        options: [
          'Nỗi cô đơn lẻ loi của Từ Hải khi rời xa Thúy Kiều',
          'Sự lo âu trước hành trình đầy hiểm nguy bất trắc',
          'Cảnh sắc thiên nhiên mùa thu yên bình ở chốn biên ải',
          'Khát vọng tự do phóng khoáng và tầm vóc phi thường của người anh hùng vùng vẫy giữa trời đất',
        ],
        answer_index: 3,
        explanation:
          'Điển cố chim bằng (Trang Tử) vỗ cánh bay chín vạn dặm kết hợp nhịp thơ dứt khoát tô đậm khát vọng công lí, tự do và tầm vóc vũ trụ của Từ Hải — giấc mơ anh hùng của Nguyễn Du.',
      },
    ],
  },

  {
    id: 'ngu-van-09-luc-van-tien',
    subject: 'ngu_van',
    title: 'Lục Vân Tiên cứu Kiều Nguyệt Nga (Nguyễn Đình Chiểu) — Tinh thần trọng nghĩa khinh tài',
    grade: 9,
    chapter: 'Truyện thơ Nôm Nam Bộ',
    difficulty: 'co_ban',
    engine_type: 'lit_mindmap_studio',
    scene: 'narrative_arc',
    summary:
      'Khảo sát nhịp kể chuyện hành động sôi nổi, lời thơ mộc mạc giàu khẩu ngữ Nam Bộ và lí tưởng "Kiến nghĩa bất vi vô dũng dã" của người anh hùng Lục Vân Tiên.',
    tags: ['lục vân tiên', 'kiều nguyệt nga', 'nguyễn đình chiểu', 'trọng nghĩa khinh tài', 'lớp 9'],
    estimated_minutes: 10,
    preset_params: [
      {
        key: 'dien_bien_hoi',
        label: 'Chặng diễn biến sự kiện',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Gặp bọn cướp Phong Lai quát mắng' },
          { value: 2, label: '2. Bẻ cây làm gậy đánh tan đảng cướp' },
          { value: 3, label: '3. Hỏi han lịch thiệp Kiều Nguyệt Nga' },
          { value: 4, label: '4. Cười từ chối đền ơn ("Nhớ câu kiến nghĩa...")' },
        ],
      },
      {
        key: 'chat_khau_ngu_nam_bo',
        label: 'Độ mộc mạc & khẩu ngữ Nam Bộ',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5,
      },
      {
        key: 'tinh_than_nghia_hiep',
        label: 'Cường độ lí tưởng trọng nghĩa khinh tài',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Chặng diễn biến sang mục 4 để đọc lời tuyên ngôn sống đẹp: "Làm ơn há dễ trông người trả ơn".',
        check: { param: 'dien_bien_hoi', op: 'eq', value: 4 },
        hint: 'Chọn mục 4 ở danh sách diễn biến sự kiện.',
      },
      {
        id: 's2',
        instruction: 'Tăng Cường độ lí tưởng trọng nghĩa khinh tài lên ≥ 9 điểm để thấy nét đẹp đạo đức dân gian kết tinh ở Lục Vân Tiên.',
        check: { param: 'tinh_than_nghia_hiep', op: 'gte', value: 9 },
        hint: 'Kéo thanh trượt Lí tưởng trọng nghĩa khinh tài ≥ 9.',
      },
      {
        id: 's3',
        instruction: 'So sánh cách khắc họa nhân vật bằng hành động và lời nói trực tiếp của Nguyễn Đình Chiểu với lối tả nội tâm tinh tế của Nguyễn Du.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Nhịp hành động & hào khí truyện kể dân gian',
          latex: 'R(x) = 0.55 \\cdot N_{\\text{nghĩa hiệp}} \\cdot \\exp\\!\\left(-0.35(x - 2)^2\\right) + 0.45 \\cdot K_{\\text{khẩu ngữ}}',
        },
      ],
      readouts: [
        { label: 'Sức cuốn hút cảnh kể', expr: '0.55 * tinh_than_nghia_hiep * exp(-0.35 * (dien_bien_hoi - 2)^2) + 0.45 * chat_khau_ngu_nam_bo', unit: 'điểm', precision: 2 },
        { label: 'Tầm cao đạo lí nhân vật', expr: '0.7 * tinh_than_nghia_hiep + 0.75 * dien_bien_hoi', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'line',
        title: 'Nhịp hành động và chiều sâu nghĩa hiệp qua 4 chặng',
        x_label: 'Chặng sự kiện (1–4)',
        y_label: 'Cường độ biểu đạt',
        x_min: 1,
        x_max: 4,
        samples: 24,
        series: [
          {
            name: 'Nhịp hành động đánh cướp',
            expr: '0.8 * tinh_than_nghia_hiep * exp(-0.55 * (x - 2)^2) + 0.25 * chat_khau_ngu_nam_bo',
            color: '#F59E0B',
          },
          {
            name: 'Chiều sâu đạo lí nghĩa hiệp',
            expr: '0.5 * tinh_than_nghia_hiep + 1.1 * x',
            color: '#10B981',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-09-luc-van-tien-1',
        question: 'Lục Vân Tiên nói "Nhớ câu kiến nghĩa bất vi / Làm người thế ấy cũng phi anh hùng" nhằm khẳng định quan niệm sống nào?',
        options: [
          'Chỉ nên giúp đỡ người khác khi bản thân có sẵn vũ khí và binh lính',
          'Thấy việc nghĩa mà không làm thì không xứng là bậc anh hùng; cứu người là bổn phận tự nhiên, không cầu báo đáp',
          'Mọi ân nghĩa trên đời đều cần được đền đáp xứng đáng bằng tiền bạc',
          'Người anh hùng cần ưu tiên công danh khoa cử trước mọi chuyện thế sự',
        ],
        answer_index: 1,
        explanation:
          'Câu thơ vận dụng lời dạy trong sách Luận ngữ để tôn vinh tinh thần hào hiệp vô tư, trọng nghĩa khinh tài — lý tưởng đạo đức thấm đẫm tính nhân dân của Nguyễn Đình Chiểu.',
      },
    ],
  },

  {
    id: 'ngu-van-11-tu-tinh-banh-troi-nuoc',
    subject: 'ngu_van',
    title: 'Bánh trôi nước & Tự tình II (Hồ Xuân Hương) — Niêm luật Đường thi & tiếng nói nữ quyền',
    grade: 11,
    chapter: 'Thơ Nôm Đường luật — Hồ Xuân Hương',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'poem_rhythm',
    summary:
      'Phân tích sự kết hợp tài tình giữa niêm luật Đường thi chặt chẽ với ngôn ngữ Nôm táo bạo, động từ mạnh ("xiên ngang", "đâm toạc") và bi kịch – khát vọng sống của người phụ nữ.',
    tags: ['hồ xuân hương', 'tự tình', 'bánh trôi nước', 'nữ quyền', 'thơ nôm đường luật'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'tac_pham_chon',
        label: 'Tác phẩm phân tích',
        min: 1,
        max: 2,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Bánh trôi nước (Thất ngôn tứ tuyệt)' },
          { value: 2, label: '2. Tự tình II (Thất ngôn bát cú)' },
        ],
      },
      {
        key: 'cuong_do_phan_khang',
        label: 'Cường độ phản kháng & khát vọng hạnh phúc',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
      {
        key: 'mat_do_dong_tu_manh',
        label: 'Sức bật động từ mạnh & đảo ngữ (xiên ngang, đâm toạc)',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Tác phẩm phân tích sang mục 2 (Tự tình II) để khảo sát bố cục Đề – Thực – Luận – Kết của bài thất ngôn bát cú.',
        check: { param: 'tac_pham_chon', op: 'eq', value: 2 },
        hint: 'Chọn mục 2 ở menu Tác phẩm phân tích.',
      },
      {
        id: 's2',
        instruction: 'Tăng Sức bật động từ mạnh & đảo ngữ lên ≥ 8.5 điểm để thấy đỉnh điểm bùng nổ ở hai câu Luận ("Xiên ngang mặt đất... Đâm toạc chân mây...").',
        check: { param: 'mat_do_dong_tu_manh', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Động từ mạnh ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Phân tích nghệ thuật tăng tiến trong câu kết Tự tình II ("Mảnh tình san sẻ tí con con") và đối chiếu với "tấm lòng son" trong Bánh trôi nước.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Biên độ cảm xúc Đề–Thực–Luận–Kết trong Tự tình II',
          latex: 'E(x) = 0.4 \\cdot P + 0.6 \\cdot D \\cdot \\exp\\!\\left(-0.28(x - 5.5)^2\\right)',
        },
      ],
      readouts: [
        { label: 'Đỉnh bùng nổ câu Luận', expr: '0.4 * cuong_do_phan_khang + 0.6 * mat_do_dong_tu_manh', unit: 'điểm', precision: 2 },
        { label: 'Độ hàm nghĩa kép (tả thực – ẩn dụ)', expr: 'clamp(6.5 + 0.25 * cuong_do_phan_khang + 0.6 * (2 - tac_pham_chon), 1, 10)', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'line',
        title: 'Đường cong cảm xúc từ câu Đề đến câu Kết (câu 1–8)',
        x_label: 'Thứ tự câu thơ (1–8)',
        y_label: 'Cường độ bứt phá – phẫn uất',
        x_min: 1,
        x_max: 8,
        samples: 32,
        series: [
          {
            name: 'Sức bật phản kháng',
            expr: '0.4 * cuong_do_phan_khang + 0.6 * mat_do_dong_tu_manh * exp(-0.28 * (x - 5.5)^2)',
            color: '#EC4899',
          },
          {
            name: 'Nỗi xót xa thân phận',
            expr: '3.2 + 0.45 * cuong_do_phan_khang * (x / 8)',
            color: '#6366F1',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-11-tu-tinh-banh-troi-nuoc-1',
        question: 'Trong hai câu luận Tự tình II ("Xiên ngang mặt đất, rêu từng đám / Đâm toạc chân mây, đá mấy hòn"), biện pháp nghệ thuật nổi bật nhất là gì?',
        options: [
          'Sử dụng dày đặc điển cố Hán học để tạo vẻ đẹp cổ kính',
          'Miêu tả cảnh sắc thiên nhiên êm đềm, tĩnh lặng nhằm xoa dịu nỗi buồn',
          'Đảo ngữ kết hợp động từ mạnh (xiên ngang, đâm toạc) và phép đối thể hiện sự phản kháng quyết liệt trước số phận',
          'Phép nhân hóa dịu nhẹ để miêu tả bức tranh bình minh mùa xuân',
        ],
        answer_index: 2,
        explanation:
          'Bằng cách đảo động từ mạnh "xiên ngang", "đâm toạc" lên đầu câu kết hợp đối chỉnh, thiên nhiên dù nhỏ bé (rêu, đá) vẫn mang sức sống ngang tàng, gửi gắm cá tính mạnh mẽ và khát vọng bứt phá của Hồ Xuân Hương.',
      },
    ],
  },

  {
    id: 'ngu-van-11-thu-dieu',
    subject: 'ngu_van',
    title: 'Câu cá mùa thu — Thu điếu (Nguyễn Khuyến) — Vần "eo", điểm nhìn & lấy động tả tĩnh',
    grade: 11,
    chapter: 'Thơ Nôm Đường luật — Nguyễn Khuyến',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'poem_rhythm',
    summary:
      'Khảo sát bức tranh mùa thu làng cảnh đồng bằng Bắc Bộ qua 5 chữ hiệp vần "eo" (lẽo teo – veo – tẻo teo – vèo – bèo), trục điểm nhìn mở rộng – thu hẹp và bút pháp lấy động tả tĩnh kinh điển.',
    tags: ['thu điếu', 'câu cá mùa thu', 'nguyễn khuyến', 'vần eo', 'lấy động tả tĩnh'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'so_van_eo',
        label: 'Số chữ hiệp tử vận "eo" phân tích',
        unit: 'vần',
        min: 1,
        max: 5,
        step: 1,
        default: 3,
      },
      {
        key: 'do_tinh_lang',
        label: 'Độ tĩnh lặng của không gian thu',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'tieng_ca_dop_dong',
        label: 'Kích hoạt chi tiết lấy động tả tĩnh ("Cá đâu đớp động dưới chân bèo")',
        min: 0,
        max: 1,
        step: 1,
        default: 0,
        kind: 'toggle',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Tăng Số chữ hiệp vần "eo" lên đủ 5 vần (trong veo, tẻo teo, hơi theo, đưa vèo, chân bèo) để thấy khả năng thu nhỏ, khép kín không gian của tử vận "eo".',
        check: { param: 'so_van_eo', op: 'eq', value: 5 },
        hint: 'Kéo thanh trượt Số chữ hiệp vần "eo" lên mức 5.',
      },
      {
        id: 's2',
        instruction: 'Bật chi tiết "Cá đâu đớp động dưới chân bèo" để thấy tiếng động khẽ duy nhất lại làm sâu sắc thêm cái tĩnh vắng lặng của làng quê và cõi lòng thi nhân.',
        check: { param: 'tieng_ca_dop_dong', op: 'eq', value: 1 },
        hint: 'Đánh dấu vào ô Kích hoạt chi tiết lấy động tả tĩnh.',
      },
      {
        id: 's3',
        instruction: 'Mô tả hành trình điểm nhìn từ chiếc thuyền câu → mặt ao → bầu trời xanh ngắt → ngõ trúc quanh co → trở về dáng người tựa gối ôm cần.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số thanh tĩnh thu cảnh Bắc Bộ',
          latex: 'T_{\\text{thu}} = 0.6 \\cdot L_{\\text{tĩnh}} + 0.5 \\cdot V_{\\text{eo}} + 1.5 \\cdot D_{\\text{đớp động}}',
        },
      ],
      readouts: [
        { label: 'Độ sâu tĩnh lặng', expr: '0.6 * do_tinh_lang + 0.5 * so_van_eo + 1.5 * tieng_ca_dop_dong', unit: 'điểm', precision: 2 },
        { label: 'Mức khép kín không gian vần "eo"', expr: 'so_van_eo * 20', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'line',
        title: 'Biên độ không gian (mở rộng – thu hẹp) qua 8 câu Thu điếu',
        x_label: 'Câu thơ (1 → 8)',
        y_label: 'Độ mở không gian & độ tĩnh',
        x_min: 1,
        x_max: 8,
        samples: 32,
        series: [
          {
            name: 'Độ mở tầm nhìn không gian',
            expr: '2.2 + 5.8 * exp(-0.35 * (x - 5)^2)',
            color: '#0EA5E9',
          },
          {
            name: 'Độ tĩnh lắng tâm trạng',
            expr: '0.55 * do_tinh_lang + 0.35 * so_van_eo + 1.4 * tieng_ca_dop_dong * step(x - 7)',
            color: '#10B981',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-11-thu-dieu-1',
        question: 'Giá trị nghệ thuật nổi bật nhất của hệ thống vần "eo" (trong veo, tẻo teo, hơi theo, đưa vèo, chân bèo) trong bài Thu điếu là gì?',
        options: [
          'Gợi không gian ao thu nhỏ nhắn, khép kín, thanh vắng và phần nào phản chiếu tâm thế thu mình, uẩn khúc của nhà thơ',
          'Tạo âm hưởng hùng tráng, vang dội như nhịp hành quân ra trận',
          'Thể hiện tâm trạng vội vã, nôn nóng chờ đợi cá cắn câu',
          'Chỉ là sự gieo vần ngẫu nhiên không liên quan đến nội dung bài thơ',
        ],
        answer_index: 0,
        explanation:
          'Vần "eo" vốn là tử vận (vần khó, hẹp), nhưng Nguyễn Khuyến gieo tự nhiên như không, góp phần tạo nên không gian nhỏ xinh, khép kín đặc trưng của làng quê Bắc Bộ và tâm trạng trầm lắng, ưu thời mẫn thế.',
      },
    ],
  },

  {
    id: 'ngu-van-11-thuong-vo',
    subject: 'ngu_van',
    title: 'Thương vợ (Trần Tế Xương) — Nghệ thuật đối, thành ngữ dân gian & trào phúng – trữ tình',
    grade: 11,
    chapter: 'Thơ Nôm Đường luật — Trần Tế Xương',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'rhetoric_analyzer',
    summary:
      'Phân tích hình ảnh bà Tú tảo tần "nuôi đủ năm con với một chồng", nghệ thuật vận dụng thành ngữ sáng tạo ("lặn lội thân cò", "một duyên hai nợ", "năm nắng mười mưa") và tiếng chửi tự trào sâu cay.',
    tags: ['thương vợ', 'trần tế xương', 'bà tú', 'thành ngữ', 'trào phúng trữ tình'],
    estimated_minutes: 11,
    preset_params: [
      {
        key: 'so_thanh_ngu_van_dung',
        label: 'Số chất liệu thành ngữ – ca dao được sáng tạo',
        unit: 'cụm',
        min: 1,
        max: 5,
        step: 1,
        default: 2,
      },
      {
        key: 'muc_do_tru_tinh',
        label: 'Sắc thái yêu thương, tri ân bà Tú',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'muc_do_tu_trao',
        label: 'Sắc thái tự trào, tự trách ("Cha mẹ thói đời...")',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Tăng Số chất liệu thành ngữ – ca dao lên mức 5 (thân cò, quãng vắng, một duyên hai nợ, năm nắng mười mưa, có chồng hờ hững) để thấy chất dân gian thấm đẫm bài thơ.',
        check: { param: 'so_thanh_ngu_van_dung', op: 'eq', value: 5 },
        hint: 'Kéo thanh trượt Số chất liệu thành ngữ lên 5.',
      },
      {
        id: 's2',
        instruction: 'Nâng Sắc thái tự trào lên ≥ 8 điểm để phân tích sự giao thoa độc đáo giữa tiếng cười tự mỉa mai bản thân và lòng thương vợ chân thành của Tú Xương.',
        check: { param: 'muc_do_tu_trao', op: 'gte', value: 8 },
        hint: 'Kéo thanh trượt Sắc thái tự trào ≥ 8.',
      },
      {
        id: 's3',
        instruction: 'Phân tích nghệ thuật đảo ngữ và đếm gánh nặng trong cụm từ "Lặn lội thân cò khi quãng vắng" và "Nuôi đủ năm con với một chồng".',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số giao thoa Trữ tình – Trào phúng của Tú Xương',
          latex: 'H_{\\text{Tú}} = 0.5 \\cdot T_{\\text{trữ tình}} + 0.35 \\cdot C_{\\text{tự trào}} + 0.4 \\cdot N_{\\text{thành ngữ}}',
        },
      ],
      readouts: [
        { label: 'Sức lay động bài thơ', expr: '0.5 * muc_do_tru_tinh + 0.35 * muc_do_tu_trao + 0.4 * so_thanh_ngu_van_dung', unit: 'điểm', precision: 2 },
        { label: 'Hòa quyện Trữ tình / Tự trào', expr: '100 - abs(muc_do_tru_tinh - muc_do_tu_trao) * 8', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Phân bố thủ pháp nghệ thuật trong bài Thương vợ',
        x_label: 'Thủ pháp nghệ thuật',
        y_label: 'Cường độ biểu cảm',
        bars: [
          { label: 'Đảo ngữ & Từ láy', expr: '0.8 * muc_do_tru_tinh + 1.2', color: '#A855F7' },
          { label: 'Thành ngữ sáng tạo', expr: '1.8 * so_thanh_ngu_van_dung', color: '#10B981' },
          { label: 'Nghệ thuật đối thực – luận', expr: '0.6 * muc_do_tru_tinh + 0.4 * so_thanh_ngu_van_dung', color: '#0EA5E9' },
          { label: 'Tiếng chửi tự trào', expr: 'muc_do_tu_trao', color: '#F59E0B' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-11-thuong-vo-1',
        question: 'Trong câu "Nuôi đủ năm con với một chồng", cách sắp xếp số đếm "năm con với một chồng" mang hàm ý nghệ thuật gì đặc sắc?',
        options: [
          'Khẳng định vai trò trụ cột kinh tế ngang nhau giữa vợ và chồng',
          'Nhấn mạnh gia đình Tú Xương đông con nên cuộc sống sung túc',
          'Chỉ ghi chép thuần túy số nhân khẩu trong gia đình để tả thực',
          'Đặt người chồng ngang hàng với đàn con nhỏ cần vợ nuôi dưỡng, vừa tôn vinh sức gánh vác của bà Tú vừa tự trào sâu sắc sự vô tích sự của ông chồng',
        ],
        answer_index: 3,
        explanation:
          'Tú Xương khéo léo tách "năm con" với "một chồng" như một gánh nặng đặc biệt đặt lên vai bà Tú, bộc lộ lòng biết ơn thấm thía và nhân cách trung thực, dám tự nhìn nhận khuyết điểm bản thân.',
      },
    ],
  },

  {
    id: 'ngu-van-11-van-te-can-giuoc',
    subject: 'ngu_van',
    title: 'Văn tế nghĩa sĩ Cần Giuộc (Nguyễn Đình Chiểu) — Kết cấu văn tế & tượng đài nông dân nghĩa sĩ',
    grade: 11,
    chapter: 'Văn học trung đại cuối thế kỉ XIX',
    difficulty: 'nang_cao',
    engine_type: 'lit_mindmap_studio',
    scene: 'essay_blueprint',
    summary:
      'Giải mã 4 phần kết cấu kinh điển của thể văn tế (Lung khởi – Thích thực – Ai vãn – Kết), hình tượng lần đầu xuất hiện của người nông dân nghĩa sĩ áo vải và tiếng khóc bi tráng giữa buổi đầu chống Pháp.',
    tags: ['văn tế nghĩa sĩ cần giuộc', 'nguyễn đình chiểu', 'thể văn tế', 'bi tráng', 'nông dân nghĩa sĩ'],
    estimated_minutes: 14,
    preset_params: [
      {
        key: 'phan_van_te',
        label: 'Phần kết cấu bài văn tế',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Lung khởi (Khái quát bối cảnh & ý nghĩa cái chết)' },
          { value: 2, label: '2. Thích thực (Nguồn gốc nông dân & trận tập kích đồn)' },
          { value: 3, label: '3. Ai vãn (Tiếng khóc đau thương của đồng bào, quê hương)' },
          { value: 4, label: '4. Kết (Ca ngợi linh hồn bất tử & lời mời hương khói)' },
        ],
      },
      {
        key: 'chat_bi_thuong',
        label: 'Mức độ bi thương – xót xa ("Ôi thôi thôi!")',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
      {
        key: 'chat_hao_hung',
        label: 'Mức độ hào hùng – bi tráng ("Sống đánh giặc, thác cũng đánh giặc")',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Phần 2 (Thích thực) để đối chiếu hình ảnh "cui cút làm ăn" ban đầu với khí thế "đạp rào lướt tới", "hỏa mai đánh bằng rơm con cúi" lúc ra trận.',
        check: { param: 'phan_van_te', op: 'eq', value: 2 },
        hint: 'Chọn mục "2. Thích thực" ở menu kết cấu bài văn tế.',
      },
      {
        id: 's2',
        instruction: 'Nâng Mức độ hào hùng – bi tráng lên ≥ 9 điểm để thấy tiếng khóc trong tác phẩm không bi lụy mà nâng đỡ tinh thần bất khuất.',
        check: { param: 'chat_hao_hung', op: 'gte', value: 9 },
        hint: 'Kéo thanh trượt Mức độ hào hùng ≥ 9.',
      },
      {
        id: 's3',
        instruction: 'So sánh vẻ đẹp tượng đài người nông dân nghĩa sĩ của Nguyễn Đình Chiểu với mẫu hình anh hùng phong kiến quý tộc trước đó.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số âm hưởng bi tráng (Bi mà không lụy)',
          latex: 'B_{\\text{tráng}} = 0.4 \\cdot B_{\\text{bi}} + 0.6 \\cdot H_{\\text{hùng}}',
        },
      ],
      readouts: [
        { label: 'Cường độ bi tráng', expr: '0.4 * chat_bi_thuong + 0.6 * chat_hao_hung', unit: 'điểm', precision: 2 },
        { label: 'Tỉ trọng khí phách anh hùng', expr: 'chat_hao_hung / (chat_bi_thuong + chat_hao_hung) * 100', unit: '%', precision: 1 },
      ],
      chart: {
        kind: 'bar',
        title: 'Sức nặng cảm xúc 4 phần kết cấu Văn tế nghĩa sĩ Cần Giuộc',
        x_label: 'Phần kết cấu',
        y_label: 'Cường độ biểu cảm',
        bars: [
          { label: 'Lung khởi', expr: '0.5 * chat_bi_thuong + 0.5 * chat_hao_hung', color: '#6366F1' },
          { label: 'Thích thực', expr: '0.95 * chat_hao_hung + 0.15 * chat_bi_thuong', color: '#E11D48' },
          { label: 'Ai vãn', expr: '0.95 * chat_bi_thuong + 0.2 * chat_hao_hung', color: '#A855F7' },
          { label: 'Kết', expr: '0.4 * chat_bi_thuong + 0.7 * chat_hao_hung', color: '#10B981' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-11-van-te-can-giuoc-1',
        question: 'Đóng góp mang tính bước ngoặt của Văn tế nghĩa sĩ Cần Giuộc đối với tiến trình văn học Việt Nam là gì?',
        options: [
          'Lần đầu tiên dùng thể thơ thất ngôn bát cú để viết về nông thôn Nam Bộ',
          'Lần đầu tiên xây dựng thành công bức tượng đài nghệ thuật bi tráng về người nông dân nghĩa sĩ yêu nước ở vị trí nhân vật trung tâm',
          'Lần đầu tiên phản ánh cuộc sống nơi triều đình phong kiến nhà Nguyễn',
          'Lần đầu tiên loại bỏ hoàn toàn từ ngữ địa phương Nam Bộ khỏi văn chương bác học',
        ],
        answer_index: 1,
        explanation:
          'Trước Nguyễn Đình Chiểu, nhân vật anh hùng chủ yếu là vua chúa, danh tướng. Văn tế nghĩa sĩ Cần Giuộc lần đầu tiên tạc nên tượng đài bất tử về người nông dân áo vải tự nguyện cầm tầm vông đánh giặc cứu nước.',
      },
    ],
  },

  {
    id: 'ngu-van-10-chinh-phu-ngam',
    subject: 'ngu_van',
    title: 'Chinh phụ ngâm (Tình cảnh lẻ loi của người chinh phụ) — Song thất lục bát & nỗi cô đơn',
    grade: 10,
    chapter: 'Ngâm khúc trung đại — Đặng Trần Côn & Đoàn Thị Điểm',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'poem_rhythm',
    summary:
      'Phân tích âm điệu trầm bổng thiết tha của thể song thất lục bát, nghệ thuật ngoại cảnh hóa nội tâm (ngọn đèn, tiếng gà, bóng hoa) và tiếng nói nhân đạo đòi quyền sống hạnh phúc lứa đôi.',
    tags: ['chinh phụ ngâm', 'song thất lục bát', 'đặng trần côn', 'đoàn thị điểm', 'tình cảnh lẻ loi'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'do_dai_thoi_gian_tam_ly',
        label: 'Độ dằng dặc của thời gian tâm lí ("Khắc giờ đằng đẵng như niên")',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
      {
        key: 'nhip_song_that',
        label: 'Kiểu ngắt nhịp hai câu bảy chữ',
        min: 1,
        max: 2,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Nhịp 3/4 chuẩn mực ai oán' },
          { value: 2, label: '2. Nhịp 3/2/2 khắc khoải ngắt quãng' },
        ],
      },
      {
        key: 'cuong_do_ngon_den',
        label: 'Sức gợi hình ảnh đối diện ngọn đèn – bóng mình',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Tăng Độ dằng dặc của thời gian tâm lí lên ≥ 8.5 điểm để mô phỏng cảm giác "Mối sầu dằng dặc tựa miền biển xa" của người chinh phụ.',
        check: { param: 'do_dai_thoi_gian_tam_ly', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Thời gian tâm lí ≥ 8.5.',
      },
      {
        id: 's2',
        instruction: 'Chuyển Kiểu ngắt nhịp sang 3/2/2 để cảm nhận độ day dứt, đứt quãng trong điệu ngâm song thất lục bát.',
        check: { param: 'nhip_song_that', op: 'eq', value: 2 },
        hint: 'Chọn "2. Nhịp 3/2/2 khắc khoải ngắt quãng".',
      },
      {
        id: 's3',
        instruction: 'Phân tích nghệ thuật điệp từ liên hoàn ("Đèn có biết dường bằng chẳng biết / Lòng thiếp riêng bi thiết mà thôi") trong việc khắc họa nỗi cô đơn tuyệt đối.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Sóng âm điệu khổ song thất lục bát (7–7–6–8)',
          latex: 'W(x) = 0.5 \\cdot T + 0.5 \\cdot D + 1.4 \\cdot \\sin\\!\\left(\\frac{\\pi x}{2}\\right) \\cdot (0.6 + 0.3 N)',
        },
      ],
      readouts: [
        { label: 'Cường độ nỗi cô đơn', expr: '0.55 * do_dai_thoi_gian_tam_ly + 0.45 * cuong_do_ngon_den', unit: 'điểm', precision: 2 },
        { label: 'Biên độ dao động nhịp ngâm', expr: '1.4 * (0.6 + 0.3 * nhip_song_that)', unit: 'đv', precision: 2 },
      ],
      chart: {
        kind: 'line',
        title: 'Sóng cảm xúc qua khổ thơ 4 câu Song thất lục bát (7–7–6–8)',
        x_label: 'Vị trí dòng thơ trong khổ (1–4)',
        y_label: 'Âm hưởng trầm bổng & khắc khoải',
        x_min: 1,
        x_max: 4,
        samples: 28,
        series: [
          {
            name: 'Âm hưởng điệu ngâm',
            expr: '0.45 * do_dai_thoi_gian_tam_ly + 0.35 * cuong_do_ngon_den + 1.4 * sin(pi * x / 2) * (0.6 + 0.3 * nhip_song_that)',
            color: '#8B5CF6',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-10-chinh-phu-ngam-1',
        question: 'Hành động lặp đi lặp lại của người chinh phụ: "Dạo hiên vắng thầm gieo từng bước", "gượng đốt hương", "gượng soi gương", "gượng gảy đàn" biểu lộ tâm trạng gì?',
        options: [
          'Niềm vui thư thái khi tận hưởng cuộc sống nhàn nhã trong khuê phòng',
          'Thái độ giận dỗi, trách móc người chồng đi chinh chiến',
          'Nỗi cô đơn bế tắc cùng cực khiến mọi nỗ lực tự khuây khỏa đều trở nên gượng gạo, vô vọng',
          'Sự chuẩn bị trang trọng để đón tin thắng trận từ biên ải',
        ],
        answer_index: 2,
        explanation:
          'Từ "gượng" cùng chuỗi hành động quẩn quanh (đốt hương → hồn mê, soi gương → lệ chứa chan, gảy đàn → sợ dây đứt) khắc họa trạng thái cô đơn dày vò, từ đó gián tiếp tố cáo chiến tranh phi nghĩa.',
      },
    ],
  },

  // =========================================================================
  // NHÓM 2: THƠ MỚI & THƠ HIỆN ĐẠI VIỆT NAM (16 mô phỏng)
  // =========================================================================
  {
    id: 'ngu-van-11-voi-vang',
    subject: 'ngu_van',
    title: 'Vội vàng (Xuân Diệu) — Nhịp thơ dồn dập, phép tăng tiến & thời gian tuyến tính',
    grade: 11,
    chapter: 'Thơ mới 1932–1945 — Xuân Diệu',
    difficulty: 'nang_cao',
    engine_type: 'lit_mindmap_studio',
    scene: 'poem_rhythm',
    summary:
      'Phân tích quan niệm thời gian một đi không trở lại của "ông hoàng thơ tình", nhịp thơ tăng tốc liên hoàn từ ngũ ngôn hàm súc đến tự do cuồng nhiệt và nghệ thuật động từ tăng tiến ("ôm, riết, say, thâu, cắn").',
    tags: ['vội vàng', 'xuân diệu', 'thơ mới', 'thời gian tuyến tính', 'tăng tiến'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'toc_do_nhip_tho',
        label: 'Tốc độ nhịp điệu & phép điệp ("Của ong bướm...", "Ta muốn...")',
        unit: 'nhịp/phút',
        min: 60,
        max: 160,
        step: 5,
        default: 95,
      },
      {
        key: 'cuong_do_khat_song',
        label: 'Cường độ khát vọng giao cảm cuộc đời',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6.5,
      },
      {
        key: 'muc_tang_tien_dong_tu',
        label: 'Nấc thang động từ (1: Ôm → 5: Cắn vào xuân hồng)',
        min: 1,
        max: 5,
        step: 1,
        default: 2,
        kind: 'select',
        options: [
          { value: 1, label: '1. Ôm (cả sự sống mới bắt đầu mơn mởn)' },
          { value: 2, label: '2. Riết (mây đưa và gió lượn)' },
          { value: 3, label: '3. Say (cánh bướm với tình yêu)' },
          { value: 4, label: '4. Thâu (trong một cái hôn nhiều)' },
          { value: 5, label: '5. Cắn (vào ngươi hỡi xuân hồng!)' },
        ],
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Tăng Tốc độ nhịp điệu lên ≥ 135 nhịp/phút để cảm nhận giọng thơ hối hả, chạy đua với bước đi phũ phàng của thời gian.',
        check: { param: 'toc_do_nhip_tho', op: 'gte', value: 135 },
        hint: 'Kéo thanh trượt Tốc độ nhịp điệu ≥ 135.',
      },
      {
        id: 's2',
        instruction: 'Chuyển Nấc thang động từ lên mức 5 ("Cắn vào xuân hồng") để quan sát cao trào sống vội vàng, tận hiến và tận hưởng.',
        check: { param: 'muc_tang_tien_dong_tu', op: 'eq', value: 5 },
        hint: 'Chọn "5. Cắn (vào ngươi hỡi xuân hồng!)".',
      },
      {
        id: 's3',
        instruction: 'So sánh quan niệm thời gian tuần hoàn trong thơ trung đại với quan niệm thời gian tuyến tính "Xuân đang tới, nghĩa là xuân đang qua" của Xuân Diệu.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Cường độ bùng nổ nhịp điệu – cảm xúc Vội vàng',
          latex: 'V(x) = \\left(0.03 \\cdot f_{\\text{nhịp}} + 0.55 \\cdot K\\right) \\cdot (0.5 + 0.14 x) + 0.4 \\cdot D_{\\text{động từ}}',
        },
      ],
      readouts: [
        { label: 'Cường độ khát sống hiện tại', expr: '(0.03 * toc_do_nhip_tho + 0.55 * cuong_do_khat_song) + 0.5 * muc_tang_tien_dong_tu', unit: 'điểm', precision: 2 },
        { label: 'Mức tăng tốc đoạn kết', expr: 'clamp((toc_do_nhip_tho - 60) * 0.7 + muc_tang_tien_dong_tu * 6, 10, 100)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'area',
        title: 'Đường cong nhịp điệu qua 3 phần bài thơ Vội vàng',
        x_label: 'Tiến trình bài thơ (1: Tắt nắng → 5: Cắn xuân hồng)',
        y_label: 'Cường độ nhịp cảm xúc',
        x_min: 1,
        x_max: 5,
        samples: 28,
        series: [
          {
            name: 'Sóng cảm xúc Vội vàng',
            expr: '(0.03 * toc_do_nhip_tho + 0.55 * cuong_do_khat_song) * (0.5 + 0.14 * x) + 0.4 * muc_tang_tien_dong_tu',
            color: '#F43F5E',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-11-voi-vang-1',
        question: 'Lí do sâu xa nhất thôi thúc Xuân Diệu giục giã "Mau đi thôi! Mùa chưa ngả chiều hôm" là gì?',
        options: [
          'Nhận thức thấm thía về quy luật thời gian tuyến tính chảy trôi một đi không trở lại, trong khi tuổi trẻ và mùa xuân hữu hạn',
          'Nỗi chán ghét cuộc sống trần thế và mong muốn thoát li lên chốn tiên cảnh',
          'Tâm lí hưởng lạc ích kỉ, coi nhẹ giá trị của thiên nhiên và tình yêu',
          'Sự lo sợ thời tiết mùa xuân chuyển sang bão tố bất ngờ',
        ],
        answer_index: 0,
        explanation:
          'Quan niệm thời gian hiện đại (tuyến tính, hữu hạn) khiến Xuân Diệu cảm nhận sự tàn phai ngay giữa độ viên mãn; do đó sống "vội vàng" là thái độ sống tích cực, trân quý từng phút giây thanh xuân.',
      },
    ],
  },

  {
    id: 'ngu-van-11-trang-giang',
    subject: 'ngu_van',
    title: 'Tràng giang (Huy Cận) — Không gian vũ trụ ba chiều, từ láy cổ điển & nỗi sầu nhân thế',
    grade: 11,
    chapter: 'Thơ mới 1932–1945 — Huy Cận',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'rhetoric_analyzer',
    summary:
      'Phân tích vẻ đẹp "cổ điển mà hiện đại" của Tràng giang: không gian ba chiều rợn ngợp (dài – rộng – cao sâu), hệ thống từ láy giàu nhạc tính và nỗi nhớ nhà thấm đẫm lòng yêu nước thầm kín.',
    tags: ['tràng giang', 'huy cận', 'thơ mới', 'từ láy', 'cổ điển hiện đại'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'kho_tho_khao_sat',
        label: 'Khổ thơ khảo sát',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: 'Khổ 1: Sóng gợn tràng giang — củi một cành khô' },
          { value: 2, label: 'Khổ 2: Cồn nhỏ gió đìu hiu — nắng xuống trời lên sâu chót vót' },
          { value: 3, label: 'Khổ 3: Bèo dạt về đâu — không cầu, không đò' },
          { value: 4, label: 'Khổ 4: Mây cao đùn núi bạc — không khói hoàng hôn cũng nhớ nhà' },
        ],
      },
      {
        key: 'do_rong_khong_gian',
        label: 'Độ rợn ngợp không gian ba chiều (dài – rộng – sâu chót vót)',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'mat_do_tu_lay_buon',
        label: 'Mật độ từ láy tượng hình – thanh (điệp điệp, song song, lơ thơ, đìu hiu)',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Khổ thơ khảo sát sang Khổ 2 để phân tích cụm từ sáng tạo "sâu chót vót" mở rộng đồng thời chiều cao và chiều sâu vũ trụ.',
        check: { param: 'kho_tho_khao_sat', op: 'eq', value: 2 },
        hint: 'Chọn Khổ 2 ở danh sách khổ thơ.',
      },
      {
        id: 's2',
        instruction: 'Tăng Mật độ từ láy lên ≥ 8.5 điểm để thấy hệ thống từ láy vừa tạo độ ngân vang vừa tô đậm nỗi cô đơn nhỏ bé của kiếp người.',
        check: { param: 'mat_do_tu_lay_buon', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Mật độ từ láy ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'So sánh câu kết "Không khói hoàng hôn cũng nhớ nhà" của Huy Cận với câu thơ Thôi Hiệu trong Hoàng Hạc lâu để chỉ ra điểm gặp gỡ và điểm sáng tạo mới.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số đối lập Vũ trụ vô biên – Kiếp người nhỏ bé',
          latex: 'C_{\\text{sầu}} = 0.55 \\cdot K_{\\text{không gian}} + 0.45 \\cdot L_{\\text{từ láy}}',
        },
      ],
      readouts: [
        { label: 'Cường độ sầu vũ trụ', expr: '0.55 * do_rong_khong_gian + 0.45 * mat_do_tu_lay_buon', unit: 'điểm', precision: 2 },
        { label: 'Sắc thái cổ điển – hiện đại', expr: 'clamp(5 + 0.35 * do_rong_khong_gian + 0.5 * kho_tho_khao_sat, 1, 10)', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'bar',
        title: 'Phân bố phương tiện tạo hình trong Tràng giang',
        x_label: 'Yếu tố thi pháp',
        y_label: 'Cường độ biểu đạt',
        bars: [
          { label: 'Từ láy gợi sầu', expr: 'mat_do_tu_lay_buon', color: '#6366F1' },
          { label: 'Không gian 3 chiều', expr: 'do_rong_khong_gian', color: '#0EA5E9' },
          { label: 'Đối lập nhỏ – lớn', expr: '0.6 * do_rong_khong_gian + 0.3 * mat_do_tu_lay_buon', color: '#A855F7' },
          { label: 'Chất Đường thi hóa giải', expr: '4 + 1.4 * kho_tho_khao_sat', color: '#10B981' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-11-trang-giang-1',
        question: 'Hình ảnh "Củi một cành khô lạc mấy dòng" ở cuối khổ 1 Tràng giang thể hiện nét mới mẻ nào của Thơ mới so với thơ cổ điển?',
        options: [
          'Dùng hình ảnh ước lệ cao sang như tùng, cúc, trúc, mai để ca ngợi chí khí quân tử',
          'Ca ngợi vẻ đẹp trù phú của nghề khai thác gỗ dọc sông Hồng',
          'Tạo âm điệu vui tươi nhờ biện pháp đảo ngữ nhẹ nhàng',
          'Đưa hình ảnh đời thường nhỏ bé, khô héo vào thơ kết hợp đảo ngữ "Củi một cành khô" để tô đậm thân phận trôi nổi, lạc loài giữa dòng đời',
        ],
        answer_index: 3,
        explanation:
          'Bên cạnh chất cổ điển Đường thi, hình ảnh "củi một cành khô" mang đậm nét hiện thực đời thường của Thơ mới, tượng trưng cho kiếp người nhỏ bé, bơ vơ trước dòng đời rộng lớn vô định.',
      },
    ],
  },

  {
    id: 'ngu-van-11-day-thon-vi-da',
    subject: 'ngu_van',
    title: 'Đây thôn Vĩ Dạ (Hàn Mặc Tử) — Bút pháp siêu thực – tượng trưng & câu hỏi tu từ',
    grade: 11,
    chapter: 'Thơ mới 1932–1945 — Hàn Mặc Tử',
    difficulty: 'nang_cao',
    engine_type: 'lit_mindmap_studio',
    scene: 'rhetoric_analyzer',
    summary:
      'Khám phá sự chuyển dịch không gian – ánh sáng từ vườn Vĩ Dạ mướt xanh nắng mới, dòng sông trăng huyền ảo đến cõi sương khói hư thực và 3 câu hỏi tu từ khắc khoải niềm yêu đời của Hàn Mặc Tử.',
    tags: ['đây thôn vĩ dạ', 'hàn mặc tử', 'siêu thực', 'câu hỏi tu từ', 'thơ mới'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'kho_anh_sang',
        label: 'Chuyển dịch cảnh – tâm trạng theo khổ thơ',
        min: 1,
        max: 3,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: 'Khổ 1: Bình minh vườn Vĩ — nắng hàng cau, lá trúc che ngang' },
          { value: 2, label: 'Khổ 2: Đêm trăng sông Hương — gió theo lối gió, thuyền chở trăng' },
          { value: 3, label: 'Khổ 3: Cõi mộng sương khói — "Ai biết tình ai có đậm đà?"' },
        ],
      },
      {
        key: 'ty_le_ao_thuc',
        label: 'Tỉ lệ yếu tố ảo mộng – siêu thực',
        unit: '%',
        min: 10,
        max: 95,
        step: 5,
        default: 35,
      },
      {
        key: 'cuong_do_khac_khoai',
        label: 'Độ khắc khoải của 3 câu hỏi tu từ',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Khổ thơ sang Khổ 2 (Đêm trăng sông Hương) để phân tích nghịch lí "Gió theo lối gió, mây đường mây" gợi mặc cảm chia lìa.',
        check: { param: 'kho_anh_sang', op: 'eq', value: 2 },
        hint: 'Chọn Khổ 2 ở danh sách khổ thơ.',
      },
      {
        id: 's2',
        instruction: 'Tăng Tỉ lệ yếu tố ảo mộng – siêu thực lên ≥ 80% để mô phỏng cảnh sắc nhòa tan vào sương khói ở khổ 3 ("Áo em trắng quá nhìn không ra").',
        check: { param: 'ty_le_ao_thuc', op: 'gte', value: 80 },
        hint: 'Kéo thanh trượt Tỉ lệ ảo mộng ≥ 80%.',
      },
      {
        id: 's3',
        instruction: 'Phân tích hai lớp nghĩa đa thanh của đại từ phiếm chỉ "ai" trong câu kết "Ai biết tình ai có đậm đà?".',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số chuyển dịch Thực → Ảo qua 3 khổ thơ',
          latex: 'M(x) = 15 + 0.85 \\cdot A_{\\text{ảo}} \\cdot \\left(\\frac{x}{3}\\right)',
        },
      ],
      readouts: [
        { label: 'Độ mờ ảo tại khổ chọn', expr: '15 + 0.85 * ty_le_ao_thuc * (kho_anh_sang / 3)', unit: '%', precision: 1 },
        { label: 'Cường độ khát khao giao cảm', expr: '0.65 * cuong_do_khac_khoai + 0.03 * ty_le_ao_thuc', unit: 'điểm', precision: 2 },
      ],
      chart: {
        kind: 'line',
        title: 'Biến thiên Thực – Ảo và độ khắc khoải qua 3 khổ Đây thôn Vĩ Dạ',
        x_label: 'Khổ thơ (1 → 3)',
        y_label: 'Chỉ số sắc thái (%)',
        x_min: 1,
        x_max: 3,
        samples: 24,
        series: [
          {
            name: 'Độ rõ nét hiện thực',
            expr: 'max(10, 95 - 26 * (x - 1) - 0.25 * ty_le_ao_thuc)',
            color: '#10B981',
          },
          {
            name: 'Độ huyền ảo & khắc khoải',
            expr: 'min(100, 18 + 22 * (x - 1) + 0.35 * ty_le_ao_thuc + 1.5 * cuong_do_khac_khoai)',
            color: '#A855F7',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-11-day-thon-vi-da-1',
        question: 'Câu hỏi "Sao anh không về chơi thôn Vĩ?" mở đầu bài thơ có sắc thái biểu cảm đa nghĩa nào?',
        options: [
          'Chỉ là lời trách giận gay gắt vì khách đã thất hứa',
          'Vừa như lời mời gọi dịu dàng, trách nhẹ của người thôn Vĩ vừa là tiếng tự vấn đầy khao khát và tiếc nuối của chính thi sĩ',
          'Là câu hỏi thông thường để xác nhận địa điểm du lịch ở Huế',
          'Thể hiện tâm trạng thờ ơ, không muốn quay trở lại cố hương',
        ],
        answer_index: 1,
        explanation:
          'Câu hỏi tu từ mở đầu vang lên với thanh điệu nhẹ nhàng, vừa gợi lời mời – trách dịu dàng của người xưa, vừa là lời tự hỏi đau đáu của Hàn Mặc Tử trong khát khao trở về với cuộc đời tươi đẹp.',
      },
    ],
  },

  {
    id: 'ngu-van-11-chieu-toi',
    subject: 'ngu_van',
    title: 'Chiều tối — Mộ (Hồ Chí Minh) — Vận động từ bóng tối đến ánh sáng & phong thái ung dung',
    grade: 11,
    chapter: 'Thơ Hồ Chí Minh — Nhật kí trong tù',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'poem_rhythm',
    summary:
      'Phân tích cấu tứ thất ngôn tứ tuyệt "từ tối đến sáng, từ lạnh lẽo đến ấm áp", nghệ thuật điệp vòng "ma bao túc – bao túc ma hoàn" và nhãn tự "hồng" tỏa sáng toàn bài thơ.',
    tags: ['chiều tối', 'mộ', 'hồ chí minh', 'nhật kí trong tù', 'nhãn tự hồng'],
    estimated_minutes: 11,
    preset_params: [
      {
        key: 'cau_tho_hien_tai',
        label: 'Dòng thơ khảo sát (Khai – Thừa – Chuyển – Hợp)',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Quyện điểu quy lâm tầm túc thụ (Chim mỏi về rừng)' },
          { value: 2, label: '2. Cô vân mạn mạn độ thiên không (Chòm mây cô đơn)' },
          { value: 3, label: '3. Sơn thôn thiếu nữ ma bao túc (Cô gái xóm núi xay ngô)' },
          { value: 4, label: '4. Bao túc ma hoàn lô dĩ hồng (Xay hết lò than đã rực hồng)' },
        ],
      },
      {
        key: 'do_sang_nhan_tu_hong',
        label: 'Độ lan tỏa ánh sáng & hơi ấm nhãn tự "hồng"',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'chat_thep_ung_dung',
        label: 'Bản lĩnh thép & phong thái ung dung của người tù cách mạng',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6.5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Dòng thơ khảo sát sang câu 4 ("lô dĩ hồng") để quan sát bước chuyển ngoạn mục từ chiều muộn hoang vắng sang hơi ấm ánh lửa đời sống.',
        check: { param: 'cau_tho_hien_tai', op: 'eq', value: 4 },
        hint: 'Chọn câu 4 ở menu dòng thơ khảo sát.',
      },
      {
        id: 's2',
        instruction: 'Tăng Độ lan tỏa nhãn tự "hồng" lên ≥ 9 điểm để cảm nhận "một chữ làm sáng rực cả bài thơ" (nhãn tự).',
        check: { param: 'do_sang_nhan_tu_hong', op: 'gte', value: 9 },
        hint: 'Kéo thanh trượt Độ lan tỏa nhãn tự "hồng" ≥ 9.',
      },
      {
        id: 's3',
        instruction: 'Phân tích tác dụng tạo hình vòng quay cối xay ngô và dòng chảy thời gian của điệp liên hoàn "ma bao túc / bao túc ma hoàn".',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Quỹ đạo ánh sáng và hơi ấm sự sống qua 4 câu thơ',
          latex: 'L(x) = 2.0 + 0.35 \\cdot U + 0.7 \\cdot H_{\\text{hồng}} \\cdot \\left(\\frac{x - 1}{3}\\right)^{1.8}',
        },
      ],
      readouts: [
        { label: 'Độ sáng ấm tại câu chọn', expr: '2.0 + 0.35 * chat_thep_ung_dung + 0.7 * do_sang_nhan_tu_hong * ((cau_tho_hien_tai - 1) / 3)^1.8', unit: 'điểm', precision: 2 },
        { label: 'Hài hòa Cổ điển – Hiện đại', expr: '0.5 * do_sang_nhan_tu_hong + 0.5 * chat_thep_ung_dung', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'area',
        title: 'Sự vận động từ bóng tối (câu 1) đến ánh sáng lò than rực hồng (câu 4)',
        x_label: 'Câu thơ (1 → 4)',
        y_label: 'Cường độ ánh sáng & sự sống',
        x_min: 1,
        x_max: 4,
        samples: 24,
        series: [
          {
            name: 'Ánh sáng & hơi ấm sự sống',
            expr: '2.0 + 0.35 * chat_thep_ung_dung + 0.7 * do_sang_nhan_tu_hong * ((x - 1) / 3)^1.8',
            color: '#F59E0B',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-11-chieu-toi-1',
        question: 'Chữ "hồng" ở vị trí cuối cùng bài thơ Chiều tối (Mộ) được coi là "nhãn tự" (con mắt của bài thơ) vì lí do nào?',
        options: [
          'Vì chữ "hồng" là từ thuần Việt duy nhất xuất hiện trong nguyên tác chữ Hán',
          'Vì chữ "hồng" miêu tả màu hoa rừng nở rộ vào buổi chiều muộn',
          'Vì chỉ một chữ "hồng" đã xua tan bóng tối, cái lạnh và nỗi mệt mỏi, làm bừng sáng hơi ấm lao động và tinh thần lạc quan cách mạng',
          'Vì chữ "hồng" gợi lên nỗi buồn chia li đặc trưng của thơ Đường cổ điển',
        ],
        answer_index: 2,
        explanation:
          'Từ "hồng" kết thúc bài thơ đột ngột thắp sáng không gian đêm tối, sưởi ấm khung cảnh núi rừng lạnh lẽo và tỏa rạng niềm vui hướng về sự sống, con người của Hồ Chí Minh dù đang chịu cảnh giải lao.',
      },
    ],
  },

  {
    id: 'ngu-van-11-tu-ay',
    subject: 'ngu_van',
    title: 'Từ ấy (Tố Hữu) — Ba khổ thơ: Giác ngộ lí tưởng, nhận thức mới & chuyển biến tình cảm',
    grade: 11,
    chapter: 'Thơ cách mạng — Tố Hữu',
    difficulty: 'co_ban',
    engine_type: 'lit_mindmap_studio',
    scene: 'poem_rhythm',
    summary:
      'Phân tích bước ngoặt cuộc đời người thanh niên cộng sản 18 tuổi qua 3 khổ thất ngôn giàu hình ảnh ẩn dụ rực rỡ ("nắng hạ", "mặt trời chân lí", "vườn hoa lá") và lối định nghĩa cái tôi hòa nhập vào quần chúng.',
    tags: ['từ ấy', 'tố hữu', 'lí tưởng cách mạng', 'ẩn dụ', 'lớp 11'],
    estimated_minutes: 10,
    preset_params: [
      {
        key: 'kho_chuyen_bien',
        label: 'Chặng chuyển biến tâm hồn (3 khổ)',
        min: 1,
        max: 3,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: 'Khổ 1: Niềm vui sướng say mê khi gặp lí tưởng' },
          { value: 2, label: 'Khổ 2: Nhận thức mới — buộc lòng tôi với mọi người' },
          { value: 3, label: 'Khổ 3: Chuyển biến sâu sắc — con của vạn nhà, em của vạn kiếp' },
        ],
      },
      {
        key: 'cuong_do_anh_sang',
        label: 'Độ chói lòa hình ảnh ẩn dụ ánh sáng ("mặt trời chân lí")',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'muc_gan_bo_quan_chung',
        label: 'Mức độ hòa nhập cái "Tôi" vào cái "Ta" quần chúng',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Chặng chuyển biến sang Khổ 3 để phân tích các danh từ chỉ quan hệ ruột thịt ("con", "em", "anh") cùng số từ ước lệ "vạn".',
        check: { param: 'kho_chuyen_bien', op: 'eq', value: 3 },
        hint: 'Chọn Khổ 3 ở danh sách chặng chuyển biến.',
      },
      {
        id: 's2',
        instruction: 'Tăng Mức độ hòa nhập cái "Tôi" vào quần chúng lên ≥ 8.5 điểm để đối chiếu với cái "Tôi" cô đơn trong Thơ mới cùng thời.',
        check: { param: 'muc_gan_bo_quan_chung', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Mức độ hòa nhập ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Phân tích giá trị tạo hình và biểu cảm của hai động từ mạnh "bừng" và "chói" trong hai câu đầu khổ 1.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Tiến trình phát triển nhận thức – tình cảm cách mạng',
          latex: 'R(x) = 0.45 \\cdot A_{\\text{ánh sáng}} + 0.55 \\cdot Q_{\\text{quần chúng}} \\cdot \\left(\\frac{x}{3}\\right)',
        },
      ],
      readouts: [
        { label: 'Độ chín muồi tư tưởng tại khổ chọn', expr: '0.45 * cuong_do_anh_sang + 0.55 * muc_gan_bo_quan_chung * (kho_chuyen_bien / 3)', unit: 'điểm', precision: 2 },
        { label: 'Sức lan tỏa trữ tình chính trị', expr: '0.5 * cuong_do_anh_sang + 0.5 * muc_gan_bo_quan_chung', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'line',
        title: 'Ba chặng nâng cao từ Niềm vui → Nhận thức → Tình cảm ruột thịt',
        x_label: 'Khổ thơ (1 → 3)',
        y_label: 'Cường độ tư tưởng – cảm xúc',
        x_min: 1,
        x_max: 3,
        samples: 24,
        series: [
          {
            name: 'Cường độ hòa nhập quần chúng',
            expr: '0.3 * cuong_do_anh_sang + 0.7 * muc_gan_bo_quan_chung * (x / 3)',
            color: '#E11D48',
          },
          {
            name: 'Sức sáng cảm hứng lãng mạn',
            expr: '0.85 * cuong_do_anh_sang - 0.5 * (x - 1)',
            color: '#F59E0B',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-11-tu-ay-1',
        question: 'Hình ảnh "Mặt trời chân lí chói qua tim" trong khổ 1 bài thơ Từ ấy mang ý nghĩa ẩn dụ sâu sắc nào?',
        options: [
          'Khẳng định lí tưởng cộng sản là nguồn sáng rực rỡ soi đường cho cả lí trí lẫn trái tim nhiệt huyết của người thanh niên cách mạng',
          'Miêu tả hiện tượng mặt trời mọc vào một buổi trưa mùa hè oi ả ở Huế',
          'Thể hiện tâm trạng choáng ngợp, hoang mang trước ánh sáng của tự nhiên',
          'Gợi nhắc kỉ niệm tuổi thơ sống dưới mái trường trung học',
        ],
        answer_index: 0,
        explanation:
          '"Mặt trời chân lí" là ẩn dụ sáng tạo của Tố Hữu cho lí tưởng Đảng; động từ "chói" đi cùng "tim" cho thấy lí tưởng không chỉ soi sáng nhận thức mà còn thắp lửa tình cảm mãnh liệt.',
      },
    ],
  },

  {
    id: 'ngu-van-09-dong-chi',
    subject: 'ngu_van',
    title: 'Đồng chí (Chính Hữu) — Cấu trúc song hành và hình ảnh "Đầu súng trăng treo"',
    grade: 9,
    chapter: 'Thơ kháng chiến chống Pháp — Chính Hữu',
    difficulty: 'co_ban',
    engine_type: 'lit_mindmap_studio',
    scene: 'rhetoric_analyzer',
    summary:
      'Phân tích cơ sở hình thành tình đồng chí qua cấu trúc đối ứng sóng đôi, những chi tiết hiện thực giản dị ("áo anh rách vai", "chân không giày") và biểu tượng kết tinh hiện thực – lãng mạn "Đầu súng trăng treo".',
    tags: ['đồng chí', 'chính hữu', 'đầu súng trăng treo', 'cấu trúc song hành', 'lớp 9'],
    estimated_minutes: 11,
    preset_params: [
      {
        key: 'do_song_hanh_cau_tho',
        label: 'Mức độ đối ứng sóng đôi ("Quê hương anh... / Làng tôi...")',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'chat_hien_thuc_gian_di',
        label: 'Độ chân thực chi tiết đời sống người lính',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
      {
        key: 'chat_lang_man_trang_treo',
        label: 'Độ thăng hoa lãng mạn của hình ảnh "Đầu súng trăng treo"',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Tăng Mức độ đối ứng sóng đôi lên ≥ 8.5 điểm để thấy cách cấu trúc câu thơ gắn kết hai người lính xa lạ thành "đôi người xa lạ" → "đồng chí".',
        check: { param: 'do_song_hanh_cau_tho', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Mức độ đối ứng sóng đôi ≥ 8.5.',
      },
      {
        id: 's2',
        instruction: 'Nâng Độ thăng hoa lãng mạn "Đầu súng trăng treo" lên ≥ 8.5 điểm để phân tích sự kết hợp giữa súng (chiến đấu, hiện thực) và trăng (hòa bình, thi vị).',
        check: { param: 'chat_lang_man_trang_treo', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Độ thăng hoa lãng mạn ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Giải thích vai trò bản lề của dòng thơ đặc biệt chỉ gồm 2 tiếng và dấu chấm than ở dòng thứ 7: "Đồng chí!".',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số kết tinh Hiện thực – Lãng mạn bài thơ Đồng chí',
          latex: 'K_{\\text{ĐC}} = 0.35 \\cdot S_{\\text{song hành}} + 0.35 \\cdot H_{\\text{hiện thực}} + 0.3 \\cdot L_{\\text{lãng mạn}}',
        },
      ],
      readouts: [
        { label: 'Chỉ số kết tinh nghệ thuật', expr: '0.35 * do_song_hanh_cau_tho + 0.35 * chat_hien_thuc_gian_di + 0.3 * chat_lang_man_trang_treo', unit: 'điểm', precision: 2 },
        { label: 'Độ cân bằng Súng – Trăng', expr: '100 - abs(chat_hien_thuc_gian_di - chat_lang_man_trang_treo) * 8', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: '4 trụ cột biểu cảm của bài thơ Đồng chí',
        x_label: 'Trụ cột nghệ thuật',
        y_label: 'Cường độ biểu đạt',
        bars: [
          { label: 'Cấu trúc song hành', expr: 'do_song_hanh_cau_tho', color: '#6366F1' },
          { label: 'Chi tiết hiện thực', expr: 'chat_hien_thuc_gian_di', color: '#F59E0B' },
          { label: 'Điệp & Hoán dụ', expr: '0.5 * do_song_hanh_cau_tho + 0.5 * chat_hien_thuc_gian_di', color: '#10B981' },
          { label: 'Biểu tượng "Trăng treo"', expr: 'chat_lang_man_trang_treo', color: '#A855F7' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-09-dong-chi-1',
        question: 'Hình ảnh kết thúc bài thơ "Đầu súng trăng treo" mang ý nghĩa biểu tượng giàu chất thơ nào?',
        options: [
          'Chỉ là một sai lệch quang học khi người lính nhìn vầng trăng lúc sương muối rơi',
          'Thể hiện tâm trạng mệt mỏi muốn buông súng nghỉ ngơi của anh bộ đội',
          'Nhấn mạnh sự đối lập không thể dung hòa giữa chiến tranh và thiên nhiên',
          'Kết hợp hài hòa giữa hiện thực chiến đấu ("súng") và vẻ đẹp lãng mạn, khát vọng hòa bình ("trăng"), tạo nên biểu tượng cao đẹp của thơ ca kháng chiến',
        ],
        answer_index: 3,
        explanation:
          'Từ "treo" giàu sức tạo hình nối liền hai hình ảnh vốn xa nhau — mũi súng thép thực tại và vầng trăng thơ mộng — biểu đạt tâm hồn chiến sĩ – thi sĩ chiến đấu để bảo vệ hòa bình.',
      },
    ],
  },

  {
    id: 'ngu-van-09-tieu-doi-xe-khong-kinh',
    subject: 'ngu_van',
    title: 'Bài thơ về tiểu đội xe không kính (Phạm Tiến Duật) — Nhịp điệu khỏe khoắn & chất ngang tàng',
    grade: 9,
    chapter: 'Thơ kháng chiến chống Mỹ — Phạm Tiến Duật',
    difficulty: 'co_ban',
    engine_type: 'lit_mindmap_studio',
    scene: 'poem_rhythm',
    summary:
      'Khảo sát giọng thơ tự nhiên gần văn xuôi, cấu trúc điệp "Không có kính... Ừ thì..." và hình ảnh hoán dụ "chỉ cần trong xe có một trái tim" tôn vinh người lính lái xe Trường Sơn.',
    tags: ['tiểu đội xe không kính', 'phạm tiến duật', 'trường sơn', 'hoán dụ', 'trái tim'],
    estimated_minutes: 10,
    preset_params: [
      {
        key: 'muc_ngang_tang_lac_quan',
        label: 'Tinh thần ngang tàng, lạc quan ("Ừ thì có bụi...", "Nhìn nhau mặt lấm cười ha ha")',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'cuong_do_kho_khan_bom_dan',
        label: 'Mức khốc liệt bom đạn tuyến lửa Trường Sơn',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5,
      },
      {
        key: 'nhip_tho_tu_do',
        label: 'Tốc độ nhịp thơ văn xuôi giàu khẩu ngữ',
        unit: 'nhịp/phút',
        min: 70,
        max: 140,
        step: 5,
        default: 95,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Tăng Mức khốc liệt bom đạn lên ≥ 8.5 điểm để thấy xe càng hư hại (không kính, không đèn, không mui, thùng xe có xước) thì ý chí người lính càng nổi bật.',
        check: { param: 'cuong_do_kho_khan_bom_dan', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Mức khốc liệt bom đạn ≥ 8.5.',
      },
      {
        id: 's2',
        instruction: 'Nâng Tinh thần ngang tàng, lạc quan lên ≥ 9 điểm để cảm nhận điệu cười "ha ha" và cái bắt tay qua ô cửa kính vỡ.',
        check: { param: 'muc_ngang_tang_lac_quan', op: 'gte', value: 9 },
        hint: 'Kéo thanh trượt Tinh thần ngang tàng ≥ 9.',
      },
      {
        id: 's3',
        instruction: 'Phân tích thủ pháp đối lập giữa chuỗi "không" (không kính, không đèn, không mui) với duy nhất một cái "có" ("có một trái tim") ở khổ kết.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Sức mạnh ý chí vượt qua thử thách Trường Sơn',
          latex: 'W_{\\text{trái tim}} = 0.6 \\cdot L_{\\text{lạc quan}} + 0.4 \\cdot B_{\\text{thử thách}}',
        },
      ],
      readouts: [
        { label: 'Sức mạnh "Trái tim" cầm lái', expr: '0.6 * muc_ngang_tang_lac_quan + 0.4 * cuong_do_kho_khan_bom_dan', unit: 'điểm', precision: 2 },
        { label: 'Khí thế nhịp điệu Trường Sơn', expr: 'clamp(nhip_tho_tu_do / 14, 1, 10)', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'line',
        title: 'Tương quan thử thách chiến trường và khí thế người lính qua 7 khổ thơ',
        x_label: 'Khổ thơ (1 → 7)',
        y_label: 'Cường độ biểu đạt',
        x_min: 1,
        x_max: 7,
        samples: 28,
        series: [
          {
            name: 'Ý chí & niềm vui lạc quan',
            expr: '0.65 * muc_ngang_tang_lac_quan + 0.42 * x',
            color: '#10B981',
          },
          {
            name: 'Thử thách bom đạn',
            expr: '0.55 * cuong_do_kho_khan_bom_dan + 0.4 * x * step(x - 4)',
            color: '#EF4444',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-09-tieu-doi-xe-khong-kinh-1',
        question: 'Hình ảnh "chỉ cần trong xe có một trái tim" ở câu kết bài thơ sử dụng biện pháp tu từ nào và mang ý nghĩa gì?',
        options: [
          'Nhân hóa chiếc xe vận tải như một sinh vật sống có tình cảm',
          'Hoán dụ lấy bộ phận chỉ toàn thể, biểu tượng cho lòng yêu nước, ý chí kiên cường và trách nhiệm vì miền Nam ruột thịt của người lính lái xe',
          'So sánh ẩn giấu giữa động cơ máy móc và nhịp đập sinh học',
          'Nói quá nhằm giảm nhẹ sự thiếu thốn về trang thiết bị quân sự',
        ],
        answer_index: 1,
        explanation:
          'Sau hàng loạt cái "không" của vật chất, hình ảnh hoán dụ "một trái tim" trở thành nhãn tự bài thơ: trái tim yêu nước và ý chí quyết thắng mới là động lực tối thượng đưa đoàn xe thẳng tiến về miền Nam.',
      },
    ],
  },

  {
    id: 'ngu-van-09-bep-lua',
    subject: 'ngu_van',
    title: 'Bếp lửa (Bằng Việt) — Dòng hồi tưởng đan xen hiện tại & biểu tượng tình bà cháu',
    grade: 9,
    chapter: 'Thơ hiện đại Việt Nam — Bằng Việt',
    difficulty: 'co_ban',
    engine_type: 'lit_mindmap_studio',
    scene: 'narrative_arc',
    summary:
      'Lần theo mạch hồi tưởng từ hình ảnh bếp lửa chờn vờn sương sớm về tuổi thơ năm đói 1945, tám năm kháng chiến cùng bà và suy ngẫm sâu lắng về ngọn lửa niềm tin bất diệt.',
    tags: ['bếp lửa', 'bằng việt', 'hồi tưởng', 'tình bà cháu', 'ngọn lửa'],
    estimated_minutes: 10,
    preset_params: [
      {
        key: 'moc_hoi_tuong',
        label: 'Mốc dòng hồi tưởng – suy ngẫm',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Khơi nguồn: Bếp lửa chờn vờn sương sớm' },
          { value: 2, label: '2. Kí ức năm 4 tuổi (nạn đói 1945) & tiếng chim tu hú' },
          { value: 3, label: '3. Năm giặc đốt làng & lời bà dặn dò vững lòng' },
          { value: 4, label: '4. Hiện tại trưởng thành — "Sớm mai này bà nhóm bếp lên chưa?"' },
        ],
      },
      {
        key: 'do_am_ngon_lua',
        label: 'Sức lan tỏa biểu tượng "Bếp lửa → Ngọn lửa"',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'chi_so_suy_ngam',
        label: 'Chiều sâu suy ngẫm – triết lí tình bà cháu',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Mốc dòng hồi tưởng sang mục 3 (Năm giặc đốt làng) để thấy bước nâng tầm từ tình cảm gia đình sang hậu phương kháng chiến kiên cường.',
        check: { param: 'moc_hoi_tuong', op: 'eq', value: 3 },
        hint: 'Chọn mục 3 ở danh sách mốc hồi tưởng.',
      },
      {
        id: 's2',
        instruction: 'Tăng Chiều sâu suy ngẫm lên ≥ 8.5 điểm để cảm nhận sự chuyển hóa từ "bếp lửa" cụ thể thành "một ngọn lửa chứa niềm tin dai dẳng".',
        check: { param: 'chi_so_suy_ngam', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Chiều sâu suy ngẫm ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Phân tích điệp từ "nhóm" (4 lần) trong khổ 6: bà nhóm lửa vật chất và đồng thời "nhóm" nên những giá trị tinh thần nào trong lòng cháu?',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Quỹ đạo thăng hoa từ Kí ức cụ thể đến Triết lí ngọn lửa',
          latex: 'F(x) = 0.45 \\cdot A_{\\text{ấm}} + 0.55 \\cdot S_{\\text{suy ngẫm}} \\cdot (0.4 + 0.18 x)',
        },
      ],
      readouts: [
        { label: 'Chiều sâu cảm xúc tại mốc chọn', expr: '0.45 * do_am_ngon_lua + 0.55 * chi_so_suy_ngam * (0.4 + 0.18 * moc_hoi_tuong)', unit: 'điểm', precision: 2 },
        { label: 'Độ chuyển hóa nghĩa biểu tượng', expr: 'clamp(15 * moc_hoi_tuong + 4 * chi_so_suy_ngam, 10, 100)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'area',
        title: 'Mạch cảm xúc hồi tưởng – suy ngẫm trong bài thơ Bếp lửa',
        x_label: 'Chặng mạch thơ (1 → 4)',
        y_label: 'Cường độ tình cảm & suy ngẫm',
        x_min: 1,
        x_max: 4,
        samples: 24,
        series: [
          {
            name: 'Độ lắng sâu biểu tượng Ngọn lửa',
            expr: '0.45 * do_am_ngon_lua + 0.55 * chi_so_suy_ngam * (0.4 + 0.18 * x)',
            color: '#F59E0B',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-09-bep-lua-1',
        question: 'Trong khổ thơ "Một ngọn lửa lòng bà luôn ủ sẵn / Một ngọn lửa chứa niềm tin dai dẳng", tại sao tác giả đổi từ "bếp lửa" sang "ngọn lửa"?',
        options: [
          'Để tránh lặp từ đơn thuần mà không làm thay đổi tầng nghĩa của hình ảnh',
          'Vì khi trưởng thành, gia đình cháu không còn dùng bếp củi nữa',
          'Để nâng hình ảnh cụ thể (bếp lửa) thành biểu tượng tinh thần bất diệt cho tình yêu thương, sức sống và niềm tin bền bỉ bà truyền cho cháu',
          'Để miêu tả đám cháy khi giặc đốt làng trong những năm kháng chiến',
        ],
        answer_index: 2,
        explanation:
          'Từ "bếp lửa" quen thuộc hằng sáng, hình ảnh thăng hoa thành "ngọn lửa" — ẩn dụ cho tình thương ấm áp, nghị lực sống và niềm tin thiêng liêng bà thắp lên trong tâm hồn cháu.',
      },
    ],
  },

  {
    id: 'ngu-van-12-tay-tien',
    subject: 'ngu_van',
    title: 'Tây Tiến (Quang Dũng) — Phối thanh trắc – bằng tạo hình & cảm hứng lãng mạn – bi tráng',
    grade: 12,
    chapter: 'Thơ kháng chiến chống Pháp — Quang Dũng',
    difficulty: 'nang_cao',
    engine_type: 'lit_mindmap_studio',
    scene: 'poem_rhythm',
    summary:
      'Khảo sát nghệ thuật phối thanh tài hoa ("Dốc lên khúc khuỷu dốc thăm thẳm... Nhà ai Pha Luông mưa xa khơi"), vẻ đẹp vừa hùng vĩ vừa thơ mộng của núi rừng Tây Bắc và tượng đài người lính Tây Tiến lãng mạn – bi tráng.',
    tags: ['tây tiến', 'quang dũng', 'thanh trắc thanh bằng', 'lãng mạn bi tráng', 'lớp 12'],
    estimated_minutes: 14,
    preset_params: [
      {
        key: 'ty_le_thanh_trac_doc',
        label: 'Tỉ lệ thanh trắc ở 3 câu tả dốc núi (Dốc lên khúc khuỷu...)',
        unit: '%',
        min: 30,
        max: 90,
        step: 5,
        default: 65,
      },
      {
        key: 'chat_lang_man_hao_hoa',
        label: 'Cảm hứng lãng mạn, hào hoa Hà thành',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'chat_bi_trang_linh',
        label: 'Vẻ đẹp bi tráng ("Áo bào thay chiếu anh về đất")',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6.5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Tăng Tỉ lệ thanh trắc lên ≥ 80% để thấy độ gấp khúc hiểm trở ở 3 câu đầu khổ dốc núi tương phản ngoạn mục với câu thứ 4 toàn thanh bằng ("Nhà ai Pha Luông mưa xa khơi").',
        check: { param: 'ty_le_thanh_trac_doc', op: 'gte', value: 80 },
        hint: 'Kéo thanh trượt Tỉ lệ thanh trắc ≥ 80%.',
      },
      {
        id: 's2',
        instruction: 'Nâng Vẻ đẹp bi tráng lên ≥ 9 điểm để phân tích nghệ thuật dùng từ Hán Việt ("biên cương", "viễn xứ", "chiến trường", "độc hành") và cách nói giảm "anh về đất".',
        check: { param: 'chat_bi_trang_linh', op: 'gte', value: 9 },
        hint: 'Kéo thanh trượt Vẻ đẹp bi tráng ≥ 9.',
      },
      {
        id: 's3',
        instruction: 'So sánh cảm hứng thơ mộng, kiêu hùng của Tây Tiến (Quang Dũng) với vẻ đẹp bình dị, mộc mạc của Đồng chí (Chính Hữu).',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Biên độ tạo hình địa hình bằng thanh điệu (câu 1–4 đoạn dốc)',
          latex: 'Z(x) = \\frac{T_{\\text{trắc}}}{10} \\cdot (1 - \\text{step}(x - 3.6)) + 1.8 \\cdot \\text{step}(x - 3.6) + 0.8 \\cdot \\sin(3 x)',
        },
        {
          label: 'Chỉ số hòa quyện Lãng mạn – Bi tráng',
          latex: 'I_{\\text{TT}} = 0.5 \\cdot L + 0.5 \\cdot B',
        },
      ],
      readouts: [
        { label: 'Chỉ số Lãng mạn – Bi tráng', expr: '0.5 * chat_lang_man_hao_hoa + 0.5 * chat_bi_trang_linh', unit: 'điểm', precision: 2 },
        { label: 'Độ tương phản Trắc / Bằng câu 3–4', expr: 'ty_le_thanh_trac_doc - 10', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'line',
        title: 'Biểu đồ độ cao địa hình thanh điệu (3 câu dốc trắc → câu 4 toàn bằng)',
        x_label: 'Câu thơ trong đoạn dốc Pha Luông (1 → 4)',
        y_label: 'Độ gập ghềnh thanh điệu',
        x_min: 1,
        x_max: 4,
        samples: 36,
        series: [
          {
            name: 'Đường nét thanh điệu',
            expr: 'max(0.8, (ty_le_thanh_trac_doc / 10) * (1 - step(x - 3.35)) + 1.6 * step(x - 3.35) + 0.9 * abs(sin(3.5 * x)) * (1 - step(x - 3.35)))',
            color: '#6366F1',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-12-tay-tien-1',
        question: 'Vì sao hai câu thơ "Áo bào thay chiếu anh về đất / Sông Mã gầm lên khúc độc hành" được xem là đỉnh cao của vẻ đẹp bi tráng trong Tây Tiến?',
        options: [
          'Không che giấu sự hi sinh trần trụi (chôn bằng manh chiếu) nhưng nâng đỡ nó bằng hình ảnh ước lệ "áo bào", cách nói giảm "về đất" và âm hưởng hùng tráng của tiếng Sông Mã gầm vang',
          'Nhấn mạnh nỗi đau thương bi lụy khiến người đọc cảm thấy tuyệt vọng trước chiến tranh',
          'Mô tả nghi lễ an táng xa hoa của triều đình phong kiến thời xưa',
          'Khẳng định người lính Tây Tiến không hề gặp gian khổ hay hi sinh nào',
        ],
        answer_index: 0,
        explanation:
          'Chất bi (sự hi sinh thiếu thốn nơi biên cương) được Quang Dũng nâng lên thành chất tráng (người chiến sĩ ra đi như bậc tráng sĩ mặc áo bào trở về lòng đất mẹ trong bản hùng ca thiên nhiên Sông Mã).',
      },
    ],
  },

  {
    id: 'ngu-van-12-viet-bac',
    subject: 'ngu_van',
    title: 'Việt Bắc (Tố Hữu) — Kết cấu đối đáp mình – ta, bức tranh tứ bình & lục bát dân tộc',
    grade: 12,
    chapter: 'Thơ cách mạng — Tố Hữu',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'poem_rhythm',
    summary:
      'Phân tích tính dân tộc đậm đà của kiệt tác Việt Bắc: lối đối đáp ca dao "mình – ta", bức tranh tứ bình bốn mùa hòa quyện cảnh và người lao động, cùng âm hưởng sử thi chiến thắng Điện Biên.',
    tags: ['việt bắc', 'tố hữu', 'bức tranh tứ bình', 'mình ta', 'lục bát', 'lớp 12'],
    estimated_minutes: 14,
    preset_params: [
      {
        key: 'mua_tu_binh',
        label: 'Bức tranh tứ bình bốn mùa Việt Bắc',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Mùa đông: Rừng xanh hoa chuối đỏ tươi — người đi làm nương' },
          { value: 2, label: '2. Mùa xuân: Ngày xuân mơ nở trắng rừng — người đan nón' },
          { value: 3, label: '3. Mùa hạ: Ve kêu rừng phách đổ vàng — cô em gái hái măng' },
          { value: 4, label: '4. Mùa thu: Rừng thu trăng rọi hòa bình — tiếng hát ân tình' },
        ],
      },
      {
        key: 'do_gan_bo_minh_ta',
        label: 'Độ hòa quyện đại từ "Mình – Ta" (Ân tình cách mạng)',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6.5,
      },
      {
        key: 'chat_dan_toc_luc_bat',
        label: 'Tính dân tộc & nhạc tính thể thơ lục bát',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Bức tranh tứ bình sang mùa 3 (Mùa hạ) để phân tích động từ "đổ" tài hoa trong "Ve kêu rừng phách đổ vàng" — âm thanh chuyển hóa thành sắc màu đột ngột.',
        check: { param: 'mua_tu_binh', op: 'eq', value: 3 },
        hint: 'Chọn "3. Mùa hạ" trong menu Bức tranh tứ bình.',
      },
      {
        id: 's2',
        instruction: 'Tăng Độ hòa quyện đại từ "Mình – Ta" lên ≥ 9 điểm để thấy tình cảm chính trị – kháng chiến được chuyển hóa tự nhiên thành tình cảm lứa đôi thủy chung.',
        check: { param: 'do_gan_bo_minh_ta', op: 'gte', value: 9 },
        hint: 'Kéo thanh trượt Độ hòa quyện "Mình – Ta" ≥ 9.',
      },
      {
        id: 's3',
        instruction: 'Giải thích cấu trúc sóng đôi của 10 câu bức tranh tứ bình: vì sao mỗi mùa đều có câu 6 tả thiên nhiên và câu 8 khắc họa con người Việt Bắc?',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số hài hòa Thiên nhiên – Con người trong bộ Tứ bình',
          latex: 'H_{\\text{VB}} = 0.55 \\cdot A_{\\text{mình–ta}} + 0.45 \\cdot D_{\\text{dân tộc}}',
        },
      ],
      readouts: [
        { label: 'Độ đậm đà tính dân tộc', expr: '0.55 * do_gan_bo_minh_ta + 0.45 * chat_dan_toc_luc_bat', unit: 'điểm', precision: 2 },
        { label: 'Cường độ sắc màu mùa chọn', expr: '7.2 + 0.45 * mua_tu_binh + 0.15 * chat_dan_toc_luc_bat', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'bar',
        title: 'Sắc thái thẩm mĩ 4 mùa trong bức tranh tứ bình Việt Bắc',
        x_label: 'Mùa trong bộ Tứ bình',
        y_label: 'Độ nổi bật hình ảnh & ân tình',
        bars: [
          { label: 'Đông (Đỏ tươi)', expr: '0.5 * do_gan_bo_minh_ta + 0.45 * chat_dan_toc_luc_bat + 0.6', color: '#EF4444' },
          { label: 'Xuân (Trắng mơ)', expr: '0.55 * do_gan_bo_minh_ta + 0.4 * chat_dan_toc_luc_bat + 0.4', color: '#0EA5E9' },
          { label: 'Hạ (Đổ vàng)', expr: '0.5 * do_gan_bo_minh_ta + 0.5 * chat_dan_toc_luc_bat + 0.8', color: '#F59E0B' },
          { label: 'Thu (Trăng hòa bình)', expr: '0.6 * do_gan_bo_minh_ta + 0.45 * chat_dan_toc_luc_bat + 0.7', color: '#10B981' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-12-viet-bac-1',
        question: 'Trong 10 câu thơ bức tranh tứ bình Việt Bắc ("Ta về mình có nhớ ta / Ta về ta nhớ những hoa cùng người..."), nét độc đáo nhất trong nghệ thuật kết cấu là gì?',
        options: [
          'Miêu tả thiên nhiên Việt Bắc hoàn toàn vắng bóng con người để nhấn mạnh vẻ hoang sơ',
          'Chỉ tập trung miêu tả duy nhất mùa thu gắn với chiến thắng Điện Biên Phủ',
          'Sử dụng thể thơ tự do không vần để tạo cảm giác bất ngờ',
          'Mỗi cặp lục bát ứng với một mùa (Đông – Xuân – Hạ – Thu), trong đó câu lục gợi sắc màu thiên nhiên còn câu bát khắc họa vẻ đẹp con người lao động ân tình',
        ],
        answer_index: 3,
        explanation:
          'Bức tranh tứ bình của Tố Hữu kế thừa thi pháp cổ điển nhưng đổi mới sâu sắc: "hoa" luôn gắn liền với "người", tạo nên vẻ đẹp ấm áp, sinh động của thiên nhiên và con người chiến khu.',
      },
    ],
  },

  {
    id: 'ngu-van-12-dat-nuoc',
    subject: 'ngu_van',
    title: 'Đất Nước (Nguyễn Khoa Điềm) — Tư tưởng "Đất Nước của Nhân dân" & chất liệu dân gian',
    grade: 12,
    chapter: 'Trường ca hiện đại — Nguyễn Khoa Điềm',
    difficulty: 'nang_cao',
    engine_type: 'lit_mindmap_studio',
    scene: 'essay_blueprint',
    summary:
      'Phân tích tư tưởng cốt lõi "Đất Nước của Nhân dân, Đất Nước của ca dao thần thoại" trên 3 bình diện Địa lí – Lịch sử – Văn hóa, cùng giọng thơ trữ tình – chính luận thiết tha.',
    tags: ['đất nước', 'nguyễn khoa điềm', 'đất nước của nhân dân', 'văn hóa dân gian', 'lớp 12'],
    estimated_minutes: 14,
    preset_params: [
      {
        key: 'binh_dien_cam_nhan',
        label: 'Bình diện kiến giải Đất Nước',
        min: 1,
        max: 3,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Không gian địa lí (Hòn Vọng Phu, Hòn Trống Mái, Núi Bút Non Nghiên)' },
          { value: 2, label: '2. Chiều dài lịch sử (4000 năm & lớp người vô danh "không ai nhớ mặt đặt tên")' },
          { value: 3, label: '3. Bề dày văn hóa (Ca dao, cổ tích, miếng trầu, hạt gạo, mái tóc)' },
        ],
      },
      {
        key: 'mat_do_dan_gian',
        label: 'Mật độ chất liệu văn hóa dân gian (cổ tích, ca dao, phong tục)',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'do_sau_chinh_luan',
        label: 'Chiều sâu suy tư chính luận – trữ tình',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Bình diện kiến giải sang mục 2 (Chiều dài lịch sử) để thấy cách Nguyễn Khoa Điềm tôn vinh "những con người giản dị và bình tâm, không ai nhớ mặt đặt tên nhưng họ đã làm ra Đất Nước".',
        check: { param: 'binh_dien_cam_nhan', op: 'eq', value: 2 },
        hint: 'Chọn mục 2 ở menu Bình diện kiến giải.',
      },
      {
        id: 's2',
        instruction: 'Tăng Mật độ chất liệu văn hóa dân gian lên ≥ 8.5 điểm để thấy nghệ thuật vận dụng sáng tạo ca dao, truyền thuyết mà không trích nguyên văn cứng nhắc.',
        check: { param: 'mat_do_dan_gian', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Mật độ chất liệu dân gian ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Phân tích nghệ thuật tách chữ "Đất" và "Nước" ("Đất là nơi anh đến trường / Nước là nơi em tắm") để định nghĩa Đất Nước gần gũi như đời sống hằng ngày.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Sức thuyết phục tư tưởng "Đất Nước của Nhân dân"',
          latex: 'I_{\\text{ĐN}} = 0.5 \\cdot V_{\\text{dân gian}} + 0.5 \\cdot C_{\\text{chính luận}}',
        },
      ],
      readouts: [
        { label: 'Chiều sâu tư tưởng đoạn trích', expr: '0.5 * mat_do_dan_gian + 0.5 * do_sau_chinh_luan', unit: 'điểm', precision: 2 },
        { label: 'Độ cân bằng Trữ tình – Chính luận', expr: '100 - abs(mat_do_dan_gian - do_sau_chinh_luan) * 8', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: '4 phương diện kết tinh Đất Nước trong trường ca Mặt đường khát vọng',
        x_label: 'Trụ cột kiến giải',
        y_label: 'Mức độ nổi bật',
        bars: [
          { label: 'Địa lí danh thắng', expr: '0.6 * mat_do_dan_gian + 0.4 * do_sau_chinh_luan + step(1.5 - binh_dien_cam_nhan)', color: '#0EA5E9' },
          { label: 'Lịch sử vô danh', expr: '0.4 * mat_do_dan_gian + 0.6 * do_sau_chinh_luan + step(0.5 - abs(binh_dien_cam_nhan - 2))', color: '#E11D48' },
          { label: 'Ca dao – Thần thoại', expr: 'mat_do_dan_gian', color: '#10B981' },
          { label: 'Trách nhiệm "Hóa thân"', expr: 'do_sau_chinh_luan', color: '#A855F7' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-12-dat-nuoc-1',
        question: 'Nét mới mẻ và sâu sắc nhất trong cách nhìn về lịch sử dựng nước – giữ nước của Nguyễn Khoa Điềm ở đoạn trích Đất Nước là gì?',
        options: [
          'Chỉ ghi nhận công lao của các bậc đế vương, danh tướng được chép trong chính sử',
          'Khẳng định chính Nhân dân vô danh ("không ai nhớ mặt đặt tên") mới là lực lượng kiến tạo nên lịch sử, địa lí và văn hóa Đất Nước',
          'Nhấn mạnh yếu tố thiên nhiên thuần túy tách rời khỏi sinh hoạt con người',
          'Đề cao giá trị vật chất hơn các truyền thống văn hóa tinh thần',
        ],
        answer_index: 1,
        explanation:
          'Nếu sử sách thường lưu danh triều đại và anh hùng nổi tiếng, thì Nguyễn Khoa Điềm phát hiện và ngợi ca nhân dân bình dị — những người âm thầm lao động, chiến đấu, truyền giữ hạt lúa, ngọn lửa và tiếng nói dân tộc.',
      },
    ],
  },

  {
    id: 'ngu-van-12-song',
    subject: 'ngu_van',
    title: 'Sóng (Xuân Quỳnh) — Thể thơ năm chữ nhịp sóng đôi & hình tượng song hành Sóng – Em',
    grade: 12,
    chapter: 'Thơ hiện đại Việt Nam — Xuân Quỳnh',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'poem_rhythm',
    summary:
      'Phân tích nhịp điệu thể thơ ngũ ngôn mô phỏng nhịp sóng biển dập dờn, kết cấu song hành – hòa nhập giữa hình tượng "Sóng" và "Em", cùng khát vọng tình yêu thủy chung vượt lên giới hạn hữu hạn đời người.',
    tags: ['sóng', 'xuân quỳnh', 'ngũ ngôn', 'sóng và em', 'tình yêu', 'lớp 12'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'tan_so_nhip_song',
        label: 'Tần số nhịp sóng ngũ ngôn (dữ dội – dịu êm, ồn ào – lặng lẽ)',
        unit: 'chu kì',
        min: 1,
        max: 5,
        step: 0.5,
        default: 2,
      },
      {
        key: 'do_hoa_nhap_song_em',
        label: 'Mức độ hòa nhập hình tượng Sóng ↔ Em',
        unit: '%',
        min: 20,
        max: 100,
        step: 5,
        default: 55,
      },
      {
        key: 'khat_vong_vinh_hang',
        label: 'Khát vọng hóa thân "làm trăm con sóng nhỏ" (khổ 9)',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Tăng Mức độ hòa nhập Sóng ↔ Em lên ≥ 90% để thấy ranh giới hai hình tượng xóa nhòa hoàn toàn ở khổ kết ("Làm sao được tan ra / Thành trăm con sóng nhỏ").',
        check: { param: 'do_hoa_nhap_song_em', op: 'gte', value: 90 },
        hint: 'Kéo thanh trượt Mức độ hòa nhập ≥ 90%.',
      },
      {
        id: 's2',
        instruction: 'Nâng Khát vọng hóa thân lên ≥ 8.5 điểm để đối chiếu nỗi âu lo trước sự hữu hạn của đời người (khổ 8) với khát vọng bất tử hóa tình yêu (khổ 9).',
        check: { param: 'khat_vong_vinh_hang', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Khát vọng hóa thân ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Phân tích vẻ đẹp vừa truyền thống vừa hiện đại của người phụ nữ trong tình yêu ở hai câu: "Sông không hiểu nổi mình / Sóng tìm ra tận bể".',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Dao động sóng đôi Sóng – Em qua 9 khổ thơ',
          latex: 'y_{\\text{sóng}}(x) = 5 + 2.2 \\cdot \\sin\\!\\left(0.6 \\cdot \\omega x\\right) \\cdot \\left(0.5 + 0.05 K\\right)',
        },
        {
          label: 'Mức đồng điệu tâm hồn trữ tình',
          latex: 'y_{\\text{em}}(x) = 5 + 2.2 \\cdot \\sin\\!\\left(0.6 \\cdot \\omega x - (1 - h)\\frac{\\pi}{2}\\right)',
        },
      ],
      readouts: [
        { label: 'Độ cộng hưởng Sóng – Em', expr: 'do_hoa_nhap_song_em', unit: '%', precision: 0 },
        { label: 'Sức ngân vang khát vọng tình yêu', expr: '0.6 * khat_vong_vinh_hang + 0.04 * do_hoa_nhap_song_em', unit: 'điểm', precision: 2 },
      ],
      chart: {
        kind: 'line',
        title: 'Sóng đôi giữa nhịp Sóng và nhịp tâm trạng Em qua 9 khổ thơ',
        x_label: 'Khổ thơ (1 → 9)',
        y_label: 'Cường độ cảm xúc',
        x_min: 1,
        x_max: 9,
        samples: 45,
        series: [
          {
            name: 'Hình tượng Sóng',
            expr: '5 + 2.2 * sin(0.6 * tan_so_nhip_song * x) * (0.5 + 0.05 * khat_vong_vinh_hang)',
            color: '#0EA5E9',
          },
          {
            name: 'Nhân vật trữ tình Em',
            expr: '5 + 2.2 * sin(0.6 * tan_so_nhip_song * x - (1 - do_hoa_nhap_song_em / 100) * pi / 2)',
            color: '#EC4899',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-12-song-1',
        question: 'Trong khổ 5 bài thơ Sóng ("Con sóng dưới lòng sâu / Con sóng trên mặt nước / Ôi con sóng nhớ bờ / Ngày đêm không ngủ được / Lòng em nhớ đến anh / Cả trong mơ còn thức"), biện pháp nào nổi bật để diễn tả nỗi nhớ?',
        options: [
          'Sử dụng câu hỏi tu từ liên tiếp để bày tỏ sự nghi ngờ trong tình yêu',
          'Miêu tả tĩnh vật không có sự vận động để tạo cảm giác ngưng đọng',
          'Mở rộng không gian (dưới lòng sâu – trên mặt nước), kéo dài thời gian (ngày đêm) và nói quá đầy nữ tính ("cả trong mơ còn thức") khiến nỗi nhớ xâm chiếm cả tiềm thức',
          'Dùng điển cố cổ điển Trung Hoa để gửi gắm nỗi sầu chia li',
        ],
        answer_index: 2,
        explanation:
          'Khổ thơ 6 dòng (khổ duy nhất phá cách dài hơn 4 dòng) tạo nhịp cảm xúc tràn bờ: nỗi nhớ bao trùm mọi chiều không gian, thời gian và sâu vào tận cõi vô thức của giấc mơ.',
      },
    ],
  },

  {
    id: 'ngu-van-12-dan-ghi-ta-lorca',
    subject: 'ngu_van',
    title: 'Đàn ghi ta của Lor-ca (Thanh Thảo) — Biểu tượng siêu thực, nhạc tính "li-la" & giao hưởng',
    grade: 12,
    chapter: 'Thơ hiện đại sau 1975 — Thanh Thảo',
    difficulty: 'nang_cao',
    engine_type: 'lit_mindmap_studio',
    scene: 'rhetoric_analyzer',
    summary:
      'Giải mã hệ thống biểu tượng siêu thực giàu sức gợi (áo choàng đỏ gắt, vầng trăng chếnh choáng, tiếng ghi ta vỡ bọt nước, giọt nước mắt vầng trăng) và chuỗi âm thanh mô phỏng đàn "li-la li-la li-la".',
    tags: ['đàn ghi ta của lor-ca', 'thanh thảo', 'siêu thực', 'biểu tượng', 'nhạc tính', 'lớp 12'],
    estimated_minutes: 14,
    preset_params: [
      {
        key: 'chuong_giao_huong',
        label: 'Chương cấu trúc giao hưởng bài thơ',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Hình tượng Lor-ca nghệ sĩ tự do đơn độc' },
          { value: 2, label: '2. Cái chết oan khuất & tiếng đàn vỡ bọt nước' },
          { value: 3, label: '3. Nỗi xót thương & sức sống bất diệt của nghệ thuật' },
          { value: 4, label: '4. Cuộc giã từ siêu thoát — "li-la li-la li-la..."' },
        ],
      },
      {
        key: 'mat_do_sieu_thuc',
        label: 'Mật độ ẩn dụ chuyển đổi cảm giác & hình ảnh siêu thực',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'cuong_do_nhac_tinh',
        label: 'Cường độ nhạc tính đàn ghi ta ("li-la li-la")',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Chương cấu trúc sang mục 2 để phân tích chuỗi ẩn dụ chuyển đổi cảm giác: "tiếng ghi ta nâu", "tiếng ghi ta lá xanh", "tiếng ghi ta tròn bọt nước vỡ tan", "tiếng ghi ta ròng ròng máu chảy".',
        check: { param: 'chuong_giao_huong', op: 'eq', value: 2 },
        hint: 'Chọn mục 2 ở menu Chương cấu trúc giao hưởng.',
      },
      {
        id: 's2',
        instruction: 'Tăng Mật độ hình ảnh siêu thực lên ≥ 8.5 điểm để thấy nghệ thuật kết hợp giữa chất thơ tượng trưng – siêu thực Tây Ban Nha với cảm thức cách tân của Thanh Thảo.',
        check: { param: 'mat_do_sieu_thuc', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Mật độ siêu thực ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Giải mã hai tầng nghĩa của chuỗi âm thanh "li-la li-la li-la" đặt ở đầu và cuối bài thơ (tiếng dây đàn ngân vang + tên loài hoa tử đinh hương).',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số cộng hưởng Biểu tượng siêu thực – Nhạc tính',
          latex: 'S_{\\text{Lorca}} = 0.55 \\cdot M_{\\text{siêu thực}} + 0.45 \\cdot N_{\\text{nhạc tính}}',
        },
      ],
      readouts: [
        { label: 'Độ hàm súc siêu thực – nhạc tính', expr: '0.55 * mat_do_sieu_thuc + 0.45 * cuong_do_nhac_tinh', unit: 'điểm', precision: 2 },
        { label: 'Độ đa giác quan (thị – thính – xúc giác)', expr: 'clamp(4 + 0.6 * mat_do_sieu_thuc, 1, 10)', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'bar',
        title: 'Phân bố tầng nghệ thuật trong Đàn ghi ta của Lor-ca',
        x_label: 'Tầng thi pháp',
        y_label: 'Cường độ biểu đạt',
        bars: [
          { label: 'Chuyển đổi cảm giác', expr: 'mat_do_sieu_thuc', color: '#A855F7' },
          { label: 'Nhạc tính "li-la"', expr: 'cuong_do_nhac_tinh', color: '#0EA5E9' },
          { label: 'Biểu tượng văn hóa TBN', expr: '0.6 * mat_do_sieu_thuc + 0.35 * cuong_do_nhac_tinh', color: '#E11D48' },
          { label: 'Cấu trúc không dấu câu', expr: '4.5 + 1.2 * chuong_giao_huong', color: '#F59E0B' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-12-dan-ghi-ta-lorca-1',
        question: 'Hình ảnh "không ai chôn cất tiếng đàn / tiếng đàn như cỏ mọc hoang" trong Đàn ghi ta của Lor-ca khẳng định điều gì?',
        options: [
          'Sức sống mãnh liệt, tự nhiên và bất diệt của nghệ thuật chân chính: kẻ thù có thể giết chết người nghệ sĩ nhưng không thể hủy diệt di sản tiếng đàn của Lor-ca',
          'Sự lãng quên nhanh chóng của công chúng đối với âm nhạc Tây Ban Nha',
          'Nỗi tiếc nuối vì cây đàn ghi ta bị bỏ quên ngoài cánh đồng cỏ dại',
          'Sự kết thúc hoàn toàn của phong trào thơ siêu thực sau cái chết của Lor-ca',
        ],
        answer_index: 0,
        explanation:
          'So sánh tiếng đàn với "cỏ mọc hoang" vừa gợi nỗi xót xa vì nghệ thuật cách tân chưa có người kế tục xứng tầm, vừa tôn vinh sức sống hồn nhiên, bền bỉ không gì dập tắt nổi của nghệ thuật Lor-ca.',
      },
    ],
  },

  {
    id: 'ngu-van-09-anh-trang',
    subject: 'ngu_van',
    title: 'Ánh trăng (Nguyễn Duy) — Bước ngoặt tắt đèn điện & đạo lí "uống nước nhớ nguồn"',
    grade: 9,
    chapter: 'Thơ Việt Nam sau 1975 — Nguyễn Duy',
    difficulty: 'co_ban',
    engine_type: 'lit_mindmap_studio',
    scene: 'narrative_arc',
    summary:
      'Khảo sát kết cấu như một câu chuyện nhỏ giàu tính tự sự trong Ánh trăng: từ vầng trăng tri kỉ thời chiến tranh, sự lãng quên giữa "ánh điện cửa gương" đến tình huống cúp điện bất ngờ đánh thức lương tâm.',
    tags: ['ánh trăng', 'nguyễn duy', 'uống nước nhớ nguồn', 'tình huống thơ', 'lớp 9'],
    estimated_minutes: 10,
    preset_params: [
      {
        key: 'chang_trai_nghiem',
        label: 'Chặng diễn biến câu chuyện bài thơ',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Tuổi thơ & thời chiến — vầng trăng tri kỉ, tình nghĩa' },
          { value: 2, label: '2. Về thành phố — quen ánh điện cửa gương, coi trăng như người dưng' },
          { value: 3, label: '3. Đột ngột đèn điện tắt — vội bật tung cửa sổ gặp lại vầng trăng tròn' },
          { value: 4, label: '4. Lặng im đối diện — "Trăng cứ tròn vành vạnh... đủ cho ta giật mình"' },
        ],
      },
      {
        key: 'su_co_tat_dien',
        label: 'Kích hoạt tình huống bước ngoặt "Đột ngột đèn điện tắt"',
        min: 0,
        max: 1,
        step: 1,
        default: 0,
        kind: 'toggle',
      },
      {
        key: 'do_sau_giat_minh',
        label: 'Độ sâu của cái "giật mình" tự thức tỉnh',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Bật tình huống bước ngoặt "Đột ngột đèn điện tắt" để thấy sự kiện đời thường tạo nên bước chuyển cảm xúc mãnh liệt nhất toàn bài thơ.',
        check: { param: 'su_co_tat_dien', op: 'eq', value: 1 },
        hint: 'Đánh dấu vào ô Kích hoạt tình huống bước ngoặt.',
      },
      {
        id: 's2',
        instruction: 'Tăng Độ sâu cái "giật mình" lên ≥ 8.5 điểm để phân tích ý nghĩa đạo đức của hình ảnh nhân hóa "ánh trăng im phăng phắc".',
        check: { param: 'do_sau_giat_minh', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Độ sâu cái "giật mình" ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Giải thích vì sao Nguyễn Duy viết hoa chữ "Trăng" ở khổ cuối và không dùng dấu chấm câu ở nhiều khổ thơ ngũ ngôn.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Đường cong thức tỉnh lương tâm qua 4 chặng bài thơ',
          latex: 'W(x) = 3.5 + 0.55 \\cdot G \\cdot \\text{step}(x - 2.5) \\cdot (0.4 + 0.6 \\cdot E_{\\text{tắt điện}}) - 1.5 \\cdot \\text{step}(2.4 - x) \\cdot \\text{step}(x - 1.6)',
        },
      ],
      readouts: [
        { label: 'Mức độ thức tỉnh hiện tại', expr: 'clamp(3.5 + 0.55 * do_sau_giat_minh * step(chang_trai_nghiem - 2.5) * (0.4 + 0.6 * su_co_tat_dien), 1, 10)', unit: 'điểm', precision: 2 },
        { label: 'Sức nặng lời nhắc nhở đạo lí', expr: '0.7 * do_sau_giat_minh + 3 * su_co_tat_dien', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'area',
        title: 'Biến thiên thái độ với quá khứ từ Gắn bó → Lãng quên → Thức tỉnh',
        x_label: 'Chặng tự sự (1 → 4)',
        y_label: 'Mức độ gắn bó & tự vấn lương tâm',
        x_min: 1,
        x_max: 4,
        samples: 30,
        series: [
          {
            name: 'Đường cong tự vấn lương tâm',
            expr: 'clamp(6.8 * exp(-1.6 * (x - 1)^2) + 1.4 + (0.65 * do_sau_giat_minh + 2.2 * su_co_tat_dien) * exp(-0.9 * (x - 4)^2), 1, 10)',
            color: '#6366F1',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-09-anh-trang-1',
        question: 'Cái "giật mình" ở dòng cuối bài thơ Ánh trăng ("ánh trăng im phăng phắc / đủ cho ta giật mình") mang ý nghĩa nhân văn nào?',
        options: [
          'Sự hoảng sợ đột ngột vì căn phòng tối om khi bị mất điện',
          'Sự ngạc nhiên khi thấy trăng rằm mọc sớm hơn thường lệ',
          'Tâm trạng bực bội vì ánh trăng làm gián đoạn giấc ngủ',
          'Cái giật mình của lương tâm biết ăn năn, tự kiểm điểm trước sự vô tình bạc bẽo của mình với quá khứ nghĩa tình gian khổ',
        ],
        answer_index: 3,
        explanation:
          'Ánh trăng "tròn vành vạnh", "im phăng phắc" không một lời trách móc nhưng chính sự bao dung, thủy chung tuyệt đối ấy khiến con người giật mình tự vấn và nhắc nhở đạo lí "uống nước nhớ nguồn".',
      },
    ],
  },

  {
    id: 'ngu-van-09-mua-xuan-nho-nho',
    subject: 'ngu_van',
    title: 'Mùa xuân nho nhỏ (Thanh Hải) — Chuyển hóa "tôi" sang "ta" & khát vọng dâng hiến',
    grade: 9,
    chapter: 'Thơ Việt Nam sau 1975 — Thanh Hải',
    difficulty: 'co_ban',
    engine_type: 'lit_mindmap_studio',
    scene: 'poem_rhythm',
    summary:
      'Khảo sát nhạc điệu ngũ ngôn mang âm hưởng dân ca xứ Huế (Nam ai, Nam bình), bước chuyển đại từ "tôi" sang "ta" và ước nguyện khiêm nhường hóa thân thành con chim, cành hoa, nốt trầm dâng hiến cho đời.',
    tags: ['mùa xuân nho nhỏ', 'thanh hải', 'dâng hiến', 'ẩn dụ chuyển đổi cảm giác', 'ngũ ngôn'],
    estimated_minutes: 10,
    preset_params: [
      {
        key: 'dai_tu_chu_the',
        label: 'Điểm nhìn đại từ nhân xưng',
        min: 1,
        max: 2,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. "Tôi" (đưa tay tôi hứng — cảm nhận cá nhân trước mùa xuân)' },
          { value: 2, label: '2. "Ta" (Ta làm con chim hót — hòa chung khát vọng cộng đồng)' },
        ],
      },
      {
        key: 'do_khiem_nhuong_dang_hien',
        label: 'Vẻ đẹp khiêm nhường của ước nguyện ("một nốt trầm xao xuyến")',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'am_huong_dan_ca_hue',
        label: 'Độ ngân vang âm hưởng dân ca Huế (Nam ai, Nam bình)',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Điểm nhìn đại từ từ "Tôi" sang "Ta" để thấy ước nguyện dâng hiến không còn là của riêng cá nhân mà là lẽ sống chung của bao thế hệ.',
        check: { param: 'dai_tu_chu_the', op: 'eq', value: 2 },
        hint: 'Chọn "2. Ta" ở menu Điểm nhìn đại từ nhân xưng.',
      },
      {
        id: 's2',
        instruction: 'Tăng Vẻ đẹp khiêm nhường của ước nguyện lên ≥ 8.5 điểm để phân tích ý nghĩa nhan đề sáng tạo "Mùa xuân nho nhỏ".',
        check: { param: 'do_khiem_nhuong_dang_hien', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Vẻ đẹp khiêm nhường ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Phân tích biện pháp ẩn dụ chuyển đổi cảm giác trong hai câu: "Từng giọt long lanh rơi / Tôi đưa tay tôi hứng".',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Sức lan tỏa khát vọng dâng hiến từ cá nhân đến cộng đồng',
          latex: 'D_{\\text{xuân}} = 0.55 \\cdot K_{\\text{khiêm nhường}} + 0.35 \\cdot H_{\\text{dân ca}} + 1.2 \\cdot (P - 1)',
        },
      ],
      readouts: [
        { label: 'Độ lan tỏa lý tưởng sống', expr: '0.55 * do_khiem_nhuong_dang_hien + 0.35 * am_huong_dan_ca_hue + 1.2 * (dai_tu_chu_the - 1)', unit: 'điểm', precision: 2 },
        { label: 'Mức hòa quyện Cá nhân – Cộng đồng', expr: 'clamp(45 * dai_tu_chu_the + 1.0 * do_khiem_nhuong_dang_hien, 20, 100)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'line',
        title: 'Mạch cảm xúc qua 6 khổ thơ Mùa xuân nho nhỏ',
        x_label: 'Khổ thơ (1: Thiên nhiên → 6: Câu hát Nam ai, Nam bình)',
        y_label: 'Cường độ trữ tình & dâng hiến',
        x_min: 1,
        x_max: 6,
        samples: 24,
        series: [
          {
            name: 'Cảm xúc thiết tha yêu đời',
            expr: '0.45 * do_khiem_nhuong_dang_hien + 0.35 * am_huong_dan_ca_hue + 0.45 * x + 0.6 * (dai_tu_chu_the - 1) * step(x - 4)',
            color: '#10B981',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-09-mua-xuan-nho-nho-1',
        question: 'Hình ảnh "Từng giọt long lanh rơi / Tôi đưa tay tôi hứng" ở khổ 1 bài thơ Mùa xuân nho nhỏ sử dụng nghệ thuật nổi bật nào?',
        options: [
          'So sánh trực tiếp tiếng chim với dòng sông xanh xứ Huế',
          'Ẩn dụ chuyển đổi cảm giác: tiếng chim chiền chiện từ âm thanh (thính giác) hóa thành giọt sáng (thị giác) có thể nâng niu hứng lấy (xúc giác)',
          'Phép nói quá nhằm phóng đại lượng mưa xuân trên đất cố đô',
          'Phép tương phản giữa mùa xuân thiên nhiên và mùa đông giá lạnh',
        ],
        answer_index: 1,
        explanation:
          '"Giọt long lanh" vừa có thể hiểu là giọt mưa xuân, giọt sương sớm, nhưng độc đáo nhất là ẩn dụ chuyển đổi cảm giác biến tiếng chim hót thánh thót thành giọt âm thanh hữu hình đọng lại trong lòng bàn tay thi sĩ.',
      },
    ],
  },

  {
    id: 'ngu-van-07-sang-thu',
    subject: 'ngu_van',
    title: 'Sang thu (Hữu Thỉnh) — Cảm nhận giao mùa đa giác quan & triết lí cuối đời',
    grade: 7,
    chapter: 'Thơ hiện đại Việt Nam — Hữu Thỉnh',
    difficulty: 'co_ban',
    engine_type: 'lit_mindmap_studio',
    scene: 'rhetoric_analyzer',
    summary:
      'Phân tích những tín hiệu mong manh tinh tế lúc đất trời chuyển giao từ hạ sang thu (hương ổi, gió se, sương chùng chình, đám mây vắt nửa mình) và tầng nghĩa ẩn dụ sâu lắng ở khổ kết.',
    tags: ['sang thu', 'hữu thỉnh', 'giao mùa', 'ẩn dụ', 'đa giác quan'],
    estimated_minutes: 10,
    preset_params: [
      {
        key: 'kho_giao_mua',
        label: 'Chặng chuyển giao hạ – thu (3 khổ)',
        min: 1,
        max: 3,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: 'Khổ 1: Tín hiệu tinh tế — hương ổi, gió se, sương chùng chình' },
          { value: 2, label: 'Khổ 2: Chuyển biến không gian — sông dềnh dàng, chim vội vã, mây vắt nửa mình' },
          { value: 3, label: 'Khổ 3: Suy ngẫm triết lí — "Sấm cũng bớt bất ngờ / Trên hàng cây đứng tuổi"' },
        ],
      },
      {
        key: 'do_tinh_te_giac_quan',
        label: 'Độ nhạy bén đa giác quan (khứu – xúc – thị giác)',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'tang_nghia_an_du',
        label: 'Độ sâu tầng nghĩa ẩn dụ ("sấm" – "hàng cây đứng tuổi")',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Chặng chuyển giao sang Khổ 2 để phân tích sự đối lập tốc độ giữa "Sông được lúc dềnh dàng" và "Chim bắt đầu vội vã", cùng hình ảnh nhân hóa tuyệt đẹp "Có đám mây mùa hạ / Vắt nửa mình sang thu".',
        check: { param: 'kho_giao_mua', op: 'eq', value: 2 },
        hint: 'Chọn Khổ 2 ở menu Chặng chuyển giao.',
      },
      {
        id: 's2',
        instruction: 'Tăng Độ sâu tầng nghĩa ẩn dụ lên ≥ 8.5 điểm để khám phá lớp nghĩa đời người ở hai câu kết: khi đã từng trải ("đứng tuổi"), con người vững vàng hơn trước những biến động bất thường ("sấm").',
        check: { param: 'tang_nghia_an_du', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Độ sâu tầng nghĩa ẩn dụ ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Giải thích vì sao tác giả dùng từ "phả" ("Hương ổi phả vào trong gió se") và từ "bỗng" mở đầu bài thơ thay vì "bay" hay "tỏa".',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số chuyển hóa từ Cảm giác thiên nhiên đến Triết lí nhân sinh',
          latex: 'I_{\\text{thu}} = 0.5 \\cdot G_{\\text{giác quan}} + 0.5 \\cdot A_{\\text{ẩn dụ}}',
        },
      ],
      readouts: [
        { label: 'Chiều sâu thẩm mĩ bài thơ', expr: '0.5 * do_tinh_te_giac_quan + 0.5 * tang_nghia_an_du', unit: 'điểm', precision: 2 },
        { label: 'Tỉ trọng tầng nghĩa triết lí tại khổ chọn', expr: 'clamp(18 * kho_giao_mua + 4.5 * tang_nghia_an_du, 15, 100)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Phân bố giác quan và biện pháp tu từ trong bài Sang thu',
        x_label: 'Kênh cảm nhận & nghệ thuật',
        y_label: 'Độ nổi bật',
        bars: [
          { label: 'Khứu – Xúc giác (Khổ 1)', expr: 'do_tinh_te_giac_quan', color: '#F59E0B' },
          { label: 'Nhân hóa mây – sương', expr: '0.7 * do_tinh_te_giac_quan + 0.3 * tang_nghia_an_du', color: '#0EA5E9' },
          { label: 'Đối lập dềnh dàng – vội vã', expr: '0.5 * do_tinh_te_giac_quan + 0.4 * tang_nghia_an_du + 0.8', color: '#10B981' },
          { label: 'Ẩn dụ "Hàng cây đứng tuổi"', expr: 'tang_nghia_an_du', color: '#A855F7' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-07-sang-thu-1',
        question: 'Hai câu kết bài thơ Sang thu ("Sấm cũng bớt bất ngờ / Trên hàng cây đứng tuổi") chứa đựng hàm nghĩa ẩn dụ nào?',
        options: [
          'Mùa thu ở đồng bằng Bắc Bộ không bao giờ xuất hiện sấm chớp hay mưa rào',
          'Cây cối càng già thì càng dễ bị gãy đổ khi có cơn giông cuối mùa',
          'Con người khi đã từng trải, chín chắn ("đứng tuổi") sẽ giữ được bản lĩnh vững vàng, điềm tĩnh hơn trước những vang động bất thường ("sấm") của cuộc đời',
          'Lời kêu gọi bảo vệ rừng cây cổ thụ trước biến đổi khí hậu',
        ],
        answer_index: 2,
        explanation:
          'Bên cạnh nghĩa tả thực (cuối hạ đầu thu sấm thưa dần), "sấm" ẩn dụ cho những biến cố bất thường của ngoại cảnh, còn "hàng cây đứng tuổi" ẩn dụ cho con người từng trải, điềm đạm và vững vàng.',
      },
    ],
  },

  // =========================================================================
  // NHÓM 3: TRUYỆN NGẮN, TIỂU THUYẾT, KỊCH & KÝ HIỆN ĐẠI (17 mô phỏng)
  // =========================================================================
  {
    id: 'ngu-van-08-lao-hac',
    subject: 'ngu_van',
    title: 'Lão Hạc (Nam Cao) — Diễn biến tâm lí người nông dân lương thiện & cái chết giữ nhân cách',
    grade: 8,
    chapter: 'Truyện ngắn hiện thực phê phán — Nam Cao',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'narrative_arc',
    summary:
      'Khảo sát bi kịch nghèo đói và vẻ đẹp nhân phẩm cao quý của Lão Hạc qua các nút thắt: dằn vặt khi bán cậu Vàng, gửi mảnh vườn – tiền ma cho ông giáo và chọn cái chết dữ dội bằng bả chó để trọn vẹn lương tâm.',
    tags: ['lão hạc', 'nam cao', 'hiện thực phê phán', 'cậu vàng', 'nhân phẩm', 'lớp 8'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'chang_bi_kich',
        label: 'Chặng diễn biến tâm lí Lão Hạc',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Đắn đo day dứt & quyết định bán cậu Vàng' },
          { value: 2, label: '2. Khóc òa như con nít khi kể chuyện lừa cậu Vàng' },
          { value: 3, label: '3. Gửi 30 đồng bạc + mảnh vườn, từ chối mọi sự giúp đỡ' },
          { value: 4, label: '4. Xin Binh Tư bả chó & cái chết dữ dội giữ trọn nhân cách' },
        ],
      },
      {
        key: 'ap_luc_cai_doi',
        label: 'Áp lực đói nghèo bủa vây nông thôn trước 1945',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'long_tu_trong',
        label: 'Lòng tự trọng & tình phụ tử âm thầm của Lão Hạc',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6.5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Chặng diễn biến sang mục 2 để phân tích đoạn văn miêu tả ngoại hình bộc lộ nội tâm bậc thầy của Nam Cao: "Mặt lão đột nhiên co rúm lại... lão hu hu khóc".',
        check: { param: 'chang_bi_kich', op: 'eq', value: 2 },
        hint: 'Chọn mục 2 ở menu Chặng diễn biến tâm lí.',
      },
      {
        id: 's2',
        instruction: 'Tăng Lòng tự trọng & tình phụ tử lên ≥ 9 điểm để lí giải vì sao Lão Hạc thà chết đau đớn bằng bả chó chứ không phạm vào mảnh vườn của con hay nhờ vả làng xóm.',
        check: { param: 'long_tu_trong', op: 'gte', value: 9 },
        hint: 'Kéo thanh trượt Lòng tự trọng ≥ 9.',
      },
      {
        id: 's3',
        instruction: 'Phân tích vai trò người kể chuyện xưng "tôi" (ông giáo) trong việc tạo sự bất ngờ (nghi ngờ lão theo gót Binh Tư) rồi bùng vỡ sự thấu hiểu đầy xót xa.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Xung đột giữa Áp lực sinh tồn và Lòng tự trọng',
          latex: 'T_{\\text{bi kịch}}(x) = (0.5 \\cdot D + 0.5 \\cdot L) \\cdot (0.45 + 0.16 x)',
        },
      ],
      readouts: [
        { label: 'Cường độ bi kịch tại chặng chọn', expr: '(0.5 * ap_luc_cai_doi + 0.5 * long_tu_trong) * (0.45 + 0.16 * chang_bi_kich)', unit: 'điểm', precision: 2 },
        { label: 'Giá trị nhân phẩm tỏa sáng', expr: 'clamp(0.85 * long_tu_trong + 0.5 * chang_bi_kich, 1, 10)', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'area',
        title: 'Biểu đồ bi kịch đói nghèo và sự tỏa sáng nhân cách Lão Hạc',
        x_label: 'Chặng truyện (1 → 4)',
        y_label: 'Cường độ tâm lí',
        x_min: 1,
        x_max: 4,
        samples: 24,
        series: [
          {
            name: 'Đỉnh điểm đau đớn & giằng xé',
            expr: '(0.5 * ap_luc_cai_doi + 0.5 * long_tu_trong) * (0.45 + 0.16 * x)',
            color: '#E11D48',
          },
          {
            name: 'Vẻ đẹp lương thiện & tự trọng',
            expr: '0.7 * long_tu_trong + 0.55 * x',
            color: '#10B981',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-08-lao-hac-1',
        question: 'Vì sao Lão Hạc lại chọn cái chết dữ dội bằng bả chó chứ không bán mảnh vườn lấy tiền sống qua ngày?',
        options: [
          'Vì lão muốn giữ trọn mảnh vườn cho con trai đi đồn điền cao su trở về, không muốn làm phiền hàng xóm và tự trừng phạt mình vì đã lỡ lừa bán cậu Vàng',
          'Vì mảnh vườn quá cằn cỗi không ai trong làng đồng ý mua lại',
          'Vì lão muốn theo Binh Tư đi trộm chó nhưng không thành công',
          'Vì ông giáo từ chối không cho lão vay thêm tiền để sinh sống',
        ],
        answer_index: 0,
        explanation:
          'Cái chết bằng bả chó vừa là đỉnh điểm bi kịch bế tắc của người nông dân trước 1945, vừa tôn vinh tình thương con vô bờ bến, lòng tự trọng cao quý và lương tâm trong sạch của Lão Hạc.',
      },
    ],
  },

  {
    id: 'ngu-van-08-tat-den',
    subject: 'ngu_van',
    title: 'Tắt đèn — Tức nước vỡ bờ (Ngô Tất Tố) — Nấc thang xung đột & sức phản kháng chị Dậu',
    grade: 8,
    chapter: 'Tiểu thuyết hiện thực phê phán — Ngô Tất Tố',
    difficulty: 'co_ban',
    engine_type: 'lit_mindmap_studio',
    scene: 'narrative_arc',
    summary:
      'Phân tích nghệ thuật dẫn dắt xung đột theo quy luật "có áp bức, có đấu tranh" qua cách chuyển đổi thái độ và xưng hô của chị Dậu từ nhún nhường ("cháu – ông") đến phản kháng quyết liệt ("bà – mày").',
    tags: ['tắt đèn', 'tức nước vỡ bờ', 'ngô tất tố', 'chị dậu', 'xung đột'],
    estimated_minutes: 10,
    preset_params: [
      {
        key: 'nac_thang_xung_dot',
        label: 'Nấc thang xung đột và chuyển đổi xưng hô',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Nhún nhường van xin ("Cháu van ông, nhà cháu vừa mới tỉnh")' },
          { value: 2, label: '2. Lý lẽ ngang hàng ("Chồng tôi đau ốm, ông không được phép hành hạ!")' },
          { value: 3, label: '3. Cảnh cáo nghiến răng ("Mày trói ngay chồng bà đi, bà cho mày xem!")' },
          { value: 4, label: '4. Vùng lên quật ngã cai lệ & người nhà lí trưởng ("Tức nước vỡ bờ")' },
        ],
      },
      {
        key: 'muc_bao_nguoc_cai_le',
        label: 'Độ hung hãn tàn bạo của cai lệ – chế độ sưu thuế',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'suc_manh_tinh_thuong',
        label: 'Sức mạnh tình yêu chồng & phản kháng tiềm tàng của chị Dậu',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Nấc thang xung đột lên mức 3 rồi mức 4 để quan sát quá trình thay đổi đại từ xưng hô cực kì sắc bén của chị Dậu: "cháu – ông" → "tôi – ông" → "bà – mày".',
        check: { param: 'nac_thang_xung_dot', op: 'eq', value: 4 },
        hint: 'Chọn mục 4 ở menu Nấc thang xung đột.',
      },
      {
        id: 's2',
        instruction: 'Tăng Sức mạnh tình yêu chồng & phản kháng lên ≥ 8.5 điểm để thấy sức khỏe phi thường quật ngã hai tên tay sai bắt nguồn từ lòng yêu thương và sự dồn nén tới cực điểm.',
        check: { param: 'suc_manh_tinh_thuong', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Sức mạnh tình yêu chồng ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Giải thích vì sao nhan đề đoạn trích "Tức nước vỡ bờ" khái quát chính xác quy luật xã hội nông thôn Việt Nam trước Cách mạng tháng Tám.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Áp suất dồn nén đến điểm "vỡ bờ" trong đoạn trích',
          latex: 'F_{\\text{phản kháng}}(x) = 0.45 \\cdot B_{\\text{áp bức}} + 0.55 \\cdot S_{\\text{chị Dậu}} \\cdot \\left(\\frac{x}{4}\\right)^2',
        },
      ],
      readouts: [
        { label: 'Cường độ bùng nổ hiện tại', expr: '0.45 * muc_bao_nguoc_cai_le + 0.55 * suc_manh_tinh_thuong * (nac_thang_xung_dot / 4)^2 * 2', unit: 'điểm', precision: 2 },
        { label: 'Mức vượt ngưỡng chịu đựng', expr: 'clamp(22 * nac_thang_xung_dot + 1.5 * muc_bao_nguoc_cai_le, 15, 100)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'line',
        title: 'Đường cong leo thang xung đột dẫn tới khoảnh khắc "Tức nước vỡ bờ"',
        x_label: 'Nấc thang xung đột (1 → 4)',
        y_label: 'Cường độ áp bức & phản kháng',
        x_min: 1,
        x_max: 4,
        samples: 24,
        series: [
          {
            name: 'Sức phản kháng chị Dậu',
            expr: '1.2 + 0.9 * suc_manh_tinh_thuong * ((x - 1) / 3)^1.7',
            color: '#E11D48',
          },
          {
            name: 'Thế áp bức của cai lệ',
            expr: '0.8 * muc_bao_nguoc_cai_le * (1 - 0.55 * step(x - 3.6))',
            color: '#F59E0B',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-08-tat-den-1',
        question: 'Sự biến đổi liên tiếp trong cách xưng hô của chị Dậu trước tên cai lệ ("cháu – ông" → "tôi – ông" → "bà – mày") có ý nghĩa nghệ thuật gì?',
        options: [
          'Chứng tỏ chị Dậu là người nóng nảy, thiếu lễ phép từ ban đầu',
          'Chỉ là lỗi thống nhất lời thoại của nhân vật trong lúc hỗn loạn',
          'Thể hiện sự phục tùng tuyệt đối của người nông dân trước chính quyền thực dân phong kiến',
          'Khắc họa chân thực diễn biến tâm lí hợp quy luật: từ nhẫn nhục van xin sang đứng thẳng đấu lí và cuối cùng đứng trên đầu thù vùng lên phản kháng tự phát',
        ],
        answer_index: 3,
        explanation:
          'Ngô Tất Tố miêu tả tâm lí nhân vật vô cùng sắc sảo: chị Dậu vốn hiền lành cam chịu, nhưng chính sự tàn bạo dồn đến đường cùng của cai lệ đã đánh thức sức mạnh phản kháng mãnh liệt bên trong chị.',
      },
    ],
  },

  {
    id: 'ngu-van-11-chi-pheo',
    subject: 'ngu_van',
    title: 'Chí Phèo (Nam Cao) — Bi kịch tha hóa, bát cháo hành & cấu trúc vòng tròn',
    grade: 11,
    chapter: 'Truyện ngắn hiện thực xuất sắc — Nam Cao',
    difficulty: 'nang_cao',
    engine_type: 'lit_mindmap_studio',
    scene: 'character_web',
    summary:
      'Phân tích kiệt tác Chí Phèo qua mạng lưới nhân vật làng Vũ Đại (Bá Kiến – Chí Phèo – Thị Nở – bà cô Thị Nở), chi tiết bát cháo hành đánh thức nhân tính và bi kịch bị cự tuyệt quyền làm người.',
    tags: ['chí phèo', 'nam cao', 'bá kiến', 'thị nở', 'bát cháo hành', 'tha hóa', 'lớp 11'],
    estimated_minutes: 15,
    preset_params: [
      {
        key: 'chang_doi_chi',
        label: 'Chặng số phận Chí Phèo',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Anh canh điền hiền lành lương thiện bị đẩy vào tù' },
          { value: 2, label: '2. "Con quỷ dữ làng Vũ Đại" — rạch mặt ăn vạ, tay sai Bá Kiến' },
          { value: 3, label: '3. Gặp Thị Nở & bát cháo hành — thức tỉnh khát vọng lương thiện' },
          { value: 4, label: '4. Bị bà cô cự tuyệt — đâm chết Bá Kiến & tự sát ("Ai cho tao lương thiện?")' },
        ],
      },
      {
        key: 'suc_am_bat_chao_hanh',
        label: 'Sức cảm hóa của tình người (bát cháo hành Thị Nở)',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
      {
        key: 'dinh_kien_lang_vu_dai',
        label: 'Áp lực định kiến xã hội & thủ đoạn Bá Kiến',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6.5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Chặng số phận sang mục 3 (Gặp Thị Nở & bát cháo hành) để thấy âm thanh đời thường (tiếng chim hót, tiếng anh thuyền chài gõ mái chèo, tiếng cười nói đi chợ) lần đầu vọng vào tâm hồn Chí Phèo.',
        check: { param: 'chang_doi_chi', op: 'eq', value: 3 },
        hint: 'Chọn mục 3 ở menu Chặng số phận Chí Phèo.',
      },
      {
        id: 's2',
        instruction: 'Tăng Sức cảm hóa của bát cháo hành lên ≥ 8.5 điểm để đối chiếu ánh sáng nhân tính vừa bừng lên với bi kịch bị xã hội cự tuyệt ở chặng 4.',
        check: { param: 'suc_am_bat_chao_hanh', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Sức cảm hóa bát cháo hành ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Phân tích ý nghĩa kết cấu đầu cuối tương ứng (hình ảnh cái lò gạch cũ bỏ không ở đầu và cuối truyện): vòng luẩn quẩn nào của xã hội cũ được Nam Cao cảnh báo?',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số đối kháng Nhân tính – Định kiến làng Vũ Đại',
          latex: 'N_{\\text{chí}} = 0.55 \\cdot C_{\\text{cháo hành}} - 0.35 \\cdot D_{\\text{định kiến}} + 5.0',
        },
      ],
      readouts: [
        { label: 'Mức độ thức tỉnh nhân tính', expr: 'clamp(0.55 * suc_am_bat_chao_hanh + 2.5 * step(0.5 - abs(chang_doi_chi - 3)) - 0.25 * dinh_kien_lang_vu_dai + 2.5, 0.5, 10)', unit: 'điểm', precision: 2 },
        { label: 'Cường độ bi kịch bị cự tuyệt', expr: 'clamp(0.6 * dinh_kien_lang_vu_dai + 0.4 * suc_am_bat_chao_hanh * step(chang_doi_chi - 3.5), 1, 10)', unit: 'điểm', precision: 2 },
      ],
      chart: {
        kind: 'bar',
        title: 'Lực tương tác trong mạng lưới nhân vật làng Vũ Đại',
        x_label: 'Nhân vật / Thế lực',
        y_label: 'Cường độ tác động lên Chí Phèo',
        bars: [
          { label: 'Bá Kiến (Thống trị)', expr: 'dinh_kien_lang_vu_dai', color: '#EF4444' },
          { label: 'Thị Nở (Cầu nối thiện)', expr: 'suc_am_bat_chao_hanh', color: '#10B981' },
          { label: 'Bà cô Thị Nở (Định kiến)', expr: '0.85 * dinh_kien_lang_vu_dai', color: '#F59E0B' },
          { label: 'Khát vọng lương thiện', expr: '0.5 * suc_am_bat_chao_hanh + 1.2 * chang_doi_chi', color: '#6366F1' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-11-chi-pheo-1',
        question: 'Bi kịch đau đớn nhất và giàu giá trị nhân đạo nhất trong cuộc đời Chí Phèo theo cách nhìn của Nam Cao là gì?',
        options: [
          'Bi kịch nghèo đói không có nhà cửa, phải sống trong túp lều bên bờ sông',
          'Bi kịch bị xã hội cự tuyệt quyền làm người lương thiện ngay khi khát vọng hoàn lương trong hắn vừa mãnh liệt thức tỉnh',
          'Bi kịch bị nhà tù thực dân làm thay đổi dung mạo bên ngoài',
          'Bi kịch thua kém về địa vị trước thế lực nhà cụ Bá Kiến',
        ],
        answer_index: 1,
        explanation:
          'Bị tha hóa thành quỷ dữ đã đau đớn, nhưng đau đớn gấp bội là khi Chí Phèo nhận ra mình là con người, khao khát làm hòa với mọi người lại bị chính định kiến xã hội (qua lời bà cô Thị Nở) đóng sập cánh cửa hoàn lương.',
      },
    ],
  },

  {
    id: 'ngu-van-11-hai-dua-tre',
    subject: 'ngu_van',
    title: 'Hai đứa trẻ (Thạch Lam) — Truyện không có cốt truyện, nhịp đợi tàu đêm & sáng – tối',
    grade: 11,
    chapter: 'Truyện ngắn lãng mạn – trữ tình — Thạch Lam',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'narrative_arc',
    summary:
      'Phân tích phong cách truyện ngắn giàu chất thơ của Thạch Lam: nhịp thời gian phố huyện trôi chậm từ chiều tàn đến đêm khuya, hệ thống tương phản ánh sáng – bóng tối và ý nghĩa biểu tượng chuyến tàu đêm đi qua.',
    tags: ['hai đứa trẻ', 'thạch lam', 'chuyến tàu đêm', 'ánh sáng bóng tối', 'phố huyện', 'lớp 11'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'thoi_khac_pho_huyen',
        label: 'Dòng thời gian phố huyện',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Chiều tàn — tiếng trống thu không, chợ tàn, lũ trẻ nhặt rác' },
          { value: 2, label: '2. Đêm buông — tối hết cả, ngọn đèn hột vịt chị Tí leo lét' },
          { value: 3, label: '3. Khoảnh khắc đoàn tàu Hà Nội rực sáng lướt qua phố huyện' },
          { value: 4, label: '4. Sau khi tàu khuất — bóng tối mênh mông trở lại, Liên chìm vào giấc ngủ' },
        ],
      },
      {
        key: 'cuong_do_anh_sang_tau',
        label: 'Độ rực rỡ của chuyến tàu đêm Hà Nội',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'noi_buon_mo_ho',
        label: 'Độ lắng sâu của nỗi buồn man mác và niềm khắc khoải đổi đời',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Dòng thời gian sang mục 3 (Khoảnh khắc đoàn tàu rực sáng) để thấy đỉnh sáng bừng lên ngắn ngủi giữa màn đêm dày đặc của phố huyện nghèo.',
        check: { param: 'thoi_khac_pho_huyen', op: 'eq', value: 3 },
        hint: 'Chọn mục 3 ở menu Dòng thời gian phố huyện.',
      },
      {
        id: 's2',
        instruction: 'Tăng Độ rực rỡ chuyến tàu lên ≥ 8.5 điểm để đối chiếu ánh sáng đoàn tàu (kí ức Hà Nội, thế giới sôi động) với quầng sáng nhỏ bé của ngọn đèn chị Tí.',
        check: { param: 'cuong_do_anh_sang_tau', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Độ rực rỡ chuyến tàu ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Giải thích vì sao chị em Liên đêm nào cũng cố thức đợi tàu dù không còn hi vọng bán thêm được hàng.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Xung ánh sáng giữa màn đêm phố huyện',
          latex: 'L(x) = 1.6 + 0.85 \\cdot A_{\\text{tàu}} \\cdot \\exp\\!\\left(-3.2(x - 3)^2\\right) + 1.8 \\cdot \\exp\\!\\left(-1.2(x - 1)^2\\right)',
        },
      ],
      readouts: [
        { label: 'Cường độ ánh sáng tại thời khắc chọn', expr: '1.6 + 0.85 * cuong_do_anh_sang_tau * exp(-3.2 * (thoi_khac_pho_huyen - 3)^2) + 1.8 * exp(-1.2 * (thoi_khac_pho_huyen - 1)^2)', unit: 'đv sáng', precision: 2 },
        { label: 'Độ tương phản Sáng – Tối', expr: 'clamp(cuong_do_anh_sang_tau * 0.65 + noi_buon_mo_ho * 0.35, 1, 10)', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'area',
        title: 'Đồ thị Ánh sáng và Bóng tối từ chiều tàn đến sau chuyến tàu đêm',
        x_label: 'Thời khắc phố huyện (1: Chiều → 3: Tàu qua → 4: Đêm khuya)',
        y_label: 'Cường độ ánh sáng & hi vọng',
        x_min: 1,
        x_max: 4,
        samples: 36,
        series: [
          {
            name: 'Cường độ ánh sáng',
            expr: '1.6 + 0.85 * cuong_do_anh_sang_tau * exp(-3.2 * (x - 3)^2) + 1.8 * exp(-1.2 * (x - 1)^2)',
            color: '#F59E0B',
          },
          {
            name: 'Độ dày đặc bóng tối',
            expr: 'clamp(3 + 0.65 * noi_buon_mo_ho * (1 - exp(-1.1 * (x - 1)^2)) - 0.45 * cuong_do_anh_sang_tau * exp(-3.2 * (x - 3)^2), 1, 10)',
            color: '#6366F1',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-11-hai-dua-tre-1',
        question: 'Hình ảnh chuyến tàu đêm rực sáng đi qua phố huyện có ý nghĩa tinh thần sâu sắc nào đối với chị em Liên và An?',
        options: [
          'Đem lại nguồn thu nhập lớn giúp gia đình Liên thoát khỏi cảnh nghèo khó',
          'Gây tiếng ồn phá vỡ sự yên bình vốn có của phố huyện về đêm',
          'Là hoạt động duy nhất của thế giới khác giàu ánh sáng và sức sống, khơi gợi kí ức Hà Nội êm đềm và thắp lên khát khao mơ hồ về một cuộc đời tươi sáng hơn',
          'Báo hiệu ngày chị em Liên sắp được mẹ đưa trở lại sinh sống tại Hà Nội',
        ],
        answer_index: 2,
        explanation:
          'Với Liên và An, chuyến tàu đêm không mang ý nghĩa mưu sinh mà mang giá trị tinh thần: đó là sợi dây nối với quá khứ tươi đẹp và là biểu tượng cho ước mơ thoát khỏi cuộc sống quẩn quanh, tăm tối nơi phố huyện.',
      },
    ],
  },

  {
    id: 'ngu-van-10-chu-nguoi-tu-tu',
    subject: 'ngu_van',
    title: 'Chữ người tử tù (Nguyễn Tuân) — Cảnh cho chữ "xưa nay chưa từng có" & Huấn Cao – Quản ngục',
    grade: 10,
    chapter: 'Truyện ngắn lãng mạn — Nguyễn Tuân',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'character_web',
    summary:
      'Khám phá tình huống truyện độc đáo giữa hai kẻ thù trên bình diện xã hội nhưng là tri âm trên bình diện nghệ thuật (Huấn Cao – Viên quản ngục) và sự đảo ngược vị thế ngoạn mục trong cảnh cho chữ.',
    tags: ['chữ người tử tù', 'nguyễn tuân', 'huấn cao', 'quản ngục', 'cảnh cho chữ', 'lớp 10'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'tuong_phan_anh_sang',
        label: 'Độ tương phản Ánh sáng đuốc – Bóng tối ngục tù',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'thien_luong_quan_nguc',
        label: 'Tấm lòng "biệt nhỡn liên tài" & thiên lương của Quản ngục',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
      {
        key: 'dao_nguoc_vi_the',
        label: 'Kích hoạt khoảnh khắc cảnh cho chữ (đảo ngược vị thế Ngục quan – Tử tù)',
        min: 0,
        max: 1,
        step: 1,
        default: 0,
        kind: 'toggle',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Bật công tắc Khoảnh khắc cảnh cho chữ để quan sát sự đảo ngược vị thế: người tử tù cổ đeo gông lại uy nghi khuyên bảo, còn người nắm quyền cai ngục lại khúm núm vái lạy "Kẻ mê muội này xin bái lĩnh".',
        check: { param: 'dao_nguoc_vi_the', op: 'eq', value: 1 },
        hint: 'Đánh dấu vào ô Kích hoạt khoảnh khắc cảnh cho chữ.',
      },
      {
        id: 's2',
        instruction: 'Tăng Tấm lòng "biệt nhỡn liên tài" của Quản ngục lên ≥ 8.5 điểm để hiểu vì sao Huấn Cao cảm động thốt lên "Thiếu chút nữa ta đã phụ mất một tấm lòng trong thiên hạ".',
        check: { param: 'thien_luong_quan_nguc', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Tấm lòng biệt nhỡn liên tài ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Phân tích lời khuyên cuối cùng của Huấn Cao dành cho quản ngục về mối quan hệ giữa cái Đẹp (chữ vuông tươi tắn) và cái Thiện (thiên lương trong sạch).',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số chiến thắng của Cái Đẹp – Thiên lương',
          latex: 'V_{\\text{đẹp}} = 0.45 \\cdot A_{\\text{tương phản}} + 0.55 \\cdot T_{\\text{thiên lương}} + 1.8 \\cdot D_{\\text{cho chữ}}',
        },
      ],
      readouts: [
        { label: 'Sức tỏa sáng cái Đẹp', expr: '0.45 * tuong_phan_anh_sang + 0.55 * thien_luong_quan_nguc + 1.8 * dao_nguoc_vi_the', unit: 'điểm', precision: 2 },
        { label: 'Vị thế tinh thần Huấn Cao', expr: '7.0 + 3.0 * dao_nguoc_vi_the', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'bar',
        title: 'Tương quan các giá trị trong cảnh cho chữ "xưa nay chưa từng có"',
        x_label: 'Giá trị thẩm mĩ – đạo đức',
        y_label: 'Cường độ tỏa sáng',
        bars: [
          { label: 'Tài hoa Huấn Cao', expr: '0.6 * tuong_phan_anh_sang + 3.5 + 0.8 * dao_nguoc_vi_the', color: '#F59E0B' },
          { label: 'Khí phách hiên ngang', expr: '0.5 * tuong_phan_anh_sang + 3.8 + 1.2 * dao_nguoc_vi_the', color: '#E11D48' },
          { label: 'Thiên lương Quản ngục', expr: 'thien_luong_quan_nguc', color: '#10B981' },
          { label: 'Tương phản Sáng – Tối', expr: 'tuong_phan_anh_sang', color: '#A855F7' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-10-chu-nguoi-tu-tu-1',
        question: 'Vì sao Nguyễn Tuân gọi cảnh Huấn Cao cho chữ viên quản ngục là "một cảnh tượng xưa nay chưa từng có"?',
        options: [
          'Vì nghệ thuật thư pháp cao quý lại diễn ra trong buồng giam ẩm ướt tối tăm vào đêm trước ngày xử trảm, nơi tử tù đeo gông trở thành người ban phát cái Đẹp và khuyên răn viên quan coi ngục',
          'Vì Huấn Cao viết chữ bằng mực đỏ thay vì mực tàu đen truyền thống',
          'Vì viên quản ngục đã tổ chức vượt ngục để giải cứu Huấn Cao ngay trong đêm',
          'Vì đây là lần đầu tiên Huấn Cao chấp nhận bán chữ lấy vàng bạc',
        ],
        answer_index: 0,
        explanation:
          'Mọi chuẩn mực thông thường đều bị đảo ngược ngoạn mục: không gian (nhà tù bẩn thỉu thay cho thư phòng), thời gian (đêm cuối trước khi ra pháp trường) và vị thế (tử tù uy nghi, cai ngục khúm núm) — qua đó tôn vinh sự bất tử của Cái Đẹp và Thiên lương.',
      },
    ],
  },

  {
    id: 'ngu-van-11-so-do',
    subject: 'ngu_van',
    title: 'Số đỏ — Hạnh phúc của một tang gia (Vũ Trọng Phụng) — Mạng lưới trào phúng & nghịch lí',
    grade: 11,
    chapter: 'Tiểu thuyết trào phúng — Vũ Trọng Phụng',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'character_web',
    summary:
      'Phân tích nghệ thuật xây dựng tình huống nghịch lí ngay từ nhan đề, bức tranh biếm họa từng thành viên đại gia đình cụ cố Hồng và đám ma "to tát" phơi bày bản chất giả dối của xã hội thượng lưu Âu hóa rởm.',
    tags: ['số đỏ', 'hạnh phúc của một tang gia', 'vũ trọng phụng', 'xuân tóc đỏ', 'trào phúng', 'lớp 11'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'nhom_nhan_vat_trao_phung',
        label: 'Tiêu điểm chân dung biếm họa trong tang gia',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Cụ cố Hồng — mơ được mặc áo xô gai ho khạc "Biết rồi, khổ lắm..."' },
          { value: 2, label: '2. Vợ chồng Văn Minh — mừng chúc thư đi vào thực hành & mốt "ngây thơ"' },
          { value: 3, label: '3. Cô Tuyết & Cậu Tú Tân — diện y phục hở hang & sốt ruột chụp ảnh' },
          { value: 4, label: '4. Phán mọc sừng & Xuân Tóc Đỏ — màn kịch "hứt! hứt!" & công trạng giết cụ cố' },
        ],
      },
      {
        key: 'cuong_do_nghich_ly',
        label: 'Độ sắc nhọn của mâu thuẫn trào phúng (Tang gia ↔ Hạnh phúc)',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'muc_do_phong_dai_cham_biem',
        label: 'Mức độ phóng đại & giễu nhại đám ma kiểu Âu – Ta hỗn tạp',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Tiêu điểm chân dung sang mục 4 (Phán mọc sừng & Xuân Tóc Đỏ) để phân tích chi tiết đắt giá nhất kết thúc đoạn trích: vừa khóc "Hứt! Hứt!" vừa dúi tờ giấy bạc năm đồng gấp tư.',
        check: { param: 'nhom_nhan_vat_trao_phung', op: 'eq', value: 4 },
        hint: 'Chọn mục 4 ở menu Tiêu điểm chân dung biếm họa.',
      },
      {
        id: 's2',
        instruction: 'Tăng Độ sắc nhọn mâu thuẫn trào phúng lên ≥ 8.5 điểm để phân tích cái cười ra nước mắt của Vũ Trọng Phụng trước sự suy đồi đạo đức gia đình tư sản thành thị.',
        check: { param: 'cuong_do_nghich_ly', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Độ sắc nhọn mâu thuẫn ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Giải thích câu văn châm biếm kinh điển của Vũ Trọng Phụng: "Thật là một đám ma to tát có thể làm cho người chết nằm trong quan tài cũng phải mỉm cười sung sướng, nếu không gật gù cái đầu...".',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Sức công phá tiếng cười trào phúng Số đỏ',
          latex: 'S_{\\text{trào phúng}} = 0.55 \\cdot N_{\\text{nghịch lí}} + 0.45 \\cdot P_{\\text{giễu nhại}}',
        },
      ],
      readouts: [
        { label: 'Sức châm biếm tổng hợp', expr: '0.55 * cuong_do_nghich_ly + 0.45 * muc_do_phong_dai_cham_biem', unit: 'điểm', precision: 2 },
        { label: 'Mức độ giả dối đạo đức phơi bày', expr: 'clamp(60 + 3.5 * cuong_do_nghich_ly, 50, 100)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Mức độ "sung sướng" nghịch lí của các nhân vật trong tang gia',
        x_label: 'Nhóm nhân vật',
        y_label: 'Độ giả tạo & ích kỉ',
        bars: [
          { label: 'Cụ cố Hồng', expr: '0.8 * cuong_do_nghich_ly + 1.5', color: '#F59E0B' },
          { label: 'Vợ chồng Văn Minh', expr: '0.7 * cuong_do_nghich_ly + 0.3 * muc_do_phong_dai_cham_biem', color: '#EF4444' },
          { label: 'Tuyết & Tú Tân', expr: '0.85 * muc_do_phong_dai_cham_biem + 1.0', color: '#EC4899' },
          { label: 'Phán & Xuân Tóc Đỏ', expr: '0.55 * cuong_do_nghich_ly + 0.55 * muc_do_phong_dai_cham_biem', color: '#A855F7' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-11-so-do-1',
        question: 'Biện pháp nghệ thuật xuyên suốt tạo nên tiếng cười châm biếm sâu cay ngay từ nhan đề "Hạnh phúc của một tang gia" là gì?',
        options: [
          'Bút pháp ước lệ tượng trưng theo truyền thống văn học trung đại',
          'Giọng điệu trữ tình thương cảm nhằm an ủi nỗi đau mất người thân',
          'Nhân hóa các sự vật trong đám tang để tạo không khí kì ảo',
          'Nghệ thuật xây dựng mâu thuẫn nghịch lí trào phúng: sự kiện đáng lẽ đau buồn (tang gia) lại trở thành dịp vui mừng thỏa mãn dục vọng ích kỉ của cả đại gia đình',
        ],
        answer_index: 3,
        explanation:
          'Cụm từ "Hạnh phúc" đặt cạnh "tang gia" phơi bày bản chất vô đạo đức, hám danh, hám lợi của giới thượng lưu rởm đời thời "Âu hóa" — ai cũng mong cụ cố tổ chết sớm để chia gia tài và khoe khoang.',
      },
    ],
  },

  {
    id: 'ngu-van-09-lang',
    subject: 'ngu_van',
    title: 'Làng (Kim Lân) — Tình huống tin làng Chợ Dầu theo giặc & chuyển biến tâm lí ông Hai',
    grade: 9,
    chapter: 'Truyện ngắn kháng chiến chống Pháp — Kim Lân',
    difficulty: 'co_ban',
    engine_type: 'lit_mindmap_studio',
    scene: 'narrative_arc',
    summary:
      'Phân tích tình huống truyện thử thách gay gắt của Kim Lân khi ông Hai nghe tin dữ làng Chợ Dầu theo Tây, cuộc đấu tranh nội tâm "Làng thì yêu thật, nhưng làng theo Tây mất rồi thì phải thù" và niềm vui vỡ òa khi tin được cải chính.',
    tags: ['làng', 'kim lân', 'ông hai', 'tình yêu làng', 'tình yêu nước', 'lớp 9'],
    estimated_minutes: 11,
    preset_params: [
      {
        key: 'giai_doan_ong_hai',
        label: 'Chặng diễn biến tâm lí ông Hai',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Tự hào khoe làng Chợ Dầu ở nơi tản cư' },
          { value: 2, label: '2. Nghe tin đồn làng theo giặc — "cổ ông lão nghẹn ắng hẳn lại"' },
          { value: 3, label: '3. Mấy ngày tủi hổ, trò chuyện cùng con út ("Ủng hộ Cụ Hồ Chí Minh")' },
          { value: 4, label: '4. Tin cải chính — khoe Tây đốt nhẵn nhà mình trong niềm vui rạng rỡ' },
        ],
      },
      {
        key: 'tinh_yeu_lang',
        label: 'Độ sâu tình yêu làng Chợ Dầu truyền thống',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6.5,
      },
      {
        key: 'tinh_yeu_nuoc_khang_chien',
        label: 'Ý thức công dân & tình yêu nước kháng chiến',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Chặng diễn biến sang mục 3 (Trò chuyện cùng con út) để thấy tình yêu nước đã rộng lớn hơn và bao trùm lên tình yêu làng: "Làng thì yêu thật, nhưng làng theo Tây mất rồi thì phải thù".',
        check: { param: 'giai_doan_ong_hai', op: 'eq', value: 3 },
        hint: 'Chọn mục 3 ở menu Chặng diễn biến tâm lí.',
      },
      {
        id: 's2',
        instruction: 'Tăng Ý thức công dân & tình yêu nước lên ≥ 9 điểm để lí giải nghịch lí cảm động ở chặng 4: ông Hai vui sướng đi khoe nhà mình bị Tây đốt nhẵn.',
        check: { param: 'tinh_yeu_nuoc_khang_chien', op: 'gte', value: 9 },
        hint: 'Kéo thanh trượt Tình yêu nước kháng chiến ≥ 9.',
      },
      {
        id: 's3',
        instruction: 'Phân tích nghệ thuật miêu tả độc thoại nội tâm và ngôn ngữ khẩu ngữ nông dân sinh động của Kim Lân qua tiếng "Chao ôi!", "Nắng này là bỏ mẹ chúng nó!".',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Đường cong tâm trạng ông Hai qua biến cố tin đồn',
          latex: 'M(x) = 0.5 \\cdot L + 0.5 \\cdot N - 5.2 \\cdot \\exp\\!\\left(-1.4(x - 2.3)^2\\right)',
        },
      ],
      readouts: [
        { label: 'Trạng thái tinh thần ông Hai', expr: 'clamp(0.5 * tinh_yeu_lang + 0.5 * tinh_yeu_nuoc_khang_chien - 5.2 * exp(-1.4 * (giai_doan_ong_hai - 2.3)^2), 0.5, 10)', unit: 'điểm', precision: 2 },
        { label: 'Độ hòa quyện Yêu làng – Yêu nước', expr: '0.4 * tinh_yeu_lang + 0.6 * tinh_yeu_nuoc_khang_chien', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'area',
        title: 'Biểu đồ tâm trạng ông Hai từ Tự hào → Suy sụp → Thăng hoa cải chính',
        x_label: 'Chặng diễn biến (1 → 4)',
        y_label: 'Chỉ số tinh thần',
        x_min: 1,
        x_max: 4,
        samples: 30,
        series: [
          {
            name: 'Tâm trạng ông Hai',
            expr: 'clamp(0.5 * tinh_yeu_lang + 0.5 * tinh_yeu_nuoc_khang_chien - 5.2 * exp(-1.4 * (x - 2.3)^2), 0.5, 10)',
            color: '#10B981',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-09-lang-1',
        question: 'Chi tiết ông Hai vui sướng chạy đi khoe khắp nơi rằng "Tây nó đốt nhà tôi rồi ông chủ ạ. Đốt nhẵn!" thể hiện phẩm chất cao đẹp nào của người nông dân kháng chiến?',
        options: [
          'Sự vô tâm trước tài sản cả đời vợ chồng ông gây dựng',
          'Đặt danh dự trung thành của quê hương và sự nghiệp kháng chiến cao hơn cả tài sản riêng tư của bản thân',
          'Niềm vui vì sắp được chính quyền cấp lại một ngôi nhà mới lớn hơn',
          'Sự nhầm lẫn thông tin do quá xúc động lúc nghe chủ tịch xã báo tin',
        ],
        answer_index: 1,
        explanation:
          'Ngôi nhà bị giặc đốt lại chính là bằng chứng đanh thép nhất rửa sạch tiếng oan cho làng Chợ Dầu. Ông Hai sẵn sàng chấp nhận mất mát vật chất lớn nhất để bảo vệ danh dự quê hương và niềm tin theo kháng chiến.',
      },
    ],
  },

  {
    id: 'ngu-van-09-lang-le-sa-pa',
    subject: 'ngu_van',
    title: 'Lặng lẽ Sa Pa (Nguyễn Thành Long) — Hệ thống điểm nhìn soi chiếu anh thanh niên',
    grade: 9,
    chapter: 'Truyện ngắn xây dựng CNXH — Nguyễn Thành Long',
    difficulty: 'co_ban',
    engine_type: 'lit_mindmap_studio',
    scene: 'character_web',
    summary:
      'Phân tích nghệ thuật khắc họa nhân vật gián tiếp qua mạng lưới điểm nhìn (bác lái xe, ông họa sĩ già, cô kĩ sư trẻ) làm nổi bật vẻ đẹp thầm lặng của anh thanh niên làm công tác khí tượng trên đỉnh Yên Sơn 2600m.',
    tags: ['lặng lẽ sa pa', 'nguyễn thành long', 'anh thanh niên', 'điểm nhìn trần thuật', 'lớp 9'],
    estimated_minutes: 10,
    preset_params: [
      {
        key: 'diem_nhin_nhan_vat',
        label: 'Lăng kính điểm nhìn quan sát anh thanh niên',
        min: 1,
        max: 3,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Bác lái xe (giới thiệu tò mò: "người cô độc nhất thế gian")' },
          { value: 2, label: '2. Ông họa sĩ già (xúc động nghệ thuật, muốn phác họa chân dung)' },
          { value: 3, label: '3. Cô kĩ sư trẻ (bàng hoàng nhận ra ý nghĩa lựa chọn lên Lai Châu)' },
        ],
      },
      {
        key: 'tinh_than_cong_hien',
        label: 'Tinh thần trách nhiệm & cống hiến thầm lặng ("Khi ta làm việc, ta với công việc là đôi")',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6.5,
      },
      {
        key: 'chat_tho_thien_nhien',
        label: 'Chất thơ của thiên nhiên Sa Pa & vườn hoa, sách vở, bó hoa tặng khách',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Lăng kính điểm nhìn sang mục 2 (Ông họa sĩ già) để thấy điểm nhìn nghệ sĩ giúp phát hiện chiều sâu phẩm chất và đặt ra suy ngẫm về sức mạnh – giới hạn của nghệ thuật.',
        check: { param: 'diem_nhin_nhan_vat', op: 'eq', value: 2 },
        hint: 'Chọn mục 2 ở menu Lăng kính điểm nhìn.',
      },
      {
        id: 's2',
        instruction: 'Tăng Tinh thần trách nhiệm & cống hiến lên ≥ 9 điểm để thấy công việc đo gió, đo mưa, đo nắng ở độ cao 2600m dù thầm lặng nhưng vô cùng thiết yếu cho sản xuất và chiến đấu.',
        check: { param: 'tinh_than_cong_hien', op: 'gte', value: 9 },
        hint: 'Kéo thanh trượt Tinh thần trách nhiệm ≥ 9.',
      },
      {
        id: 's3',
        instruction: 'Giải thích vì sao các nhân vật trong Lặng lẽ Sa Pa đều không có tên riêng mà chỉ gọi theo nghề nghiệp, tuổi tác (anh thanh niên, ông họa sĩ, cô kĩ sư, ông kĩ sư vườn rau).',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số lan tỏa vẻ đẹp con người lao động thầm lặng',
          latex: 'I_{\\text{SP}} = 0.6 \\cdot C_{\\text{cống hiến}} + 0.4 \\cdot T_{\\text{chất thơ}}',
        },
      ],
      readouts: [
        { label: 'Sức lan tỏa nhân cách', expr: '0.6 * tinh_than_cong_hien + 0.4 * chat_tho_thien_nhien', unit: 'điểm', precision: 2 },
        { label: 'Độ sâu cảm nhận từ điểm nhìn chọn', expr: 'clamp(5.5 + 1.2 * diem_nhin_nhan_vat + 0.2 * tinh_than_cong_hien, 1, 10)', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'bar',
        title: 'Hệ thống điểm nhìn soi chiếu nhân vật anh thanh niên Sa Pa',
        x_label: 'Nhân vật & Khía cạnh',
        y_label: 'Mức độ soi sáng vẻ đẹp',
        bars: [
          { label: 'Bác lái xe', expr: '0.5 * tinh_than_cong_hien + 0.3 * chat_tho_thien_nhien + 1.0', color: '#0EA5E9' },
          { label: 'Ông họa sĩ già', expr: '0.65 * tinh_than_cong_hien + 0.35 * chat_tho_thien_nhien', color: '#A855F7' },
          { label: 'Cô kĩ sư trẻ', expr: '0.55 * tinh_than_cong_hien + 0.45 * chat_tho_thien_nhien', color: '#EC4899' },
          { label: 'Người lao động gián tiếp', expr: '0.75 * tinh_than_cong_hien + 1.5', color: '#10B981' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-09-lang-le-sa-pa-1',
        question: 'Việc Nguyễn Thành Long không đặt tên riêng cho các nhân vật trong Lặng lẽ Sa Pa mà chỉ gọi là "anh thanh niên", "ông họa sĩ", "cô kĩ sư" có dụng ý nghệ thuật nào?',
        options: [
          'Vì cuộc gặp gỡ diễn ra quá vội vàng trong 30 phút nên họ không kịp hỏi tên nhau',
          'Để giảm bớt tầm quan trọng của từng cá nhân trong cốt truyện',
          'Để khái quát hóa rằng vẻ đẹp lao động hăng say, cống hiến thầm lặng ấy không phải cá biệt mà hiện diện ở rất nhiều con người bình dị trên khắp đất nước',
          'Vì tác giả muốn giữ bí mật nhân thân của các nhân vật có thật ngoài đời',
        ],
        answer_index: 2,
        explanation:
          'Không đặt tên riêng là thủ pháp khái quát hóa tài tình: anh thanh niên khí tượng, ông kĩ sư vườn rau hay cán bộ bản đồ sét là đại diện cho cả một thế hệ con người Việt Nam đang âm thầm cống hiến xây dựng Tổ quốc.',
      },
    ],
  },

  {
    id: 'ngu-van-09-chiec-luoc-nga',
    subject: 'ngu_van',
    title: 'Chiếc lược ngà (Nguyễn Quang Sáng) — Hai tình huống éo le & biểu tượng tình phụ tử',
    grade: 9,
    chapter: 'Truyện ngắn kháng chiến chống Mỹ — Nguyễn Quang Sáng',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'narrative_arc',
    summary:
      'Phân tích hai tình huống truyện éo le đầy kịch tính: bé Thu nhất mực không nhận cha vì vết thẹo chiến tranh rồi bật khóc gọi "Ba!" đúng phút chia tay, và ông Sáu tỉ mỉ khắc chiếc lược ngà nhưng hi sinh trước khi kịp trao con.',
    tags: ['chiếc lược ngà', 'nguyễn quang sáng', 'ông sáu', 'bé thu', 'tình phụ tử', 'lớp 9'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'tinh_huong_truyen',
        label: 'Chặng diễn biến tình huống truyện',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Ba ngày phép — bé Thu hắt trứng cá, không chịu gọi "Ba"' },
          { value: 2, label: '2. Phút chia tay — nghe bà ngoại giải thích vết thẹo, Thu ôm chặt ba' },
          { value: 3, label: '3. Nơi chiến khu — ông Sáu cưa từng chiếc răng lược, khắc dòng chữ yêu thương' },
          { value: 4, label: '4. Trận càn định mệnh — ông Sáu trao lược nhờ bác Ba chuyển cho con gái' },
        ],
      },
      {
        key: 'suc_manh_tinh_cha_con',
        label: 'Cường độ tình phụ tử sâu nặng trong chiến tranh',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6.5,
      },
      {
        key: 'noi_dau_vet_theo_chien_tranh',
        label: 'Mức độ tàn khốc của vết thẹo chiến tranh chia cắt',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Chặng diễn biến sang mục 2 (Phút chia tay) để thấy thái độ bướng bỉnh ban đầu của bé Thu thực chất bắt nguồn từ tình yêu duy nhất dành cho người cha trong tấm ảnh chụp chung với má.',
        check: { param: 'tinh_huong_truyen', op: 'eq', value: 2 },
        hint: 'Chọn mục 2 ở menu Chặng diễn biến tình huống.',
      },
      {
        id: 's2',
        instruction: 'Tăng Cường độ tình phụ tử lên ≥ 9 điểm để cảm nhận tâm huyết của ông Sáu khi khắc dòng chữ "Yêu nhớ tặng Thu con của ba" lên sống lưng chiếc lược ngà.',
        check: { param: 'suc_manh_tinh_cha_con', op: 'gte', value: 9 },
        hint: 'Kéo thanh trượt Cường độ tình phụ tử ≥ 9.',
      },
      {
        id: 's3',
        instruction: 'Phân tích vai trò của ngôi kể thứ nhất (nhân vật bác Ba — người đồng đội chứng kiến toàn bộ câu chuyện) trong việc tạo độ chân thực và chiều sâu xúc động.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Đường cong xúc động qua hai tình huống éo le',
          latex: 'E(x) = 0.55 \\cdot P_{\\text{phụ tử}} \\cdot (0.5 + 0.14 x) + 0.45 \\cdot W_{\\text{chiến tranh}} \\cdot \\exp\\!\\left(-0.8(x - 2.2)^2\\right)',
        },
      ],
      readouts: [
        { label: 'Cường độ xúc động tại chặng chọn', expr: '0.55 * suc_manh_tinh_cha_con * (0.5 + 0.14 * tinh_huong_truyen) + 0.45 * noi_dau_vet_theo_chien_tranh * exp(-0.8 * (tinh_huong_truyen - 2.2)^2)', unit: 'điểm', precision: 2 },
        { label: 'Sức bất diệt của tình phụ tử', expr: '0.75 * suc_manh_tinh_cha_con + 0.25 * noi_dau_vet_theo_chien_tranh', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'area',
        title: 'Biến thiên cảm xúc qua hai đỉnh kịch tính của Chiếc lược ngà',
        x_label: 'Chặng truyện (1 → 4)',
        y_label: 'Cường độ xúc động',
        x_min: 1,
        x_max: 4,
        samples: 28,
        series: [
          {
            name: 'Đỉnh xúc động tình cha con',
            expr: '0.5 * suc_manh_tinh_cha_con + 2.6 * exp(-2.0 * (x - 2)^2) + 2.8 * exp(-1.8 * (x - 4)^2)',
            color: '#EC4899',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-09-chiec-luoc-nga-1',
        question: 'Hành động bé Thu kiên quyết không nhận ông Sáu suốt 3 ngày nghỉ phép, thậm chí hất cái trứng cá ra khỏi bát, bộc lộ bản chất tâm lí nào của cô bé?',
        options: [
          'Tình yêu thương ba sâu sắc, trong sáng và mãnh liệt đến mức bé chỉ công nhận duy nhất hình ảnh người cha không có vết thẹo trong tấm ảnh chụp cùng má',
          'Sự hư hỏng, ngang bướng do thiếu sự dạy dỗ từ người mẹ ở nhà',
          'Sự thờ ơ, vô cảm trước tình cảm gia đình sau nhiều năm xa cách',
          'Nỗi giận dỗi vì ông Sáu không mang quà về cho bé ngay ngày đầu tiên',
        ],
        answer_index: 0,
        explanation:
          'Sự phản ứng quyết liệt của bé Thu hoàn toàn nhất quán với tình yêu cha sâu nặng: khi bà ngoại giải thích vết thẹo do giặc bắn, mọi nghi ngờ lập tức vỡ òa thành tiếng gọi "Ba... a... a... ba!" đầy xúc động.',
      },
    ],
  },

  {
    id: 'ngu-van-12-vo-nhat',
    subject: 'ngu_van',
    title: 'Vợ nhặt (Kim Lân) — Tình huống "nhặt vợ" giữa nạn đói 1945 & Tràng – Thị – bà cụ Tứ',
    grade: 12,
    chapter: 'Truyện ngắn hiện đại Việt Nam — Kim Lân',
    difficulty: 'nang_cao',
    engine_type: 'lit_mindmap_studio',
    scene: 'character_web',
    summary:
      'Phân tích tình huống truyện "vừa bi vừa hài" độc đáo bậc nhất văn học Việt Nam hiện đại: anh cu Tràng nhặt được vợ giữa nạn đói khủng khiếp 1945, phản ứng tâm lí tinh tế của bà cụ Tứ, sự hồi sinh nữ tính của người vợ nhặt và lá cờ đỏ cuối truyện.',
    tags: ['vợ nhặt', 'kim lân', 'tràng', 'bà cụ tứ', 'nạn đói 1945', 'nhân đạo', 'lớp 12'],
    estimated_minutes: 14,
    preset_params: [
      {
        key: 'goc_nhin_nhan_vat',
        label: 'Tâm điểm phân tích trong gia đình Tràng',
        min: 1,
        max: 3,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Anh cu Tràng (từ cộc cằn ngờ nghệch → chín chắn, thấy mình nên người)' },
          { value: 2, label: '2. Người vợ nhặt (từ chao chát liều lĩnh → hiền hậu, đảm đang sáng hôm sau)' },
          { value: 3, label: '3. Bà cụ Tứ (ngạc nhiên → xót thương thấu hiểu → nhen nhóm niềm tin "nồi chè khoán")' },
        ],
      },
      {
        key: 'ap_luc_nan_doi_1945',
        label: 'Bóng tối nạn đói khủng khiếp năm Ất Dậu 1945',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6.5,
      },
      {
        key: 'anh_sang_khat_vong_song',
        label: 'Ánh sáng tình người & khát vọng hạnh phúc – đổi đời',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Tâm điểm phân tích sang mục 3 (Bà cụ Tứ) để quan sát diễn biến tâm lí phức tạp giàu tình mẫu tử: từ ngạc nhiên, lo âu, xót thương "Người ta có gặp bước khó khăn, đói khổ này, người ta mới lấy đến con mình" đến nụ cười đón con dâu.',
        check: { param: 'goc_nhin_nhan_vat', op: 'eq', value: 3 },
        hint: 'Chọn mục 3 ở menu Tâm điểm phân tích.',
      },
      {
        id: 's2',
        instruction: 'Tăng Ánh sáng tình người & khát vọng sống lên ≥ 9 điểm để phân tích chi tiết bữa cơm ngày đói với "nồi chè khoán" (cháo cám) và hình ảnh đám người phá kho thóc Nhật – lá cờ đỏ bay phấp phới.',
        check: { param: 'anh_sang_khat_vong_song', op: 'gte', value: 9 },
        hint: 'Kéo thanh trượt Ánh sáng tình người ≥ 9.',
      },
      {
        id: 's3',
        instruction: 'Phân tích sự đối lập sắc nét về diện mạo và tính cách của người vợ nhặt giữa buổi chiều hôm trước (chợ tỉnh) và buổi sáng hôm sau (sân nhà Tràng).',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số giá trị nhân đạo mới mẻ của Vợ nhặt',
          latex: 'H_{\\text{VN}} = 0.65 \\cdot K_{\\text{khát sống}} + 0.35 \\cdot D_{\\text{hiện thực đói}}',
        },
      ],
      readouts: [
        { label: 'Sức sáng giá trị nhân đạo', expr: '0.65 * anh_sang_khat_vong_song + 0.35 * ap_luc_nan_doi_1945', unit: 'điểm', precision: 2 },
        { label: 'Lực nâng đỡ niềm tin tương lai', expr: 'clamp(anh_sang_khat_vong_song * 10 - ap_luc_nan_doi_1945 * 2 + 20, 15, 100)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Mạng lưới chuyển biến tâm lí & giá trị nhân đạo trong Vợ nhặt',
        x_label: 'Nhân vật & Hình ảnh biểu tượng',
        y_label: 'Cường độ ánh sáng tình người',
        bars: [
          { label: 'Tràng trưởng thành', expr: '0.8 * anh_sang_khat_vong_song + 1.2', color: '#0EA5E9' },
          { label: 'Vợ nhặt hồi sinh', expr: '0.75 * anh_sang_khat_vong_song + 0.2 * ap_luc_nan_doi_1945', color: '#EC4899' },
          { label: 'Bà cụ Tứ bao dung', expr: '0.85 * anh_sang_khat_vong_song + 1.0', color: '#F59E0B' },
          { label: 'Lá cờ đỏ cuối truyện', expr: '0.6 * anh_sang_khat_vong_song + 0.4 * ap_luc_nan_doi_1945', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-12-vo-nhat-1',
        question: 'Hình ảnh "đám người đói và lá cờ đỏ bay phấp phới" hiện lên trong óc Tràng ở câu kết truyện ngắn Vợ nhặt mang ý nghĩa tư tưởng nào?',
        options: [
          'Báo hiệu gia đình Tràng đã chuyển sang sinh sống ở một vùng quê khác',
          'Chỉ là giấc mơ ảo giác do cơn đói hành hạ gây ra cho Tràng',
          'Nhấn mạnh sự bế tắc không lối thoát của người nông dân năm 1945',
          'Mở ra khuynh hướng phát triển tất yếu của hiện thực: từ tự phát khao khát sống, người nông dân đói khổ đang hướng về ánh sáng Cách mạng tháng Tám để tự giải phóng mình',
        ],
        answer_index: 3,
        explanation:
          'Nếu các tác phẩm hiện thực trước 1945 thường khép lại trong bóng tối bế tắc, thì Vợ nhặt mở ra kết thúc tươi sáng bằng hình ảnh đoàn người phá kho thóc Nhật dưới lá cờ Việt Minh, thể hiện niềm tin sâu sắc vào con đường cách mạng.',
      },
    ],
  },

  {
    id: 'ngu-van-12-vo-chong-a-phu',
    subject: 'ngu_van',
    title: 'Vợ chồng A Phủ (Tô Hoài) — Sức sống tiềm tàng của Mị đêm tình mùa xuân & cắt dây trói',
    grade: 12,
    chapter: 'Truyện ngắn Tây Bắc — Tô Hoài',
    difficulty: 'nang_cao',
    engine_type: 'lit_mindmap_studio',
    scene: 'narrative_arc',
    summary:
      'Phân tích hai cao trào thức tỉnh sức sống mãnh liệt của cô Mị: đêm tình mùa xuân vang vọng tiếng sáo gọi bạn yêu và đêm mùa đông cắt dây trói cứu A Phủ rồi cùng chạy thoát khỏi địa ngục trần gian nhà thống lí Pá Tra.',
    tags: ['vợ chồng a phủ', 'tô hoài', 'mị', 'a phủ', 'đêm tình mùa xuân', 'cắt dây trói', 'lớp 12'],
    estimated_minutes: 14,
    preset_params: [
      {
        key: 'chang_thuc_tinh_mi',
        label: 'Chặng diễn biến tâm lí Mị ở Hồng Ngài',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Làm dâu gạt nợ — "lùi lũi như con rùa nuôi trong xó cửa"' },
          { value: 2, label: '2. Đêm tình mùa xuân — tiếng sáo, uống ực từng bát rượu, thắp đèn đi chơi' },
          { value: 3, label: '3. Đêm mùa đông bên bếp lửa — thấy "dòng nước mắt lấp lánh bò xuống hai hõm má"' },
          { value: 4, label: '4. Cắt dây mây cứu A Phủ & chạy theo: "A Phủ cho tôi đi! Ở đây thì chết mất!"' },
        ],
      },
      {
        key: 'am_vang_tieng_sao',
        label: 'Sức lay động của tiếng sáo mùa xuân & hồi ức tuổi trẻ',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'dong_cam_giot_nuoc_mat',
        label: 'Sức đánh thức từ giọt nước mắt A Phủ & tình thương người cùng cảnh ngộ',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Chặng diễn biến sang mục 2 (Đêm tình mùa xuân) để theo dõi sự chuyển hóa của tiếng sáo từ ngoại cảnh ("lấp ló đầu núi") đi sâu vào nội tâm ("tiếng sáo rập rờn trong đầu Mị").',
        check: { param: 'chang_thuc_tinh_mi', op: 'eq', value: 2 },
        hint: 'Chọn mục 2 ở menu Chặng diễn biến tâm lí Mị.',
      },
      {
        id: 's2',
        instruction: 'Tăng Sức đánh thức từ giọt nước mắt A Phủ lên ≥ 9 điểm để lí giải quy luật tâm lí tự nhiên, bất ngờ mà hợp lí khi Mị từ thương mình, thương người chuyển sang hành động giải phóng cả hai.',
        check: { param: 'dong_cam_giot_nuoc_mat', op: 'gte', value: 9 },
        hint: 'Kéo thanh trượt Giọt nước mắt A Phủ ≥ 9.',
      },
      {
        id: 's3',
        instruction: 'Phân tích ý nghĩa chi tiết Mị lấy ống mỡ xắn một miếng bỏ thêm vào đĩa đèn cho sáng trong đêm tình mùa xuân.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Đường cong bùng cháy sức sống tiềm tàng của Mị',
          latex: 'S_{\\text{Mị}}(x) = 1.5 + 0.65 \\cdot T_{\\text{sáo}} \\cdot \\exp\\!\\left(-1.1(x - 2)^2\\right) + 0.85 \\cdot N_{\\text{đồng cảm}} \\cdot \\exp\\!\\left(-0.8(x - 4)^2\\right)',
        },
      ],
      readouts: [
        { label: 'Cường độ sức sống tại chặng chọn', expr: '1.5 + 0.65 * am_vang_tieng_sao * exp(-1.1 * (chang_thuc_tinh_mi - 2)^2) + 0.85 * dong_cam_giot_nuoc_mat * exp(-0.8 * (chang_thuc_tinh_mi - 4)^2)', unit: 'điểm', precision: 2 },
        { label: 'Khả năng bứt phá xiềng xích thần quyền', expr: 'clamp((am_vang_tieng_sao * 0.4 + dong_cam_giot_nuoc_mat * 0.6) * 10, 10, 100)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'area',
        title: 'Hai đỉnh bùng dậy sức sống của Mị (Đêm mùa xuân → Đêm cắt dây trói)',
        x_label: 'Chặng tâm lí (1: Tê liệt → 2: Đêm xuân → 4: Giải phóng)',
        y_label: 'Cường độ sức sống tiềm tàng',
        x_min: 1,
        x_max: 4,
        samples: 36,
        series: [
          {
            name: 'Sức sống tiềm tàng của Mị',
            expr: '1.5 + 0.65 * am_vang_tieng_sao * exp(-1.1 * (x - 2)^2) + 0.85 * dong_cam_giot_nuoc_mat * exp(-0.8 * (x - 4)^2)',
            color: '#E11D48',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-12-vo-chong-a-phu-1',
        question: 'Chi tiết trực tiếp tạo bước ngoặt phá tan sự tê liệt vô cảm của Mị trong đêm mùa đông, dẫn đến hành động cắt dây trói cứu A Phủ là gì?',
        options: [
          'Tiếng kèn đánh trận từ xa vọng về báo hiệu bộ đội sắp tiến vào Hồng Ngài',
          'Khoảnh khắc ngọn lửa bập bùng soi rõ "một dòng nước mắt lấp lánh bò xuống hai hõm má đã xám đen lại" của A Phủ đang bị trói đứng',
          'Lời đe dọa trục xuất Mị khỏi nhà của thống lí Pá Tra',
          'A Phủ cất tiếng van xin Mị giúp đỡ ngay khi vừa bị trói',
        ],
        answer_index: 1,
        explanation:
          'Dòng nước mắt bất lực của người con trai vốn gan góc như A Phủ đã đánh thức kí ức tủi nhục của chính Mị ("Mình cũng bị trói đứng thế kia"), từ thương mình đến thương người, căm phẫn tội ác ("Chúng nó thật độc ác") và bùng lên hành động tự cứu.',
      },
    ],
  },

  {
    id: 'ngu-van-12-rung-xa-nu',
    subject: 'ngu_van',
    title: 'Rừng xà nu (Nguyễn Trung Thành) — Biểu tượng cây xà nu, các thế hệ Xô Man & chất sử thi',
    grade: 12,
    chapter: 'Truyện ngắn kháng chiến chống Mỹ — Nguyễn Trung Thành',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'character_web',
    summary:
      'Phân tích tính song hành nghệ thuật giữa hình tượng rừng xà nu bạt ngàn chịu đạn đại bác và các thế hệ người dân làng Xô Man (cụ Mết, Tnú, Dít, bé Heng), cùng bài học cầm vũ khí đứng dậy của đồng bào Tây Nguyên.',
    tags: ['rừng xà nu', 'nguyễn trung thành', 'tnú', 'cụ mết', 'sử thi', 'tây nguyên', 'lớp 12'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'the_he_xo_man',
        label: 'Thế hệ nhân vật làng Xô Man khảo sát',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Cụ Mết — cây xà nu cổ thụ, cội nguồn truyền thống & chân lí cầm giáo mác' },
          { value: 2, label: '2. Tnú — cây xà nu trưởng thành, mười ngón tay nhựa xà nu bốc cháy bất khuất' },
          { value: 3, label: '3. Dít — thế hệ nối tiếp bản lĩnh, bí thư chi bộ kiêm chính trị viên xã đội' },
          { value: 4, label: '4. Bé Heng — mầm non xà nu đang vươn thẳng lên trời xanh' },
        ],
      },
      {
        key: 'khuynh_huong_su_thi',
        label: 'Cường độ khuynh hướng sử thi & cảm hứng lãng mạn',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6.5,
      },
      {
        key: 'suc_song_bieu_tuong_xa_nu',
        label: 'Sức lan tỏa biểu tượng cây xà nu ("không có loại cây nào sinh sôi nảy nở khỏe như vậy")',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Thế hệ nhân vật sang mục 2 (Tnú) để phân tích bi kịch đôi bàn tay Tnú bị giặc đốt bằng nhựa xà nu — chứng tích tội ác và cũng là đôi bàn tay trừng trị tên chỉ huy Dục.',
        check: { param: 'the_he_xo_man', op: 'eq', value: 2 },
        hint: 'Chọn mục 2 ở menu Thế hệ nhân vật làng Xô Man.',
      },
      {
        id: 's2',
        instruction: 'Tăng Sức lan tỏa biểu tượng cây xà nu lên ≥ 9 điểm để thấy tính kết cấu đầu cuối tương ứng: mở đầu là đồi xà nu trong tầm đại bác, kết thúc là rừng xà nu "nối tiếp chạy đến chân trời".',
        check: { param: 'suc_song_bieu_tuong_xa_nu', op: 'gte', value: 9 },
        hint: 'Kéo thanh trượt Biểu tượng cây xà nu ≥ 9.',
      },
      {
        id: 's3',
        instruction: 'Phân tích câu nói đúc kết chân lí thời đại của cụ Mết trong đêm kể chuyện bên bếp lửa: "Chúng nó đã cầm súng, mình phải cầm giáo".',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Sức tiếp nối các thế hệ Xô Man – Rừng xà nu',
          latex: 'E_{\\text{XN}} = 0.5 \\cdot U_{\\text{sử thi}} + 0.5 \\cdot X_{\\text{xà nu}}',
        },
      ],
      readouts: [
        { label: 'Cường độ sử thi – biểu tượng', expr: '0.5 * khuynh_huong_su_thi + 0.5 * suc_song_bieu_tuong_xa_nu', unit: 'điểm', precision: 2 },
        { label: 'Mức kết nối 4 thế hệ tiếp nối', expr: 'clamp(60 + 2 * khuynh_huong_su_thi + 2 * suc_song_bieu_tuong_xa_nu, 50, 100)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Sự tương ứng giữa 4 thế hệ làng Xô Man và rừng xà nu bất khuất',
        x_label: 'Thế hệ nhân vật',
        y_label: 'Độ tỏa sáng phẩm chất sử thi',
        bars: [
          { label: 'Cụ Mết (Cổ thụ)', expr: '0.6 * khuynh_huong_su_thi + 0.4 * suc_song_bieu_tuong_xa_nu', color: '#F59E0B' },
          { label: 'Tnú (Thân lớn)', expr: '0.55 * khuynh_huong_su_thi + 0.5 * suc_song_bieu_tuong_xa_nu', color: '#E11D48' },
          { label: 'Dít (Đang lớn)', expr: '0.5 * khuynh_huong_su_thi + 0.45 * suc_song_bieu_tuong_xa_nu', color: '#10B981' },
          { label: 'Bé Heng (Mầm non)', expr: '0.4 * khuynh_huong_su_thi + 0.55 * suc_song_bieu_tuong_xa_nu', color: '#0EA5E9' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-12-rung-xa-nu-1',
        question: 'Hình ảnh "mười đầu ngón tay Tnú trở thành mười ngọn đuốc" trong Rừng xà nu mang ý nghĩa nghệ thuật và tư tưởng nào?',
        options: [
          'Thể hiện sự yếu đuối, bất lực hoàn toàn của Tnú trước sự tàn bạo của kẻ thù',
          'Khắc họa nỗi đau cá nhân đơn lẻ không liên quan đến vận mệnh buôn làng',
          'Vừa tố cáo tội ác man rợ của giặc Mỹ – Diệm, vừa biểu tượng cho khí phách anh hùng bất khuất và châm ngòi cho ngọn lửa đồng khởi của cả làng Xô Man',
          'Chỉ là chi tiết kì ảo mang màu sắc cổ tích thần thoại',
        ],
        answer_index: 2,
        explanation:
          'Tnú không thèm kêu van nửa lời mà cắn môi đến ứa máu; chính ngọn lửa trên mười đầu ngón tay Tnú đã làm bùng cháy ngọn lửa đồng khởi của cụ Mết và dân làng Xô Man.',
      },
    ],
  },

  {
    id: 'ngu-van-12-chiec-thuyen-ngoai-xa',
    subject: 'ngu_van',
    title: 'Chiếc thuyền ngoài xa (Nguyễn Minh Châu) — Hai phát hiện của Phùng & người đàn bà hàng chài',
    grade: 12,
    chapter: 'Truyện ngắn thế sự sau 1975 — Nguyễn Minh Châu',
    difficulty: 'nang_cao',
    engine_type: 'lit_mindmap_studio',
    scene: 'character_web',
    summary:
      'Khám phá tình huống nhận thức sâu sắc của nghệ sĩ Phùng giữa "bức tranh mực tàu toàn bích" ngoài khơi và cảnh bạo hành gia đình tàn nhẫn trên bờ, cùng bài học nhìn đời đa diện từ câu chuyện người đàn bà hàng chài ở tòa án huyện.',
    tags: ['chiếc thuyền ngoài xa', 'nguyễn minh châu', 'nghệ sĩ phùng', 'người đàn bà hàng chài', 'lớp 12'],
    estimated_minutes: 14,
    preset_params: [
      {
        key: 'khoang_cach_quan_sat',
        label: 'Khoảng cách cái nhìn nghệ thuật ↔ hiện thực đời sống',
        unit: 'm',
        min: 5,
        max: 200,
        step: 5,
        default: 120,
      },
      {
        key: 'chieu_sau_thau_hieu',
        label: 'Chiều sâu góc nhìn đa diện (chánh án Đẩu & nghệ sĩ Phùng sau câu chuyện tòa án)',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5,
      },
      {
        key: 'tinh_mau_tu_tham_lang',
        label: 'Độ sâu đức hi sinh & lòng vị tha của người đàn bà hàng chài',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6.5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Giảm Khoảng cách quan sát xuống ≤ 25 m (từ "ngoài xa" tiến sát vào bờ) để chứng kiến bước chuyển nghịch lí từ bức ảnh đẹp "đắt trời cho" sang sự thật trần trụi của gia đình hàng chài.',
        check: { param: 'khoang_cach_quan_sat', op: 'lte', value: 25 },
        hint: 'Kéo thanh trượt Khoảng cách quan sát ≤ 25 m.',
      },
      {
        id: 's2',
        instruction: 'Tăng Chiều sâu góc nhìn đa diện lên ≥ 8.5 điểm để phân tích lí do người đàn bà van xin "Đừng bắt con bỏ nó": cần người đàn ông chèo chống khi phong ba và niềm vui hiếm hoi khi nhìn đàn con được ăn no.',
        check: { param: 'chieu_sau_thau_hieu', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Chiều sâu góc nhìn đa diện ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Giải thích ý nghĩa chi tiết tấm ảnh đen trắng cuối truyện: mỗi lần nhìn kĩ, Phùng lại thấy "hiện lên cái màu hồng hồng của ánh sương mai" và "người đàn bà ấy đang bước ra khỏi tấm ảnh".',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Mối quan hệ giữa Khoảng cách nhìn và Độ thấy rõ sự thật đời sống',
          latex: 'R_{\\text{thực}} = 100 \\cdot \\left(1 - \\frac{d - 5}{220}\\right)',
        },
        {
          label: 'Chiều sâu nhận thức Nghệ thuật – Cuộc đời',
          latex: 'I_{\\text{nhận thức}} = 0.55 \\cdot T_{\\text{đa diện}} + 0.45 \\cdot M_{\\text{mẫu tử}}',
        },
      ],
      readouts: [
        { label: 'Độ thấy rõ hiện thực đời sống', expr: 'clamp(100 * (1 - (khoang_cach_quan_sat - 5) / 220), 10, 100)', unit: '%', precision: 1 },
        { label: 'Độ ảo diệu thẩm mĩ bề ngoài', expr: 'clamp(15 + khoang_cach_quan_sat * 0.42, 15, 100)', unit: '%', precision: 1 },
        { label: 'Chiều sâu nhận thức nhân sinh', expr: '0.55 * chieu_sau_thau_hieu + 0.45 * tinh_mau_tu_tham_lang', unit: 'điểm', precision: 2 },
      ],
      chart: {
        kind: 'bar',
        title: 'Đối chiếu 4 điểm nhìn trong mạng lưới nhân vật Chiếc thuyền ngoài xa',
        x_label: 'Nhân vật / Biểu tượng',
        y_label: 'Độ thấu hiểu bản chất cuộc sống',
        bars: [
          { label: 'Phùng (Ban đầu)', expr: 'clamp(3.0 + (200 - khoang_cach_quan_sat) * 0.025, 2, 9)', color: '#0EA5E9' },
          { label: 'Chánh án Đẩu (Sách vở → Thức tỉnh)', expr: '0.8 * chieu_sau_thau_hieu + 1.2', color: '#6366F1' },
          { label: 'Người đàn bà hàng chài', expr: 'tinh_mau_tu_tham_lang', color: '#10B981' },
          { label: 'Phùng (Tấm ảnh cuối)', expr: '0.55 * chieu_sau_thau_hieu + 0.45 * tinh_mau_tu_tham_lang', color: '#A855F7' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-12-chiec-thuyen-ngoai-xa-1',
        question: 'Thông điệp cốt lõi về mối quan hệ giữa nghệ thuật và cuộc sống mà Nguyễn Minh Châu gửi gắm qua hai phát hiện đối lập của nghệ sĩ Phùng là gì?',
        options: [
          'Không thể nhìn cuộc đời và con người một cách đơn giản, phiến diện từ xa; nghệ thuật chân chính phải gắn bó với hiện thực nhọc nhằn và thấu hiểu bề sâu số phận con người',
          'Nghệ thuật nhiếp ảnh hoàn toàn tách rời khỏi hiện thực xã hội và chỉ nên theo đuổi vẻ đẹp thuần túy',
          'Chỉ cần áp dụng pháp luật cứng rắn là có thể giải quyết ngay mọi bi kịch nghèo đói',
          'Cuộc sống đời thường luôn xấu xí nên nghệ sĩ cần đứng càng xa càng tốt để giữ cảm hứng sáng tạo',
        ],
        answer_index: 0,
        explanation:
          'Chiếc thuyền ngoài xa là bản tuyên ngôn nghệ thuật đổi mới của Nguyễn Minh Châu: người nghệ sĩ không thể dừng lại ở cái đẹp bề ngoài ("cảnh đắt trời cho") mà phải bước lại gần, nhìn đời bằng con mắt đa diện, giàu lòng trắc ẩn.',
      },
    ],
  },

  {
    id: 'ngu-van-12-hon-truong-ba',
    subject: 'ngu_van',
    title: 'Hồn Trương Ba, da hàng thịt (Lưu Quang Vũ) — Bi kịch nghịch cảnh & xung đột kịch triết lí',
    grade: 12,
    chapter: 'Kịch hiện đại Việt Nam — Lưu Quang Vũ',
    difficulty: 'nang_cao',
    engine_type: 'lit_mindmap_studio',
    scene: 'narrative_arc',
    summary:
      'Phân tích lớp kịch cao trào (cảnh VII): cuộc đối thoại gay gắt giữa Hồn Trương Ba và Xác hàng thịt, nỗi đau bị người thân xa lánh và quyết định cao cả xin Đế Thích trả lại xác cho cu Tị để được "là tôi toàn vẹn".',
    tags: ['hồn trương ba da hàng thịt', 'lưu quang vũ', 'kịch hiện đại', 'xung đột kịch', 'triết lí sống', 'lớp 12'],
    estimated_minutes: 14,
    preset_params: [
      {
        key: 'lop_doi_thoai_kich',
        label: 'Lớp xung đột kịch trong Cảnh VII',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Đối thoại Hồn Trương Ba ↔ Xác hàng thịt (xung đột bên trong)' },
          { value: 2, label: '2. Đối thoại với vợ, cháu gái cái Gái & con dâu (xung đột gia đình)' },
          { value: 3, label: '3. Đối thoại với Đế Thích — "Không thể bên trong một đằng, bên ngoài một nẻo"' },
          { value: 4, label: '4. Quyết định trả xác cứu cu Tị & lời kết bất tử trong vườn cây' },
        ],
      },
      {
        key: 'ap_luc_tha_hoa_xac',
        label: 'Sức lấn át dung tục của Xác anh hàng thịt',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'khat_vong_toan_ven',
        label: 'Khát vọng sống thanh cao, "được là tôi toàn vẹn"',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Lớp xung đột kịch sang mục 3 (Đối thoại với Đế Thích) để đọc tuyên ngôn triết lí nhân sinh nổi tiếng: "Không thể bên trong một đằng, bên ngoài một nẻo được. Tôi muốn được là tôi toàn vẹn".',
        check: { param: 'lop_doi_thoai_kich', op: 'eq', value: 3 },
        hint: 'Chọn mục 3 ở menu Lớp xung đột kịch.',
      },
      {
        id: 's2',
        instruction: 'Tăng Khát vọng sống thanh cao, toàn vẹn lên ≥ 9 điểm để thấy vì sao Hồn Trương Ba kiên quyết từ chối nhập vào xác cu Tị dù có cơ hội tiếp tục sống.',
        check: { param: 'khat_vong_toan_ven', op: 'gte', value: 9 },
        hint: 'Kéo thanh trượt Khát vọng sống toàn vẹn ≥ 9.',
      },
      {
        id: 's3',
        instruction: 'Phân tích tính hiện đại và chiều sâu cảnh tỉnh của vở kịch đối với con người ngày nay về mối quan hệ giữa đời sống tinh thần và nhu cầu vật chất.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Cường độ xung đột kịch Hồn – Xác qua 4 lớp Cảnh VII',
          latex: 'K_{\\text{kịch}}(x) = (0.5 \\cdot X_{\\text{xác}} + 0.5 \\cdot H_{\\text{hồn}}) \\cdot \\exp\\!\\left(-0.45(x - 2.7)^2\\right)',
        },
      ],
      readouts: [
        { label: 'Cường độ căng thẳng kịch', expr: '(0.5 * ap_luc_tha_hoa_xac + 0.5 * khat_vong_toan_ven) * exp(-0.45 * (lop_doi_thoai_kich - 2.7)^2)', unit: 'điểm', precision: 2 },
        { label: 'Tầm cao chiến thắng nhân cách', expr: 'clamp(0.75 * khat_vong_toan_ven + 0.65 * lop_doi_thoai_kich, 1, 10)', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'line',
        title: 'Đường cong xung đột và hóa giải triết lí trong Cảnh VII',
        x_label: 'Lớp kịch (1: Hồn–Xác → 3: Đế Thích → 4: Hóa giải)',
        y_label: 'Cường độ xung đột & thức tỉnh',
        x_min: 1,
        x_max: 4,
        samples: 28,
        series: [
          {
            name: 'Căng thẳng xung đột kịch',
            expr: '(0.55 * ap_luc_tha_hoa_xac + 0.45 * khat_vong_toan_ven) * exp(-0.45 * (x - 2.7)^2)',
            color: '#EF4444',
          },
          {
            name: 'Ý thức toàn vẹn nhân cách',
            expr: '0.4 * khat_vong_toan_ven + 1.45 * x',
            color: '#10B981',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-12-hon-truong-ba-1',
        question: 'Lí do sâu xa nhất khiến Hồn Trương Ba kiên quyết từ chối lời đề nghị nhập vào xác cu Tị của Đế Thích mà chấp nhận cái chết hẳn là gì?',
        options: [
          'Vì ông sợ bị Đế Thích trừng phạt nếu sống quá lâu trên trần gian',
          'Vì ông không còn nhớ cách đánh cờ và chăm sóc vườn cây nữa',
          'Vì thân thể cu Tị còn quá nhỏ bé không đủ sức lao động',
          'Vì ông nhận thức sâu sắc rằng sống nhờ, sống gửi vào thân xác người khác là một sự tồn tại giả dối, nghịch cảnh; thà chết hẳn để bảo toàn phẩm giá và sự sống thực sự cho cu Tị',
        ],
        answer_index: 3,
        explanation:
          'Quyết định của Trương Ba khép lại bi kịch nhưng mở ra chiến thắng rực rỡ của nhân cách: con người chỉ thực sự sống có ý nghĩa khi tâm hồn và thể xác hài hòa, được sống là chính mình toàn vẹn và không gây khổ đau cho người thân.',
      },
    ],
  },

  {
    id: 'ngu-van-12-song-da',
    subject: 'ngu_van',
    title: 'Người lái đò Sông Đà (Nguyễn Tuân) — Hung bạo – Trữ tình & ngôn ngữ tài hoa uyên bác',
    grade: 12,
    chapter: 'Tùy bút hiện đại — Nguyễn Tuân',
    difficulty: 'nang_cao',
    engine_type: 'lit_mindmap_studio',
    scene: 'rhetoric_analyzer',
    summary:
      'Khám phá phong cách tùy bút tài hoa uyên bác của Nguyễn Tuân qua hai nét tính cách tương phản của Sông Đà ("hung bạo" với đá dựng thành vách, 3 trùng vi thạch trận ↔ "trữ tình" như áng tóc mun) và hình tượng ông lái đò nghệ sĩ.',
    tags: ['người lái đò sông đà', 'nguyễn tuân', 'tùy bút', 'trùng vi thạch trận', 'hung bạo trữ tình', 'lớp 12'],
    estimated_minutes: 14,
    preset_params: [
      {
        key: 'net_tinh_cach_song_da',
        label: 'Trạng thái hình tượng Sông Đà',
        min: 1,
        max: 2,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Sông Đà hung bạo (vách đá chẹt lòng, thác gầm, 3 trùng vi thạch trận)' },
          { value: 2, label: '2. Sông Đà trữ tình (áng tóc mun, sắc nước xuân xanh – thu lừ lừ chín đỏ)' },
        ],
      },
      {
        key: 'mat_do_lien_nganh',
        label: 'Mật độ tri thức liên ngành (quân sự, võ thuật, điện ảnh, hội họa, thể thao)',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'ban_linh_ong_lai_do',
        label: 'Tài trí nghệ sĩ của ông lái đò vượt 3 trùng vi thạch trận',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6.5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Tăng Mật độ tri thức liên ngành lên ≥ 8.5 điểm để thấy nghệ thuật ví von táo bạo của Nguyễn Tuân (nhân hóa đá sông Đà như dàn binh bố trận, ví thác réo như 1000 con trâu mộng lồng lộn).',
        check: { param: 'mat_do_lien_nganh', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Mật độ tri thức liên ngành ≥ 8.5.',
      },
      {
        id: 's2',
        instruction: 'Chuyển Trạng thái hình tượng Sông Đà sang mục 2 (Trữ tình) để cảm nhận sự biến đổi hoàn toàn về nhịp câu (từ ngắn gắt, nhiều thanh trắc sang dài êm ả, thanh bằng mượt mà).',
        check: { param: 'net_tinh_cach_song_da', op: 'eq', value: 2 },
        hint: 'Chọn "2. Sông Đà trữ tình".',
      },
      {
        id: 's3',
        instruction: 'Giải thích vì sao Nguyễn Tuân gọi ông lái đò là "chất vàng mười đã qua thử lửa" của vùng núi Tây Bắc.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số tài hoa uyên bác phong cách tùy bút Nguyễn Tuân',
          latex: 'T_{\\text{NT}} = 0.55 \\cdot L_{\\text{liên ngành}} + 0.45 \\cdot B_{\\text{nghệ sĩ}}',
        },
      ],
      readouts: [
        { label: 'Độ tài hoa – uyên bác ngôn từ', expr: '0.55 * mat_do_lien_nganh + 0.45 * ban_linh_ong_lai_do', unit: 'điểm', precision: 2 },
        { label: 'Cường độ nhịp câu (1: Gấp gáp / 2: Êm ả)', expr: 'clamp(9.2 - 3.5 * (net_tinh_cach_song_da - 1) + 0.1 * mat_do_lien_nganh, 2, 10)', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'bar',
        title: 'Phân bố phương tiện nghệ thuật trong Người lái đò Sông Đà',
        x_label: 'Đặc trưng bút pháp',
        y_label: 'Cường độ thể hiện',
        bars: [
          { label: 'Tri thức liên ngành', expr: 'mat_do_lien_nganh', color: '#6366F1' },
          { label: 'So sánh & Nhân hóa', expr: '0.8 * mat_do_lien_nganh + 1.5', color: '#E11D48' },
          { label: 'Tài trí ông lái đò', expr: 'ban_linh_ong_lai_do', color: '#10B981' },
          { label: 'Chất thơ trữ tình', expr: '4.5 + 3.5 * (net_tinh_cach_song_da - 1) + 0.2 * mat_do_lien_nganh', color: '#0EA5E9' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-12-song-da-1',
        question: 'Trong cảnh vượt ba trùng vi thạch trận, ông lái đò Sông Đà hiện lên qua ngòi bút Nguyễn Tuân mang tầm vóc hình tượng nào?',
        options: [
          'Một người lao động nhút nhát luôn phụ thuộc hoàn toàn vào may rủi tự nhiên',
          'Một người lao động bình dị nhưng trở thành bậc anh hùng trí dũng và người nghệ sĩ tài hoa nắm chắc quy luật tự nhiên ("nắm chặt lấy cái bờm sóng đúng luồng")',
          'Một nhà khoa học địa chất đi khảo sát thủy điện Tây Bắc',
          'Một nhân vật cổ tích có phép thuật siêu nhiên hàng phục thủy quái',
        ],
        answer_index: 1,
        explanation:
          'Sau Cách mạng tháng Tám, Nguyễn Tuân tìm thấy "chất vàng mười" không còn ở những bậc tài tử vang bóng một thời mà ngay trong người lao động bình thường Tây Bắc: kiên cường trước thử thách, tài hoa trong nghề nghiệp và rất đỗi khiêm nhường khi qua thác.',
      },
    ],
  },

  {
    id: 'ngu-van-12-ai-da-dat-ten',
    subject: 'ngu_van',
    title: 'Ai đã đặt tên cho dòng sông? (Hoàng Phủ Ngọc Tường) — Hành trình sông Hương qua 4 chặng',
    grade: 12,
    chapter: 'Bút kí trữ tình — Hoàng Phủ Ngọc Tường',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'rhetoric_analyzer',
    summary:
      'Khảo sát vẻ đẹp sông Hương dưới góc nhìn tổng hợp Địa lí – Lịch sử – Văn hóa – Thi ca qua 4 thủy trình giàu chất nhân hóa: cô gái Di-gan phóng khoáng nơi thượng nguồn → người gái đẹp ngủ mơ giữa cánh đồng Châu Hóa → điệu slow tình cảm giữa lòng Huế → người tình thủy chung rời kinh thành.',
    tags: ['ai đã đặt tên cho dòng sông', 'hoàng phủ ngọc tường', 'sông hương', 'bút kí', 'huế', 'lớp 12'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'chang_thuy_trinh',
        label: 'Chặng thủy trình sông Hương',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Thượng nguồn Trường Sơn — "bản trường ca rừng già", cô gái Di-gan phóng khoáng' },
          { value: 2, label: '2. Ngoại vi đồng bằng Châu Hóa — người gái đẹp bừng tỉnh, uốn lượn tìm người tình' },
          { value: 3, label: '3. Giữa lòng thành phố Huế — "điệu slow tình cảm", sông Hương của âm nhạc cổ điển' },
          { value: 4, label: '4. Rời thành phố — khúc ngoặt lưu luyến như "nàng Kiều chí tình trở lại tìm Kim Trọng"' },
        ],
      },
      {
        key: 'do_dam_van_hoa_hue',
        label: 'Độ đậm đặc trầm tích văn hóa – âm nhạc – thi ca xứ Huế',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'chat_tru_tinh_me_dam',
        label: 'Chất trữ tình mê đắm & bút pháp nhân hóa nữ tính hóa dòng sông',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6.5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Chặng thủy trình sang mục 3 (Giữa lòng thành phố Huế) để phân tích so sánh độc đáo: sông Hương trôi đi thật chậm như "điệu slow tình cảm dành riêng cho Huế", nơi sinh thành toàn bộ nền âm nhạc cổ điển Huế.',
        check: { param: 'chang_thuy_trinh', op: 'eq', value: 3 },
        hint: 'Chọn mục 3 ở menu Chặng thủy trình sông Hương.',
      },
      {
        id: 's2',
        instruction: 'Tăng Độ đậm đặc trầm tích văn hóa – âm nhạc lên ≥ 8.5 điểm để thấy chiều sâu uyên bác kết hợp văn hóa, lịch sử (Biên Châu, Nguyễn Huệ, Cách mạng tháng Tám) và thi ca (Nguyễn Du, Tố Hữu, Cao Bá Quát).',
        check: { param: 'do_dam_van_hoa_hue', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Trầm tích văn hóa Huế ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'So sánh cách tiếp cận hình tượng dòng sông của Nguyễn Tuân (Sông Đà) và Hoàng Phủ Ngọc Tường (Sông Hương).',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Lưu tốc cảm xúc (Phóng khoáng thượng nguồn → Điệu slow êm dịu giữa Huế)',
          latex: 'v(x) = 8.5 \\cdot \\exp\\!\\left(-0.65(x - 1)\\right) + 0.25 \\cdot T_{\\text{trữ tình}}',
        },
      ],
      readouts: [
        { label: 'Nhịp chảy cảm xúc tại chặng chọn', expr: '8.5 * exp(-0.65 * (chang_thuy_trinh - 1)) + 0.25 * chat_tru_tinh_me_dam', unit: 'đv nhịp', precision: 2 },
        { label: 'Độ sâu bản sắc văn hóa Huế', expr: '0.55 * do_dam_van_hoa_hue + 0.45 * chat_tru_tinh_me_dam', unit: 'điểm', precision: 2 },
      ],
      chart: {
        kind: 'line',
        title: 'Biến thiên từ nhịp chảy mãnh liệt thượng nguồn sang điệu slow trữ tình xứ Huế',
        x_label: 'Chặng thủy trình sông Hương (1 → 4)',
        y_label: 'Cường độ lưu tốc & trầm tích văn hóa',
        x_min: 1,
        x_max: 4,
        samples: 28,
        series: [
          {
            name: 'Tốc độ dòng chảy & phóng khoáng',
            expr: '8.5 * exp(-0.65 * (x - 1)) + 1.0',
            color: '#0EA5E9',
          },
          {
            name: 'Độ lắng sâu văn hóa – trữ tình',
            expr: '0.35 * do_dam_van_hoa_hue + 0.35 * chat_tru_tinh_me_dam + 0.9 * x',
            color: '#A855F7',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-12-ai-da-dat-ten-1',
        question: 'Hoàng Phủ Ngọc Tường đã khám phá sông Hương ở góc độ nào để tạo nên sức hấp dẫn riêng biệt của bài bút kí "Ai đã đặt tên cho dòng sông?"?',
        options: [
          'Chỉ ghi chép các số liệu đo đạc địa chất, độ sâu và lưu lượng nước sông Hương',
          'Chỉ tập trung miêu tả vẻ đẹp hung dữ của thác ghềnh miền thượng nguồn',
          'Khám phá sông Hương như một sinh thể có linh hồn, cá tính nữ tính giàu chất thơ dưới góc nhìn tổng hợp địa lí, lịch sử, văn hóa và âm nhạc – thi ca xứ Huế',
          'Phê phán sự thay đổi cảnh quan đô thị hai bên bờ sông Hương',
        ],
        answer_index: 2,
        explanation:
          'Bút kí nổi tiếng bởi sự kết hợp nhuần nhuyễn giữa chất trí tuệ uyên bác (địa lí, sử học, văn hóa học) và chất trữ tình mê đắm, biến dòng sông thành người tình thủy chung mang đậm tâm hồn xứ Huế.',
      },
    ],
  },

  {
    id: 'ngu-van-12-tuyen-ngon-doc-lap',
    subject: 'ngu_van',
    title: 'Tuyên ngôn Độc lập (Hồ Chí Minh) — Lập luận 3 tầng: Pháp lí, Tố cáo & Tuyên bố chủ quyền',
    grade: 12,
    chapter: 'Văn chính luận hiện đại — Hồ Chí Minh',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'essay_blueprint',
    summary:
      'Phân tích mẫu mực đỉnh cao của văn chính luận Việt Nam hiện đại: nghệ thuật "gậy ông đập lưng ông" trích dẫn hai bản Tuyên ngôn Mỹ (1776) – Pháp (1791), bản cáo trạng đanh thép tội ác thực dân và lời tuyên bố độc lập bất hủ.',
    tags: ['tuyên ngôn độc lập', 'hồ chí minh', 'văn chính luận', 'lập luận', 'lớp 12'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'tang_lap_luan',
        label: 'Tầng kết cấu lập luận bản Tuyên ngôn',
        min: 1,
        max: 3,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Cơ sở pháp lí — Trích Tuyên ngôn Mỹ (1776) & Pháp (1791), suy rộng quyền dân tộc' },
          { value: 2, label: '2. Cơ sở thực tiễn — Tố cáo tội ác Pháp (chính trị, kinh tế) & khẳng định chính nghĩa Việt Minh' },
          { value: 3, label: '3. Tuyên bố độc lập — Khẳng định quyền tự do độc lập & ý chí bảo vệ Tổ quốc' },
        ],
      },
      {
        key: 'do_chat_che_logic',
        label: 'Độ chặt chẽ, sắc bén của lập luận & bằng chứng lịch sử',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6.5,
      },
      {
        key: 'suc_vang_hieu_trieu',
        label: 'Âm hưởng trang trọng, đanh thép tuyên bố trước thế giới',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Giữ Tầng lập luận ở mục 1 rồi nâng Độ chặt chẽ logic lên ≥ 9 điểm để thấy tài trí của Hồ Chí Minh: trích dẫn chân lí bất khả xâm phạm của chính Mỹ và Pháp để khẳng định quyền độc lập không thể phủ nhận của mọi dân tộc.',
        check: { param: 'do_chat_che_logic', op: 'gte', value: 9 },
        hint: 'Kéo thanh trượt Độ chặt chẽ logic ≥ 9.',
      },
      {
        id: 's2',
        instruction: 'Chuyển Tầng lập luận sang mục 3 (Tuyên bố độc lập) để phân tích câu kết khẳng định ý chí đem "tất cả tinh thần và lực lượng, tính mạng và của cải để giữ vững quyền tự do, độc lập ấy".',
        check: { param: 'tang_lap_luan', op: 'eq', value: 3 },
        hint: 'Chọn mục 3 ở menu Tầng kết cấu lập luận.',
      },
      {
        id: 's3',
        instruction: 'So sánh nghệ thuật bác bỏ luận điệu "khai hóa" và "bảo hộ" của thực dân Pháp qua chuỗi điệp cấu trúc "Chúng lập ra...", "Chúng ràng buộc...", "Sự thật là...".',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Sức thuyết phục văn chính luận mẫu mực Hồ Chí Minh',
          latex: 'P_{\\text{TN}} = 0.55 \\cdot L_{\\text{logic}} + 0.45 \\cdot H_{\\text{hiệu triệu}}',
        },
      ],
      readouts: [
        { label: 'Sức thuyết phục chính luận', expr: '0.55 * do_chat_che_logic + 0.45 * suc_vang_hieu_trieu', unit: 'điểm', precision: 2 },
        { label: 'Độ vững chắc 3 tầng lập luận', expr: 'clamp(50 + 3 * do_chat_che_logic + 6 * tang_lap_luan, 50, 100)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Sức nặng 3 tầng kết cấu của bản Tuyên ngôn Độc lập (2/9/1945)',
        x_label: 'Tầng lập luận',
        y_label: 'Cường độ pháp lí – chính luận',
        bars: [
          { label: '1. Cơ sở pháp lí', expr: '0.85 * do_chat_che_logic + 1.2', color: '#6366F1' },
          { label: '2. Cáo trạng thực dân', expr: '0.6 * do_chat_che_logic + 0.4 * suc_vang_hieu_trieu', color: '#EF4444' },
          { label: '3. Chính nghĩa Việt Minh', expr: '0.5 * do_chat_che_logic + 0.5 * suc_vang_hieu_trieu', color: '#10B981' },
          { label: '4. Tuyên bố độc lập', expr: '0.35 * do_chat_che_logic + 0.75 * suc_vang_hieu_trieu', color: '#F59E0B' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-12-tuyen-ngon-doc-lap-1',
        question: 'Mục đích chiến lược sắc sảo của Hồ Chí Minh khi trích dẫn bản Tuyên ngôn Độc lập Mỹ (1776) và Tuyên ngôn Nhân quyền & Dân quyền Pháp (1791) ngay đầu Tuyên ngôn Độc lập là gì?',
        options: [
          'Vừa bày tỏ sự tôn trọng chân lí phổ quát của nhân loại, vừa dùng chính lí lẽ bất hủ của tổ tiên các nước phương Tây để ngăn chặn âm mưu tái xâm lược ("gậy ông đập lưng ông") và suy rộng quyền con người thành quyền tự quyết của mọi dân tộc',
          'Để chứng minh nền văn hóa Việt Nam hoàn toàn sao chép mô hình hiến pháp phương Tây',
          'Để kéo dài dung lượng phần mở đầu bản Tuyên ngôn cho đủ bố cục ba phần',
          'Chỉ nhằm mục đích giới thiệu lịch sử cách mạng tư sản thế kỉ XVIII cho đồng bào nghe',
        ],
        answer_index: 0,
        explanation:
          'Từ "quyền bình đẳng của con người", Hồ Chí Minh sáng tạo nâng tầm thành "quyền bình đẳng, quyền sống, quyền tự do của tất cả các dân tộc trên thế giới" — một đóng góp tư tưởng lớn lao mang tầm vóc quốc tế.',
      },
    ],
  },

  // =========================================================================
  // NHÓM 4: VĂN HỌC NƯỚC NGOÀI & THI PHÁP / KỸ NĂNG NGHỊ LUẬN (5 mô phỏng)
  // =========================================================================
  {
    id: 'ngu-van-10-shakespeare-bi-kich',
    subject: 'ngu_van',
    title: 'Rô-mê-ô và Giu-li-ét & Hăm-lét (Shakespeare) — Bi kịch Phục hưng & độc thoại nội tâm',
    grade: 10,
    chapter: 'Văn học nước ngoài — Bi kịch Phục hưng (Shakespeare)',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'character_web',
    summary:
      'Khám phá nghệ thuật bi kịch đỉnh cao của William Shakespeare qua mạng lưới xung đột hai dòng họ Môn-ta-ghiu – Ca-piu-lét trong cảnh vườn đêm và nỗi trăn trở nhân văn "Sống hay không sống" của hoàng tử Hăm-lét.',
    tags: ['shakespeare', 'rô-mê-ô và giu-li-ét', 'hăm-lét', 'bi kịch phục hưng', 'độc thoại', 'lớp 10'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'vo_bi_kich',
        label: 'Tác phẩm bi kịch Shakespeare khảo sát',
        min: 1,
        max: 2,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Rô-mê-ô và Giu-li-ét (Tình yêu vượt lên hận thù dòng tộc)' },
          { value: 2, label: '2. Hăm-lét (Độc thoại "Sống hay không sống" & lương tri thời đại)' },
        ],
      },
      {
        key: 'cuong_do_xung_dot_bi_kich',
        label: 'Độ gay gắt của xung đột bi kịch (Khát vọng nhân văn ↔ Thế lực thù hận/gian tà)',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'chieu_sau_doc_thoai',
        label: 'Chiều sâu độc thoại nội tâm & ngôn ngữ giàu chất thơ',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Tác phẩm khảo sát sang mục 2 (Hăm-lét) để phân tích mâu thuẫn nội tâm sâu sắc giữa hành động trả thù cao cả và nỗi hoài nghi trước thế giới "nhà tù" đầy giả dối.',
        check: { param: 'vo_bi_kich', op: 'eq', value: 2 },
        hint: 'Chọn "2. Hăm-lét" ở menu tác phẩm.',
      },
      {
        id: 's2',
        instruction: 'Tăng Chiều sâu độc thoại nội tâm lên ≥ 8.5 điểm để cảm nhận cách Shakespeare dùng ngôn từ giàu ẩn dụ ánh sáng (mặt trời, vầng đông) và triết lí nhân sinh để khắc họa nhân vật Phục hưng.',
        check: { param: 'chieu_sau_doc_thoai', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Chiều sâu độc thoại ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Giải thích vì sao cái chết của nhân vật bi kịch Shakespeare không làm con người nhỏ bé đi mà lại tạo nên hiệu ứng thanh lọc (Catharsis) và ngợi ca phẩm giá nhân văn.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số tầm vóc bi kịch nhân văn Phục hưng',
          latex: 'C_{\\text{bi kịch}} = 0.55 \\cdot X_{\\text{xung đột}} + 0.45 \\cdot D_{\\text{độc thoại}}',
        },
      ],
      readouts: [
        { label: 'Cường độ bi kịch nhân văn', expr: '0.55 * cuong_do_xung_dot_bi_kich + 0.45 * chieu_sau_doc_thoai', unit: 'điểm', precision: 2 },
        { label: 'Hiệu ứng thanh lọc thẩm mĩ', expr: 'clamp(5.0 + 0.35 * cuong_do_xung_dot_bi_kich + 0.15 * chieu_sau_doc_thoai, 1, 10)', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'bar',
        title: 'Cấu trúc xung đột & giá trị nhân văn trong bi kịch Shakespeare',
        x_label: 'Thành tố bi kịch',
        y_label: 'Cường độ biểu đạt',
        bars: [
          { label: 'Xung đột xã hội – dòng tộc', expr: 'cuong_do_xung_dot_bi_kich', color: '#EF4444' },
          { label: 'Độc thoại nội tâm', expr: 'chieu_sau_doc_thoai', color: '#A855F7' },
          { label: 'Khát vọng tự do – yêu thương', expr: '0.6 * chieu_sau_doc_thoai + 0.4 * cuong_do_xung_dot_bi_kich + (2 - vo_bi_kich)', color: '#EC4899' },
          { label: 'Suy tư triết học thời đại', expr: '0.5 * chieu_sau_doc_thoai + 0.4 * cuong_do_xung_dot_bi_kich + (vo_bi_kich - 1) * 1.5', color: '#6366F1' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-10-shakespeare-bi-kich-1',
        question: 'Trong cảnh vườn đêm của Rô-mê-ô và Giu-li-ét, lời nói của Giu-li-ét "Cái tên có nghĩa gì đâu? Bông hồng kia dù gọi bằng tên nào khác thì hương vẫn ngọt ngào" mang tư tưởng nhân văn Phục hưng nào?',
        options: [
          'Đề cao tên tuổi và địa vị dòng tộc cao hơn bản chất thực sự của con người',
          'Cho rằng ngôn ngữ không có khả năng miêu tả vẻ đẹp của tự nhiên',
          'Thể hiện sự do dự không dám từ bỏ dòng họ Ca-piu-lét',
          'Khẳng định giá trị chân thực của con người và tình yêu tự do vượt lên trên mọi định kiến, thù hận dòng họ áp đặt từ bên ngoài',
        ],
        answer_index: 3,
        explanation:
          'Câu thoại bất hủ này thể hiện trọn vẹn tinh thần chủ nghĩa nhân văn thời Phục hưng: giải phóng con người cá nhân, đề cao tình yêu chân thành và phủ nhận rào cản thù hận phi lí giữa hai dòng tộc phong kiến.',
      },
    ],
  },

  {
    id: 'ngu-van-12-ong-gia-va-bien-ca',
    subject: 'ngu_van',
    title: 'Ông già và biển cả (Hemingway) — Nguyên lí "tảng băng trôi" & nghị lực bất khuất',
    grade: 12,
    chapter: 'Văn học nước ngoài — Ernest Hemingway',
    difficulty: 'nang_cao',
    engine_type: 'lit_mindmap_studio',
    scene: 'narrative_arc',
    summary:
      'Phân tích nguyên lí nghệ thuật "tảng băng trôi" (1 phần nổi tả thực giản dị, 7 phần chìm hàm súc biểu tượng) qua cuộc chiến đơn độc của ông lão Xan-ti-a-gô chinh phục con cá kiếm khổng lồ giữa trùng khơi.',
    tags: ['ông già và biển cả', 'hemingway', 'tảng băng trôi', 'xan-ti-a-gô', 'cá kiếm', 'lớp 12'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'vong_luon_ca_kiem',
        label: 'Chặng quyết đấu giữa Xan-ti-a-gô và con cá kiếm',
        min: 1,
        max: 4,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Cá kiếm lượn vòng lớn — đôi tay lão rớm máu, mắt hoa lên' },
          { value: 2, label: '2. Lão gọi cá là "anh em", thu ngắn từng vòng lượn bằng ý chí' },
          { value: 3, label: '3. Khoảnh khắc phóng lao quyết định — chinh phục đối thủ vĩ đại' },
          { value: 4, label: '4. Đàn cá mập cướp xác — lão mang bộ xương khổng lồ về bến, mơ thấy sư tử' },
        ],
      },
      {
        key: 'ty_le_phan_chim_tang_bang',
        label: 'Tỉ lệ hàm nghĩa biểu tượng phần chìm ("tảng băng trôi")',
        unit: '%',
        min: 50,
        max: 90,
        step: 2.5,
        default: 70,
      },
      {
        key: 'nghi_luc_xan_ti_a_go',
        label: 'Ý chí kiên cường của ông lão Xan-ti-a-gô',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6.5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Tăng Tỉ lệ phần chìm "tảng băng trôi" lên ≥ 85% (xấp xỉ tỉ lệ 7/8 = 87.5% của Hemingway) để suy ngẫm các tầng nghĩa biểu tượng của cá kiếm (lí tưởng đẹp đẽ), đàn cá mập (thế lực hủy hoại) và bầy sư tử (sức trẻ bất diệt).',
        check: { param: 'ty_le_phan_chim_tang_bang', op: 'gte', value: 85 },
        hint: 'Kéo thanh trượt Tỉ lệ phần chìm ≥ 85%.',
      },
      {
        id: 's2',
        instruction: 'Chuyển Chặng quyết đấu sang mục 3 (Phóng lao quyết định) và tăng Ý chí kiên cường lên ≥ 9 để thấy chiến thắng tinh thần tuyệt đối của con người trước giới hạn thể xác.',
        check: { param: 'nghi_luc_xan_ti_a_go', op: 'gte', value: 9 },
        hint: 'Kéo thanh trượt Ý chí kiên cường ≥ 9.',
      },
      {
        id: 's3',
        instruction: 'Bình luận câu châm ngôn nổi tiếng của tác phẩm: "Con người có thể bị hủy diệt nhưng không thể bị khuất phục".',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Tỉ lệ Phần nổi / Phần chìm theo nguyên lí Tảng băng trôi',
          latex: 'R_{\\text{chìm/nổi}} = \\frac{P_{\\text{chìm}}}{100 - P_{\\text{chìm}}}',
        },
        {
          label: 'Sức bền ý chí qua các vòng lượn thu hẹp của cá kiếm',
          latex: 'W(x) = 0.75 \\cdot N_{\\text{ý chí}} + 0.65 x',
        },
      ],
      readouts: [
        { label: 'Hệ số hàm súc (Chìm / Nổi)', expr: 'ty_le_phan_chim_tang_bang / (100 - ty_le_phan_chim_tang_bang)', unit: 'lần', precision: 2 },
        { label: 'Đỉnh ý chí tại chặng chọn', expr: 'clamp(0.75 * nghi_luc_xan_ti_a_go + 0.65 * vong_luon_ca_kiem, 1, 10)', unit: 'điểm', precision: 2 },
      ],
      chart: {
        kind: 'line',
        title: 'Đối nghịch giữa Suy kiệt thể lực và Thăng hoa ý chí của Xan-ti-a-gô',
        x_label: 'Chặng quyết đấu trên biển (1 → 4)',
        y_label: 'Cường độ thể lực & ý chí',
        x_min: 1,
        x_max: 4,
        samples: 28,
        series: [
          {
            name: 'Nghị lực tinh thần bất khuất',
            expr: 'clamp(0.72 * nghi_luc_xan_ti_a_go + 0.7 * x, 1, 10)',
            color: '#10B981',
          },
          {
            name: 'Thể lực sinh học còn lại',
            expr: 'max(1.2, 8.2 - 1.9 * (x - 1))',
            color: '#EF4444',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-12-ong-gia-va-bien-ca-1',
        question: 'Nguyên lí nghệ thuật "tảng băng trôi" của Ernest Hemingway thể hiện trong Ông già và biển cả có đặc trưng cốt lõi là gì?',
        options: [
          'Kể chuyện dài dòng, giải thích cặn kẽ mọi suy nghĩ và triết lí trực tiếp bằng lời tác giả',
          'Chỉ mô tả một phần nổi ngắn gọn, khách quan, tiết chế lời bình (1/8) nhưng ẩn giấu phía dưới 7/8 tầng nghĩa biểu tượng sâu xa buộc người đọc tự chiêm nghiệm',
          'Sử dụng nhiều chi tiết huyền bí, kì ảo giống truyện cổ tích thần kì',
          'Hoàn toàn lược bỏ mọi hành động cụ thể để chỉ viết độc thoại trừu tượng',
        ],
        answer_index: 1,
        explanation:
          'Hemingway viết bằng lối văn cô đọng, giàu hành động tả thực nhưng mỗi hình ảnh (con cá kiếm, vết thương trên tay, bầy cá mập, giấc mơ sư tử) đều mang sức gợi biểu tượng mênh mông về thân phận và phẩm giá con người.',
      },
    ],
  },

  {
    id: 'ngu-van-10-thi-phap-duong-luat-luc-bat',
    subject: 'ngu_van',
    title: 'Thi pháp thơ Đường luật thất ngôn bát cú & Thơ lục bát — Niêm, luật, vần, đối & nhịp điệu',
    grade: 10,
    chapter: 'Lí luận văn học & Thi pháp thể loại',
    difficulty: 'van_dung',
    engine_type: 'lit_mindmap_studio',
    scene: 'poem_rhythm',
    summary:
      'Phòng thí nghiệm thi pháp học trực quan giúp phân biệt rạch ròi quy tắc niêm – luật bằng trắc (nhất tam ngũ bất luận, nhị tứ lục phân minh), vần chân – vần lưng và phép đối trong thất ngôn bát cú Đường luật so với thơ lục bát dân tộc.',
    tags: ['thi pháp thơ', 'đường luật', 'thất ngôn bát cú', 'lục bát', 'bằng trắc', 'niêm luật'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'the_tho_khao_sat',
        label: 'Thể thơ chuẩn mực mô phỏng',
        min: 1,
        max: 2,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Thất ngôn bát cú Đường luật (8 câu × 7 chữ, vần chân 1-2-4-6-8)' },
          { value: 2, label: '2. Thơ Lục bát dân tộc (6–8 nối tiếp, vần lưng chữ 6 câu bát)' },
        ],
      },
      {
        key: 'luat_mo_dau',
        label: 'Luật thanh điệu tiếng thứ 2 câu 1 (1: Luật Bằng / 2: Luật Trắc)',
        min: 1,
        max: 2,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Luật Bằng (tiếng 2 câu 1 thanh Bằng)' },
          { value: 2, label: '2. Luật Trắc (tiếng 2 câu 1 thanh Trắc)' },
        ],
      },
      {
        key: 'do_chinh_doi',
        label: 'Mức độ chỉnh đối (từ loại, thanh điệu, ý nghĩa ở 2 cặp Thực – Luận)',
        unit: '%',
        min: 40,
        max: 100,
        step: 5,
        default: 70,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Thể thơ mô phỏng sang mục 2 (Thơ Lục bát) để đối chiếu quy luật vần lưng đặc trưng: tiếng thứ 6 câu lục vần với tiếng thứ 6 câu bát, tiếng thứ 8 câu bát vần với tiếng thứ 6 câu lục tiếp theo.',
        check: { param: 'the_tho_khao_sat', op: 'eq', value: 2 },
        hint: 'Chọn "2. Thơ Lục bát dân tộc" ở menu Thể thơ.',
      },
      {
        id: 's2',
        instruction: 'Tăng Mức độ chỉnh đối lên ≥ 90% để kiểm chứng yêu cầu đối ngẫu nghiêm ngặt của cặp câu 3–4 (Thực) và 5–6 (Luận) trong thơ Đường luật.',
        check: { param: 'do_chinh_doi', op: 'gte', value: 90 },
        hint: 'Kéo thanh trượt Mức độ chỉnh đối ≥ 90%.',
      },
      {
        id: 's3',
        instruction: 'Kiểm tra quy tắc Niêm trong thất ngôn bát cú (câu 1 niêm câu 8, câu 2 niêm câu 3, câu 4 niêm câu 5, câu 6 niêm câu 7) bằng một bài thơ đã học như Thu điếu hoặc Qua Đèo Ngang.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Quy luật luân phiên Bằng – Trắc theo vị trí chẵn (2–4–6)',
          latex: 'T(x) = 5 + 3 \\cdot \\cos\\!\\left(\\frac{\\pi}{2} x + \\pi (L - 1)\\right)',
        },
        {
          label: 'Chỉ số hài hòa âm luật thi pháp',
          latex: 'H_{\\text{luật}} = 0.6 \\cdot D_{\\text{đối}} + 40 \\cdot (1 - 0.15 \\cdot (F - 1))',
        },
      ],
      readouts: [
        { label: 'Số tiếng chuẩn một khổ/bài', expr: '56 * (2 - the_tho_khao_sat) + 14 * (the_tho_khao_sat - 1)', unit: 'tiếng', precision: 0 },
        { label: 'Điểm chuẩn mực thi pháp', expr: 'clamp(0.6 * do_chinh_doi + 35, 40, 100)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'line',
        title: 'Sóng thanh điệu Bằng (cao) – Trắc (thấp) theo vị trí tiếng trong câu thơ',
        x_label: 'Vị trí tiếng trong câu (1 → 8)',
        y_label: 'Độ cao thanh điệu (Bằng / Trắc)',
        x_min: 1,
        x_max: 8,
        samples: 32,
        series: [
          {
            name: 'Biên độ luân phiên Bằng – Trắc',
            expr: '5 + 3 * cos(pi * x / 2 + pi * (luat_mo_dau - 1))',
            color: '#6366F1',
          },
          {
            name: 'Đường cân bằng nhạc tính',
            expr: '5 + 0.01 * (do_chinh_doi - 70) * sin(pi * x)',
            color: '#10B981',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-10-thi-phap-duong-luat-luc-bat-1',
        question: 'Trong thơ thất ngôn bát cú Đường luật, cặp câu nào BẮT BUỘC phải đối nhau chỉnh về thanh điệu, từ loại và ý nghĩa?',
        options: [
          'Cặp câu 1–2 (Đề) và cặp câu 7–8 (Kết)',
          'Cặp câu 2–3 và cặp câu 6–7',
          'Cặp câu 3–4 (Thực) và cặp câu 5–6 (Luận)',
          'Tất cả 4 cặp câu trong bài đều bắt buộc đối hoàn toàn',
        ],
        answer_index: 2,
        explanation:
          'Bố cục thất ngôn bát cú gồm 4 phần Đề (1–2), Thực (3–4), Luận (5–6), Kết (7–8); theo luật Đường thi nghiêm ngặt, hai cặp câu Thực (3–4) và Luận (5–6) phải đối chỉnh với nhau.',
      },
    ],
  },

  {
    id: 'ngu-van-08-he-thong-bien-phap-tu-tu',
    subject: 'ngu_van',
    title: 'Hệ thống biện pháp tu từ — Ẩn dụ, Hoán dụ, Nhân hóa, Điệp ngữ & Tương phản',
    grade: 8,
    chapter: 'Thực hành tiếng Việt — Biện pháp tu từ',
    difficulty: 'co_ban',
    engine_type: 'lit_mindmap_studio',
    scene: 'rhetoric_analyzer',
    summary:
      'Phân tích cấu trúc ngữ nghĩa, cách phân biệt rạch ròi giữa Ẩn dụ (quan hệ tương đồng) và Hoán dụ (quan hệ gần gũi), cùng tác dụng tạo hình – biểu cảm của Nhân hóa, Điệp ngữ và Tương phản trong đọc hiểu GDPT 2018.',
    tags: ['biện pháp tu từ', 'ẩn dụ', 'hoán dụ', 'nhân hóa', 'điệp ngữ', 'tương phản'],
    estimated_minutes: 11,
    preset_params: [
      {
        key: 'nhom_tu_tu',
        label: 'Biện pháp tu từ trọng tâm phân tích',
        min: 1,
        max: 5,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Ẩn dụ (Quan hệ tương đồng: "Thuyền về có nhớ bến chăng")' },
          { value: 2, label: '2. Hoán dụ (Quan hệ gần gũi: "Áo chàm đưa buổi phân li")' },
          { value: 3, label: '3. Nhân hóa (Thổi hồn sinh động: "Mây vắt nửa mình sang thu")' },
          { value: 4, label: '4. Điệp ngữ (Nhấn mạnh nhịp điệu: "Buồn trông...", "Ta muốn...")' },
          { value: 5, label: '5. Tương phản – Đối lập ("Sống đánh giặc – thác đánh giặc")' },
        ],
      },
      {
        key: 'do_tao_hinh',
        label: 'Giá trị gợi hình (tính cụ thể, sinh động thị giác)',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'do_bieu_cam',
        label: 'Giá trị gợi cảm & hàm súc tư tưởng',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Biện pháp tu từ từ mục 1 (Ẩn dụ) sang mục 2 (Hoán dụ) để đối chiếu cơ chế chuyển nghĩa: Ẩn dụ dựa trên nét giống nhau (tương đồng), còn Hoán dụ dựa trên mối quan hệ đi liền nhau (gần gũi: bộ phận–toàn thể, dấu hiệu–sự vật).',
        check: { param: 'nhom_tu_tu', op: 'eq', value: 2 },
        hint: 'Chọn mục "2. Hoán dụ" ở menu biện pháp tu từ.',
      },
      {
        id: 's2',
        instruction: 'Tăng Giá trị gợi cảm & hàm súc lên ≥ 8.5 điểm để kiểm tra công thức trả lời câu hỏi Đọc hiểu 1.0 điểm: (1) Gọi tên + chỉ ra từ ngữ; (2) Tác dụng nghệ thuật (gợi hình, gợi cảm, tạo nhịp); (3) Tác dụng nội dung (nhấn mạnh chủ đề/tình cảm tác giả).',
        check: { param: 'do_bieu_cam', op: 'gte', value: 8.5 },
        hint: 'Kéo thanh trượt Giá trị gợi cảm ≥ 8.5.',
      },
      {
        id: 's3',
        instruction: 'Tự kiểm tra nhanh với câu thơ "Áo nâu liền với áo xanh / Nông thôn cùng với thị thành đứng lên": vì sao "áo nâu", "áo xanh" là Hoán dụ mà không phải Ẩn dụ?',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Hiệu quả thẩm mĩ tổng hợp của biện pháp tu từ',
          latex: 'E_{\\text{tu từ}} = 0.45 \\cdot H_{\\text{gợi hình}} + 0.55 \\cdot C_{\\text{gợi cảm}}',
        },
      ],
      readouts: [
        { label: 'Hiệu quả nghệ thuật tổng hợp', expr: '0.45 * do_tao_hinh + 0.55 * do_bieu_cam', unit: 'điểm', precision: 2 },
        { label: 'Độ đạt chuẩn trả lời Đọc hiểu 3 ý', expr: 'clamp((do_tao_hinh + do_bieu_cam) * 5, 20, 100)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Hồ sơ tác dụng của 5 biện pháp tu từ cốt lõi GDPT 2018',
        x_label: 'Nhóm biện pháp tu từ',
        y_label: 'Cường độ tạo hình – biểu cảm',
        bars: [
          { label: 'Ẩn dụ', expr: '0.4 * do_tao_hinh + 0.6 * do_bieu_cam + step(1.5 - nhom_tu_tu)', color: '#A855F7' },
          { label: 'Hoán dụ', expr: '0.55 * do_tao_hinh + 0.45 * do_bieu_cam + step(0.5 - abs(nhom_tu_tu - 2))', color: '#0EA5E9' },
          { label: 'Nhân hóa', expr: '0.7 * do_tao_hinh + 0.3 * do_bieu_cam + step(0.5 - abs(nhom_tu_tu - 3))', color: '#10B981' },
          { label: 'Điệp ngữ', expr: '0.35 * do_tao_hinh + 0.65 * do_bieu_cam + step(0.5 - abs(nhom_tu_tu - 4))', color: '#F59E0B' },
          { label: 'Tương phản', expr: '0.5 * do_tao_hinh + 0.5 * do_bieu_cam + step(0.5 - abs(nhom_tu_tu - 5))', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-08-he-thong-bien-phap-tu-tu-1',
        question: 'Trong câu thơ "Ngày ngày mặt trời đi qua trên lăng / Thấy một mặt trời trong lăng rất đỏ" (Viễn Phương), từ "mặt trời" thứ hai sử dụng biện pháp tu từ nào và dựa trên cơ sở nào?',
        options: [
          'Ẩn dụ phẩm chất, dựa trên quan hệ tương đồng giữa mặt trời tự nhiên (tỏa sáng, mang lại sự sống) và Bác Hồ (soi đường, mang lại độc lập hạnh phúc cho dân tộc)',
          'Hoán dụ lấy dấu hiệu của sự vật để gọi sự vật (vì Bác Hồ thường mặc áo màu đỏ)',
          'Nhân hóa hiện tượng thiên nhiên trên bầu trời thủ đô Hà Nội',
          'Điệp ngữ nối tiếp nhằm kéo dài thời gian diễn ra lễ viếng lăng',
        ],
        answer_index: 0,
        explanation:
          'Mặt trời thứ nhất mang nghĩa gốc (thiên nhiên), còn "mặt trời trong lăng" là ẩn dụ sâu sắc ca ngợi công lao vĩ đại và sức sống bất tử của Chủ tịch Hồ Chí Minh dựa trên sự tương đồng về vai trò soi sáng, nuôi dưỡng sự sống.',
      },
    ],
  },

  {
    id: 'ngu-van-12-nghi-luan-xa-hoi-van-hoc',
    subject: 'ngu_van',
    title: 'Cấu trúc bài văn Nghị luận xã hội & Nghị luận văn học (so sánh hai tác phẩm)',
    grade: 12,
    chapter: 'Kỹ năng Làm văn — Chuẩn thi Tốt nghiệp THPT GDPT 2018',
    difficulty: 'nang_cao',
    engine_type: 'lit_mindmap_studio',
    scene: 'essay_blueprint',
    summary:
      'Xây dựng bản thiết kế dàn ý chuẩn ba-rem GDPT 2018 cho cả bài Nghị luận xã hội (600 chữ: Giải thích – Bàn luận – Phản đề – Bài học hành động) và bài Nghị luận văn học so sánh hai tác phẩm (Điểm tương đồng – Điểm khác biệt – Lí giải nguyên nhân).',
    tags: ['nghị luận xã hội', 'nghị luận văn học', 'so sánh hai tác phẩm', 'dàn ý', 'thpt quốc gia', 'lớp 12'],
    estimated_minutes: 15,
    preset_params: [
      {
        key: 'dang_bai_nghi_luan',
        label: 'Dạng bài nghị luận thiết kế dàn ý',
        min: 1,
        max: 2,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 1, label: '1. Nghị luận xã hội (Tư tưởng đạo lí / Hiện tượng đời sống)' },
          { value: 2, label: '2. Nghị luận văn học so sánh, đánh giá hai tác phẩm / đoạn trích' },
        ],
      },
      {
        key: 'do_sau_luan_diem',
        label: 'Độ sâu sắc hệ thống luận điểm & lí giải nguyên nhân',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 6,
      },
      {
        key: 'chat_luong_dan_chung',
        label: 'Độ tiêu biểu, xác thực của dẫn chứng thực tế / văn học',
        unit: 'điểm',
        min: 1,
        max: 10,
        step: 0.5,
        default: 5.5,
      },
      {
        key: 'co_phan_de_mo_rong',
        label: 'Bao gồm thao tác Phản đề (NLXH) / Lí giải nguyên nhân khác biệt (NLVH)',
        min: 0,
        max: 1,
        step: 1,
        default: 0,
        kind: 'toggle',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chuyển Dạng bài sang mục 2 (Nghị luận văn học so sánh hai tác phẩm) để kiểm tra mô hình 4 trụ cột bắt buộc: (1) Giới thiệu; (2) Điểm tương đồng; (3) Điểm khác biệt về nội dung – nghệ thuật; (4) Lí giải nguyên nhân & đánh giá.',
        check: { param: 'dang_bai_nghi_luan', op: 'eq', value: 2 },
        hint: 'Chọn "2. Nghị luận văn học so sánh" ở menu Dạng bài.',
      },
      {
        id: 's2',
        instruction: 'Bật công tắc Thao tác Phản đề / Lí giải nguyên nhân khác biệt và tăng Độ sâu luận điểm lên ≥ 8.5 để thấy sự bứt phá từ mức trung bình lên mức điểm 8.5–9.5+.',
        check: { param: 'co_phan_de_mo_rong', op: 'eq', value: 1 },
        hint: 'Đánh dấu vào ô Bao gồm thao tác Phản đề / Lí giải nguyên nhân.',
      },
      {
        id: 's3',
        instruction: 'Áp dụng khung so sánh để đối chiếu nhanh hai tác phẩm cùng đề tài người phụ nữ hoặc người lính (ví dụ: Đồng chí vs Tây Tiến, hoặc Vợ nhặt vs Vợ chồng A Phủ).',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Ước lượng điểm bài viết chuẩn ba-rem THPT (thang 4.0)',
          latex: 'S_{\\text{bài}} = \\text{clamp}\\!\\left(0.18 \\cdot L + 0.14 \\cdot D + 0.65 \\cdot P_{\\text{phản biện}} + 0.35,\\; 0.5,\\; 4.0\\right)',
        },
      ],
      readouts: [
        { label: 'Điểm ước tính phần Viết (thang 4.0)', expr: 'clamp(0.18 * do_sau_luan_diem + 0.14 * chat_luong_dan_chung + 0.65 * co_phan_de_mo_rong + 0.35, 0.5, 4.0)', unit: 'điểm', precision: 2 },
        { label: 'Tỉ lệ đáp ứng rubric sáng tạo & phản biện', expr: 'clamp(do_sau_luan_diem * 5.5 + chat_luong_dan_chung * 2.5 + co_phan_de_mo_rong * 20, 15, 100)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Phân bổ trọng số 4 khối thân bài Nghị luận chuẩn GDPT 2018',
        x_label: 'Khối cấu trúc bài viết',
        y_label: 'Điểm trọng số (%)',
        bars: [
          { label: 'Giải thích / Giới thiệu', expr: '15 + 0.5 * do_sau_luan_diem', color: '#0EA5E9' },
          { label: 'Bàn luận / Tương đồng', expr: '25 + 1.4 * do_sau_luan_diem', color: '#6366F1' },
          { label: 'Dẫn chứng / Khác biệt', expr: '20 + 1.8 * chat_luong_dan_chung', color: '#10B981' },
          { label: 'Phản đề / Lí giải sâu', expr: '10 + 18 * co_phan_de_mo_rong + 0.8 * do_sau_luan_diem', color: '#A855F7' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ngu-van-12-nghi-luan-xa-hoi-van-hoc-1',
        question: 'Trong bài văn nghị luận văn học so sánh hai tác phẩm (hoặc hai đoạn trích) theo định hướng thi Tốt nghiệp THPT GDPT 2018, khâu nào thường tạo nên sự khác biệt về chiều sâu tư duy và điểm sáng tạo?',
        options: [
          'Chép lại toàn bộ cốt truyện của hai tác phẩm theo trình tự thời gian',
          'Phân tích tách biệt hoàn toàn tác phẩm A xong rồi mới nói đến tác phẩm B mà không đối chiếu',
          'Chỉ nêu điểm giống nhau giữa hai tác phẩm và bỏ qua sự khác biệt về phong cách nghệ thuật',
          'Không chỉ chỉ ra điểm tương đồng và khác biệt về nội dung – nghệ thuật mà còn lí giải được nguyên nhân tạo nên sự gặp gỡ và khác biệt ấy (bối cảnh lịch sử, thể loại, phong cách riêng của mỗi nhà văn)',
        ],
        answer_index: 3,
        explanation:
          'So sánh văn học đạt tầm cao phải trả lời được câu hỏi "Vì sao giống nhau?" (cùng mạch nguồn truyền thống, thời đại, quy luật nhân văn) và "Vì sao khác nhau?" (cá tính sáng tạo, góc nhìn, thi pháp thể loại riêng của từng tác giả).',
      },
    ],
  },
];
