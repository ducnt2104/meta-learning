import type { LabCatalogItem } from './types';

export const LICH_SU_LABS: LabCatalogItem[] = [
  {
    id: 'lich-su-10-van-minh-ai-cap-co-dai',
    subject: 'lich_su',
    title: 'Văn minh Ai Cập cổ đại & Chu kì sông Nin',
    grade: 10,
    chapter: 'Một số nền văn minh thế giới thời kì cổ – trung đại',
    difficulty: 'co_ban',
    engine_type: 'history_timeline_campaign',
    scene: 'timeline_era',
    summary:
      'Khảo sát mối liên hệ giữa chu kì lũ sông Nin (3 mùa Akhet – Peret – Shemu), sản lượng nông nghiệp và tiến trình xây dựng kim tự tháp qua ba thời kì Cổ – Trung – Tân vương quốc.',
    tags: ['Ai Cập cổ đại', 'sông Nin', 'Kim tự tháp', 'chữ tượng hình', 'văn minh cổ đại'],
    estimated_minutes: 12,
    preset_params: [
      { key: 'thoi_ky', label: 'Thời kì vương quốc', min: 1, max: 3, step: 1, default: 1, kind: 'select', options: [
        { value: 1, label: 'Cổ vương quốc (2686–2181 TCN)' },
        { value: 2, label: 'Trung vương quốc (2055–1650 TCN)' },
        { value: 3, label: 'Tân vương quốc (1550–1069 TCN)' },
      ] },
      { key: 'muc_lu', label: 'Mực nước lũ sông Nin', unit: 'm', min: 4, max: 11, step: 0.5, default: 7.5 },
      { key: 'nhan_cong', label: 'Nhân công xây dựng (nghìn người)', unit: 'nghìn', min: 10, max: 100, step: 5, default: 30 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Điều chỉnh mực nước lũ sông Nin về mức lí tưởng 8 m (16 cubit) để quan sát năng suất lúa mì đạt cực đại.',
        check: { param: 'muc_lu', op: 'approx', value: 8, tolerance: 0.5 },
        hint: 'Mực lũ quá thấp gây hạn hán, quá cao phá hủy kênh mương.',
      },
      {
        id: 's2',
        instruction: 'Chuyển sang Tân vương quốc (giá trị 3) để so sánh quy mô bành trướng lãnh thổ và công trình đền đài.',
        check: { param: 'thoi_ky', op: 'eq', value: 3 },
        hint: 'Chọn mục Tân vương quốc ở thanh chọn Thời kì vương quốc.',
      },
      {
        id: 's3',
        instruction: 'Tăng lực lượng nhân công mùa nước nổi lên ít nhất 60 nghìn người để xem thời gian hoàn thành công trình lớn rút ngắn ra sao.',
        check: { param: 'nhan_cong', op: 'gte', value: 60 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số bội thu mùa vụ sông Nin', latex: 'Y = 100 \\cdot e^{-\\frac{(h - 8)^2}{6}}' },
        { label: 'Thời gian hoàn thành công trình (năm)', latex: 'T = \\frac{600}{N}' },
      ],
      readouts: [
        { label: 'Năng suất mùa vụ', expr: '100 * exp(-pow(muc_lu - 8, 2) / 6)', unit: '%', precision: 1 },
        { label: 'Thời gian dựng công trình', expr: '600 / nhan_cong', unit: 'năm', precision: 1 },
        { label: 'Quy mô dân số ước tính', expr: '1.5 + 1.2 * thoi_ky', unit: 'triệu', precision: 1 },
      ],
      chart: {
        kind: 'area',
        title: 'Năng suất nông nghiệp Ai Cập theo mực lũ sông Nin (m)',
        x_label: 'Mực nước lũ (m)',
        y_label: 'Năng suất (%)',
        x_min: 4,
        x_max: 11,
        samples: 28,
        series: [
          { name: 'Năng suất mùa vụ', expr: '100 * exp(-pow(x - 8, 2) / 6) * (0.85 + 0.05 * thoi_ky)', color: '#F59E0B' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls10-aicap-1',
        question: 'Nhà sử học Hê-rô-đốt gọi Ai Cập là "tặng phẩm của sông Nin" chủ yếu vì lí do nào?',
        options: [
          'Sông Nin hằng năm bồi đắp phù sa màu mỡ, tạo điều kiện phát triển nông nghiệp và hình thành nhà nước sớm',
          'Sông Nin nối liền Địa Trung Hải với Ấn Độ Dương bằng kênh đào tự nhiên',
          'Sông Nin cung cấp nguồn sắt dồi dào để chế tạo vũ khí',
          'Sông Nin ngăn chặn hoàn toàn các cuộc xâm lược từ Tây Á',
        ],
        answer_index: 0,
        explanation: 'Lũ sông Nin theo chu kì mang lượng phù sa lớn vào thung lũng sa mạc, đồng thời đòi hỏi cộng đồng liên kết trị thủy, thúc đẩy sự ra đời sớm của nhà nước Ai Cập cổ đại.',
      },
    ],
  },
  {
    id: 'lich-su-10-van-minh-luong-ha-an-do-trung-hoa',
    subject: 'lich_su',
    title: 'Văn minh Lưỡng Hà, Ấn Độ & Trung Hoa cổ – trung đại',
    grade: 10,
    chapter: 'Một số nền văn minh thế giới thời kì cổ – trung đại',
    difficulty: 'co_ban',
    engine_type: 'history_timeline_campaign',
    scene: 'trade_route',
    summary:
      'Đối chiếu các thành tựu trụ cột về chữ viết, tôn giáo, luật pháp và tứ đại phát minh của ba trung tâm văn minh phương Đông gắn với các dòng sông lớn.',
    tags: ['Lưỡng Hà', 'Ấn Độ', 'Trung Hoa', 'Tứ đại phát minh', 'Phật giáo', 'Nho giáo'],
    estimated_minutes: 14,
    preset_params: [
      { key: 'trung_tam', label: 'Trung tâm văn minh', min: 1, max: 3, step: 1, default: 2, kind: 'select', options: [
        { value: 1, label: 'Lưỡng Hà (Ti-grơ & Ơ-phrát)' },
        { value: 2, label: 'Ấn Độ (Sông Ấn & Sông Hằng)' },
        { value: 3, label: 'Trung Hoa (Hoàng Hà & Trường Giang)' },
      ] },
      { key: 'giao_luu', label: 'Cường độ giao lưu văn hóa', unit: '%', min: 20, max: 100, step: 5, default: 60 },
      { key: 'the_ky', label: 'Mốc lịch sử (TCN âm / CN dương)', unit: 'TK', min: -20, max: 14, step: 2, default: 2 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Trung tâm văn minh là Trung Hoa (3) để phân tích sự lan tỏa của giấy, kĩ thuật in, la bàn và thuốc súng.',
        check: { param: 'trung_tam', op: 'eq', value: 3 },
      },
      {
        id: 's2',
        instruction: 'Kéo thanh Mốc lịch sử đến thế kỉ 10 trở đi để theo dõi thời kì đỉnh cao giao lưu qua tuyến đường bộ và đường biển.',
        check: { param: 'the_ky', op: 'gte', value: 10 },
      },
      {
        id: 's3',
        instruction: 'Tăng cường độ giao lưu văn hóa lên từ 85% trở lên và quan sát chỉ số ảnh hưởng sang Đông Nam Á.',
        check: { param: 'giao_luu', op: 'gte', value: 85 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số lan tỏa văn minh', latex: 'I = G \\cdot \\left(0.6 + 0.15 \\cdot C\\right)' },
      ],
      readouts: [
        { label: 'Chỉ số lan tỏa khu vực', expr: 'giao_luu * (0.6 + 0.15 * trung_tam)', unit: 'điểm', precision: 1 },
        { label: 'Bề dày lịch sử tích lũy', expr: 'max(1, the_ky + 30)', unit: 'thế kỉ', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Mức độ ảnh hưởng các lĩnh vực cốt lõi theo trung tâm đã chọn',
        x_label: 'Lĩnh vực',
        y_label: 'Mức ảnh hưởng (%)',
        bars: [
          { label: 'Chữ viết & Luật', expr: 'clamp(70 + 10 * (3 - trung_tam) * 0.5 + 0.15 * giao_luu, 0, 100)', color: '#E11D48' },
          { label: 'Tôn giáo – Triết học', expr: 'clamp(65 + 15 * step(trung_tam - 2) + 0.2 * giao_luu, 0, 100)', color: '#F59E0B' },
          { label: 'Kĩ thuật & KHTN', expr: 'clamp(55 + 12 * trung_tam + 0.15 * giao_luu, 0, 100)', color: '#0EA5E9' },
          { label: 'Kiến trúc & Đô thị', expr: 'clamp(68 + 5 * trung_tam + 0.12 * giao_luu, 0, 100)', color: '#10B981' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls10-phuongdong-1',
        question: 'Thành tựu toán học nào của cư dân Ấn Độ cổ đại đã trở thành nền tảng cho hệ đếm toàn cầu ngày nay?',
        options: [
          'Hệ đếm lục thập phân chia giờ thành 60 phút',
          'Phát minh hệ chữ số thập phân gồm 10 chữ số, đặc biệt là chữ số 0',
          'Định lí hình học về tam giác vuông và số Pi chính xác đến 7 chữ số',
          'Bàn tính cơ học dùng trong thương mại đường biển',
        ],
        answer_index: 1,
        explanation: 'Người Ấn Độ cổ đại phát minh hệ chữ số 0–9 (về sau người Ả Rập truyền sang châu Âu nên hay gọi là chữ số Ả Rập). Hệ 60 thuộc về người Lưỡng Hà.',
      },
    ],
  },
  {
    id: 'lich-su-10-van-minh-hy-lap-la-ma',
    subject: 'lich_su',
    title: 'Văn minh Hy Lạp – La Mã cổ đại & Dân chủ Athens',
    grade: 10,
    chapter: 'Một số nền văn minh thế giới thời kì cổ – trung đại',
    difficulty: 'co_ban',
    engine_type: 'history_timeline_campaign',
    scene: 'timeline_era',
    summary:
      'Mô phỏng cấu trúc thiết chế thành bang (Polis) Athens, quy mô quyền công dân so với nô lệ và tiến trình mở rộng Đế chế La Mã quanh Địa Trung Hải.',
    tags: ['Hy Lạp', 'La Mã', 'Polis', 'dân chủ chủ nô', 'Luật 12 bảng', 'Địa Trung Hải'],
    estimated_minutes: 13,
    preset_params: [
      { key: 'cong_dan', label: 'Tỉ lệ công dân có quyền bầu cử', unit: '%', min: 8, max: 30, step: 2, default: 14 },
      { key: 'no_le', label: 'Tỉ lệ nô lệ trong thành bang', unit: '%', min: 20, max: 60, step: 5, default: 40 },
      { key: 'tuyen_bien', label: 'Số thương cảng Địa Trung Hải', unit: 'cảng', min: 10, max: 80, step: 5, default: 35 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Quan sát tỉ lệ công dân nam trưởng thành tại Athens ở mức 14% và tỉ lệ nô lệ 40% để nhận diện bản chất "dân chủ chủ nô".',
        check: { param: 'no_le', op: 'gte', value: 45 },
        hint: 'Tăng tỉ lệ nô lệ lên ít nhất 45% để thấy sức ép lao động trong kinh tế điền trang – thủ công.',
      },
      {
        id: 's2',
        instruction: 'Mở rộng số thương cảng Địa Trung Hải lên ít nhất 60 cảng để mô phỏng thời kì "Pax Romana" (Hòa bình La Mã).',
        check: { param: 'tuyen_bien', op: 'gte', value: 60 },
      },
      {
        id: 's3',
        instruction: 'Điều chỉnh tỉ lệ công dân lên 24% để so sánh tác động của cải cách mở rộng quyền công dân (sắc lệnh Caracalla 212).',
        check: { param: 'cong_dan', op: 'gte', value: 24 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Tỉ lệ cư dân không có quyền công dân', latex: 'R_{\\text{non}} = 100\\% - C_{\\text{dân}}' },
        { label: 'Chỉ số thương mại hàng hải', latex: 'M = 1.8 \\cdot P + 0.5 \\cdot N_{\\text{nô lệ}}' },
      ],
      readouts: [
        { label: 'Nhóm không có quyền bầu cử', expr: '100 - cong_dan', unit: '%', precision: 0 },
        { label: 'Chỉ số thương mại biển', expr: '1.8 * tuyen_bien + 0.5 * no_le', unit: 'điểm', precision: 1 },
        { label: 'Tỉ lệ ngoại kiều & phụ nữ/trẻ em', expr: 'max(0, 100 - cong_dan - no_le)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Cơ cấu xã hội thành bang cổ đại (%)',
        x_label: 'Tầng lớp xã hội',
        y_label: 'Tỉ trọng (%)',
        bars: [
          { label: 'Công dân bầu cử', expr: 'cong_dan', color: '#6366F1' },
          { label: 'Phụ nữ, trẻ em, ngoại kiều', expr: 'max(0, 100 - cong_dan - no_le)', color: '#0EA5E9' },
          { label: 'Nô lệ', expr: 'no_le', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls10-hylap-1',
        question: 'Vì sao nền dân chủ Athens cổ đại được đánh giá là tiến bộ nhưng vẫn mang tính hạn chế lịch sử?',
        options: [
          'Quyền bầu cử chỉ dành cho nam công dân tự do trưởng thành; phụ nữ, ngoại kiều và đông đảo nô lệ bị gạt ra ngoài',
          'Chỉ cho phép quân đội tham gia Đại hội công dân',
          'Không có hệ thống luật pháp thành văn và tòa án xét xử',
          'Hoàn toàn phụ thuộc vào quyết định của vua Ba Tư',
        ],
        answer_index: 0,
        explanation: 'Dân chủ Athens là dân chủ trực tiếp của giai cấp chủ nô và nam công dân tự do; đại bộ phận dân cư (nô lệ, phụ nữ, ngoại kiều) không có quyền chính trị.',
      },
    ],
  },
  {
    id: 'lich-su-10-con-duong-to-lua',
    subject: 'lich_su',
    title: 'Con đường Tơ lụa & Giao thương Á – Âu',
    grade: 10,
    chapter: 'Một số nền văn minh thế giới thời kì cổ – trung đại',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'trade_route',
    summary:
      'Phân tích hành trình thương mại xuyên lục địa dài hơn 6.400 km từ Trường An qua Trung Á tới Địa Trung Hải, tính thời gian lữ hành, biên độ giá tơ lụa và sự truyền bá tôn giáo – kĩ thuật.',
    tags: ['Con đường Tơ lụa', 'Trường An', 'Samarkand', 'giao lưu Đông Tây', 'thương mại'],
    estimated_minutes: 14,
    preset_params: [
      { key: 'toc_do', label: 'Tốc độ đoàn lạc đà (km/ngày)', unit: 'km/ngày', min: 20, max: 45, step: 5, default: 30 },
      { key: 'tram_thue', label: 'Số trạm trung chuyển & thuế quan', unit: 'trạm', min: 3, max: 12, step: 1, default: 6 },
      { key: 'an_ninh', label: 'Mức độ ổn định chính trị (Pax)', unit: '%', min: 30, max: 100, step: 5, default: 75 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Tăng số trạm trung chuyển lên 10 trạm để thấy giá bán tơ lụa tại Rome đội lên gấp nhiều lần giá gốc ở Trường An.',
        check: { param: 'tram_thue', op: 'gte', value: 10 },
      },
      {
        id: 's2',
        instruction: 'Nâng mức ổn định chính trị lên 90% (thời Đường – Mông Cổ) để xem lưu lượng giao thương tăng vọt.',
        check: { param: 'an_ninh', op: 'gte', value: 90 },
      },
      {
        id: 's3',
        instruction: 'Giảm tốc độ đoàn lạc đà xuống 20 km/ngày qua sa mạc Taklamakan và ghi nhận tổng số ngày hành trình.',
        check: { param: 'toc_do', op: 'lte', value: 20 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Thời gian hành trình toàn tuyến (6400 km)', latex: 'T = \\frac{6400}{v}' },
        { label: 'Hệ số đội giá qua k trạm thuế', latex: 'K = (1 + 0.14)^k' },
      ],
      readouts: [
        { label: 'Thời gian đi hết tuyến', expr: '6400 / toc_do', unit: 'ngày', precision: 0 },
        { label: 'Hệ số đội giá tại phương Tây', expr: 'pow(1.14, tram_thue)', unit: 'lần', precision: 2 },
        { label: 'Chỉ số thông suốt thương mại', expr: 'an_ninh * (toc_do / 30)', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'line',
        title: 'Hệ số giá tơ lụa dọc tuyến Trường An → Địa Trung Hải',
        x_label: 'Chặng thương mại (trạm)',
        y_label: 'Giá tương đối (lần giá gốc)',
        x_min: 0,
        x_max: 12,
        samples: 25,
        series: [
          { name: 'Giá theo thuế quan', expr: 'pow(1.14, min(x, tram_thue)) * (1 + (100 - an_ninh) / 200)', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls10-tolua-1',
        question: 'Ngoài việc buôn bán hàng hóa xa xỉ, ý nghĩa lịch sử sâu rộng nhất của Con đường Tơ lụa là gì?',
        options: [
          'Giúp châu Âu thiết lập ngay hệ thống thuộc địa ở Trung Quốc từ thế kỉ II TCN',
          'Trở thành cầu nối giao lưu văn hóa, tôn giáo (Phật giáo, Hồi giáo) và truyền bá các phát minh khoa học – kĩ thuật Đông – Tây',
          'Thay thế hoàn toàn vai trò của nông nghiệp ở các quốc gia Trung Á',
          'Chấm dứt mọi cuộc chiến tranh giữa các đế chế cổ đại',
        ],
        answer_index: 1,
        explanation: 'Con đường Tơ lụa không chỉ vận chuyển tơ lụa, hương liệu mà còn lan truyền Phật giáo, kĩ thuật làm giấy, in ấn, y học và tri thức giữa hai châu lục Á – Âu.',
      },
    ],
  },
  {
    id: 'lich-su-07-phat-kien-dia-li-the-ky-15-16',
    subject: 'lich_su',
    title: 'Các cuộc Phát kiến địa lí thế kỉ XV – XVI',
    grade: 7,
    chapter: 'Tây Âu từ thế kỉ V đến nửa đầu thế kỉ XVI',
    difficulty: 'co_ban',
    engine_type: 'history_timeline_campaign',
    scene: 'trade_route',
    summary:
      'Tái hiện 4 hải trình mở ra kỉ nguyên đại dương: B. Đi-a-xơ (1487), C. Cô-lôm-bô (1492), V. đa Ga-ma (1497–1498) và F. Ma-gien-lăng (1519–1522) cùng tác động thương mại toàn cầu.',
    tags: ['Phát kiến địa lí', 'Cô-lôm-bô', 'Vasco da Gama', 'Magellan', 'Caravel'],
    estimated_minutes: 12,
    preset_params: [
      { key: 'hai_trinh', label: 'Hải trình lịch sử', min: 1, max: 4, step: 1, default: 4, kind: 'select', options: [
        { value: 1, label: 'B. Đi-a-xơ (1487) – Mũi Hảo Vọng' },
        { value: 2, label: 'C. Cô-lôm-bô (1492) – Châu Mỹ' },
        { value: 3, label: 'V. đa Ga-ma (1498) – Ấn Độ' },
        { value: 4, label: 'F. Ma-gien-lăng (1519–1522) – Vòng quanh Trái Đất' },
      ] },
      { key: 'van_toc_tau', label: 'Tốc độ tàu Caravel (hải lí/ngày)', unit: 'nm/ngày', min: 60, max: 160, step: 10, default: 100 },
      { key: 'ti_le_ton_that', label: 'Rủi ro bão & bệnh scurvy', unit: '%', min: 10, max: 80, step: 5, default: 35 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn hải trình V. đa Ga-ma (3) để xem tuyến vòng qua châu Phi tới cảng Ca-li-cút (Ấn Độ) phá vỡ thế độc quyền thương mại Địa Trung Hải.',
        check: { param: 'hai_trinh', op: 'eq', value: 3 },
      },
      {
        id: 's2',
        instruction: 'Chọn hải trình F. Ma-gien-lăng (4) và tăng tốc độ tàu Caravel lên ít nhất 130 hải lí/ngày để ước tính thời gian vượt Thái Bình Dương.',
        check: { param: 'van_toc_tau', op: 'gte', value: 130 },
      },
      {
        id: 's3',
        instruction: 'Đặt mức rủi ro lên 70% để phản ánh thực tế khắc nghiệt: đoàn Ma-gien-lăng xuất phát 5 tàu nhưng chỉ 1 tàu Victoria trở về Tây Ban Nha.',
        check: { param: 'ti_le_ton_that', op: 'gte', value: 70 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chiều dài hải trình ước tính (hải lí)', latex: 'D(k) = 6000 \\cdot k + 3500 \\cdot \\max(0, k - 3)^2' },
        { label: 'Thời gian di chuyển trên biển (ngày)', latex: 't_{\\text{biển}} = \\frac{D}{v}' },
      ],
      readouts: [
        { label: 'Quãng đường hải trình', expr: '6000 * hai_trinh + 12000 * step(hai_trinh - 4)', unit: 'hải lí', precision: 0 },
        { label: 'Số ngày vượt biển (thuần)', expr: '(6000 * hai_trinh + 12000 * step(hai_trinh - 4)) / van_toc_tau', unit: 'ngày', precision: 0 },
        { label: 'Tỉ lệ thủy thủ sống sót', expr: '100 - ti_le_ton_that', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'So sánh quãng đường các hải trình lớn (nghìn hải lí)',
        x_label: 'Nhà thám hiểm',
        y_label: 'Quãng đường (nghìn hải lí)',
        bars: [
          { label: 'B. Đi-a-xơ', expr: '6 * (100 / van_toc_tau) * (van_toc_tau / 100)', color: '#0EA5E9' },
          { label: 'C. Cô-lôm-bô', expr: '8.5', color: '#F59E0B' },
          { label: 'V. đa Ga-ma', expr: '21', color: '#10B981' },
          { label: 'Ma-gien-lăng', expr: '37.5 * (1 - 0.001 * ti_le_ton_that)', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls07-phatkien-1',
        question: 'Cuộc thám hiểm nào lần đầu tiên chứng minh bằng thực tiễn rằng Trái Đất có hình cầu?',
        options: [
          'Chuyến đi của B. Đi-a-xơ năm 1487 tới cực Nam châu Phi',
          'Chuyến đi của C. Cô-lôm-bô năm 1492 tới vùng biển Ca-ri-bê',
          'Chuyến đi vòng quanh thế giới của đoàn thám hiểm F. Ma-gien-lăng (1519–1522)',
          'Chuyến đi của V. đa Ga-ma năm 1498 tới Tây Nam Ấn Độ',
        ],
        answer_index: 2,
        explanation: 'Đoàn thám hiểm Ma-gien-lăng xuất phát từ Tây Ban Nha đi về hướng Tây qua Đại Tây Dương, Thái Bình Dương, Ấn Độ Dương rồi trở về điểm xuất phát năm 1522.',
      },
    ],
  },
  {
    id: 'lich-su-10-van-minh-phuc-hung-tay-au',
    subject: 'lich_su',
    title: 'Phong trào Văn hóa Phục hưng Tây Âu (TK XIV – XVII)',
    grade: 10,
    chapter: 'Một số nền văn minh thế giới thời kì cổ – trung đại',
    difficulty: 'co_ban',
    engine_type: 'history_timeline_campaign',
    scene: 'timeline_era',
    summary:
      'Khảo sát sự bùng nổ tư tưởng Chủ nghĩa nhân văn tại I-ta-li-a rồi lan khắp Tây Âu nhờ máy in Gutenberg, từ nghệ thuật Leonardo da Vinci đến cuộc cách mạng thiên văn Cô-péc-ních – Ga-li-lê.',
    tags: ['Phục hưng', 'Chủ nghĩa nhân văn', 'Gutenberg', 'Leonardo da Vinci', 'Copernicus'],
    estimated_minutes: 12,
    preset_params: [
      { key: 'giai_doan', label: 'Năm lịch sử (1350–1650)', unit: 'năm', min: 1350, max: 1650, step: 25, default: 1500 },
      { key: 'may_in', label: 'Số xưởng in Gutenberg hoạt động', unit: 'xưởng', min: 1, max: 250, step: 10, default: 81 },
      { key: 'bao_tro', label: 'Đầu tư bảo trợ đô thị (Medici)', unit: '%', min: 20, max: 100, step: 5, default: 70 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Kéo mốc năm lịch sử tới 1450 trở đi — thời điểm máy in chữ rời kim loại của Gutenberg ra đời tại Đức.',
        check: { param: 'giai_doan', op: 'gte', value: 1450 },
      },
      {
        id: 's2',
        instruction: 'Tăng số xưởng in lên ít nhất 180 xưởng để quan sát tốc độ phổ biến tri thức khoa học và tác phẩm nhân văn.',
        check: { param: 'may_in', op: 'gte', value: 180 },
      },
      {
        id: 's3',
        instruction: 'Điều chỉnh mức bảo trợ đô thị lên 90% để mô phỏng thời kì hoàng kim Phục hưng ở Florence và Venice.',
        check: { param: 'bao_tro', op: 'gte', value: 90 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Sản lượng ấn bản tri thức (nghìn bản/năm)', latex: 'B = 0.8 \\cdot N_{\\text{in}} \\cdot \\left(0.5 + \\frac{P}{100}\\right)' },
      ],
      readouts: [
        { label: 'Ấn bản lưu hành mỗi năm', expr: '0.8 * may_in * (0.5 + bao_tro / 100)', unit: 'nghìn bản', precision: 1 },
        { label: 'Chi phí 1 cuốn sách tương đối', expr: '100 / (1 + 0.08 * may_in)', unit: '% trước 1450', precision: 1 },
      ],
      chart: {
        kind: 'area',
        title: 'Sự bùng nổ số lượng sách in & tri thức Phục hưng (1350–1650)',
        x_label: 'Năm',
        y_label: 'Chỉ số phổ biến tri thức',
        x_min: 1350,
        x_max: 1650,
        samples: 30,
        series: [
          { name: 'Chỉ số tri thức', expr: '10 + step(x - 1450) * pow(max(0, x - 1445) / 25, 1.8) * (bao_tro / 70)', color: '#A855F7' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls10-phuchung-1',
        question: 'Tư tưởng cốt lõi của phong trào Văn hóa Phục hưng ở Tây Âu là gì?',
        options: [
          'Củng cố quyền lực tuyệt đối của Giáo hội Thiên Chúa giáo thời Trung đại',
          'Khôi phục chế độ chiếm hữu nô lệ cổ đại Hy Lạp – La Mã',
          'Chủ nghĩa nhân văn: đề cao giá trị, trí tuệ, tự do của con người và tinh thần khoa học thực nghiệm',
          'Chủ trương đóng cửa kinh tế, ngăn cản giao thương hàng hải',
        ],
        answer_index: 2,
        explanation: 'Văn hóa Phục hưng mượn tinh hoa cổ đại để khẳng định giá trị con người, phê phán lễ giáo khắc nghiệt của Giáo hội phong kiến và mở đường cho khoa học cận đại.',
      },
    ],
  },
  {
    id: 'lich-su-10-van-minh-dong-nam-a-co-trung-dai',
    subject: 'lich_su',
    title: 'Văn minh Đông Nam Á cổ – trung đại & Thương mại biển',
    grade: 10,
    chapter: 'Một số nền văn minh thế giới thời kì cổ – trung đại',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'trade_route',
    summary:
      'Khám phá quá trình hình thành văn minh Đông Nam Á trên nền tảng văn hóa bản địa (lúa nước, trống đồng) kết hợp tiếp biến có chọn lọc văn minh Ấn Độ – Trung Hoa qua tuyến gió mùa biển Đông và eo biển Malacca.',
    tags: ['Đông Nam Á', 'Angkor Wat', 'Borobudur', 'Malacca', 'tiếp biến văn hóa'],
    estimated_minutes: 14,
    preset_params: [
      { key: 'giai_doan_dna', label: 'Giai đoạn phát triển', min: 1, max: 3, step: 1, default: 2, kind: 'select', options: [
        { value: 1, label: 'Hình thành & sơ kì (Đầu CN – TK VII)' },
        { value: 2, label: 'Phát triển rực rỡ (TK VII – XV)' },
        { value: 3, label: 'Chuyển biến & thương mại biển (TK XVI – XIX)' },
      ] },
      { key: 'ban_dia', label: 'Tỉ trọng yếu tố bản địa', unit: '%', min: 40, max: 80, step: 5, default: 60 },
      { key: 'hai_thuong', label: 'Mức độ giao thương eo biển Malacca', unit: '%', min: 20, max: 100, step: 5, default: 75 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Giai đoạn 2 (TK VII – XV) để khảo sát thời kì hoàng kim của Angkor (Campuchia), Đại Việt, Pagan (Myanmar) và Majapahit (Indonesia).',
        check: { param: 'giai_doan_dna', op: 'eq', value: 2 },
      },
      {
        id: 's2',
        instruction: 'Giữ tỉ trọng yếu tố bản địa trên 65% để nhận rõ nguyên tắc tiếp biến: ngoại sinh luôn được bản địa hóa sâu sắc.',
        check: { param: 'ban_dia', op: 'gte', value: 65 },
      },
      {
        id: 's3',
        instruction: 'Tăng giao thương eo biển Malacca lên 90% để thấy vai trò ngã tư hàng hải giữa Ấn Độ Dương và Thái Bình Dương.',
        check: { param: 'hai_thuong', op: 'gte', value: 90 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số bản sắc tiếp biến', latex: 'S = 0.6 \\cdot B + 0.4 \\cdot H \\cdot \\left(0.7 + 0.15 \\cdot G\\right)' },
      ],
      readouts: [
        { label: 'Chỉ số phát triển văn minh', expr: '0.6 * ban_dia + 0.4 * hai_thuong * (0.7 + 0.15 * giai_doan_dna)', unit: 'điểm', precision: 1 },
        { label: 'Tỉ trọng yếu tố tiếp thu ngoại sinh', expr: '100 - ban_dia', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Các lớp cấu thành văn minh Đông Nam Á (%)',
        x_label: 'Thành tố văn hóa',
        y_label: 'Mức đóng góp',
        bars: [
          { label: 'Bản địa (lúa nước, tín ngưỡng)', expr: 'ban_dia', color: '#10B981' },
          { label: 'Ảnh hưởng Ấn Độ (Hindu/Phật)', expr: '(100 - ban_dia) * 0.55', color: '#F59E0B' },
          { label: 'Ảnh hưởng Trung Hoa', expr: '(100 - ban_dia) * 0.30', color: '#E11D48' },
          { label: 'Hồi giáo & Phương Tây', expr: '(100 - ban_dia) * 0.15 * (giai_doan_dna / 2)', color: '#6366F1' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls10-dna-1',
        question: 'Quần thể kiến trúc Angkor Wat (Campuchia) và đền Borobudur (Indonesia) là minh chứng tiêu biểu cho điều gì?',
        options: [
          'Sự sao chép nguyên bản kiến trúc đền thờ Trung Hoa',
          'Sự tiếp thu có chọn lọc tôn giáo – nghệ thuật Ấn Độ kết hợp tài hoa và tín ngưỡng bản địa Đông Nam Á',
          'Kĩ thuật xây dựng do thương nhân châu Âu mang tới thế kỉ XVI',
          'Mô hình kiến trúc quân sự phòng thủ vùng cao nguyên',
        ],
        answer_index: 1,
        explanation: 'Angkor Wat (Hindu rồi Phật giáo) và Borobudur (Phật giáo) kết hợp hài hòa kiến trúc Ấn Độ với phong cách điêu khắc và vũ trụ quan bản địa Đông Nam Á.',
      },
    ],
  },
  {
    id: 'lich-su-06-nha-nuoc-van-lang-au-lac',
    subject: 'lich_su',
    title: 'Nhà nước Văn Lang – Âu Lạc & Thành Cổ Loa',
    grade: 6,
    chapter: 'Việt Nam từ khoảng thế kỉ VII TCN đến đầu thế kỉ X',
    difficulty: 'co_ban',
    engine_type: 'history_timeline_campaign',
    scene: 'timeline_era',
    summary:
      'Khảo sát sự hình thành nền văn minh sông Hồng (văn hóa Đông Sơn, trống đồng Ngọc Lũ), tổ chức nhà nước sơ khai Văn Lang và cấu trúc quân sự 3 vòng thành xoáy trôn ốc Cổ Loa của Âu Lạc.',
    tags: ['Văn Lang', 'Âu Lạc', 'Đông Sơn', 'Trống đồng', 'Cổ Loa', 'An Dương Vương'],
    estimated_minutes: 12,
    preset_params: [
      { key: 'vong_thanh', label: 'Số vòng thành Cổ Loa bảo vệ', unit: 'vòng', min: 1, max: 3, step: 1, default: 3 },
      { key: 'luc_luong_no', label: 'Số mũi tên đồng/lượt bắn (Nỏ Liên Châu)', unit: 'mũi', min: 1, max: 10, step: 1, default: 5 },
      { key: 'trinh_do_dong', label: 'Trình độ luyện kim đồng thau', unit: '%', min: 40, max: 100, step: 5, default: 85 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Quan sát cấu trúc 3 vòng thành Cổ Loa (Nội – Trung – Ngoại, tổng chu vi ~16 km) kết hợp hào nước nối sông Hoàng.',
        check: { param: 'vong_thanh', op: 'eq', value: 3 },
      },
      {
        id: 's2',
        instruction: 'Tăng số mũi tên đồng mỗi lượt bắn lên 8 mũi để đánh giá ưu thế hỏa lực của lẫy nỏ Cổ Loa phát hiện khảo cổ học.',
        check: { param: 'luc_luong_no', op: 'gte', value: 8 },
      },
      {
        id: 's3',
        instruction: 'Nâng trình độ luyện kim đồng thau lên 95% để xem chất lượng công cụ nông nghiệp và trống đồng Đông Sơn.',
        check: { param: 'trinh_do_dong', op: 'gte', value: 95 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số phòng thủ thành Cổ Loa', latex: 'D = 25 \\cdot V + 3.5 \\cdot A + 0.25 \\cdot M' },
      ],
      readouts: [
        { label: 'Tổng chu vi phòng thủ ước tính', expr: '1.65 + 6.5 * step(vong_thanh - 2) + 8 * step(vong_thanh - 3)', unit: 'km', precision: 2 },
        { label: 'Chỉ số phòng thủ tổng hợp', expr: '25 * vong_thanh + 3.5 * luc_luong_no + 0.25 * trinh_do_dong', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'bar',
        title: 'Chu vi các vòng thành Cổ Loa (km)',
        x_label: 'Vòng thành',
        y_label: 'Chu vi (km)',
        bars: [
          { label: 'Thành Nội', expr: '1.65', color: '#E11D48' },
          { label: 'Thành Trung', expr: '6.5 * step(vong_thanh - 2)', color: '#F59E0B' },
          { label: 'Thành Ngoại', expr: '8.0 * step(vong_thanh - 3)', color: '#10B981' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls06-vanlang-1',
        question: 'Hai nhu cầu bức thiết nào đã thúc đẩy các bộ lạc Lạc Việt liên kết thành lập Nhà nước Văn Lang vào khoảng thế kỉ VII TCN?',
        options: [
          'Mở rộng buôn bán đường biển sang châu Âu và khai thác vàng',
          'Sự áp đặt hành chính từ các triều đại phương Bắc',
          'Nhu cầu xây dựng các thành bang thương mại độc lập',
          'Nhu cầu trị thủy – làm thủy lợi nông nghiệp lúa nước và chống giặc ngoại xâm',
        ],
        answer_index: 3,
        explanation: 'Cư dân lưu vực sông Hồng phải cùng nhau đắp đê chống lũ, dẫn nước trồng lúa và đoàn kết bảo vệ lãnh thổ trước nguy cơ ngoại xâm.',
      },
    ],
  },
  {
    id: 'lich-su-06-khoi-nghia-hai-ba-trung',
    subject: 'lich_su',
    title: 'Khởi nghĩa Hai Bà Trưng (40–43) chống nhà Hán',
    grade: 6,
    chapter: 'Việt Nam từ khoảng thế kỉ VII TCN đến đầu thế kỉ X',
    difficulty: 'co_ban',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Mô phỏng cuộc khởi nghĩa mở đầu thời kì đấu tranh giành độc lập trong hơn 1000 năm Bắc thuộc: từ Hát Môn (3/40) tiến đánh Mê Linh, Cổ Loa, Luy Lâu, làm chủ 65 thành trì.',
    tags: ['Hai Bà Trưng', 'Hát Môn', 'Mê Linh', 'Luy Lâu', 'chống Bắc thuộc'],
    estimated_minutes: 12,
    preset_params: [
      { key: 'giai_doan', label: 'Tiến độ chiến dịch (40–43)', min: 1, max: 4, step: 1, default: 2, kind: 'select', options: [
        { value: 1, label: 'Tháng 3/40: Phất cờ ở Hát Môn' },
        { value: 2, label: 'Giải phóng Mê Linh – Cổ Loa – Luy Lâu' },
        { value: 3, label: 'Xưng Vương, đóng đô Mê Linh (65 thành)' },
        { value: 4, label: '42–43: Kháng chiến chống Mã Viện tại Lãng Bạc' },
      ] },
      { key: 'lien_ket', label: 'Số quận huyện hưởng ứng', unit: 'thành', min: 10, max: 65, step: 5, default: 45 },
      { key: 'tuong_linh', label: 'Mức độ huy động nghĩa quân địa phương', unit: '%', min: 30, max: 100, step: 5, default: 80 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Giai đoạn 2 để quan sát mũi tiến công thần tốc từ cửa sông Hát đánh thẳng vào trị sở Luy Lâu khiến Tô Định phải bỏ chạy.',
        check: { param: 'giai_doan', op: 'eq', value: 2 },
      },
      {
        id: 's2',
        instruction: 'Kéo thanh Số quận huyện hưởng ứng lên tối đa 65 thành để thấy phạm vi giải phóng khắp Giao Chỉ, Cửu Chân, Nhật Nam và Hợp Phố.',
        check: { param: 'lien_ket', op: 'eq', value: 65 },
      },
      {
        id: 's3',
        instruction: 'Chuyển sang Giai đoạn 4 (42–43) để phân tích cuộc kháng chiến kiên cường chống 2 vạn quân tinh nhuệ của Mã Viện.',
        check: { param: 'giai_doan', op: 'eq', value: 4 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Tỉ lệ lãnh thổ được giải phóng', latex: 'P = \\frac{N_{\\text{thành}}}{65} \\times 100\\%' },
      ],
      readouts: [
        { label: 'Phạm vi kiểm soát chính quyền', expr: '(lien_ket / 65) * 100', unit: '%', precision: 1 },
        { label: 'Chỉ số sức mạnh nghĩa quân', expr: '0.7 * tuong_linh + 0.45 * lien_ket', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'line',
        title: 'Diễn biến quy mô kiểm soát lãnh thổ (năm 40–43)',
        x_label: 'Năm (40 → 43)',
        y_label: 'Số thành trì kiểm soát',
        x_min: 40,
        x_max: 43,
        samples: 25,
        series: [
          { name: 'Thành trì tự chủ', expr: 'max(0, lien_ket * (1 - 0.55 * step(x - 42.2) * (x - 42.2)))', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls06-hbt-1',
        question: 'Ý nghĩa lịch sử to lớn nhất của cuộc khởi nghĩa Hai Bà Trưng (năm 40–43) là gì?',
        options: [
          'Mở đầu truyền thống bất khuất chống Bắc thuộc, khẳng định ý chí độc lập tự chủ và vai trò của phụ nữ Việt Nam',
          'Chấm dứt hoàn toàn ách đô hộ của các triều đại phong kiến phương Bắc',
          'Đưa đất nước bước vào kỉ nguyên độc lập lâu dài suốt thời phong kiến',
          'Xây dựng hệ thống thương cảng lớn nhất Đông Nam Á',
        ],
        answer_index: 0,
        explanation: 'Dù chỉ giữ được độc lập gần 3 năm, khởi nghĩa Hai Bà Trưng là cuộc nổi dậy lớn đầu tiên giành lại chính quyền tự chủ trong thời kì Bắc thuộc.',
      },
    ],
  },
  {
    id: 'lich-su-06-nha-nuoc-van-xuan-ly-bi',
    subject: 'lich_su',
    title: 'Khởi nghĩa Lý Bí & Nhà nước Vạn Xuân (542–602)',
    grade: 6,
    chapter: 'Việt Nam từ khoảng thế kỉ VII TCN đến đầu thế kỉ X',
    difficulty: 'co_ban',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Theo dõi diễn biến cuộc khởi nghĩa Lý Bí đánh đuổi quân nhà Lương, lập nước Vạn Xuân (544) và chiến thuật du kích đầm Dạ Trạch độc đáo của Triệu Quang Phục.',
    tags: ['Lý Bí', 'Vạn Xuân', 'Triệu Quang Phục', 'Dạ Trạch', 'chống nhà Lương'],
    estimated_minutes: 12,
    preset_params: [
      { key: 'giai_doan', label: 'Chặng kháng chiến', min: 1, max: 3, step: 1, default: 2, kind: 'select', options: [
        { value: 1, label: '542–544: Khởi nghĩa thắng lợi, lập nước Vạn Xuân' },
        { value: 2, label: '545–550: Triệu Quang Phục du kích đầm Dạ Trạch' },
        { value: 3, label: '550–602: Hậu Lý Nam Đế giữ nền tự chủ' },
      ] },
      { key: 'du_kich', label: 'Hiệu quả chiến thuật đánh đêm Dạ Trạch', unit: '%', min: 30, max: 100, step: 5, default: 80 },
      { key: 'tieu_hao_dich', label: 'Tỉ lệ tiêu hao quân nhà Lương theo năm', unit: '%/năm', min: 10, max: 40, step: 2, default: 24 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Giai đoạn 1 để xem ý nghĩa quốc hiệu "Vạn Xuân" và niên hiệu "Thiên Đức" (544) khẳng định vị thế ngang hàng với phương Bắc.',
        check: { param: 'giai_doan', op: 'eq', value: 1 },
      },
      {
        id: 's2',
        instruction: 'Chuyển sang Giai đoạn 2 và tăng hiệu quả đánh đêm Dạ Trạch lên 90% để quan sát sự suy yếu của đạo quân Trần Bá Tiên.',
        check: { param: 'du_kich', op: 'gte', value: 90 },
      },
      {
        id: 's3',
        instruction: 'Tăng mức tiêu hao địch lên 30%/năm để thấy bước ngoặt phản công năm 550 giải phóng thành Long Biên.',
        check: { param: 'tieu_hao_dich', op: 'gte', value: 30 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Binh lực quân Lương còn lại sau n năm', latex: 'F(n) = 100 \\cdot \\left(1 - \\frac{r}{100}\\right)^n' },
      ],
      readouts: [
        { label: 'Lực lượng địch còn lại năm 550', expr: '100 * pow(1 - tieu_hao_dich / 100, 5)', unit: '%', precision: 1 },
        { label: 'Ưu thế địa hình đầm lầy', expr: 'du_kich * 0.95', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'line',
        title: 'Tương quan lực lượng tại chiến trường Dạ Trạch (545–550)',
        x_label: 'Số năm kháng chiến (từ 545)',
        y_label: 'Sức chiến đấu (%)',
        x_min: 0,
        x_max: 5,
        samples: 26,
        series: [
          { name: 'Quân nhà Lương', expr: '100 * pow(1 - tieu_hao_dich / 100, x)', color: '#64748B' },
          { name: 'Nghĩa quân Triệu Quang Phục', expr: 'min(100, 35 + 0.14 * du_kich * x)', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls06-vanxuan-1',
        question: 'Lý Bí đặt quốc hiệu là "Vạn Xuân" (năm 544) thể hiện khát vọng gì của nhân dân ta?',
        options: [
          'Mong muốn nền độc lập, thái bình của đất nước được trường tồn muôn đời',
          'Kỉ niệm chiến thắng diễn ra vào đúng mùa xuân năm 544',
          'Đặt theo tên một dòng sông lớn ở đồng bằng Bắc Bộ',
          'Thể hiện sự lệ thuộc vào nhà Lương ở phương Bắc',
        ],
        answer_index: 0,
        explanation: 'Quốc hiệu Vạn Xuân (muôn mùa xuân) cùng việc Lý Bí xưng Nam Đế, đặt niên hiệu riêng và đúc tiền riêng thể hiện ý chí độc lập trường tồn.',
      },
    ],
  },
  {
    id: 'lich-su-10-van-minh-cham-pa-phu-nam',
    subject: 'lich_su',
    title: 'Văn minh Chăm-pa & Phù Nam (Thương cảng Óc Eo – Hội An)',
    grade: 10,
    chapter: 'Một số nền văn minh trên đất nước Việt Nam trước năm 1858',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'trade_route',
    summary:
      'Khảo sát hai nền văn minh cổ lớn ở miền Trung và Nam Bộ Việt Nam: nghệ thuật xây tháp gạch không mạch vữa của Chăm-pa (Mỹ Sơn) và mạng lưới kênh đào – thương cảng quốc tế Óc Eo của Phù Nam.',
    tags: ['Chăm-pa', 'Phù Nam', 'Óc Eo', 'Thánh địa Mỹ Sơn', 'thương mại biển'],
    estimated_minutes: 13,
    preset_params: [
      { key: 'nen_vm', label: 'Nền văn minh khảo sát', min: 1, max: 2, step: 1, default: 1, kind: 'select', options: [
        { value: 1, label: 'Văn minh Chăm-pa (TK II – XV)' },
        { value: 2, label: 'Văn minh Phù Nam (TK I – VII)' },
      ] },
      { key: 'luu_luong_tau', label: 'Lưu lượng thương thuyền quốc tế/mùa', unit: 'thuyền', min: 20, max: 200, step: 10, default: 90 },
      { key: 'mang_kenh', label: 'Độ phủ hạ tầng cảng – kênh đào', unit: '%', min: 30, max: 100, step: 5, default: 75 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Văn minh Phù Nam (2) để phân tích vai trò trạm trung chuyển Óc Eo nơi khảo cổ tìm thấy cả tiền vàng La Mã và gương đồng nhà Hán.',
        check: { param: 'nen_vm', op: 'eq', value: 2 },
      },
      {
        id: 's2',
        instruction: 'Tăng lưu lượng thương thuyền lên ít nhất 150 thuyền/mùa để xem quy mô thương mại biển giai đoạn TK III – V.',
        check: { param: 'luu_luong_tau', op: 'gte', value: 150 },
      },
      {
        id: 's3',
        instruction: 'Chuyển về Văn minh Chăm-pa (1) và nâng hạ tầng cảng – thủy lợi lên 90% để quan sát hệ thống cảng Đại Chiêm (Hội An) và giếng cổ Chăm.',
        check: { param: 'mang_kenh', op: 'gte', value: 90 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số phồn thịnh hải thương', latex: 'T = 0.55 \\cdot N_{\\text{thuyền}} \\cdot \\frac{H}{100}' },
      ],
      readouts: [
        { label: 'Chỉ số phồn thịnh thương cảng', expr: '0.55 * luu_luong_tau * (mang_kenh / 100)', unit: 'điểm', precision: 1 },
        { label: 'Đa dạng mặt hàng giao lưu', expr: '12 + 0.08 * luu_luong_tau + 4 * nen_vm', unit: 'nhóm hàng', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Cơ cấu kinh tế & di sản đặc trưng (%)',
        x_label: 'Lĩnh vực',
        y_label: 'Tỉ trọng',
        bars: [
          { label: 'Thương mại biển', expr: 'clamp(30 + 0.25 * luu_luong_tau + 10 * step(nen_vm - 2), 0, 100)', color: '#0EA5E9' },
          { label: 'Nông nghiệp lúa nước', expr: 'clamp(45 + 0.3 * mang_kenh, 0, 100)', color: '#10B981' },
          { label: 'Thủ công mỹ nghệ – gốm', expr: 'clamp(50 + 0.2 * mang_kenh + 8 * step(1 - nen_vm), 0, 100)', color: '#F59E0B' },
          { label: 'Kiến trúc đền tháp', expr: 'clamp(55 + 25 * step(1 - nen_vm) + 0.15 * mang_kenh, 0, 100)', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls10-champaphunam-1',
        question: 'Việc phát hiện tiền vàng La Mã, đồ trang sức Ấn Độ và đồ đồng Trung Hoa tại di chỉ Óc Eo (An Giang) chứng tỏ điều gì về Vương quốc Phù Nam?',
        options: [
          'Phù Nam từng bị Đế chế La Mã xâm lược trực tiếp',
          'Óc Eo là thương cảng quốc tế sầm uất bậc nhất Đông Nam Á, gắn kết chặt chẽ với tuyến thương mại biển Á – Âu',
          'Cư dân Phù Nam không có nền nông nghiệp và thủ công nghiệp riêng',
          'Phù Nam chỉ giao thương bằng đường bộ qua dãy Trường Sơn',
        ],
        answer_index: 1,
        explanation: 'Di chỉ Óc Eo chứng minh vị thế trung tâm ngoại thương đường biển lớn của Phù Nam trong các thế kỉ đầu Công nguyên.',
      },
    ],
  },
  {
    id: 'lich-su-11-chien-thang-bach-dang-938',
    subject: 'lich_su',
    title: 'Ngô Quyền & Trận thủy chiến Bạch Đằng (938)',
    grade: 11,
    chapter: 'Chiến tranh bảo vệ Tổ quốc và chiến tranh giải phóng dân tộc',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Mô phỏng thiên tài quân sự của Ngô Quyền: lợi dụng biên độ nhật triều cửa sông Bạch Đằng, bố trí trận địa cọc gỗ bịt sắt nhọn, nhử hạm đội Lưu Hoằng Tháo vào bẫy rồi tổng phản công lúc triều rút.',
    tags: ['Ngô Quyền', 'Bạch Đằng 938', 'thủy triều', 'cọc Bạch Đằng', 'chấm dứt Bắc thuộc'],
    estimated_minutes: 15,
    preset_params: [
      { key: 'gio_trieu', label: 'Thời điểm trong chu kì thủy triều (giờ)', unit: 'h', min: 0, max: 24, step: 1, default: 6 },
      { key: 'chieu_cao_coc', label: 'Độ cao mũi cọc so với mực nước ròng', unit: 'm', min: 0.8, max: 2.8, step: 0.2, default: 1.8 },
      { key: 'mat_do_coc', label: 'Mật độ cọc ngầm tại cửa sông', unit: 'cọc/100m²', min: 4, max: 20, step: 2, default: 12 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Đưa Thời điểm thủy triều về 6 giờ (đỉnh triều cường) để quan sát bãi cọc hoàn toàn chìm dưới nước, thuyền nhẹ ta nhử quân Nam Hán vượt qua.',
        check: { param: 'gio_trieu', op: 'approx', value: 6, tolerance: 1 },
        hint: 'Mực triều cao nhất quanh giờ thứ 6 giúp giấu kín bãi cọc ngầm.',
      },
      {
        id: 's2',
        instruction: 'Chuyển Thời điểm thủy triều sang 15–18 giờ (triều rút nhanh) để kích hoạt đòn phản công dồn chiến thuyền lớn Nam Hán đâm vào bãi cọc.',
        check: { param: 'gio_trieu', op: 'gte', value: 15 },
      },
      {
        id: 's3',
        instruction: 'Tăng mật độ cọc ngầm lên ít nhất 16 cọc/100m² để đánh giá tỉ lệ chiến thuyền địch bị đắm vỡ.',
        check: { param: 'mat_do_coc', op: 'gte', value: 16 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Mực nước triều cửa sông Bạch Đằng', latex: 'H(h) = 2.1 + 1.4 \\sin\\!\\left(\\frac{2\\pi h}{24}\\right)' },
        { label: 'Độ ngập đỉnh cọc (âm = cọc nhô phá thuyền)', latex: '\\Delta h = H(h) - h_{\\text{cọc}}' },
      ],
      readouts: [
        { label: 'Mực nước sông hiện tại', expr: '2.1 + 1.4 * sin(2 * pi * gio_trieu / 24)', unit: 'm', precision: 2 },
        { label: 'Khoảng cách mặt nước tới đầu cọc', expr: '(2.1 + 1.4 * sin(2 * pi * gio_trieu / 24)) - chieu_cao_coc', unit: 'm', precision: 2 },
        { label: 'Hiệu suất tiêu diệt chiến thuyền địch', expr: 'clamp(step(chieu_cao_coc - (2.1 + 1.4 * sin(2 * pi * gio_trieu / 24)) + 0.5) * (45 + 2.5 * mat_do_coc), 5, 96)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'line',
        title: 'Biến thiên mực nước triều Bạch Đằng & ngưỡng đỉnh cọc (24 giờ)',
        x_label: 'Giờ trong ngày (h)',
        y_label: 'Độ cao so với mực 0 (m)',
        x_min: 0,
        x_max: 24,
        samples: 48,
        series: [
          { name: 'Mực nước triều', expr: '2.1 + 1.4 * sin(2 * pi * x / 24)', color: '#0EA5E9' },
          { name: 'Ngưỡng đỉnh cọc', expr: 'chieu_cao_coc', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls11-bd938-1',
        question: 'Chiến thắng Bạch Đằng năm 938 của Ngô Quyền có ý nghĩa lịch sử vĩ đại như thế nào đối với dân tộc Việt Nam?',
        options: [
          'Chấm dứt vĩnh viễn hơn 1000 năm Bắc thuộc, mở ra kỉ nguyên độc lập, tự chủ lâu dài của dân tộc',
          'Mở đầu cuộc kháng chiến chống quân Tống xâm lược',
          'Đánh dấu sự thống nhất đất nước sau thời loạn 12 sứ quân',
          'Bắt đầu thời kì vương triều nhà Lý đóng đô ở Thăng Long',
        ],
        answer_index: 0,
        explanation: 'Chiến thắng Bạch Đằng năm 938 đập tan mộng xâm lược của nhà Nam Hán, chấm dứt hoàn toàn ách đô hộ phương Bắc kéo dài hơn một thiên niên kỉ.',
      },
    ],
  },
  {
    id: 'lich-su-07-nha-dinh-tien-le-chong-tong-981',
    subject: 'lich_su',
    title: 'Đinh Bộ Lĩnh thống nhất & Lê Hoàn kháng chiến chống Tống (981)',
    grade: 7,
    chapter: 'Việt Nam từ đầu thế kỉ X đến đầu thế kỉ XVI',
    difficulty: 'co_ban',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Tái hiện hai dấu mốc giữ vững nền độc lập non trẻ thế kỉ X: dẹp loạn 12 sứ quân lập nước Đại Cồ Việt (968) và trận đánh thủy – bộ chặn đứng quân Tống tại Bạch Đằng – Chi Lăng năm 981.',
    tags: ['Đinh Bộ Lĩnh', 'Đại Cồ Việt', 'Lê Hoàn', 'kháng chiến chống Tống 981', 'Hoa Lư'],
    estimated_minutes: 12,
    preset_params: [
      { key: 'su_quan', label: 'Số sứ quân đã thu phục (966–968)', unit: 'sứ quân', min: 1, max: 12, step: 1, default: 12 },
      { key: 'phoi_hop', label: 'Hiệp đồng thủy (Bạch Đằng) – bộ (Chi Lăng)', unit: '%', min: 30, max: 100, step: 5, default: 85 },
      { key: 'dia_hinh_hoalu', label: 'Lợi thế phòng thủ kinh đô Hoa Lư', unit: '%', min: 40, max: 100, step: 5, default: 90 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Đưa số sứ quân thu phục lên 12/12 để hoàn thành công cuộc thống nhất đất nước năm 968, lập nước Đại Cồ Việt.',
        check: { param: 'su_quan', op: 'eq', value: 12 },
      },
      {
        id: 's2',
        instruction: 'Nâng mức hiệp đồng thủy – bộ lên 90% để quan sát cách Lê Hoàn bẻ gãy hai gọng kìm quân Tống của Hầu Nhân Bảo.',
        check: { param: 'phoi_hop', op: 'gte', value: 90 },
      },
      {
        id: 's3',
        instruction: 'Giữ lợi thế phòng thủ núi đá vôi Hoa Lư từ 85% trở lên và đánh giá ý nghĩa chiến lược của kinh đô thời Đinh – Tiền Lê.',
        check: { param: 'dia_hinh_hoalu', op: 'gte', value: 85 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số thống nhất & quốc phòng Đại Cồ Việt', latex: 'S = 40 \\cdot \\frac{N_{\\text{sq}}}{12} + 0.35 \\cdot C + 0.25 \\cdot H' },
      ],
      readouts: [
        { label: 'Mức độ thống nhất quốc gia', expr: '(su_quan / 12) * 100', unit: '%', precision: 0 },
        { label: 'Chỉ số sức mạnh phòng thủ', expr: '40 * (su_quan / 12) + 0.35 * phoi_hop + 0.25 * dia_hinh_hoalu', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'bar',
        title: 'Các nhân tố quyết định thắng lợi thời Đinh – Tiền Lê',
        x_label: 'Nhân tố',
        y_label: 'Điểm đánh giá',
        bars: [
          { label: 'Thống nhất quốc gia', expr: '(su_quan / 12) * 100', color: '#E11D48' },
          { label: 'Hiệp đồng thủy – bộ', expr: 'phoi_hop', color: '#0EA5E9' },
          { label: 'Địa thế Hoa Lư', expr: 'dia_hinh_hoalu', color: '#10B981' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls07-dinhle-1',
        question: 'Hành động thái hậu Dương Vân Nga trao áo long bào cho Thập đạo tướng quân Lê Hoàn (năm 980) thể hiện điều gì?',
        options: [
          'Sự tranh giành quyền lực nội bộ làm suy yếu đất nước',
          'Đặt lợi ích sống còn của dân tộc trước họa xâm lăng của nhà Tống lên trên lợi ích của một dòng họ',
          'Thực hiện yêu cầu sắc phong của triều đình nhà Tống',
          'Chủ trương dời kinh đô ngay lập tức ra Thăng Long',
        ],
        answer_index: 1,
        explanation: 'Trước nguy cơ quân Tống xâm lược trong khi vua Đinh Toàn mới 6 tuổi, triều đình và Dương Vân Nga suy tôn Lê Hoàn lên ngôi để lãnh đạo kháng chiến thành công.',
      },
    ],
  },
  {
    id: 'lich-su-11-phong-tuyen-nhu-nguyet-1077',
    subject: 'lich_su',
    title: 'Lý Thường Kiệt & Phòng tuyến sông Như Nguyệt (1075–1077)',
    grade: 11,
    chapter: 'Chiến tranh bảo vệ Tổ quốc và chiến tranh giải phóng dân tộc',
    difficulty: 'nang_cao',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Phân tích hai giai đoạn kinh điển trong kháng chiến chống Tống thời Lý: "Tiên phát chế nhân" đánh phủ đầu Ung – Khâm – Liêm (1075) và phòng ngự kiên cố – chủ động giảng hòa trên phòng tuyến Như Nguyệt (1077).',
    tags: ['Lý Thường Kiệt', 'Như Nguyệt', 'Tiên phát chế nhân', 'Nam quốc sơn hà', 'chống Tống'],
    estimated_minutes: 16,
    preset_params: [
      { key: 'giai_doan', label: 'Giai đoạn chiến lược', min: 1, max: 3, step: 1, default: 2, kind: 'select', options: [
        { value: 1, label: '1075: Tiên phát chế nhân (Ung – Khâm – Liêm)' },
        { value: 2, label: 'Đầu 1077: Phòng ngự bờ Nam sông Như Nguyệt' },
        { value: 3, label: 'Xuân 1077: Vượt sông phản công & Giảng hòa' },
      ] },
      { key: 'chieu_dai_luy', label: 'Chiều dài chiến lũy đắp dọc sông Cầu', unit: 'km', min: 30, max: 100, step: 5, default: 80 },
      { key: 'tinh_than', label: 'Sĩ khí quân dân (tác động "Nam quốc sơn hà")', unit: '%', min: 50, max: 100, step: 5, default: 90 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Giai đoạn 1 (1075) để phân tích đòn đánh phá hủy kho lương tại Khâm Châu, Liêm Châu, Ung Châu làm chậm kế hoạch xâm lược của nhà Tống.',
        check: { param: 'giai_doan', op: 'eq', value: 1 },
      },
      {
        id: 's2',
        instruction: 'Chuyển sang Giai đoạn 2 và mở rộng phòng tuyến bờ Nam sông Như Nguyệt đạt ít nhất 85 km với rào tre dày đặc.',
        check: { param: 'chieu_dai_luy', op: 'gte', value: 85 },
      },
      {
        id: 's3',
        instruction: 'Chuyển sang Giai đoạn 3 (Xuân 1077) khi sĩ khí đạt 95% để quan sát đòn vượt sông tập kích doanh trại Quách Quỳ và chủ động "dùng biện sĩ bàn hòa".',
        check: { param: 'tinh_than', op: 'gte', value: 95 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Lương thảo còn lại của 10 vạn quân Tống', latex: 'L(w) = 100 \\cdot e^{-0.14 w}' },
        { label: 'Hiệu quả phòng ngự – phản công', latex: 'E = 0.45 \\cdot D_{\\text{lũy}} + 0.55 \\cdot M_{\\text{sĩ khí}}' },
      ],
      readouts: [
        { label: 'Hiệu quả phòng tuyến Như Nguyệt', expr: '0.45 * chieu_dai_luy + 0.55 * tinh_than', unit: 'điểm', precision: 1 },
        { label: 'Hao hụt quân Tống sau 3 tháng', expr: 'clamp(35 + 0.35 * chieu_dai_luy - 5 * (3 - giai_doan), 20, 75)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'line',
        title: 'Biến động tương quan lực lượng tại phòng tuyến Như Nguyệt (theo tuần)',
        x_label: 'Tuần chiến đấu (1 → 12)',
        y_label: 'Năng lực tác chiến (%)',
        x_min: 1,
        x_max: 12,
        samples: 24,
        series: [
          { name: 'Quân Tống (Quách Quỳ)', expr: '100 * exp(-0.11 * x)', color: '#64748B' },
          { name: 'Quân dân Đại Việt', expr: 'min(100, 62 + 0.32 * tinh_than * (x / 12))', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls11-nhunguyet-1',
        question: 'Tại sao sau khi đánh tan doanh trại quân Tống ở bờ Bắc sông Như Nguyệt (1077), Lý Thường Kiệt lại chủ động đề nghị giảng hòa?',
        options: [
          'Vì quân Đại Việt đã cạn kiệt lương thực và vũ khí',
          'Để "không nhọc tướng tá, khỏi tốn xương máu", giữ thể diện cho triều Tống nhằm sớm chấm dứt chiến tranh và bảo toàn hòa bình lâu dài',
          'Vì nhà Tống điều thêm 50 vạn viện binh áp sát Thăng Long',
          'Để nhượng vùng biên giới phía Bắc đổi lấy thông thương',
        ],
        answer_index: 1,
        explanation: 'Chủ động kết thúc chiến tranh bằng ngoại giao mềm dẻo trên thế thắng giúp tránh tổn thất không cần thiết và duy trì quan hệ hòa hiếu bền vững với phương Bắc.',
      },
    ],
  },
  {
    id: 'lich-su-10-van-minh-dai-viet-ly-tran',
    subject: 'lich_su',
    title: 'Văn minh Đại Việt thời Lý – Trần & Thăng Long',
    grade: 10,
    chapter: 'Một số nền văn minh trên đất nước Việt Nam trước năm 1858',
    difficulty: 'co_ban',
    engine_type: 'history_timeline_campaign',
    scene: 'timeline_era',
    summary:
      'Khám phá thời kì định hình rực rỡ của văn minh Đại Việt từ Chiếu dời đô (1010): Hoàng thành Thăng Long, Văn Miếu – Quốc Tử Giám (1070–1076), Thiền phái Trúc Lâm và luật Hình thư.',
    tags: ['Đại Việt', 'Thăng Long 1010', 'Văn Miếu', 'Quốc Tử Giám', 'Trúc Lâm Yên Tử'],
    estimated_minutes: 13,
    preset_params: [
      { key: 'trieu_dai', label: 'Giai đoạn Đại Việt', min: 1, max: 3, step: 1, default: 1, kind: 'select', options: [
        { value: 1, label: 'Thời Lý (1009–1225): Dời đô & Quốc Tử Giám' },
        { value: 2, label: 'Thời Trần (1226–1400): Hào khí Đông A & Trúc Lâm' },
        { value: 3, label: 'Thời Lê sơ (1428–1527): Nho giáo & Hồng Đức' },
      ] },
      { key: 'khoa_cu', label: 'Mức độ mở rộng khoa cử tuyển nhân tài', unit: '%', min: 20, max: 100, step: 5, default: 65 },
      { key: 'nong_nghiep', label: 'Hệ thống đê điều (Đê Đỉnh Nhĩ – Hà Đê sứ)', unit: '%', min: 40, max: 100, step: 5, default: 80 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Ở Thời Lý (1), quan sát bước ngoặt Chiếu dời đô (1010) mở ra không gian phát triển trung tâm tại đồng bằng sông Hồng.',
        check: { param: 'trieu_dai', op: 'eq', value: 1 },
      },
      {
        id: 's2',
        instruction: 'Chuyển sang Thời Trần (2) và nâng chỉ số đê điều lên 90% để ghi nhận việc đặt chức Hà Đê sứ (1248) đắp đê từ đầu nguồn tới cửa biển.',
        check: { param: 'nong_nghiep', op: 'gte', value: 90 },
      },
      {
        id: 's3',
        instruction: 'Chuyển sang Thời Lê sơ (3) và tăng mức độ khoa cử lên 95% (bia Tiến sĩ Văn Miếu, 3 năm mở một khoa thi Hội).',
        check: { param: 'khoa_cu', op: 'gte', value: 95 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số phát triển văn minh Đại Việt', latex: 'V = 0.5 \\cdot A_{\\text{đê}} + 0.5 \\cdot E_{\\text{khoa cử}}' },
      ],
      readouts: [
        { label: 'Chỉ số phát triển tổng hợp', expr: '0.5 * nong_nghiep + 0.5 * khoa_cu', unit: 'điểm', precision: 1 },
        { label: 'Số khoa thi đại diện mỗi thế kỉ', expr: 'round(4 + 8 * trieu_dai * (khoa_cu / 100))', unit: 'khoa', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Dấu ấn tư tưởng & thể chế theo triều đại (%)',
        x_label: 'Trụ cột văn hóa – tư tưởng',
        y_label: 'Mức ảnh hưởng (%)',
        bars: [
          { label: 'Phật giáo', expr: 'clamp(92 - 24 * (trieu_dai - 1), 35, 95)', color: '#F59E0B' },
          { label: 'Nho giáo & Khoa cử', expr: 'clamp(35 + 28 * (trieu_dai - 1) + 0.1 * khoa_cu, 30, 100)', color: '#E11D48' },
          { label: 'Tín ngưỡng bản địa', expr: 'clamp(78 + 0.12 * nong_nghiep, 70, 95)', color: '#10B981' },
          { label: 'Luật pháp thành văn', expr: 'clamp(55 + 18 * (trieu_dai - 1) + 0.1 * khoa_cu, 50, 100)', color: '#6366F1' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls10-daiviet-1',
        question: 'Sự kiện Lý Công Uẩn ban "Chiếu dời đô" từ Hoa Lư ra Đại La (Thăng Long) năm 1010 phản ánh tầm nhìn chiến lược nào?',
        options: [
          'Đưa kinh đô ra vùng đất hẹp nhiều núi đá để dễ cố thủ cục bộ',
          'Chuyển trung tâm quốc gia tới vùng địa thế bằng phẳng, giao thông thủy bộ thuận lợi, đủ sức xây dựng nước Đại Việt phồn thịnh lâu dài',
          'Tách biệt hoàn toàn vùng đồng bằng sông Hồng khỏi miền núi phía Bắc',
          'Phục vụ mục tiêu tiến đánh trực tiếp kinh đô nhà Tống',
        ],
        answer_index: 1,
        explanation: 'Hoa Lư chật hẹp thích hợp phòng thủ thời đầu, còn Thăng Long ở trung tâm đất nước, "muôn vật hết sức tươi tốt phồn thịnh", tạo thế mở mang kinh tế – văn hóa.',
      },
    ],
  },
  {
    id: 'lich-su-11-ba-lan-khang-chien-chong-mong-nguyen',
    subject: 'lich_su',
    title: 'Ba lần kháng chiến chống quân Mông – Nguyên (1258–1288)',
    grade: 11,
    chapter: 'Chiến tranh bảo vệ Tổ quốc và chiến tranh giải phóng dân tộc',
    difficulty: 'nang_cao',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Đối chiếu nghệ thuật quân sự "vườn không nhà trống", tránh thế giặc mạnh lúc đầu rồi phản công tại Đông Bộ Đầu (1258), Hàm Tử – Chương Dương – Tây Kết (1285) và Vân Đồn – Bạch Đằng (1288).',
    tags: ['Mông – Nguyên', 'nhà Trần', 'vườn không nhà trống', 'Hội nghị Diên Hồng', 'Chương Dương'],
    estimated_minutes: 16,
    preset_params: [
      { key: 'lan_kc', label: 'Lần kháng chiến', min: 1, max: 3, step: 1, default: 2, kind: 'select', options: [
        { value: 1, label: 'Lần 1 (1258): Đông Bộ Đầu – 3 vạn quân Mông Cổ' },
        { value: 2, label: 'Lần 2 (1285): Chương Dương – Hàm Tử – 50 vạn quân Nguyên' },
        { value: 3, label: 'Lần 3 (1287–1288): Vân Đồn – Bạch Đằng – 30 vạn quân Nguyên' },
      ] },
      { key: 'vuon_khong', label: 'Mức độ triệt để "Thanh dã" (vườn không nhà trống)', unit: '%', min: 40, max: 100, step: 5, default: 90 },
      { key: 'doan_ket', label: 'Sự đồng lòng "Hội nghị Diên Hồng"', unit: '%', min: 50, max: 100, step: 5, default: 95 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Lần 2 (1285) — thử thách khắc nghiệt nhất với 50 vạn quân Thoát Hoan và Toa Đô đánh kẹp từ hai đầu Nam – Bắc.',
        check: { param: 'lan_kc', op: 'eq', value: 2 },
      },
      {
        id: 's2',
        instruction: 'Nâng mức triệt để "vườn không nhà trống" lên 95% để quan sát thời gian quân Nguyên cạn kiệt lương thảo rút ngắn đột ngột.',
        check: { param: 'vuon_khong', op: 'gte', value: 95 },
      },
      {
        id: 's3',
        instruction: 'Chuyển sang Lần 3 (1287–1288) để phân tích đòn đánh chiến lược của Trần Khánh Dư tại Vân Đồn cắt đứt hoàn toàn đoàn thuyền lương Trương Văn Hổ.',
        check: { param: 'lan_kc', op: 'eq', value: 3 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Binh lực xâm lược (vạn quân)', latex: 'Q = 3 + 47 \\cdot \\mathbb{1}_{k=2} + 27 \\cdot \\mathbb{1}_{k=3}' },
        { label: 'Số ngày dự trữ lương của địch', latex: 'D_{\\text{lương}} = 95 \\cdot \\left(1 - 0.65 \\cdot \\frac{V}{100}\\right)' },
      ],
      readouts: [
        { label: 'Dự trữ lương địch còn cầm cự', expr: '95 * (1 - 0.65 * vuon_khong / 100)', unit: 'ngày', precision: 0 },
        { label: 'Chỉ số tổng lực toàn dân nhà Trần', expr: '0.5 * vuon_khong + 0.5 * doan_ket', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'bar',
        title: 'Thời gian đánh bại quân Mông – Nguyên qua 3 lần (tháng)',
        x_label: 'Cuộc kháng chiến',
        y_label: 'Thời gian (tháng)',
        bars: [
          { label: 'Lần 1 (1258)', expr: '0.6 * (110 - 0.2 * vuon_khong) / 92', color: '#F59E0B' },
          { label: 'Lần 2 (1285)', expr: '5.5 * (110 - 0.2 * vuon_khong) / 92', color: '#E11D48' },
          { label: 'Lần 3 (1288)', expr: '4.0 * (110 - 0.2 * doan_ket) / 91', color: '#10B981' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls11-mongnguyen-1',
        question: 'Kế sách "vườn không nhà trống" của nhà Trần trong 3 lần kháng chiến chống Mông – Nguyên nhằm khoét sâu vào điểm yếu chí tử nào của quân xâm lược?',
        options: [
          'Kĩ thuật chế tạo vũ khí công thành còn lạc hậu',
          'Đi xa hậu phương, hoàn toàn phụ thuộc vào việc cướp lương tại chỗ và đường tiếp tế kéo dài',
          'Thiếu kinh nghiệm chiến đấu ở vùng đồng bằng rộng lớn',
          'Không có lực lượng kị binh tinh nhuệ',
        ],
        answer_index: 1,
        explanation: 'Quân Mông – Nguyên quen tác chiến đánh nhanh, lấy chiến tranh nuôi chiến tranh; rút khỏi Thăng Long và cất giấu lương thực khiến địch lâm vào khủng hoảng hậu cần nghiêm trọng.',
      },
    ],
  },
  {
    id: 'lich-su-11-chien-thang-bach-dang-1288',
    subject: 'lich_su',
    title: 'Trần Quốc Tuấn & Trận quyết chiến Bạch Đằng (1288)',
    grade: 11,
    chapter: 'Chiến tranh bảo vệ Tổ quốc và chiến tranh giải phóng dân tộc',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Tái hiện kế hoạch phục kích hợp đồng thủy – bộ đỉnh cao ngày 9/4/1288 của Hưng Đạo Đại vương Trần Quốc Tuấn: đón lõng hạm đội Ô Mã Nhi tại sông Bạch Đằng – sông Chanh – sông Kênh, bắt sống toàn bộ bộ chỉ huy thủy quân Nguyên.',
    tags: ['Trần Quốc Tuấn', 'Bạch Đằng 1288', 'Ô Mã Nhi', 'Vân Đồn', 'Đông A'],
    estimated_minutes: 15,
    preset_params: [
      { key: 'van_don', label: 'Tỉ lệ thuyền lương Trương Văn Hổ bị đánh chìm', unit: '%', min: 30, max: 100, step: 5, default: 90 },
      { key: 'mui_phuc_kich', label: 'Số cánh quân mai phục hai bên bờ', unit: 'cánh', min: 2, max: 6, step: 1, default: 5 },
      { key: 'gio_phan_cong', label: 'Giờ phát lệnh phản công (9/4/1288)', unit: 'h', min: 8, max: 17, step: 1, default: 13 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Đưa tỉ lệ đánh chìm thuyền lương Vân Đồn lên 95% để buộc Thoát Hoan phải hạ lệnh rút quân sớm khỏi Thăng Long.',
        check: { param: 'van_don', op: 'gte', value: 95 },
      },
      {
        id: 's2',
        instruction: 'Bố trí đủ 5 cánh quân mai phục (Thượng hoàng, Vua Trần, Trần Quốc Tuấn, quân sông Chanh, thuyền hỏa công) khép kín vòng vây.',
        check: { param: 'mui_phuc_kich', op: 'gte', value: 5 },
      },
      {
        id: 's3',
        instruction: 'Chọn thời điểm phát lệnh tổng phản công đúng lúc triều rút mạnh (13–15 giờ) để tiêu diệt toàn bộ 400 chiến thuyền Ô Mã Nhi.',
        check: { param: 'gio_phan_cong', op: 'approx', value: 14, tolerance: 1 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Hiệu quả khép vòng vây Bạch Đằng', latex: 'K = 100 \\cdot e^{-\\frac{(h - 14)^2}{10}} \\cdot \\frac{N_{\\text{cánh}}}{6}' },
      ],
      readouts: [
        { label: 'Hiệu suất tiêu diệt hạm đội địch', expr: 'clamp(100 * exp(-pow(gio_phan_cong - 14, 2) / 10) * (0.4 + 0.1 * mui_phuc_kich), 10, 99)', unit: '%', precision: 1 },
        { label: 'Chiến thuyền địch bị tiêu diệt/thu giữ', expr: 'round(4 * clamp(100 * exp(-pow(gio_phan_cong - 14, 2) / 10) * (0.4 + 0.1 * mui_phuc_kich), 10, 99))', unit: 'thuyền', precision: 0 },
      ],
      chart: {
        kind: 'area',
        title: 'Hiệu suất đòn phục kích theo thời điểm triều rút ngày 9/4/1288',
        x_label: 'Giờ phát lệnh phản công (h)',
        y_label: 'Hiệu suất tiêu diệt địch (%)',
        x_min: 8,
        x_max: 17,
        samples: 36,
        series: [
          { name: 'Hiệu suất khép vòng vây', expr: 'clamp(100 * exp(-pow(x - 14, 2) / 10) * (0.4 + 0.1 * mui_phuc_kich), 10, 99)', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls11-bd1288-1',
        question: 'So với trận Bạch Đằng năm 938 (Ngô Quyền), trận Bạch Đằng năm 1288 (Trần Quốc Tuấn) có điểm phát triển mới nổi bật nào về nghệ thuật chiến dịch?',
        options: [
          'Chỉ đánh chặn quân địch ngay khi chúng vừa tiến vào cửa biển',
          'Sử dụng súng đại bác thần công bắn từ hai bên bờ sông',
          'Chủ động chuẩn bị trận địa quy mô lớn để đón lõng và tiêu diệt toàn bộ hạm đội địch trên đường tháo chạy, gắn chặt với đòn cắt lương Vân Đồn',
          'Chỉ diễn ra trên mặt biển khơi mà không cần bãi cọc ngầm',
        ],
        answer_index: 2,
        explanation: 'Năm 938 Ngô Quyền chặn địch khi chúng tiến vào; năm 1288 Trần Quốc Tuấn dự đoán chính xác đường rút lui của Ô Mã Nhi sau đòn Vân Đồn và tiêu diệt gọn toàn bộ thủy quân Nguyên.',
      },
    ],
  },
  {
    id: 'lich-su-11-cai-cach-ho-quy-ly-va-le-thanh-tong',
    subject: 'lich_su',
    title: 'Cải cách Hồ Quý Ly (cuối TK XIV) & Lê Thánh Tông (TK XV)',
    grade: 11,
    chapter: 'Một số cuộc cải cách lớn trong lịch sử Việt Nam (trước 1858)',
    difficulty: 'nang_cao',
    engine_type: 'history_timeline_campaign',
    scene: 'timeline_era',
    summary:
      'So sánh hệ thống hai cuộc cải cách lớn: Hồ Quý Ly (hạn điền, hạn nô, tiền giấy Thông bảo hội sao, chữ Nôm) và Lê Thánh Tông (6 Bộ – 6 Khoa, 13 Đạo thừa tuyên, Bộ luật Hồng Đức, quân điền).',
    tags: ['Hồ Quý Ly', 'Lê Thánh Tông', 'Luật Hồng Đức', 'cải cách hành chính', 'hạn điền'],
    estimated_minutes: 15,
    preset_params: [
      { key: 'cuoc_cc', label: 'Cuộc cải cách khảo sát', min: 1, max: 2, step: 1, default: 2, kind: 'select', options: [
        { value: 1, label: 'Hồ Quý Ly (1396–1406) – Nhà Hồ' },
        { value: 2, label: 'Lê Thánh Tông (1460–1497) – Lê sơ' },
      ] },
      { key: 'tap_quyen', label: 'Mức độ tập trung quyền lực trung ương', unit: '%', min: 40, max: 100, step: 5, default: 85 },
      { key: 'dong_thuan', label: 'Mức độ đồng thuận của nhân dân & sĩ phu', unit: '%', min: 25, max: 100, step: 5, default: 80 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Cải cách Hồ Quý Ly (1) và hạ mức đồng thuận xã hội xuống 40% để lý giải vì sao cải cách táo bạo nhưng chưa đủ thời gian củng cố lòng dân trước giặc Minh.',
        check: { param: 'dong_thuan', op: 'lte', value: 45 },
      },
      {
        id: 's2',
        instruction: 'Chuyển sang Cải cách Lê Thánh Tông (2) để quan sát mô hình hành chính 13 Đạo thừa tuyên, bỏ chức Tể tướng và cơ chế giám sát chéo 6 Bộ – 6 Khoa.',
        check: { param: 'cuoc_cc', op: 'eq', value: 2 },
      },
      {
        id: 's3',
        instruction: 'Đưa cả mức tập quyền và đồng thuận xã hội lên từ 85% trở lên để đánh giá thời kì cực thịnh Hồng Đức (1470–1497).',
        check: { param: 'tap_quyen', op: 'gte', value: 90 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số hiệu quả bền vững của cải cách', latex: 'E = \\sqrt{P_{\\text{tập quyền}} \\cdot C_{\\text{đồng thuận}}}' },
      ],
      readouts: [
        { label: 'Chỉ số hiệu quả bền vững', expr: 'sqrt(tap_quyen * dong_thuan)', unit: 'điểm', precision: 1 },
        { label: 'Tính ổn định bộ máy nhà nước', expr: '0.4 * tap_quyen + 0.6 * dong_thuan', unit: '%', precision: 1 },
      ],
      chart: {
        kind: 'bar',
        title: 'So sánh trọng tâm cải cách (%)',
        x_label: 'Trụ cột cải cách',
        y_label: 'Mức độ tác động',
        bars: [
          { label: 'Hành chính – Quân chủ', expr: 'clamp(0.8 * tap_quyen + 15 * step(cuoc_cc - 2), 0, 100)', color: '#E11D48' },
          { label: 'Ruộng đất – Kinh tế', expr: 'clamp(65 + 0.25 * dong_thuan, 0, 100)', color: '#10B981' },
          { label: 'Luật pháp – Giáo dục', expr: 'clamp(55 + 22 * step(cuoc_cc - 2) + 0.2 * dong_thuan, 0, 100)', color: '#6366F1' },
          { label: 'Tiền tệ – Văn hóa Nôm', expr: 'clamp(85 * step(1 - cuoc_cc) + 55 * step(cuoc_cc - 2) + 0.1 * tap_quyen, 0, 100)', color: '#F59E0B' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls11-caicach-1',
        question: 'Điểm tiến bộ nhân văn đặc sắc nhất của Bộ luật Hồng Đức (Quốc triều hình luật) dưới thời Lê Thánh Tông là gì?',
        options: [
          'Miễn hoàn toàn thuế cho tầng lớp quý tộc tôn thất',
          'Có nhiều điều khoản bảo vệ quyền lợi phụ nữ (quyền thừa kế, ly hôn), người già, trẻ nhỏ và chủ quyền lãnh thổ quốc gia',
          'Bãi bỏ hoàn toàn hệ thống khoa cử Nho giáo',
          'Sao chép nguyên văn toàn bộ luật nhà Đường không chỉnh sửa',
        ],
        answer_index: 1,
        explanation: 'Quốc triều hình luật kết hợp luật pháp phong kiến với truyền thống nhân đạo dân tộc, lần đầu tiên quy định rõ quyền tài sản và thừa kế của phụ nữ.',
      },
    ],
  },
  {
    id: 'lich-su-11-khoi-nghia-lam-son-1418-1427',
    subject: 'lich_su',
    title: 'Khởi nghĩa Lam Sơn & Chiến thắng Chi Lăng – Xương Giang (1418–1427)',
    grade: 11,
    chapter: 'Chiến tranh bảo vệ Tổ quốc và chiến tranh giải phóng dân tộc',
    difficulty: 'nang_cao',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Theo dõi hành trình 10 năm "nếm mật nằm gai" từ rừng núi Thanh Hóa chuyển hướng chiến lược vào Nghệ An, chiến thắng Tốt Động – Chúc Động (1426), diệt viện binh Liễu Thăng ở Chi Lăng – Xương Giang (10/1427) và Hội thề Đông Quan.',
    tags: ['Lê Lợi', 'Nguyễn Trãi', 'Lam Sơn', 'Chi Lăng – Xương Giang', 'Bình Ngô đại cáo'],
    estimated_minutes: 16,
    preset_params: [
      { key: 'giai_doan', label: 'Giai đoạn khởi nghĩa (1418–1427)', min: 1, max: 3, step: 1, default: 3, kind: 'select', options: [
        { value: 1, label: '1418–1423: Hoạt động ở miền tây Thanh Hóa' },
        { value: 2, label: '1424–1426: Giải phóng Nghệ An – Tân Bình – Thuận Hóa' },
        { value: 3, label: '1426–1427: Tốt Động – Chúc Động & Chi Lăng – Xương Giang' },
      ] },
      { key: 'tam_cong', label: 'Hiệu quả "Mưu phạt tâm công" (Nguyễn Trãi)', unit: '%', min: 40, max: 100, step: 5, default: 90 },
      { key: 'binh_luc_ta', label: 'Quy mô nghĩa quân Lam Sơn (nghìn người)', unit: 'nghìn', min: 2, max: 35, step: 1, default: 30 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Giai đoạn 2 (1424–1426) để phân tích kế sách thiên tài của Nguyễn Chích: chuyển địa bàn vào Nghệ An làm nơi đứng chân chiến lược.',
        check: { param: 'giai_doan', op: 'eq', value: 2 },
      },
      {
        id: 's2',
        instruction: 'Chuyển sang Giai đoạn 3 (1426–1427) và nâng hiệu quả "Mưu phạt tâm công" lên 95% để quan sát việc bức hàng hàng loạt thành trì mà không đổ máu.',
        check: { param: 'tam_cong', op: 'gte', value: 95 },
      },
      {
        id: 's3',
        instruction: 'Đưa quy mô nghĩa quân lên từ 30 nghìn người trở lên để mô phỏng cục diện "vây thành, diệt viện" tiêu diệt 15 vạn viện binh Liễu Thăng – Mộc Thạnh.',
        check: { param: 'binh_luc_ta', op: 'gte', value: 30 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Sức mạnh tổng hợp (Quân sự + Tâm công)', latex: 'S = 1.6 \\cdot Q + 0.55 \\cdot M_{\\text{tâm công}}' },
      ],
      readouts: [
        { label: 'Chỉ số ưu thế chiến trường', expr: '1.6 * binh_luc_ta + 0.55 * tam_cong', unit: 'điểm', precision: 1 },
        { label: 'Tỉ lệ thành giặc Minh quy hàng', expr: 'clamp(15 + 0.78 * tam_cong, 20, 96)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'area',
        title: 'Sự lớn mạnh của nghĩa quân Lam Sơn (1418–1427)',
        x_label: 'Năm (1418 → 1427)',
        y_label: 'Quy mô nghĩa quân (nghìn người)',
        x_min: 1418,
        x_max: 1427,
        samples: 28,
        series: [
          { name: 'Nghĩa quân Lam Sơn', expr: '2 + (binh_luc_ta - 2) * pow((x - 1418) / 9, 1.8)', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls11-lamson-1',
        question: 'Trong khởi nghĩa Lam Sơn (1418–1427), chiến lược "vây thành, diệt viện" được thể hiện rõ nhất ở sự kiện nào?',
        options: [
          'Tạm hòa với quân Minh tại núi Chí Linh năm 1423',
          'Vây chặt quân Vương Thông ở thành Đông Quan đồng thời chủ động phục kích tiêu diệt 15 vạn viện binh Liễu Thăng – Mộc Thạnh ở Chi Lăng – Xương Giang',
          'Rút toàn bộ quân chủ lực về cố thủ căn cứ Lam Sơn',
          'Tiến đánh trực tiếp kinh đô Bắc Kinh của nhà Minh',
        ],
        answer_index: 1,
        explanation: 'Thay vì đánh thẳng vào thành Đông Quan kiên cố gây thương vong lớn, bộ chỉ huy Lam Sơn bao vây Đông Quan và tiêu diệt gọn viện binh địch tại ải Chi Lăng – Xương Giang khiến Vương Thông buộc phải xin hòa.',
      },
    ],
  },
  {
    id: 'lich-su-08-trinh-nguyen-phan-tranh-va-khai-pha-nam-bo',
    subject: 'lich_su',
    title: 'Đàng Trong – Đàng Ngoài, Thương cảng Hội An – Phố Hiến & Khai phá Nam Bộ',
    grade: 8,
    chapter: 'Việt Nam từ đầu thế kỉ XVI đến thế kỉ XVIII',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'trade_route',
    summary:
      'Khảo sát cục diện phân tranh Trịnh – Nguyễn lấy sông Gianh làm ranh giới, sự hưng thịnh của đô thị thương cảng Hội An – Phố Hiến và công cuộc khai phá, xác lập chủ quyền vùng đất Nam Bộ (1698).',
    tags: ['Đàng Trong', 'Đàng Ngoài', 'Hội An', 'Phố Hiến', 'Nguyễn Hữu Cảnh', 'Nam Bộ'],
    estimated_minutes: 14,
    preset_params: [
      { key: 'thuong_cang', label: 'Đô thị thương cảng', min: 1, max: 3, step: 1, default: 2, kind: 'select', options: [
        { value: 1, label: 'Thăng Long – Kẻ Chợ (Đàng Ngoài)' },
        { value: 2, label: 'Hội An – Faifo (Đàng Trong)' },
        { value: 3, label: 'Phố Hiến – Hưng Yên (Đàng Ngoài)' },
      ] },
      { key: 'thuong_thuyen', label: 'Số thương thuyền ngoại quốc cập cảng/năm', unit: 'thuyền', min: 10, max: 120, step: 5, default: 65 },
      { key: 'dien_tich_nambo', label: 'Mức độ khai hoang đồn điền Nam Bộ', unit: '%', min: 20, max: 100, step: 5, default: 75 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn thương cảng Hội An (2) và tăng số thương thuyền Nhật Bản, Trung Hoa, Hà Lan lên ít nhất 90 thuyền/năm để xem độ sầm uất thế kỉ XVII.',
        check: { param: 'thuong_thuyen', op: 'gte', value: 90 },
      },
      {
        id: 's2',
        instruction: 'Nâng mức độ khai hoang vùng đất Nam Bộ lên 90% gắn với mốc 1698 khi Lễ Thành hầu Nguyễn Hữu Cảnh lập phủ Gia Định (dinh Trấn Biên & Phiên Trấn).',
        check: { param: 'dien_tich_nambo', op: 'gte', value: 90 },
      },
      {
        id: 's3',
        instruction: 'Chuyển sang Phố Hiến (3) để so sánh câu tục ngữ "Thứ nhất Kinh Kì, thứ nhì Phố Hiến" ở Đàng Ngoài.',
        check: { param: 'thuong_cang', op: 'eq', value: 3 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Sản lượng trao đổi hàng hóa thương cảng', latex: 'V = 1.4 \\cdot N_{\\text{thuyền}} + 0.8 \\cdot K_{\\text{Nam Bộ}}' },
      ],
      readouts: [
        { label: 'Chỉ số kim ngạch thương mại', expr: '1.4 * thuong_thuyen + 0.8 * dien_tich_nambo', unit: 'điểm', precision: 1 },
        { label: 'Sản lượng lúa gạo dự trữ Đàng Trong', expr: '40 + 1.8 * dien_tich_nambo', unit: 'nghìn tấn', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Mặt hàng giao thương chủ lực thế kỉ XVII – XVIII',
        x_label: 'Nhóm hàng hóa',
        y_label: 'Chỉ số trao đổi',
        bars: [
          { label: 'Tơ lụa & Đường mía', expr: '0.75 * thuong_thuyen + 15', color: '#F59E0B' },
          { label: 'Gốm sứ & Trầm hương', expr: '0.62 * thuong_thuyen + 18', color: '#E11D48' },
          { label: 'Lúa gạo Nam Bộ', expr: '0.95 * dien_tich_nambo', color: '#10B981' },
          { label: 'Vũ khí & Kim loại nhập', expr: '0.5 * thuong_thuyen + 10', color: '#6366F1' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls08-nambo-1',
        question: 'Sự kiện năm 1698 khi Thống suất Nguyễn Hữu Cảnh vào kinh lí miền Nam có ý nghĩa lịch sử quan trọng gì?',
        options: [
          'Chấm dứt cuộc nội chiến Trịnh – Nguyễn ở sông Gianh',
          'Chính thức thiết lập hệ thống hành chính phủ Gia Định (dinh Trấn Biên và dinh Phiên Trấn), khẳng định chủ quyền Việt Nam tại Nam Bộ',
          'Mở đầu cuộc khởi nghĩa nông dân Tây Sơn ở Quy Nhơn',
          'Kí kết thương ước mở cửa cảng Sài Gòn với Pháp',
        ],
        answer_index: 1,
        explanation: 'Năm 1698, Nguyễn Hữu Cảnh vâng lệnh chúa Nguyễn Phúc Chu lập phủ Gia Định, đặt mốc hành chính xác lập vùng đất Sài Gòn – Đồng Nai – Nam Bộ thuộc lãnh thổ Việt Nam.',
      },
    ],
  },
  {
    id: 'lich-su-11-quang-trung-rach-gam-xoai-mut-1785',
    subject: 'lich_su',
    title: 'Nguyễn Huệ & Trận thủy chiến Rạch Gầm – Xoài Mút (1785)',
    grade: 11,
    chapter: 'Chiến tranh bảo vệ Tổ quốc và chiến tranh giải phóng dân tộc',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Tái hiện trận đánh tiêu diệt gọn 5 vạn quân Xiêm xâm lược trên khúc sông Tiền (Mỹ Tho) đêm 19 rạng 20/1/1785: bố trí pháo binh trên cù lao Thới Sơn, nhử địch lọt vào trận địa mai phục và đánh hỏa công chớp nhoáng.',
    tags: ['Nguyễn Huệ', 'Tây Sơn', 'Rạch Gầm – Xoài Mút', 'chống quân Xiêm', 'sông Tiền'],
    estimated_minutes: 14,
    preset_params: [
      { key: 'gio_phuc_kich', label: 'Thời điểm khép chặt vòng vây (giờ ngày 20/1/1785)', unit: 'h', min: 1, max: 12, step: 1, default: 5 },
      { key: 'hoa_luc_phao', label: 'Mật độ hỏa lực pháo cù lao Thới Sơn', unit: '%', min: 40, max: 100, step: 5, default: 90 },
      { key: 'toc_do_bao_vay', label: 'Tốc độ khóa hai đầu Rạch Gầm & Xoài Mút', unit: '%', min: 40, max: 100, step: 5, default: 95 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Điều chỉnh thời điểm khép vòng vây về 5 giờ sáng (lúc triều lên đẩy thuyền Xiêm vào sâu trận địa dài 7 km giữa Rạch Gầm – Xoài Mút).',
        check: { param: 'gio_phuc_kich', op: 'approx', value: 5, tolerance: 1 },
      },
      {
        id: 's2',
        instruction: 'Tăng hỏa lực pháo từ cù lao Thới Sơn và hai bờ sông Tiền lên 95% để chia cắt đội hình 300 chiến thuyền quân Xiêm.',
        check: { param: 'hoa_luc_phao', op: 'gte', value: 95 },
      },
      {
        id: 's3',
        instruction: 'Giữ tốc độ khóa chặt hai cửa rạch trên 90% để quan sát tỉ lệ tiêu diệt gần như toàn bộ 5 vạn quân Xiêm chỉ trong một buổi sáng.',
        check: { param: 'toc_do_bao_vay', op: 'gte', value: 90 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Hiệu quả trận địa phục kích sông Tiền', latex: 'E = (0.5 F + 0.5 S) \\cdot e^{-\\frac{(h - 5)^2}{18}}' },
      ],
      readouts: [
        { label: 'Tỉ lệ tiêu diệt quân Xiêm', expr: 'clamp((0.5 * hoa_luc_phao + 0.5 * toc_do_bao_vay) * exp(-pow(gio_phuc_kich - 5, 2) / 18), 15, 95)', unit: '%', precision: 1 },
        { label: 'Binh lực Xiêm bị loại khỏi vòng chiến', expr: 'round(50 * clamp((0.5 * hoa_luc_phao + 0.5 * toc_do_bao_vay) * exp(-pow(gio_phuc_kich - 5, 2) / 18), 15, 95) / 100)', unit: 'nghìn quân', precision: 0 },
      ],
      chart: {
        kind: 'area',
        title: 'Hiệu quả khép kín trận địa Rạch Gầm – Xoài Mút theo giờ',
        x_label: 'Giờ tác chiến ngày 20/1/1785',
        y_label: 'Tỉ lệ tiêu diệt địch (%)',
        x_min: 1,
        x_max: 12,
        samples: 24,
        series: [
          { name: 'Hiệu suất phục kích', expr: 'clamp((0.5 * hoa_luc_phao + 0.5 * toc_do_bao_vay) * exp(-pow(x - 5, 2) / 18), 15, 95)', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls11-rgxm-1',
        question: 'Chiến thắng Rạch Gầm – Xoài Mút (tháng 1/1785) có ý nghĩa lịch sử to lớn như thế nào đối với phong trào Tây Sơn?',
        options: [
          'Đánh dấu Nguyễn Huệ lên ngôi Hoàng đế ở Phú Xuân',
          'Chấm dứt ngay lập tức chính quyền chúa Trịnh ở Đàng Ngoài',
          'Đánh đuổi 29 vạn quân Thanh ra khỏi kinh thành Thăng Long',
          'Đập tan mưu đồ xâm lược của 5 vạn quân Xiêm, bảo vệ vững chắc vùng đất Gia Định và đưa Tây Sơn thành phong trào dân tộc rộng lớn',
        ],
        answer_index: 3,
        explanation: 'Chiến thắng Rạch Gầm – Xoài Mút đập tan quân Xiêm do Nguyễn Ánh cầu viện, bảo vệ toàn vẹn lãnh thổ Nam Bộ và nâng cao uy tín lừng lẫy của Nguyễn Huệ.',
      },
    ],
  },
  {
    id: 'lich-su-11-quang-trung-ngoc-hoi-dong-da-1789',
    subject: 'lich_su',
    title: 'Quang Trung đại phá quân Thanh: Ngọc Hồi – Đống Đa (1789)',
    grade: 11,
    chapter: 'Chiến tranh bảo vệ Tổ quốc và chiến tranh giải phóng dân tộc',
    difficulty: 'nang_cao',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Mô phỏng cuộc hành quân thần tốc 600 km từ Phú Xuân ra Bắc và chiến dịch tiến công chớp nhoáng 5 đạo quân giải phóng Thăng Long chỉ trong 5 ngày đêm (30 Tết đến mùng 5 Tết Kỷ Dậu 1789).',
    tags: ['Quang Trung', 'Ngọc Hồi – Đống Đa', 'Tết Kỷ Dậu 1789', 'thần tốc', 'chống quân Thanh'],
    estimated_minutes: 16,
    preset_params: [
      { key: 'ngay_tet', label: 'Tiến độ 5 ngày thần tốc (Tết Kỷ Dậu 1789)', min: 1, max: 5, step: 1, default: 5, kind: 'select', options: [
        { value: 1, label: 'Đêm 30 Tết: Vượt sông Gián Khẩu, diệt đồn tiền tiêu' },
        { value: 2, label: 'Mùng 3 Tết: Hạ đồn Hà Hồi bằng tâm lí chiến' },
        { value: 3, label: 'Sáng Mùng 5: Mộc bản tẩm rơm ướt phá đồn Ngọc Hồi' },
        { value: 4, label: 'Sáng Mùng 5: Đô đốc Long đánh đồn Khương Thượng – Đống Đa' },
        { value: 5, label: 'Trưa Mùng 5 Tết: Vua Quang Trung tiến vào Thăng Long' },
      ] },
      { key: 'toc_do_hanh_quan', label: 'Tốc độ hành quân (cứ 3 người thay nhau cáng)', unit: 'km/ngày', min: 25, max: 55, step: 5, default: 45 },
      { key: 'dao_quan', label: 'Số đạo quân hợp vây Thăng Long', unit: 'đạo', min: 1, max: 5, step: 1, default: 5 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Tăng tốc độ hành quân thần tốc lên từ 45 km/ngày trở lên để tính thời gian vượt 600 km từ Phú Xuân ra Tam Điệp – Biện Sơn.',
        check: { param: 'toc_do_hanh_quan', op: 'gte', value: 45 },
      },
      {
        id: 's2',
        instruction: 'Bố trí đủ 5 đạo quân hợp đồng (chủ lực Ngọc Hồi, Đô đốc Long ở Đống Đa, Đô đốc Bảo ở Đại Áng, Đô đốc Tuyết ở Hải Dương, Đô đốc Lộc chặn Lạng Giang).',
        check: { param: 'dao_quan', op: 'eq', value: 5 },
      },
      {
        id: 's3',
        instruction: 'Chuyển mốc tiến độ sang Mùng 5 Tết (giá trị 3 hoặc 5) để quan sát sự tan rã hoàn toàn của 29 vạn quân Tôn Sĩ Nghị.',
        check: { param: 'ngay_tet', op: 'gte', value: 3 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Thời gian hành quân 600 km (ngày)', latex: 'T_{\\text{hành quân}} = \\frac{600}{v}' },
        { label: 'Sức ép hợp vây 5 đạo quân', latex: 'P = 18 \\cdot D_{\\text{đạo}} + 0.2 \\cdot v' },
      ],
      readouts: [
        { label: 'Thời gian Phú Xuân → Tam Điệp', expr: '600 / toc_do_hanh_quan', unit: 'ngày', precision: 1 },
        { label: 'Chỉ số bất ngờ & hợp vây', expr: 'clamp(16 * dao_quan + 0.4 * toc_do_hanh_quan, 20, 100)', unit: '%', precision: 0 },
        { label: 'Tỉ lệ tan rã 29 vạn quân Thanh', expr: 'clamp(18 * ngay_tet * (dao_quan / 5), 10, 98)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'line',
        title: 'Tiến trình sụp đổ phòng tuyến quân Thanh (Đêm 30 → Mùng 5 Tết)',
        x_label: 'Ngày chiến dịch (1 = Đêm 30 Tết, 5 = Trưa Mùng 5)',
        y_label: 'Sức kháng cự quân Thanh (%)',
        x_min: 1,
        x_max: 5,
        samples: 25,
        series: [
          { name: 'Quân Thanh (Tôn Sĩ Nghị)', expr: 'max(2, 100 * exp(-0.75 * (x - 1) * (dao_quan / 5)))', color: '#64748B' },
          { name: 'Tốc độ kiểm soát của Tây Sơn', expr: 'min(100, 18 + 20.5 * (x - 1) * (toc_do_hanh_quan / 45))', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls11-dongda-1',
        question: 'Nghệ thuật quân sự nổi bật nhất giúp Quang Trung đại phá 29 vạn quân Thanh chỉ trong 5 ngày Tết Kỷ Dậu (1789) là gì?',
        options: [
          'Phòng ngự bị động kéo dài chờ quân địch tự rút về nước',
          'Hành quân thần tốc, chọn đúng thời cơ bất ngờ (dịp Tết), kết hợp 5 đạo quân tiến công đồng loạt vào các cứ điểm then chốt Ngọc Hồi – Đống Đa',
          'Chia nhỏ quân thành các toán du kích đánh rải rác suốt 3 năm',
          'Dựa hoàn toàn vào hạm đội chiến thuyền ngoài Biển Đông',
        ],
        answer_index: 1,
        explanation: 'Quang Trung phát huy tối đa yếu tố thần tốc, bí mật, bất ngờ ("đánh cho để dài tóc..."), hiệp đồng chặt chẽ 5 đạo quân vừa đánh chính diện vừa vu hồi khóa đường rút.',
      },
    ],
  },
  {
    id: 'lich-su-11-cai-cach-minh-mang-va-trieu-nguyen',
    subject: 'lich_su',
    title: 'Triều Nguyễn & Cuộc cải cách hành chính vua Minh Mạng (1831–1832)',
    grade: 11,
    chapter: 'Một số cuộc cải cách lớn trong lịch sử Việt Nam (trước 1858)',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'timeline_era',
    summary:
      'Phân tích bước ngoặt tổ chức quốc gia thống nhất Đại Nam dưới thời vua Minh Mạng: xóa bỏ Bắc Thành – Gia Định Thành, chia cả nước thành 30 tỉnh và 1 phủ Thừa Thiên, lập Nội các và Cơ mật viện.',
    tags: ['Minh Mạng', 'Triều Nguyễn', '30 tỉnh', 'Nội các', 'Cơ mật viện', 'Đại Nam'],
    estimated_minutes: 14,
    preset_params: [
      { key: 'so_tinh', label: 'Số đơn vị cấp tỉnh trực thuộc trung ương', unit: 'tỉnh', min: 11, max: 30, step: 1, default: 30 },
      { key: 'hoi_ty', label: 'Thực thi luật "Hồi tỵ" phòng chống tham nhũng', unit: '%', min: 20, max: 100, step: 5, default: 90 },
      { key: 'giam_sat', label: 'Hiệu lực Đô sát viện & Khoa đạo giám sát', unit: '%', min: 30, max: 100, step: 5, default: 85 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Đưa số đơn vị cấp tỉnh lên đủ 30 tỉnh (+ phủ Thừa Thiên) năm 1831–1832 để xóa bỏ tính phân quyền của Bắc Thành và Gia Định Thành.',
        check: { param: 'so_tinh', op: 'eq', value: 30 },
      },
      {
        id: 's2',
        instruction: 'Tăng mức thực thi luật Hồi tỵ (quan lại không làm quan tại quê hương, người thân không cùng công sở) lên từ 90% trở lên.',
        check: { param: 'hoi_ty', op: 'gte', value: 90 },
      },
      {
        id: 's3',
        instruction: 'Nâng hiệu lực Đô sát viện lên 90% để đánh giá tính minh bạch và kỉ cương hành chính của bộ máy Đại Nam.',
        check: { param: 'giam_sat', op: 'gte', value: 90 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số thống nhất hành chính trung ương', latex: 'U = 100 \\cdot \\frac{N_{\\text{tỉnh}}}{30} \\cdot \\left(0.5 + 0.5 \\cdot \\frac{H}{100}\\right)' },
      ],
      readouts: [
        { label: 'Chỉ số thống nhất quản trị', expr: '(so_tinh / 30) * (50 + 0.5 * hoi_ty)', unit: 'điểm', precision: 1 },
        { label: 'Chỉ số liêm chính hành chính', expr: '0.55 * hoi_ty + 0.45 * giam_sat', unit: '%', precision: 1 },
      ],
      chart: {
        kind: 'bar',
        title: 'Hiệu quả cải cách Minh Mạng trên 4 phương diện',
        x_label: 'Phương diện quản trị',
        y_label: 'Điểm hiệu quả',
        bars: [
          { label: 'Thống nhất 30 tỉnh', expr: '(so_tinh / 30) * 100', color: '#E11D48' },
          { label: 'Luật Hồi tỵ chống bè phái', expr: 'hoi_ty', color: '#F59E0B' },
          { label: 'Giám sát Đô sát viện', expr: 'giam_sat', color: '#0EA5E9' },
          { label: 'Nội các & Cơ mật viện', expr: '0.5 * hoi_ty + 0.5 * giam_sat', color: '#10B981' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls11-minhmang-1',
        question: 'Giá trị kế thừa lớn nhất của cuộc cải cách hành chính vua Minh Mạng (1831–1832) đối với tổ chức hành chính Việt Nam hiện đại là gì?',
        options: [
          'Mô hình phân chia đơn vị hành chính cấp tỉnh trực thuộc trung ương và nguyên tắc giám sát, luân chuyển quan chức (luật Hồi tỵ)',
          'Chính sách bế quan tỏa cảng hạn chế giao thương phương Tây',
          'Chế độ phân phong ruộng đất cho quý tộc tôn thất ở các vùng biên viễn',
          'Tách riêng bộ máy hành chính Bắc Bộ và Nam Bộ thành hai chính quyền độc lập',
        ],
        answer_index: 0,
        explanation: 'Cuộc cải cách chia cả nước thành 30 tỉnh và 1 phủ Thừa Thiên đặt nền móng cho hệ thống phân cấp hành chính tỉnh – huyện – xã thống nhất từ Bắc chí Nam ngày nay.',
      },
    ],
  },
  {
    id: 'lich-su-11-chu-quyen-hoang-sa-truong-sa',
    subject: 'lich_su',
    title: 'Lịch sử xác lập & thực thi chủ quyền Hoàng Sa – Trường Sa của Việt Nam',
    grade: 11,
    chapter: 'Lịch sử bảo vệ chủ quyền, các quyền và lợi ích hợp pháp của Việt Nam ở Biển Đông',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'trade_route',
    summary:
      'Hệ thống hóa chuỗi bằng chứng lịch sử – pháp lí liên tục, hòa bình của Nhà nước Việt Nam từ thế kỉ XVII (Đội Hoàng Sa, Đội Bắc Hải, Phủ biên tạp lục, Châu bản triều Nguyễn) đến Công ước UNCLOS 1982.',
    tags: ['Hoàng Sa', 'Trường Sa', 'Biển Đông', 'Đội Hoàng Sa', 'Châu bản triều Nguyễn', 'UNCLOS 1982'],
    estimated_minutes: 15,
    preset_params: [
      { key: 'thoi_ky_cq', label: 'Giai đoạn thực thi chủ quyền', min: 1, max: 4, step: 1, default: 2, kind: 'select', options: [
        { value: 1, label: 'Thế kỉ XVII–XVIII: Chúa Nguyễn lập Đội Hoàng Sa & Bắc Hải' },
        { value: 2, label: '1802–1884: Triều Nguyễn cắm mốc, đo đạc, dựng miếu & Châu bản' },
        { value: 3, label: '1884–1975: Pháp & các chính quyền VN tiếp tục quản lí, dựng bia' },
        { value: 4, label: 'Từ 1975–nay: CHXHCN Việt Nam & Luật Biển VN 2012 / UNCLOS 1982' },
      ] },
      { key: 'chuyen_khao_sat', label: 'Số đợt phái đoàn/đội thuyền thực thi hằng năm', unit: 'đợt/năm', min: 1, max: 12, step: 1, default: 4 },
      { key: 'tu_lieu', label: 'Nhóm chứng cứ lịch sử – pháp lí đối chiếu', unit: 'nhóm', min: 1, max: 5, step: 1, default: 4 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Giai đoạn 1 (TK XVII–XVIII) để xem nhiệm vụ hằng năm của Đội Hoàng Sa (70 suất đinh ở đảo Lý Sơn) đi khai thác và tuần tra từ tháng 2 đến tháng 8 âm lịch.',
        check: { param: 'thoi_ky_cq', op: 'eq', value: 1 },
      },
      {
        id: 's2',
        instruction: 'Chuyển sang Giai đoạn 2 (Triều Nguyễn) để kiểm chứng Châu bản năm 1816 (vua Gia Long cắm cờ) và bản đồ Đại Nam nhất thống toàn đồ (1838).',
        check: { param: 'thoi_ky_cq', op: 'eq', value: 2 },
      },
      {
        id: 's3',
        instruction: 'Tăng số nhóm chứng cứ đối chiếu lên 5/5 (sử liệu VN, Châu bản, bản đồ phương Tây, văn bản hành chính Pháp, UNCLOS 1982) để thấy tính liên tục không gián đoạn.',
        check: { param: 'tu_lieu', op: 'eq', value: 5 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Bề dày thực thi chủ quyền liên tục (năm)', latex: 'Y = 2026 - 1630 = 396\\text{ năm liên tục}' },
      ],
      readouts: [
        { label: 'Mức độ hoàn thiện hồ sơ pháp lí', expr: '(tu_lieu / 5) * 100', unit: '%', precision: 0 },
        { label: 'Tần suất thực thi quản lí tích lũy', expr: 'chuyen_khao_sat * (30 + 25 * thoi_ky_cq)', unit: 'lượt', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: '5 trụ cột bằng chứng lịch sử – pháp lí về Hoàng Sa & Trường Sa',
        x_label: 'Nhóm bằng chứng',
        y_label: 'Giá trị pháp lí quốc tế',
        bars: [
          { label: 'Sử liệu & Phủ biên tạp lục', expr: '95 * step(tu_lieu - 1)', color: '#E11D48' },
          { label: 'Châu bản & Đại Nam nhất thống', expr: '98 * step(tu_lieu - 2)', color: '#F59E0B' },
          { label: 'Bản đồ phương Tây & Trung Hoa cổ', expr: '90 * step(tu_lieu - 3)', color: '#0EA5E9' },
          { label: 'Văn bản quản lí 1930–1975', expr: '92 * step(tu_lieu - 4)', color: '#6366F1' },
          { label: 'UNCLOS 1982 & Luật Biển VN', expr: '100 * step(tu_lieu - 5)', color: '#10B981' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls11-hsts-1',
        question: 'Nguyên tắc cốt lõi trong luật pháp quốc tế khẳng định chủ quyền hợp pháp của Việt Nam đối với hai quần đảo Hoàng Sa và Trường Sa là gì?',
        options: [
          'Nguyên tắc chiếm hữu thật sự, liên tục, hòa bình và với tư cách Nhà nước từ ít nhất thế kỉ XVII khi hai quần đảo còn vô chủ',
          'Nguyên tắc dựa vào khoảng cách địa lí gần nhất với đất liền',
          'Nguyên tắc kế thừa quyền đánh cá tự do trên biển cả',
          'Nguyên tắc chiếm đóng bằng vũ lực trong thế kỉ XX',
        ],
        answer_index: 0,
        explanation: 'Nhà nước Việt Nam là quốc gia đầu tiên xác lập và thực thi chủ quyền đối với Hoàng Sa, Trường Sa một cách thật sự, liên tục, công khai và hòa bình từ thế kỉ XVII.',
      },
    ],
  },
  {
    id: 'lich-su-11-cach-mang-tu-san-anh-va-my',
    subject: 'lich_su',
    title: 'Cách mạng tư sản Anh (1640) & Chiến tranh giành độc lập Bắc Mỹ (1775–1783)',
    grade: 11,
    chapter: 'Cách mạng tư sản và sự phát triển của chủ nghĩa tư bản',
    difficulty: 'co_ban',
    engine_type: 'history_timeline_campaign',
    scene: 'timeline_era',
    summary:
      'So sánh hai hình thức cách mạng tư sản tiêu biểu: nội chiến dẫn tới Quân chủ lập hiến ở Anh (Đạo luật Quyền 1689) và Chiến tranh giải phóng dân tộc lập Cộng hòa Liên bang ở 13 thuộc địa Bắc Mỹ (Tuyên ngôn Độc lập 4/7/1776).',
    tags: ['Cách mạng tư sản Anh', 'Quân chủ lập hiến', '13 thuộc địa Bắc Mỹ', 'George Washington', '1776'],
    estimated_minutes: 14,
    preset_params: [
      { key: 'mo_hinh', label: 'Mô hình cách mạng', min: 1, max: 2, step: 1, default: 2, kind: 'select', options: [
        { value: 1, label: 'Anh (1640–1689): Quân chủ lập hiến' },
        { value: 2, label: 'Bắc Mỹ (1775–1783): Cộng hòa Liên bang (Tam quyền phân lập)' },
      ] },
      { key: 'tam_quyen', label: 'Mức độ phân lập Lập pháp – Hành pháp – Tư pháp', unit: '%', min: 30, max: 100, step: 5, default: 85 },
      { key: 'thuoc_dia', label: 'Số bang/thuộc địa liên minh đoàn kết', unit: 'bang', min: 5, max: 13, step: 1, default: 13 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Mô hình 1 (Anh) để xem vai trò liên minh Tư sản – Quý tộc mới (Cromwell) và kết quả thiết lập thể chế Quân chủ lập hiến năm 1689.',
        check: { param: 'mo_hinh', op: 'eq', value: 1 },
      },
      {
        id: 's2',
        instruction: 'Chuyển sang Mô hình 2 (Bắc Mỹ) với đủ 13 bang liên kết để theo dõi bước ngoặt trận Saratoga (1777) và Yorktown (1781).',
        check: { param: 'thuoc_dia', op: 'eq', value: 13 },
      },
      {
        id: 's3',
        instruction: 'Nâng mức phân lập quyền lực lên 95% để phân tích Hiến pháp Mỹ năm 1787 (Lập pháp: Quốc hội, Hành pháp: Tổng thống, Tư pháp: Tòa án Tối cao).',
        check: { param: 'tam_quyen', op: 'gte', value: 95 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số thể chế tư sản hiện đại', latex: 'I = 0.6 \\cdot P_{\\text{phân quyền}} + 40 \\cdot \\frac{N_{\\text{bang}}}{13}' },
      ],
      readouts: [
        { label: 'Chỉ số thể chế pháp quyền', expr: '0.6 * tam_quyen + 40 * (thuoc_dia / 13)', unit: 'điểm', precision: 1 },
        { label: 'Tỉ lệ đoàn kết 13 thuộc địa', expr: '(thuoc_dia / 13) * 100', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'So sánh đặc trưng cách mạng tư sản Anh & Bắc Mỹ',
        x_label: 'Tiêu chí so sánh',
        y_label: 'Mức độ triệt để (%)',
        bars: [
          { label: 'Mở đường CNTB', expr: 'clamp(78 + 0.15 * tam_quyen, 0, 100)', color: '#10B981' },
          { label: 'Xóa bỏ vương quyền', expr: 'clamp(45 * step(1 - mo_hinh) + 95 * step(mo_hinh - 2), 0, 100)', color: '#E11D48' },
          { label: 'Tam quyền phân lập', expr: 'tam_quyen', color: '#6366F1' },
          { label: 'Quyền bầu cử phổ thông lúc đầu', expr: 'clamp(32 + 10 * step(mo_hinh - 2), 20, 60)', color: '#F59E0B' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls11-anhmy-1',
        question: 'Vì sao cuộc Chiến tranh giành độc lập của 13 thuộc địa Anh ở Bắc Mỹ (1775–1783) đồng thời là một cuộc cách mạng tư sản?',
        options: [
          'Vì cuộc chiến đã giải phóng nô lệ da đen ngay trong năm 1776',
          'Vì nó lật đổ ách thống trị thực dân Anh, xóa bỏ rào cản kìm hãm kinh tế và lập nhà nước Cộng hòa tư sản mở đường cho chủ nghĩa tư bản phát triển mạnh mẽ',
          'Vì nó được lãnh đạo bởi giai cấp công nhân công nghiệp',
          'Vì nó thiết lập chế độ quân chủ chuyên chế thống nhất châu Mỹ',
        ],
        answer_index: 1,
        explanation: 'Chiến tranh giành độc lập Bắc Mỹ giải quyết đồng thời hai nhiệm vụ: giải phóng dân tộc khỏi thực dân Anh và mở đường cho kinh tế tư bản chủ nghĩa phát triển tự do.',
      },
    ],
  },
  {
    id: 'lich-su-11-cach-mang-tu-san-phap-1789',
    subject: 'lich_su',
    title: 'Cách mạng tư sản Pháp (1789–1799) & Tuyên ngôn Nhân quyền',
    grade: 11,
    chapter: 'Cách mạng tư sản và sự phát triển của chủ nghĩa tư bản',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'timeline_era',
    summary:
      'Phân tích cuộc cách mạng tư sản triệt để nhất thế kỉ XVIII: từ phá ngục Ba-xti (14/7/1789), Tuyên ngôn Nhân quyền và Dân quyền (8/1789) đến đỉnh cao chuyên chính dân chủ Gia-cô-banh (1793–1794).',
    tags: ['Cách mạng Pháp 1789', 'Ngục Bastille', 'Tuyên ngôn Nhân quyền', 'Jacobins', 'Robespierre'],
    estimated_minutes: 15,
    preset_params: [
      { key: 'giai_doan_phap', label: 'Nấc thang cách mạng Pháp', min: 1, max: 4, step: 1, default: 3, kind: 'select', options: [
        { value: 1, label: '1789–1791: Phá ngục Bastille & Quân chủ lập hiến' },
        { value: 2, label: '1792–1793: Nền Cộng hòa thứ nhất (Phái Girondins)' },
        { value: 3, label: '1793–1794: Đỉnh cao Chuyên chính Gia-cô-banh' },
        { value: 4, label: '1794–1799: Đảo chính Thermidor & Đốc chính' },
      ] },
      { key: 'dang_cap_ba', label: 'Mức độ tham gia của quần chúng Đẳng cấp thứ ba', unit: '%', min: 40, max: 100, step: 5, default: 90 },
      { key: 'ruong_dat', label: 'Mức độ giải quyết ruộng đất cho nông dân', unit: '%', min: 20, max: 100, step: 5, default: 85 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Giai đoạn 1 (1789) để phân tích mâu thuẫn 3 Đẳng cấp (Tăng lữ – Quý tộc chiếm đặc quyền, Đẳng cấp thứ ba chiếm ~98% dân số chịu mọi thuế).',
        check: { param: 'giai_doan_phap', op: 'eq', value: 1 },
      },
      {
        id: 's2',
        instruction: 'Chuyển sang Giai đoạn 3 (Gia-cô-banh 1793–1794) và đẩy mức giải quyết ruộng đất cho nông dân lên 95% — lí do cách mạng Pháp được xem là "đại cách mạng".',
        check: { param: 'ruong_dat', op: 'gte', value: 95 },
      },
      {
        id: 's3',
        instruction: 'Nâng sức mạnh quần chúng Đẳng cấp thứ ba lên 95% để xem cách nền Cộng hòa đánh tan liên quân phong kiến châu Âu.',
        check: { param: 'dang_cap_ba', op: 'gte', value: 95 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số tính triệt để của cách mạng tư sản', latex: 'R = 0.5 \\cdot M_{\\text{quần chúng}} + 0.5 \\cdot L_{\\text{ruộng đất}}' },
      ],
      readouts: [
        { label: 'Chỉ số triệt để chống phong kiến', expr: '0.5 * dang_cap_ba + 0.5 * ruong_dat', unit: '%', precision: 1 },
        { label: 'Tỉ trọng dân số thuộc Đẳng cấp thứ ba', expr: '98', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'line',
        title: 'Đồ thị đi lên & thoái trào của Cách mạng tư sản Pháp (1789–1799)',
        x_label: 'Năm (1789 → 1799)',
        y_label: 'Độ sâu sắc của cách mạng (%)',
        x_min: 1789,
        x_max: 1799,
        samples: 26,
        series: [
          { name: 'Tiến trình cách mạng Pháp', expr: 'clamp(100 * exp(-pow(x - 1793.5, 2) / 14) * ((dang_cap_ba + ruong_dat) / 180), 25, 100)', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls11-phap1789-1',
        question: 'Vì sao Cách mạng tư sản Pháp (1789–1799) được mệnh danh là cuộc "Đại cách mạng" tư sản triệt để nhất thời cận đại?',
        options: [
          'Vì diễn ra hoàn toàn hòa bình không có đổ máu',
          'Vì đã lật đổ hoàn toàn chế độ quân chủ chuyên chế, xóa bỏ tận gốc nghĩa vụ phong kiến, chia ruộng đất cho nông dân và lan tỏa tư tưởng Tự do – Bình đẳng – Bác ái khắp châu Âu',
          'Vì giai cấp tư sản Pháp ngay lập tức trao quyền bầu cử cho mọi phụ nữ năm 1789',
          'Vì chỉ giới hạn ảnh hưởng trong phạm vi thủ đô Pa-ri',
        ],
        answer_index: 1,
        explanation: 'Dưới sự thúc đẩy liên tục của quần chúng nhân dân (đỉnh cao là phái Gia-cô-banh), Cách mạng Pháp đã quét sạch tàn dư phong kiến triệt để nhất trong các cuộc cách mạng tư sản.',
      },
    ],
  },
  {
    id: 'lich-su-10-cach-mang-cong-nghiep-1-va-2',
    subject: 'lich_su',
    title: 'Cách mạng công nghiệp lần thứ nhất & lần thứ hai',
    grade: 10,
    chapter: 'Các cuộc cách mạng công nghiệp trong lịch sử thế giới',
    difficulty: 'co_ban',
    engine_type: 'history_timeline_campaign',
    scene: 'timeline_era',
    summary:
      'So sánh động lực kĩ thuật và tác động kinh tế – xã hội giữa CMCN 1.0 (máy hơi nước James Watt, đầu máy xe lửa, khởi nguồn từ Anh cuối TK XVIII) và CMCN 2.0 (điện năng, động cơ đốt trong, dây chuyền sản xuất hàng loạt cuối TK XIX).',
    tags: ['CMCN 1.0', 'CMCN 2.0', 'James Watt', 'máy hơi nước', 'điện năng', 'Henry Ford'],
    estimated_minutes: 13,
    preset_params: [
      { key: 'cuoc_cm', label: 'Cuộc cách mạng công nghiệp', min: 1, max: 2, step: 1, default: 1, kind: 'select', options: [
        { value: 1, label: 'CMCN 1.0 (1760–1840): Cơ khí hóa & Hơi nước' },
        { value: 2, label: 'CMCN 2.0 (1870–1914): Điện khí hóa & Dây chuyền' },
      ] },
      { key: 'nang_suat_may', label: 'Mức độ cơ giới hóa / điện khí hóa nhà máy', unit: '%', min: 20, max: 100, step: 5, default: 70 },
      { key: 'duong_sat', label: 'Mật độ hạ tầng đường sắt & điện báo', unit: '%', min: 20, max: 100, step: 5, default: 65 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Ở CMCN 1.0 (1), tăng mức cơ giới hóa lên 85% để quan sát sự chuyển dịch từ lao động thủ công (công trường thủ công) sang đại công nghiệp cơ khí.',
        check: { param: 'nang_suat_may', op: 'gte', value: 85 },
      },
      {
        id: 's2',
        instruction: 'Chuyển sang CMCN 2.0 (2) để thấy năng suất bứt phá mạnh nhờ động cơ điện, thép Bessemer, ô tô và dây chuyền lắp ráp hàng loạt.',
        check: { param: 'cuoc_cm', op: 'eq', value: 2 },
      },
      {
        id: 's3',
        instruction: 'Tăng mật độ đường sắt – điện báo lên 90% để quan sát tốc độ đô thị hóa và sự hình thành hai giai cấp cơ bản: tư sản và vô sản.',
        check: { param: 'duong_sat', op: 'gte', value: 90 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Hệ số tăng năng suất so với lao động thủ công', latex: 'K = (1 + 0.08 M) \\cdot (1 + 1.2 \\cdot \\mathbb{1}_{\\text{CMCN2}})' },
      ],
      readouts: [
        { label: 'Năng suất so với sản xuất thủ công', expr: '(1 + 0.08 * nang_suat_may) * (1 + 1.2 * step(cuoc_cm - 2))', unit: 'lần', precision: 1 },
        { label: 'Tỉ lệ đô thị hóa công nghiệp', expr: 'clamp(18 + 0.35 * nang_suat_may + 0.25 * duong_sat, 15, 85)', unit: '%', precision: 1 },
      ],
      chart: {
        kind: 'line',
        title: 'Đường cong tăng trưởng năng suất công nghiệp (1760–1914)',
        x_label: 'Năm (1760 → 1914)',
        y_label: 'Chỉ số năng suất (1760 = 1)',
        x_min: 1760,
        x_max: 1914,
        samples: 32,
        series: [
          { name: 'Năng suất công nghiệp', expr: '1 + pow((x - 1760) / 45, 2.2) * (nang_suat_may / 70) * (1 + 0.4 * step(x - 1870))', color: '#0EA5E9' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls10-cmcn12-1',
        question: 'Phát minh mang tính bước ngoặt nào năm 1784 đã giải phóng các nhà máy khỏi sự phụ thuộc vào sức nước gần sông suối trong CMCN lần thứ nhất?',
        options: [
          'Máy kéo sợi Gien-ni của Giêm Ha-gri-vơ',
          'Máy hơi nước cải tiến hoàn chỉnh của Giêm Oát (James Watt)',
          'Bóng đèn sợi đốt của Tô-mát Ê-đi-xơn',
          'Động cơ đốt trong dùng dầu mỏ của R. Đi-ê-zen',
        ],
        answer_index: 1,
        explanation: 'Máy hơi nước của James Watt tạo nguồn động lực ổn định mọi lúc mọi nơi, trở thành nền tảng cho cả công nghiệp dệt, luyện kim, tàu thủy và đầu máy xe lửa.',
      },
    ],
  },
  {
    id: 'lich-su-10-cach-mang-cong-nghiep-3-va-4',
    subject: 'lich_su',
    title: 'Cách mạng công nghiệp lần thứ ba & Cách mạng 4.0',
    grade: 10,
    chapter: 'Các cuộc cách mạng công nghiệp trong lịch sử thế giới',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'timeline_era',
    summary:
      'Khảo sát bước nhảy vọt từ máy tính điện tử, bán dẫn, Internet (CMCN 3.0 nửa sau TK XX) sang trí tuệ nhân tạo (AI), Internet vạn vật (IoT), dữ liệu lớn và công nghệ sinh học (CMCN 4.0 thế kỉ XXI).',
    tags: ['CMCN 3.0', 'CMCN 4.0', 'Internet', 'AI', 'IoT', 'kinh tế tri thức'],
    estimated_minutes: 13,
    preset_params: [
      { key: 'tu_dong_hoa', label: 'Mức độ tự động hóa & tích hợp AI/IoT', unit: '%', min: 20, max: 100, step: 5, default: 75 },
      { key: 'ket_noi', label: 'Độ phủ hạ tầng Internet & Dữ liệu lớn', unit: '%', min: 20, max: 100, step: 5, default: 80 },
      { key: 'ky_nang_so', label: 'Tỉ lệ lao động được đào tạo kĩ năng số', unit: '%', min: 20, max: 100, step: 5, default: 60 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Tăng mức độ tự động hóa AI/IoT lên 90% trong khi giữ kĩ năng số ở 60% để nhận diện nguy cơ phân hóa thị trường lao động.',
        check: { param: 'tu_dong_hoa', op: 'gte', value: 90 },
      },
      {
        id: 's2',
        instruction: 'Nâng tỉ lệ đào tạo kĩ năng số lên ít nhất 85% để cân bằng giữa tự động hóa và việc làm tri thức chất lượng cao.',
        check: { param: 'ky_nang_so', op: 'gte', value: 85 },
      },
      {
        id: 's3',
        instruction: 'Đưa độ phủ hạ tầng Internet lên 95% để quan sát tốc độ tăng trưởng kinh tế số toàn cầu.',
        check: { param: 'ket_noi', op: 'gte', value: 95 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số năng suất kinh tế tri thức', latex: 'K_{4.0} = 0.4 A + 0.35 I + 0.25 S' },
        { label: 'Khoảng trống kĩ năng cần đào tạo lại', latex: 'G = \\max(0, A - S)' },
      ],
      readouts: [
        { label: 'Chỉ số kinh tế số 4.0', expr: '0.4 * tu_dong_hoa + 0.35 * ket_noi + 0.25 * ky_nang_so', unit: 'điểm', precision: 1 },
        { label: 'Khoảng trống kĩ năng lao động', expr: 'max(0, tu_dong_hoa - ky_nang_so)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'area',
        title: 'Quỹ đạo năng lực tính toán & kết nối (1950–2025)',
        x_label: 'Năm (1950 → 2025)',
        y_label: 'Chỉ số quy mô số hóa (log)',
        x_min: 1950,
        x_max: 2025,
        samples: 30,
        series: [
          { name: 'Mức độ số hóa xã hội', expr: '5 + pow((x - 1950) / 18, 2.4) * (ket_noi / 80)', color: '#6366F1' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls10-cmcn34-1',
        question: 'Đặc trưng cốt lõi phân biệt Cách mạng công nghiệp lần thứ tư (4.0) với Cách mạng công nghiệp lần thứ ba (3.0) là gì?',
        options: [
          'Sử dụng năng lượng hơi nước và cơ khí hóa dệt may',
          'Sự hội tụ sâu giữa thế giới thực – số – sinh học dựa trên AI, IoT, Dữ liệu lớn và tự động hóa thông minh',
          'Lần đầu tiên phát minh ra điện thoại hữu tuyến và máy điện báo',
          'Chấm dứt hoàn toàn vai trò của tri thức con người trong sản xuất',
        ],
        answer_index: 1,
        explanation: 'CMCN 3.0 gắn với điện tử – tin học hóa và tự động hóa lập trình sẵn, còn CMCN 4.0 kết nối vạn vật và tích hợp trí tuệ nhân tạo có khả năng học hỏi, tối ưu theo thời gian thực.',
      },
    ],
  },
  {
    id: 'lich-su-11-duy-tan-minh-tri-nhat-ban-1868',
    subject: 'lich_su',
    title: 'Cuộc Duy tân Minh Trị (1868) & Nhật Bản hóa tư bản',
    grade: 11,
    chapter: 'Cách mạng tư sản và sự phát triển của chủ nghĩa tư bản',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'timeline_era',
    summary:
      'Phân tích cuộc cải cách toàn diện của Thiên hoàng Minh Trị từ tháng 1/1868 (chính trị, kinh tế, quân sự, giáo dục bắt buộc) giúp Nhật Bản thoát nguy cơ thuộc địa và vươn lên cường quốc công nghiệp duy nhất ở châu Á đầu TK XX.',
    tags: ['Duy tân Minh Trị', 'Nhật Bản 1868', 'cải cách giáo dục', 'tư bản chủ nghĩa', 'châu Á'],
    estimated_minutes: 14,
    preset_params: [
      { key: 'giao_duc', label: 'Đầu tư giáo dục bắt buộc & du học phương Tây', unit: '%', min: 30, max: 100, step: 5, default: 90 },
      { key: 'cong_nghiep', label: 'Tốc độ công nghiệp hóa & đường sắt', unit: '%', min: 30, max: 100, step: 5, default: 80 },
      { key: 'nam_minh_tri', label: 'Mốc tiến trình Minh Trị (1868–1912)', unit: 'năm', min: 1868, max: 1912, step: 4, default: 1896 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Nâng mức đầu tư giáo dục bắt buộc lên 95% để xem lí do Nhật Bản đạt tỉ lệ biết chữ bậc nhất châu Á chỉ sau 3 thập kỉ.',
        check: { param: 'giao_duc', op: 'gte', value: 95 },
      },
      {
        id: 's2',
        instruction: 'Kéo mốc năm lên 1904 trở đi để đánh giá sức mạnh công nghiệp – quân sự Nhật Bản khi chuyển sang giai đoạn đế quốc chủ nghĩa.',
        check: { param: 'nam_minh_tri', op: 'gte', value: 1904 },
      },
      {
        id: 's3',
        instruction: 'Tăng tốc độ công nghiệp hóa lên 90% (thống nhất tiền tệ Yên, xây dựng công ty Zaibatsu và tuyến đường sắt Tokyo – Yokohama).',
        check: { param: 'cong_nghiep', op: 'gte', value: 90 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số hiện đại hóa Nhật Bản', latex: 'M = (0.55 E + 0.45 I) \\cdot \\frac{Y - 1864}{48}' },
      ],
      readouts: [
        { label: 'Chỉ số hiện đại hóa quốc gia', expr: '(0.55 * giao_duc + 0.45 * cong_nghiep) * ((nam_minh_tri - 1864) / 48)', unit: 'điểm', precision: 1 },
        { label: 'Tỉ lệ biết chữ ước tính', expr: 'clamp(30 + 0.68 * giao_duc * ((nam_minh_tri - 1868) / 44), 30, 98)', unit: '%', precision: 1 },
      ],
      chart: {
        kind: 'line',
        title: 'Quá trình tăng trưởng công nghiệp & giáo dục thời Minh Trị (1868–1912)',
        x_label: 'Năm (1868 → 1912)',
        y_label: 'Chỉ số phát triển (%)',
        x_min: 1868,
        x_max: 1912,
        samples: 24,
        series: [
          { name: 'Tỉ lệ phổ cập giáo dục', expr: 'clamp(30 + 0.68 * giao_duc * ((x - 1868) / 44), 30, 98)', color: '#10B981' },
          { name: 'Năng lực công nghiệp hóa', expr: 'clamp(15 + 0.82 * cong_nghiep * pow((x - 1868) / 44, 1.3), 15, 98)', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls11-minhtri-1',
        question: 'Lĩnh vực nào trong cuộc Duy tân Minh Trị (1868) được coi là "chìa khóa vàng" giúp Nhật Bản nhanh chóng làm chủ khoa học – kĩ thuật phương Tây?',
        options: [
          'Chỉ nhập khẩu hàng tiêu dùng từ châu Âu mà không mở trường học',
          'Duy trì chế độ Mạc phủ Tướng quân và đóng cửa thương cảng',
          'Cải cách giáo dục: thi hành chế độ giáo dục bắt buộc, chú trọng khoa học – kĩ thuật và cử học sinh ưu tú đi du học phương Tây',
          'Xóa bỏ hoàn toàn chữ viết và văn hóa truyền thống Nhật Bản',
        ],
        answer_index: 2,
        explanation: 'Chính sách giáo dục bắt buộc và tiếp thu khoa học kĩ thuật phương Tây ("Hồn Nhật Bản, tri thức phương Tây") là đòn bẩy quyết định thành công của Duy tân Minh Trị.',
      },
    ],
  },
  {
    id: 'lich-su-08-chien-tranh-the-gioi-thu-nhat',
    subject: 'lich_su',
    title: 'Chiến tranh thế giới thứ nhất (1914–1918): Mặt trận Tây – Đông Âu',
    grade: 8,
    chapter: 'Châu Âu và nước Mỹ từ cuối thế kỉ XVIII đến đầu thế kỉ XX',
    difficulty: 'co_ban',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Phân tích nguyên nhân sâu xa từ mâu thuẫn chia lại thuộc địa giữa khối Liên minh (Đức – Áo-Hung) và Hiệp ước (Anh – Pháp – Nga), diễn biến chiến tranh chiến hào khốc liệt (Véc-đoong, Xom-mơ) và bước ngoặt năm 1917–1918.',
    tags: ['Chiến tranh thế giới I', 'Liên minh', 'Hiệp ước', 'Verdun', '1914–1918'],
    estimated_minutes: 14,
    preset_params: [
      { key: 'nam_ct1', label: 'Năm chiến sự (1914–1918)', unit: 'năm', min: 1914, max: 1918, step: 1, default: 1916 },
      { key: 'tong_dong_vien', label: 'Quy mô tổng động viên (triệu binh sĩ)', unit: 'triệu', min: 20, max: 70, step: 5, default: 50 },
      { key: 'my_tham_chien', label: 'Mỹ tham chiến bên phe Hiệp ước (4/1917)', min: 0, max: 1, step: 1, default: 1, kind: 'toggle' },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn năm 1916 để quan sát cục diện chiến tranh chiến hào tiêu hao kinh hoàng tại Mặt trận phía Tây (trận Verdun và Somme).',
        check: { param: 'nam_ct1', op: 'eq', value: 1916 },
      },
      {
        id: 's2',
        instruction: 'Bật công tắc Mỹ tham chiến (1) và kéo năm lên 1918 để thấy cán cân kinh tế – quân sự nghiêng hẳn về phe Hiệp ước.',
        check: { param: 'nam_ct1', op: 'eq', value: 1918 },
      },
      {
        id: 's3',
        instruction: 'Tăng tổng động viên lên 65–70 triệu binh sĩ để đánh giá hậu quả thảm khốc (khoảng 10 triệu người chết, 20 triệu người bị thương).',
        check: { param: 'tong_dong_vien', op: 'gte', value: 65 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Tỉ trọng tiềm lực phe Hiệp ước', latex: 'R_{\\text{HU}} = 52 + 16 \\cdot M_{\\text{Mỹ}} + 2.5 \\cdot (Y - 1914)' },
      ],
      readouts: [
        { label: 'Ưu thế tiềm lực phe Hiệp ước', expr: 'clamp(52 + 16 * my_tham_chien + 2.5 * (nam_ct1 - 1914), 45, 85)', unit: '%', precision: 1 },
        { label: 'Thương vong quân sự ước tính tích lũy', expr: '0.42 * tong_dong_vien * ((nam_ct1 - 1913) / 5)', unit: 'triệu người', precision: 1 },
      ],
      chart: {
        kind: 'line',
        title: 'Tích lũy tổn thất nhân lực trong CTTG thứ nhất (triệu người)',
        x_label: 'Năm (1914 → 1918)',
        y_label: 'Thương vong tích lũy (triệu)',
        x_min: 1914,
        x_max: 1918,
        samples: 25,
        series: [
          { name: 'Thương vong tích lũy', expr: '0.43 * tong_dong_vien * pow((x - 1913.5) / 4.5, 1.25)', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls08-ww1-1',
        question: 'Nguyên nhân sâu xa dẫn tới Chiến tranh thế giới thứ nhất (1914–1918) là gì?',
        options: [
          'Vụ ám sát Thái tử Áo-Hung tại Xa-ra-ê-vô tháng 6/1914',
          'Cuộc khủng hoảng kinh tế thế giới năm 1929',
          'Sự ra đời của nhà nước Xô viết ở nước Nga',
          'Sự phát triển không đều về kinh tế – chính trị giữa các nước đế quốc làm sâu sắc mâu thuẫn về thị trường và thuộc địa',
        ],
        answer_index: 3,
        explanation: 'Vụ ám sát ở Sarajevo chỉ là duyên cớ trực tiếp; nguyên nhân sâu xa là mâu thuẫn gay gắt về việc chia lại thuộc địa giữa các đế quốc già (Anh, Pháp) và đế quốc trẻ (Đức).',
      },
    ],
  },
  {
    id: 'lich-su-11-cach-mang-thang-muoi-nga-1917',
    subject: 'lich_su',
    title: 'Cách mạng tháng Mười Nga (1917) & Sự ra đời của Liên Xô (1922)',
    grade: 11,
    chapter: 'Chủ nghĩa xã hội từ năm 1917 đến nay',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'timeline_era',
    summary:
      'Khảo sát bước chuyển từ Cách mạng tháng Hai (lật đổ Nga hoàng, hai chính quyền song song) sang Cách mạng tháng Mười (25/10/1917, đánh chiếm Cung điện Mùa Đông) và quá trình thành lập Liên bang CHXHCN Xô viết (30/12/1922).',
    tags: ['Cách mạng tháng Mười', 'V.I. Lê-nin', 'Liên Xô 1922', 'Cung điện Mùa Đông', 'Xô viết'],
    estimated_minutes: 14,
    preset_params: [
      { key: 'moc_1917', label: 'Giai đoạn 1917–1922', min: 1, max: 4, step: 1, default: 2, kind: 'select', options: [
        { value: 1, label: 'Tháng 2/1917: Lật đổ Nga hoàng, 2 chính quyền song song' },
        { value: 2, label: 'Tháng 10/1917: Khởi nghĩa vũ trang Petrograd, lập Nhà nước Xô viết' },
        { value: 3, label: '1918–1920: Bảo vệ chính quyền Xô viết & Cộng sản thời chiến' },
        { value: 4, label: '1921–1922: Chính sách NEP & Thành lập Liên Xô (30/12/1922)' },
      ] },
      { key: 'so_cong_hoa', label: 'Số nước Cộng hòa sáng lập / gia nhập Liên Xô', unit: 'nước', min: 4, max: 15, step: 1, default: 4 },
      { key: 'phuc_hoi_nep', label: 'Tác động Chính sách kinh tế mới (NEP)', unit: '%', min: 20, max: 100, step: 5, default: 80 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn mốc 2 (25/10/1917 theo lịch Nga cũ — 7/11 lịch mới) để phân tích hai sắc lệnh đầu tiên: Sắc lệnh Hòa bình và Sắc lệnh Ruộng đất.',
        check: { param: 'moc_1917', op: 'eq', value: 2 },
      },
      {
        id: 's2',
        instruction: 'Chuyển sang mốc 4 (1921–1922) và tăng hiệu quả Chính sách NEP lên 90% để quan sát tốc độ phục hồi nông – công nghiệp sau nội chiến.',
        check: { param: 'phuc_hoi_nep', op: 'gte', value: 90 },
      },
      {
        id: 's3',
        instruction: 'Kéo số nước Cộng hòa từ 4 nước sáng lập ban đầu (1922: Nga, Bê-la-rút, U-crai-na, Ngoại Cáp-ca-dơ) lên 15 nước (năm 1940).',
        check: { param: 'so_cong_hoa', op: 'eq', value: 15 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số phục hồi sản xuất thời NEP (1913 = 100%)', latex: 'P = 20 + 0.85 \\cdot E_{\\text{NEP}}' },
      ],
      readouts: [
        { label: 'Mức phục hồi sản lượng so với 1913', expr: '20 + 0.85 * phuc_hoi_nep', unit: '%', precision: 1 },
        { label: 'Quy mô Liên bang Xô viết', expr: 'so_cong_hoa', unit: 'nước CH', precision: 0 },
      ],
      chart: {
        kind: 'line',
        title: 'Phục hồi kinh tế nước Nga Xô viết giai đoạn 1920–1926 (% so với 1913)',
        x_label: 'Năm (1920 → 1926)',
        y_label: 'Sản lượng (% so với 1913)',
        x_min: 1920,
        x_max: 1926,
        samples: 25,
        series: [
          { name: 'Sản lượng công – nông nghiệp', expr: '20 + (0.85 * phuc_hoi_nep) * pow((x - 1920) / 6, 1.1)', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls11-cm10nga-1',
        question: 'Sự thành lập Liên bang Cộng hòa xã hội chủ nghĩa Xô viết (30/12/1922) mang ý nghĩa lịch sử quan trọng nào?',
        options: [
          'Tạo khối liên minh đoàn kết, bình đẳng về pháp lí giữa các dân tộc Xô viết, củng cố sức mạnh xây dựng và bảo vệ nhà nước XHCN đầu tiên trên thế giới',
          'Chấm dứt ngay lập tức Chiến tranh thế giới thứ nhất ở châu Âu',
          'Biến nước Nga thành nước quân chủ lập hiến theo mô hình nước Anh',
          'Sáp nhập toàn bộ các nước Đông Âu ngay trong năm 1922',
        ],
        answer_index: 0,
        explanation: 'Liên Xô ra đời năm 1922 trên nguyên tắc tự nguyện, bình đẳng giữa các dân tộc Xô viết, tạo tiền đề xây dựng siêu cường công nghiệp và thành trì chống phát xít về sau.',
      },
    ],
  },
  {
    id: 'lich-su-09-chien-tranh-the-gioi-thu-hai',
    subject: 'lich_su',
    title: 'Chiến tranh thế giới thứ hai (1939–1945) & Bước ngoặt Xta-lin-grát',
    grade: 9,
    chapter: 'Thế giới từ năm 1918 đến năm 1945',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Tái hiện hai giai đoạn chiến lược của Thế chiến II: từ phe Trục phát xít (Đức – Ý – Nhật) tấn công ồ ạt (1939–1942) đến bước ngoặt Xta-lin-grát (11/1942–2/1943), đổ bộ Noóc-măng-đi (6/1944) và chiến thắng hoàn toàn năm 1945.',
    tags: ['Chiến tranh thế giới II', 'Chống phát xít', 'Stalingrad', 'Normandy', '1939–1945'],
    estimated_minutes: 16,
    preset_params: [
      { key: 'giai_doan_ww2', label: 'Chặng chiến sự (1939–1945)', min: 1, max: 4, step: 1, default: 2, kind: 'select', options: [
        { value: 1, label: '1939–1941: Đức đánh Ba Lan, Pháp, Liên Xô; Nhật đánh Trân Châu Cảng' },
        { value: 2, label: '11/1942–2/1943: Bước ngoặt Xta-lin-grát & El Alamein – Midway' },
        { value: 3, label: '1944: Liên Xô tổng phản công & Đồng minh mở mặt trận thứ hai' },
        { value: 4, label: '5–8/1945: Công phá Béc-lin, Đức (9/5) & Nhật (15/8) đầu hàng' },
      ] },
      { key: 'lien_minh_dm', label: 'Mức độ hiệp đồng phe Đồng minh (Liên Xô – Mỹ – Anh)', unit: '%', min: 40, max: 100, step: 5, default: 90 },
      { key: 'san_xuat_qp', label: 'Tỉ lệ vượt trội công nghiệp quốc phòng Đồng minh', unit: 'lần', min: 1, max: 3.5, step: 0.25, default: 2.5 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Giai đoạn 2 (Xta-lin-grát 1942–1943) để xác định bước ngoặt căn bản chuyển phe Đồng minh từ phòng ngự sang tổng phản công trên mọi mặt trận.',
        check: { param: 'giai_doan_ww2', op: 'eq', value: 2 },
      },
      {
        id: 's2',
        instruction: 'Nâng tỉ lệ vượt trội sản xuất quốc phòng của phe Đồng minh lên từ 2.75 lần trở lên (xe tăng T-34, máy bay, tàu vận tải Mỹ – Xô).',
        check: { param: 'san_xuat_qp', op: 'gte', value: 2.75 },
      },
      {
        id: 's3',
        instruction: 'Chuyển sang Giai đoạn 4 (1945) với mức hiệp đồng Đồng minh 95% để quan sát sự sụp đổ hoàn toàn của chủ nghĩa phát xít Đức – Nhật.',
        check: { param: 'giai_doan_ww2', op: 'eq', value: 4 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Tỉ lệ áp đảo chiến lược của Đồng minh', latex: 'W = 100 \\cdot \\frac{R_{\\text{QP}} \\cdot C}{R_{\\text{QP}} \\cdot C + 95}' },
      ],
      readouts: [
        { label: 'Thế chủ động của phe Đồng minh', expr: '100 * (san_xuat_qp * lien_minh_dm) / (san_xuat_qp * lien_minh_dm + 95)', unit: '%', precision: 1 },
        { label: 'Tỉ trọng lực lượng phát xít Đức tiêu diệt ở Mặt trận Xô – Đức', expr: '75', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'line',
        title: 'Biến động tương quan lực lượng Đồng minh vs Phe Trục (1939–1945)',
        x_label: 'Năm (1939 → 1945)',
        y_label: 'Sức mạnh quân sự tương đối',
        x_min: 1939,
        x_max: 1945,
        samples: 25,
        series: [
          { name: 'Phe Đồng minh chống phát xít', expr: '25 + 14 * pow(x - 1939, 1.15) * (san_xuat_qp / 2.5)', color: '#10B981' },
          { name: 'Phe Trục Phát xít', expr: 'max(5, 88 * exp(-pow(x - 1941.5, 2) / 5.5))', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls09-ww2-1',
        question: 'Chiến thắng nào được lịch sử thế giới ghi nhận là bước ngoặt căn bản làm xoay chuyển hoàn toàn cục diện Chiến tranh thế giới thứ hai?',
        options: [
          'Trận Mát-xcơ-va cuối năm 1941',
          'Chiến thắng Xta-lin-grát (11/1942 – 2/1943) của Hồng quân Liên Xô',
          'Trận Trân Châu Cảng tháng 12/1941',
          'Hiệp ước Xô – Đức không xâm phạm nhau năm 1939',
        ],
        answer_index: 1,
        explanation: 'Chiến thắng Xta-lin-grát tiêu diệt tập đoàn quân số 6 tinh nhuệ nhất của Đức, đánh dấu bước ngoặt căn bản chuyển Liên Xô và phe Đồng minh sang thế tiến công trên toàn cầu.',
      },
    ],
  },
  {
    id: 'lich-su-12-lien-hop-quoc-va-trat-tu-ianta',
    subject: 'lich_su',
    title: 'Hội nghị I-an-ta (1945), Liên Hợp Quốc & Trật tự hai cực',
    grade: 12,
    chapter: 'Thế giới trong và sau Chiến tranh Lạnh',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'diplomacy_arc',
    summary:
      'Phân tích những quyết định lịch sử của Hội nghị I-an-ta (2/1945) giữa Liên Xô – Mỹ – Anh, sự ra đời của Liên Hợp Quốc (24/10/1945), nguyên tắc nhất trí của 5 Ủy viên Thường trực HĐBA và cấu trúc Trật tự hai cực.',
    tags: ['Liên Hợp Quốc', 'Hội nghị I-an-ta', 'Hội đồng Bảo an', 'Trật tự hai cực', 'Hiến chương LHQ'],
    estimated_minutes: 15,
    preset_params: [
      { key: 'thanh_vien_lhq', label: 'Số quốc gia thành viên Liên Hợp Quốc', unit: 'nước', min: 51, max: 193, step: 2, default: 193 },
      { key: 'dong_thuan_p5', label: 'Mức độ đồng thuận của 5 nước Thường trực (P5)', unit: '%', min: 20, max: 100, step: 5, default: 70 },
      { key: 'muc_tieu_sdg', label: 'Đóng góp sứ mệnh hòa bình & phát triển bền vững', unit: '%', min: 40, max: 100, step: 5, default: 85 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Kéo số thành viên về 51 nước (năm 1945) rồi tăng dần lên 193 nước để thấy sự mở rộng toàn cầu của Liên Hợp Quốc (Việt Nam gia nhập 20/9/1977).',
        check: { param: 'thanh_vien_lhq', op: 'eq', value: 193 },
      },
      {
        id: 's2',
        instruction: 'Điều chỉnh mức đồng thuận P5 (Mỹ, Nga, Trung Quốc, Anh, Pháp) lên 85% để xem hiệu quả thông qua nghị quyết gìn giữ hòa bình.',
        check: { param: 'dong_thuan_p5', op: 'gte', value: 85 },
      },
      {
        id: 's3',
        instruction: 'Nâng đóng góp phát triển bền vững (UNESCO, WHO, UNICEF, UNDP) lên 90% để đánh giá vai trò đa diện của LHQ.',
        check: { param: 'muc_tieu_sdg', op: 'gte', value: 90 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số hiệu quả hành động đa phương LHQ', latex: 'E = 0.45 \\cdot P_5 + 0.35 \\cdot S_{\\text{SDG}} + 20 \\cdot \\frac{N}{193}' },
      ],
      readouts: [
        { label: 'Chỉ số hiệu lực đa phương', expr: '0.45 * dong_thuan_p5 + 0.35 * muc_tieu_sdg + 20 * (thanh_vien_lhq / 193)', unit: 'điểm', precision: 1 },
        { label: 'Độ bao phủ quốc gia toàn cầu', expr: '(thanh_vien_lhq / 193) * 100', unit: '%', precision: 1 },
      ],
      chart: {
        kind: 'area',
        title: 'Sự gia tăng thành viên Liên Hợp Quốc (1945–2025)',
        x_label: 'Năm (1945 → 2025)',
        y_label: 'Số quốc gia thành viên',
        x_min: 1945,
        x_max: 2025,
        samples: 28,
        series: [
          { name: 'Quốc gia thành viên LHQ', expr: 'min(thanh_vien_lhq, 51 + 145 * (1 - exp(-(x - 1945) / 28)))', color: '#0EA5E9' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls12-lhq-1',
        question: 'Nguyên tắc hoạt động quan trọng nhất của Hội đồng Bảo an Liên Hợp Quốc nhằm duy trì hòa bình và ngăn chặn sự áp đặt đơn phương giữa các cường quốc là gì?',
        options: [
          'Nguyên tắc nhất trí (quyền phủ quyết) giữa 5 nước Ủy viên thường trực: Liên Xô (nay là Nga), Mỹ, Anh, Pháp, Trung Quốc',
          'Biểu quyết theo đa số quá bán đơn giản của Đại hội đồng',
          'Luân phiên trao toàn quyền quyết định cho Tổng Thư kí',
          'Chỉ các nước châu Âu mới có quyền biểu quyết về an ninh',
        ],
        answer_index: 0,
        explanation: 'Sự nhất trí của 5 cường quốc thường trực (P5) là hòn đá tảng của Hội đồng Bảo an nhằm tránh đối đầu trực tiếp giữa các nước lớn dẫn đến chiến tranh thế giới mới.',
      },
    ],
  },
  {
    id: 'lich-su-12-chien-tranh-lanh-1947-1991',
    subject: 'lich_su',
    title: 'Chiến tranh Lạnh (1947–1991): NATO – Vác-sa-va & Khủng hoảng Cu-ba',
    grade: 12,
    chapter: 'Thế giới trong và sau Chiến tranh Lạnh',
    difficulty: 'nang_cao',
    engine_type: 'history_timeline_campaign',
    scene: 'diplomacy_arc',
    summary:
      'Phân tích tiến trình đối đầu căng thẳng 44 năm giữa hai siêu cường Mỹ – Liên Xô: Học thuyết Truman – Kế hoạch Marshall (1947), khối NATO (1949) – Vác-sa-va (1955), Khủng hoảng tên lửa Cu-ba (1962), hòa hoãn Đông – Tây và kết thúc tại Malta (1989) – 1991.',
    tags: ['Chiến tranh Lạnh', 'NATO', 'Vác-sa-va', 'Khủng hoảng Cu-ba', 'Hội nghị Malta'],
    estimated_minutes: 16,
    preset_params: [
      { key: 'nam_ctl', label: 'Mốc diễn biến (1947–1991)', unit: 'năm', min: 1947, max: 1991, step: 2, default: 1962 },
      { key: 'chay_dua_vk', label: 'Cường độ chạy đua vũ trang hạt nhân', unit: '%', min: 20, max: 100, step: 5, default: 85 },
      { key: 'doi_thoai', label: 'Kênh đối thoại hòa hoãn (SALT / Helsinki / Malta)', unit: '%', min: 10, max: 100, step: 5, default: 40 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Đưa mốc năm về 1962 (Khủng hoảng tên lửa Cu-ba) và tăng chạy đua vũ trang lên 95% để quan sát đỉnh điểm nguy cơ chiến tranh hạt nhân.',
        check: { param: 'chay_dua_vk', op: 'gte', value: 95 },
      },
      {
        id: 's2',
        instruction: 'Chuyển mốc năm sang giai đoạn 1973–1975 (Hiệp định ABM/SALT-1, Định ước Helsinki) và nâng kênh đối thoại lên 75%.',
        check: { param: 'doi_thoai', op: 'gte', value: 75 },
      },
      {
        id: 's3',
        instruction: 'Đưa mốc năm tới 1989–1991 (Hội nghị đảo Malta 12/1989 tuyên bố chấm dứt Chiến tranh Lạnh và sự tan rã Liên Xô 12/1991).',
        check: { param: 'nam_ctl', op: 'gte', value: 1989 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số căng thẳng địa chính trị Đông – Tây', latex: 'T = \\text{clamp}\\!\\left(0.75 A - 0.55 D + 30,\\; 5,\\; 100\\right)' },
      ],
      readouts: [
        { label: 'Chỉ số căng thẳng hai cực', expr: 'clamp(0.75 * chay_dua_vk - 0.55 * doi_thoai + 30, 5, 100)', unit: 'điểm', precision: 1 },
        { label: 'Gánh nặng chi tiêu quốc phòng/GDP', expr: 'clamp(3 + 0.14 * chay_dua_vk, 3, 18)', unit: '% GDP', precision: 1 },
      ],
      chart: {
        kind: 'line',
        title: 'Biểu đồ mức độ căng thẳng Mỹ – Xô trong Chiến tranh Lạnh (1947–1991)',
        x_label: 'Năm (1947 → 1991)',
        y_label: 'Mức căng thẳng (0–100)',
        x_min: 1947,
        x_max: 1991,
        samples: 44,
        series: [
          { name: 'Căng thẳng Đông – Tây', expr: 'clamp(55 + 38 * exp(-pow(x - 1962, 2) / 36) - 22 * exp(-pow(x - 1974, 2) / 20) + 18 * exp(-pow(x - 1981, 2) / 16) - 48 * step(x - 1988) * ((x - 1987) / 4), 8, 98)', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls12-ctl-1',
        question: 'Sự kiện nào đánh dấu Mỹ và Liên Xô chính thức tuyên bố chấm dứt Chiến tranh Lạnh?',
        options: [
          'Kí kết Định ước Hen-xin-ki về an ninh châu Âu năm 1975',
          'Cuộc gặp gỡ không chính thức giữa Tổng thống Mỹ G. Bu-sơ và Tổng Bí thư Liên Xô M. Goóc-ba-chốp tại đảo Man-ta (12/1989)',
          'Việc thành lập Tổ chức Thương mại Thế giới WTO năm 1995',
          'Sự kiện rút quân Mỹ khỏi Việt Nam năm 1973',
        ],
        answer_index: 1,
        explanation: 'Tháng 12/1989 tại đảo Malta, hai nhà lãnh đạo Liên Xô và Mỹ chính thức tuyên bố chấm dứt Chiến tranh Lạnh; đến năm 1991 trật tự hai cực I-an-ta hoàn toàn sụp đổ.',
      },
    ],
  },
  {
    id: 'lich-su-12-xu-the-da-cuc-sau-chien-tranh-lanh',
    subject: 'lich_su',
    title: 'Thế giới sau Chiến tranh Lạnh: Xu thế đa cực & Toàn cầu hóa',
    grade: 12,
    chapter: 'Thế giới trong và sau Chiến tranh Lạnh',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'diplomacy_arc',
    summary:
      'Phân tích 4 xu thế phát triển chính của thế giới sau năm 1991: lấy phát triển kinh tế làm trung tâm, xu thế đa cực nhiều trung tâm (Mỹ, Trung Quốc, EU, Nhật Bản, Nga, Ấn Độ), đối thoại hợp tác và toàn cầu hóa.',
    tags: ['Đa cực', 'Toàn cầu hóa', 'sau Chiến tranh Lạnh', 'EU', 'BRICS', 'kinh tế tri thức'],
    estimated_minutes: 14,
    preset_params: [
      { key: 'do_mo_tm', label: 'Mức độ tự do hóa thương mại & chuỗi cung ứng', unit: '%', min: 30, max: 100, step: 5, default: 80 },
      { key: 'so_trung_tam', label: 'Số trung tâm quyền lực kinh tế – chính trị lớn', unit: 'cực', min: 1, max: 7, step: 1, default: 6 },
      { key: 'hop_tac', label: 'Tỉ trọng giải quyết tranh chấp bằng đối thoại', unit: '%', min: 30, max: 100, step: 5, default: 75 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Tăng số trung tâm quyền lực từ 1 (mưu đồ đơn cực đầu thập niên 1990) lên 6 cực để mô phỏng trật tự đa cực đang định hình thế kỉ XXI.',
        check: { param: 'so_trung_tam', op: 'gte', value: 6 },
      },
      {
        id: 's2',
        instruction: 'Nâng mức độ tự do hóa thương mại lên 90% để quan sát cả cơ hội (thu hút vốn, công nghệ) và thách thức (cạnh tranh gay gắt, giữ bản sắc).',
        check: { param: 'do_mo_tm', op: 'gte', value: 90 },
      },
      {
        id: 's3',
        instruction: 'Đưa chỉ số đối thoại hợp tác lên 85% để đánh giá vai trò các diễn đàn đa phương (G20, APEC, ASEAN, LHQ).',
        check: { param: 'hop_tac', op: 'gte', value: 85 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số cân bằng đa cực', latex: 'B = 100 \\cdot \\left(1 - \\frac{1}{N_{\\text{cực}} + 0.5}\\right)' },
      ],
      readouts: [
        { label: 'Chỉ số đa cực hóa toàn cầu', expr: '100 * (1 - 1 / (so_trung_tam + 0.5))', unit: '%', precision: 1 },
        { label: 'Chỉ số hội nhập & ổn định', expr: '0.5 * do_mo_tm + 0.5 * hop_tac', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'bar',
        title: 'Phân bổ sức ảnh hưởng tương đối trong thế giới đa cực (%)',
        x_label: 'Trung tâm quyền lực',
        y_label: 'Tỉ trọng ảnh hưởng',
        bars: [
          { label: 'Hoa Kỳ', expr: 'clamp(42 - 3.5 * (so_trung_tam - 1), 18, 45)', color: '#0EA5E9' },
          { label: 'Trung Quốc', expr: 'clamp(10 + 2.2 * so_trung_tam, 10, 28)', color: '#E11D48' },
          { label: 'Liên minh châu Âu (EU)', expr: 'clamp(14 + 0.08 * do_mo_tm, 14, 24)', color: '#6366F1' },
          { label: 'Ấn Độ – Nhật – Nga – ASEAN', expr: 'clamp(12 + 3.2 * so_trung_tam, 12, 36)', color: '#10B981' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls12-dacuc-1',
        question: 'Trong bối cảnh thế giới sau Chiến tranh Lạnh, yếu tố nào trở thành trọng tâm và thước đo cơ bản cho sức mạnh tổng hợp của mỗi quốc gia?',
        options: [
          'Quy mô kho vũ khí hạt nhân và số lượng căn cứ quân sự ở nước ngoài',
          'Số lượng thuộc địa và lãnh thổ phụ thuộc ở các châu lục khác',
          'Sức mạnh kinh tế gắn với khoa học – công nghệ, giáo dục và chất lượng nguồn nhân lực',
          'Mức độ khép kín tự cung tự cấp của nền kinh tế nội địa',
        ],
        answer_index: 2,
        explanation: 'Sau Chiến tranh Lạnh, các quốc gia điều chỉnh chiến lược lấy phát triển kinh tế làm trọng điểm để xây dựng sức mạnh tổng hợp thực chất.',
      },
    ],
  },
  {
    id: 'lich-su-12-asean-tu-1967-den-cong-dong',
    subject: 'lich_su',
    title: 'Sự ra đời & phát triển của ASEAN (1967 – Cộng đồng ASEAN 2015)',
    grade: 12,
    chapter: 'ASEAN: Những chặng đường lịch sử',
    difficulty: 'co_ban',
    engine_type: 'history_timeline_campaign',
    scene: 'diplomacy_arc',
    summary:
      'Theo dõi hành trình từ Tuyên bố Băng Cốc (8/8/1967) với 5 nước sáng lập, Hiệp ước Bali (1976), Việt Nam gia nhập (28/7/1995), mở rộng thành ASEAN-10 (1999) đến thành lập Cộng đồng ASEAN (31/12/2015) trên 3 trụ cột.',
    tags: ['ASEAN', 'Tuyên bố Băng Cốc 1967', 'Hiệp ước Bali 1976', 'Việt Nam gia nhập ASEAN', 'Cộng đồng ASEAN'],
    estimated_minutes: 14,
    preset_params: [
      { key: 'thanh_vien', label: 'Số quốc gia thành viên ASEAN', unit: 'nước', min: 5, max: 10, step: 1, default: 10 },
      { key: 'apsc', label: 'Trụ cột Chính trị – An ninh (APSC)', unit: '%', min: 40, max: 100, step: 5, default: 85 },
      { key: 'aec', label: 'Trụ cột Kinh tế (AEC – AFTA)', unit: '%', min: 40, max: 100, step: 5, default: 90 },
      { key: 'ascc', label: 'Trụ cột Văn hóa – Xã hội (ASCC)', unit: '%', min: 40, max: 100, step: 5, default: 80 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Đưa số thành viên về 7 nước (mốc 28/7/1995: Việt Nam chính thức trở thành thành viên thứ 7 của ASEAN, mở đầu quá trình hòa giải Đông Dương – ASEAN).',
        check: { param: 'thanh_vien', op: 'eq', value: 7 },
      },
      {
        id: 's2',
        instruction: 'Mở rộng đủ 10 thành viên ASEAN (1999: kết nạp Cam-pu-chia) để hoàn thành ý tưởng ASEAN bao gồm toàn bộ Đông Nam Á.',
        check: { param: 'thanh_vien', op: 'eq', value: 10 },
      },
      {
        id: 's3',
        instruction: 'Nâng Trụ cột Kinh tế AEC lên 95% để quan sát tác động của khu vực thương mại tự do AFTA và thị trường chung hơn 680 triệu dân.',
        check: { param: 'aec', op: 'gte', value: 95 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số gắn kết Cộng đồng ASEAN (3 trụ cột)', latex: 'C_{\\text{ASEAN}} = \\frac{\\text{APSC} + \\text{AEC} + \\text{ASCC}}{3} \\cdot \\frac{N}{10}' },
      ],
      readouts: [
        { label: 'Chỉ số hội nhập Cộng đồng ASEAN', expr: '((apsc + aec + ascc) / 3) * (thanh_vien / 10)', unit: 'điểm', precision: 1 },
        { label: 'Quy mô dân số khu vực ước tính', expr: '68 * thanh_vien', unit: 'triệu dân', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Ba trụ cột của Cộng đồng ASEAN (từ 31/12/2015)',
        x_label: 'Trụ cột',
        y_label: 'Mức độ liên kết (%)',
        bars: [
          { label: 'Chính trị – An ninh (APSC)', expr: 'apsc', color: '#E11D48' },
          { label: 'Kinh tế (AEC)', expr: 'aec', color: '#10B981' },
          { label: 'Văn hóa – Xã hội (ASCC)', expr: 'ascc', color: '#6366F1' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls12-asean-1',
        question: 'Văn kiện nào kí năm 1976 đã đánh dấu bước ngoặt khởi sắc của ASEAN, xác định các nguyên tắc cơ bản trong quan hệ giữa các nước Đông Nam Á?',
        options: [
          'Tuyên bố Băng Cốc (1967)',
          'Tuyên bố Ku-a-la Lăm-pơ thành lập Cộng đồng ASEAN (2015)',
          'Hiến chương ASEAN (2007)',
          'Hiệp ước Thân thiện và Hợp tác ở Đông Nam Á (Hiệp ước Ba-li, 2/1976)',
        ],
        answer_index: 3,
        explanation: 'Hiệp ước Bali (TAC, tháng 2/1976) đề ra các nguyên tắc tôn trọng độc lập chủ quyền, không can thiệp công việc nội bộ, giải quyết tranh chấp bằng biện pháp hòa bình — đặt nền móng cho sự ổn định của ASEAN.',
      },
    ],
  },
  {
    id: 'lich-su-11-phong-trao-giai-phong-dan-toc-dna',
    subject: 'lich_su',
    title: 'Phong trào giải phóng dân tộc ở Đông Nam Á & Ấn Độ (TK XX)',
    grade: 11,
    chapter: 'Quá trình giành độc lập dân tộc của các quốc gia Đông Nam Á',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'timeline_era',
    summary:
      'Khảo sát con đường giành độc lập đa dạng của các dân tộc châu Á: đấu tranh bất bạo động của M. Gan-đi ở Ấn Độ (1947), cách mạng tháng Tám ở Việt Nam, In-đô-nê-xi-a và Lào (1945) đến tiến trình phi thực dân hóa toàn Đông Nam Á.',
    tags: ['Đông Nam Á', 'giải phóng dân tộc', 'In-đô-nê-xi-a 1945', 'Mahatma Gandhi', 'phi thực dân hóa'],
    estimated_minutes: 14,
    preset_params: [
      { key: 'giai_doan_gp', label: 'Đợt sóng giành độc lập (1945–1984)', min: 1, max: 3, step: 1, default: 1, kind: 'select', options: [
        { value: 1, label: '1945: In-đô-nê-xi-a (17/8), Việt Nam (2/9), Lào (12/10)' },
        { value: 2, label: '1946–1957: Phi-líp-pin, Ấn Độ, Mi-an-ma, Mã Lai, Cam-pu-chia' },
        { value: 3, label: '1965–2002: Xin-ga-po (1965), Bru-nây (1984), Đông Ti-mo (2002)' },
      ] },
      { key: 'so_nuoc_dl', label: 'Số nước Đông Nam Á giành độc lập', unit: 'nước', min: 1, max: 11, step: 1, default: 9 },
      { key: 'tu_chu_kt', label: 'Chiến lược công nghiệp hóa hậu thuộc địa', unit: '%', min: 30, max: 100, step: 5, default: 75 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Giai đoạn 1 (1945) để so sánh 3 nước Đông Nam Á chớp thời cơ Nhật đầu hàng Đồng minh tuyên bố độc lập sớm nhất: In-đô-nê-xi-a, Việt Nam và Lào.',
        check: { param: 'giai_doan_gp', op: 'eq', value: 1 },
      },
      {
        id: 's2',
        instruction: 'Kéo số nước Đông Nam Á giành độc lập lên 11/11 (hoàn tất với Đông Ti-mo năm 2002) để thấy sự sụp đổ hoàn toàn của chủ nghĩa thực dân cũ.',
        check: { param: 'so_nuoc_dl', op: 'eq', value: 11 },
      },
      {
        id: 's3',
        instruction: 'Tăng chỉ số chiến lược công nghiệp hóa hậu thuộc địa lên 90% (chuyển từ thay thế nhập khẩu sang hướng về xuất khẩu của nhóm sáng lập ASEAN).',
        check: { param: 'tu_chu_kt', op: 'gte', value: 90 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Tỉ lệ phi thực dân hóa Đông Nam Á', latex: 'D = \\frac{N_{\\text{ĐL}}}{11} \\times 100\\%' },
      ],
      readouts: [
        { label: 'Tỉ lệ quốc gia Đông Nam Á độc lập', expr: '(so_nuoc_dl / 11) * 100', unit: '%', precision: 1 },
        { label: 'Chỉ số tăng trưởng kinh tế hậu độc lập', expr: '0.6 * tu_chu_kt + 3.5 * so_nuoc_dl', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'area',
        title: 'Làn sóng giành độc lập của các quốc gia Đông Nam Á (1945–2002)',
        x_label: 'Năm (1945 → 2002)',
        y_label: 'Số quốc gia độc lập',
        x_min: 1945,
        x_max: 2002,
        samples: 28,
        series: [
          { name: 'Quốc gia độc lập (cộng dồn)', expr: 'min(so_nuoc_dl, 3 + 5 * step(x - 1954) + 1 * step(x - 1965) + 1 * step(x - 1984) + 1 * step(x - 2001))', color: '#10B981' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls11-gpdna-1',
        question: 'Ba quốc gia Đông Nam Á nào đã tận dụng thời cơ phát xít Nhật đầu hàng Đồng minh (8/1945) để tuyên bố độc lập sớm nhất trong khu vực?',
        options: [
          'Thái Lan, Xin-ga-po, Bru-nây',
          'In-đô-nê-xi-a, Việt Nam, Lào',
          'Mi-an-ma, Ma-lai-xi-a, Phi-líp-pin',
          'Cam-pu-chia, Đông Ti-mo, In-đô-nê-xi-a',
        ],
        answer_index: 1,
        explanation: 'Tháng 8–10/1945, In-đô-nê-xi-a (17/8), Việt Nam (2/9) và Lào (12/10) lần lượt tuyên bố độc lập, mở màn cho làn sóng giải phóng dân tộc khắp châu Á – châu Phi.',
      },
    ],
  },
  {
    id: 'lich-su-11-cai-cach-mo-cua-trung-quoc-1978',
    subject: 'lich_su',
    title: 'Công cuộc Cải cách – Mở cửa ở Trung Quốc (1978) & Chủ nghĩa xã hội',
    grade: 11,
    chapter: 'Chủ nghĩa xã hội từ năm 1917 đến nay',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'trade_route',
    summary:
      'Phân tích đường lối Cải cách – Mở cửa khởi xướng từ Hội nghị Trung ương 3 khóa XI (12/1978): lấy phát triển kinh tế làm trung tâm, lập đặc khu kinh tế Thâm Quyến – Chu Hải, đưa Trung Quốc thành nền kinh tế thứ 2 thế giới (từ 2010).',
    tags: ['Cải cách mở cửa 1978', 'Trung Quốc', 'đặc khu kinh tế', 'chủ nghĩa xã hội', 'kinh tế thị trường'],
    estimated_minutes: 13,
    preset_params: [
      { key: 'nam_cc', label: 'Năm sau Cải cách (1978–2024)', unit: 'năm', min: 1978, max: 2024, step: 2, default: 2010 },
      { key: 'toc_do_gdp', label: 'Tốc độ tăng trưởng GDP bình quân', unit: '%/năm', min: 4, max: 11, step: 0.5, default: 8.5 },
      { key: 'dac_khu', label: 'Mức độ mở cửa đặc khu & thu hút FDI', unit: '%', min: 20, max: 100, step: 5, default: 85 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn mốc năm 2010 — thời điểm quy mô GDP Trung Quốc chính thức vượt Nhật Bản để đứng thứ hai thế giới.',
        check: { param: 'nam_cc', op: 'gte', value: 2010 },
      },
      {
        id: 's2',
        instruction: 'Đặt tốc độ tăng trưởng GDP bình quân ở mức 9%/năm để quan sát quy tắc lãi kép giúp quy mô kinh tế tăng hàng chục lần sau 4 thập kỉ.',
        check: { param: 'toc_do_gdp', op: 'gte', value: 9 },
      },
      {
        id: 's3',
        instruction: 'Tăng mức độ mở cửa đặc khu kinh tế lên 95% (Thâm Quyến, Chu Hải, Sán Đầu, Hạ Môn, Hải Nam) để phân tích bài học thu hút vốn và công nghệ.',
        check: { param: 'dac_khu', op: 'gte', value: 95 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Quy mô GDP tích lũy theo tốc độ g (1978 = 150 tỉ USD)', latex: 'Y(t) = 150 \\cdot \\left(1 + \\frac{g}{100}\\right)^{t - 1978}' },
      ],
      readouts: [
        { label: 'GDP ước tính tại mốc năm chọn', expr: '0.15 * pow(1 + toc_do_gdp / 100, nam_cc - 1978)', unit: 'nghìn tỉ USD', precision: 2 },
        { label: 'Số năm để GDP tăng gấp đôi', expr: '70 / toc_do_gdp', unit: 'năm', precision: 1 },
      ],
      chart: {
        kind: 'area',
        title: 'Đà tăng trưởng quy mô GDP Trung Quốc (1978–2024, nghìn tỉ USD)',
        x_label: 'Năm (1978 → 2024)',
        y_label: 'GDP ước tính (nghìn tỉ USD)',
        x_min: 1978,
        x_max: 2024,
        samples: 28,
        series: [
          { name: 'Quy mô GDP', expr: 'min(22, 0.15 * pow(1 + toc_do_gdp / 100, x - 1978) * (0.6 + 0.4 * dac_khu / 100))', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls11-trungquoc-1',
        question: 'Điểm tương đồng cốt lõi giữa công cuộc Cải cách – Mở cửa ở Trung Quốc (từ 1978) và công cuộc Đổi mới ở Việt Nam (từ 1986) là gì?',
        options: [
          'Đều kiên định mục tiêu XHCN, lấy đổi mới kinh tế làm trọng tâm, chuyển sang kinh tế thị trường có sự quản lí của Nhà nước và mở cửa hội nhập quốc tế',
          'Cả hai đều thực hiện đa nguyên chính trị, đa đảng đối lập',
          'Đều đóng cửa thị trường nội địa và xóa bỏ hoàn toàn kinh tế tư nhân',
          'Đều tiến hành cải tổ chính trị trước khi cải cách nông nghiệp',
        ],
        answer_index: 0,
        explanation: 'Cả Việt Nam và Trung Quốc đều giữ vững ổn định chính trị, ưu tiên đổi mới kinh tế từ nông nghiệp, thu hút đầu tư nước ngoài và phát triển kinh tế thị trường định hướng XHCN.',
      },
    ],
  },
  {
    id: 'lich-su-08-phong-trao-can-vuong-va-yen-the',
    subject: 'lich_su',
    title: 'Thực dân Pháp xâm lược (1858), Phong trào Cần Vương & Khởi nghĩa Yên Thế',
    grade: 8,
    chapter: 'Việt Nam từ nửa sau thế kỉ XIX đến đầu thế kỉ XX',
    difficulty: 'co_ban',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Tái hiện tiến trình kháng chiến chống thực dân Pháp từ Đà Nẵng (1/9/1858), Chiếu Cần Vương (13/7/1885) với các cuộc khởi nghĩa Ba Đình, Bãi Sậy, Hương Khê (Phan Đình Phùng) và phong trào nông dân Yên Thế gần 30 năm của Hoàng Hoa Thám (1884–1913).',
    tags: ['Cần Vương', 'Hương Khê', 'Phan Đình Phùng', 'Yên Thế', 'Hoàng Hoa Thám', '1858'],
    estimated_minutes: 14,
    preset_params: [
      { key: 'cuoc_kn', label: 'Cuộc khởi nghĩa tiêu biểu', min: 1, max: 4, step: 1, default: 3, kind: 'select', options: [
        { value: 1, label: 'Ba Đình (1886–1887) – Phạm Bành, Đinh Công Tráng' },
        { value: 2, label: 'Bãi Sậy (1883–1892) – Nguyễn Thiện Thuật' },
        { value: 3, label: 'Hương Khê (1885–1896) – Phan Đình Phùng, Cao Thắng' },
        { value: 4, label: 'Yên Thế (1884–1913) – Đề Nắm, Hoàng Hoa Thám' },
      ] },
      { key: 'sung_truong', label: 'Số súng trường kiểu 1874 tự chế tạo (Cao Thắng)', unit: 'khẩu', min: 50, max: 350, step: 25, default: 250 },
      { key: 'lien_ket_vung', label: 'Mức độ liên kết địa bàn hoạt động (số tỉnh)', unit: 'tỉnh', min: 1, max: 4, step: 1, default: 4 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Khởi nghĩa Hương Khê (3) — đỉnh cao của phong trào Cần Vương kéo dài 10 năm trên địa bàn 4 tỉnh Bắc Trung Bộ (Thanh Hóa, Nghệ An, Hà Tĩnh, Quảng Bình).',
        check: { param: 'cuoc_kn', op: 'eq', value: 3 },
      },
      {
        id: 's2',
        instruction: 'Tăng số súng trường Cao Thắng tự chế tạo theo mẫu súng Pháp 1874 lên 350 khẩu để thấy trình độ tổ chức quân sự vượt trội của nghĩa quân Hương Khê.',
        check: { param: 'sung_truong', op: 'gte', value: 350 },
      },
      {
        id: 's3',
        instruction: 'Chuyển sang Khởi nghĩa Yên Thế (4) để phân tích điểm khác biệt căn bản: phong trào tự vệ của nông dân kéo dài gần 30 năm, không nằm trong hệ tư tưởng Cần Vương.',
        check: { param: 'cuoc_kn', op: 'eq', value: 4 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số sức bền kháng chiến', latex: 'E = 18 \\cdot P_{\\text{tỉnh}} + 0.12 \\cdot G_{\\text{súng}}' },
      ],
      readouts: [
        { label: 'Chỉ số tổ chức & hỏa lực', expr: '18 * lien_ket_vung + 0.12 * sung_truong', unit: 'điểm', precision: 1 },
        { label: 'Thời gian duy trì chiến đấu đại diện', expr: '1 + 8 * step(cuoc_kn - 2) + 2 * step(cuoc_kn - 3) + 18 * step(cuoc_kn - 4)', unit: 'năm', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Thời gian chiến đấu của 4 cuộc khởi nghĩa tiêu biểu cuối TK XIX (năm)',
        x_label: 'Khởi nghĩa',
        y_label: 'Số năm',
        bars: [
          { label: 'Ba Đình', expr: '1.5', color: '#0EA5E9' },
          { label: 'Bãi Sậy', expr: '9', color: '#F59E0B' },
          { label: 'Hương Khê', expr: '11 * (0.85 + 0.15 * sung_truong / 350)', color: '#E11D48' },
          { label: 'Yên Thế', expr: '29', color: '#10B981' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls08-canvuong-1',
        question: 'Vì sao khởi nghĩa Hương Khê (1885–1896) được đánh giá là cuộc khởi nghĩa tiêu biểu nhất trong phong trào Cần Vương?',
        options: [
          'Vì có sự viện trợ vũ khí trực tiếp từ các nước phương Tây',
          'Vì có quy mô rộng lớn trên 4 tỉnh, thời gian kéo dài nhất (hơn 10 năm), trình độ tổ chức chặt chẽ và tự chế tạo được súng trường kiểu Pháp',
          'Vì đã giành thắng lợi hoàn toàn đánh đuổi thực dân Pháp khỏi Trung Kỳ',
          'Vì do giai cấp tư sản dân tộc Việt Nam lãnh đạo',
        ],
        answer_index: 1,
        explanation: 'Nghĩa quân Hương Khê (Phan Đình Phùng – Cao Thắng) tổ chức 15 quân thứ chặt chẽ, tự sản xuất hàng trăm khẩu súng theo mẫu Pháp 1874 và cầm cự anh dũng suốt hơn một thập kỉ.',
      },
    ],
  },
  {
    id: 'lich-su-09-phan-boi-chau-phan-chau-trinh',
    subject: 'lich_su',
    title: 'Hai khuynh hướng cứu nước đầu TK XX: Phan Bội Châu & Phan Châu Trinh',
    grade: 9,
    chapter: 'Việt Nam từ đầu thế kỉ XX đến năm 1918',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'diplomacy_arc',
    summary:
      'Đối chiếu hai con đường cứu nước dân chủ tư sản đầu thế kỉ XX: khuynh hướng bạo động cầu viện Nhật Bản (Phong trào Đông Du, Duy Tân hội, Việt Nam Quang phục hội) của Phan Bội Châu và khuynh hướng cải cách ôn hòa "Khai dân trí – Chấn dân khí – Hậu dân sinh" của Phan Châu Trinh.',
    tags: ['Phan Bội Châu', 'Phan Châu Trinh', 'Đông Du', 'Duy Tân', 'Đông Kinh Nghĩa Thục'],
    estimated_minutes: 14,
    preset_params: [
      { key: 'khuynh_huong', label: 'Khuynh hướng khảo sát', min: 1, max: 2, step: 1, default: 1, kind: 'select', options: [
        { value: 1, label: 'Phan Bội Châu: Bạo động giành độc lập (Đông Du)' },
        { value: 2, label: 'Phan Châu Trinh: Cải cách duy tân, nâng cao dân trí' },
      ] },
      { key: 'du_hoc_sinh', label: 'Số thanh niên sang Nhật phong trào Đông Du', unit: 'người', min: 50, max: 200, step: 10, default: 200 },
      { key: 'dan_tri', label: 'Mức độ lan tỏa giáo dục Quốc ngữ & Duy Tân', unit: '%', min: 30, max: 100, step: 5, default: 80 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Ở khuynh hướng Phan Bội Châu (1), đưa số thanh niên Đông Du đạt 200 người (1905–1908) và phân tích hạn chế khi Pháp – Nhật cấu kết trục xuất lưu học sinh.',
        check: { param: 'du_hoc_sinh', op: 'eq', value: 200 },
      },
      {
        id: 's2',
        instruction: 'Chuyển sang khuynh hướng Phan Châu Trinh (2) để đối chiếu phương pháp đấu tranh cải cách văn hóa – xã hội, chống hủ tục phong kiến.',
        check: { param: 'khuynh_huong', op: 'eq', value: 2 },
      },
      {
        id: 's3',
        instruction: 'Nâng mức lan tỏa giáo dục Quốc ngữ & trường Đông Kinh Nghĩa Thục (1907) lên 95% để ghi nhận đóng góp khai sáng tư tưởng hiện đại.',
        check: { param: 'dan_tri', op: 'gte', value: 95 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số thức tỉnh tinh thần dân tộc đầu TK XX', latex: 'A = 0.25 \\cdot N_{\\text{ĐD}} + 0.55 \\cdot D_{\\text{trí}}' },
      ],
      readouts: [
        { label: 'Chỉ số tác động tư tưởng yêu nước', expr: '0.25 * du_hoc_sinh + 0.55 * dan_tri', unit: 'điểm', precision: 1 },
        { label: 'Độ chín muồi yêu cầu con đường cứu nước mới', expr: 'clamp(60 + 0.35 * dan_tri, 60, 98)', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'So sánh đặc trưng hai khuynh hướng cứu nước đầu TK XX',
        x_label: 'Tiêu chí',
        y_label: 'Mức độ trọng tâm (%)',
        bars: [
          { label: 'Đấu tranh vũ trang', expr: '90 * step(1 - khuynh_huong) + 15 * step(khuynh_huong - 2)', color: '#E11D48' },
          { label: 'Cải cách dân trí – dân sinh', expr: '45 * step(1 - khuynh_huong) + dan_tri * step(khuynh_huong - 2)', color: '#10B981' },
          { label: 'Chống chế độ quân chủ', expr: '55 * step(1 - khuynh_huong) + 92 * step(khuynh_huong - 2)', color: '#6366F1' },
          { label: 'Tinh thần yêu nước sâu sắc', expr: '98', color: '#F59E0B' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls09-pbcpct-1',
        question: 'Hạn chế lịch sử lớn nhất trong con đường cứu nước của Phan Bội Châu (cầu viện Nhật Bản) và Phan Châu Trinh (dựa vào Pháp để cải cách) đầu thế kỉ XX là gì?',
        options: [
          'Cả hai đều thiếu lòng yêu nước và sự dấn thân vì dân tộc',
          'Đều chưa nhận thức rõ bản chất câu kết của chủ nghĩa đế quốc nên còn ảo tưởng dựa vào thế lực bên ngoài, dẫn tới khủng hoảng về đường lối cứu nước',
          'Cả hai đều chủ trương khôi phục nguyên vẹn chế độ phong kiến quân chủ chuyên chế',
          'Cả hai đều phản đối việc sử dụng chữ Quốc ngữ để nâng cao dân trí',
        ],
        answer_index: 1,
        explanation: 'Chủ tịch Hồ Chí Minh từng nhận xét xác đáng: cầu viện Nhật chẳng khác "đưa hổ cửa trước, rước beo cửa sau", còn dựa vào Pháp cải cách giống "xin giặc rủ lòng thương".',
      },
    ],
  },
  {
    id: 'lich-su-12-hanh-trinh-cuu-nuoc-ho-chi-minh',
    subject: 'lich_su',
    title: 'Hành trình tìm đường cứu nước của Nguyễn Ái Quốc (1911–1930)',
    grade: 12,
    chapter: 'Hồ Chí Minh trong lịch sử Việt Nam',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'trade_route',
    summary:
      'Tái hiện hành trình qua 3 đại dương, 4 châu lục và gần 30 quốc gia từ Bến cảng Nhà Rồng (5/6/1911), đọc Sơ thảo Luận cương Lê-nin (7/1920), dự Đại hội Tua (12/1920), lập Hội Việt Nam Cách mạng Thanh niên (1925) đến hợp nhất thành lập Đảng (2/1930).',
    tags: ['Nguyễn Ái Quốc', 'Hồ Chí Minh', 'Bến Nhà Rồng 1911', 'Luận cương Lê-nin 1920', 'Đường Kách mệnh'],
    estimated_minutes: 16,
    preset_params: [
      { key: 'chang_hanh_trinh', label: 'Mốc ngoặt hành trình (1911–1930)', min: 1, max: 5, step: 1, default: 2, kind: 'select', options: [
        { value: 1, label: '5/6/1911: Rời Bến Nhà Rồng, khảo sát 4 châu lục (1911–1917)' },
        { value: 2, label: '7/1920: Đọc Sơ thảo Luận cương Lê-nin – Tìm ra con đường cứu nước' },
        { value: 3, label: '12/1920: Dự Đại hội Tua, sáng lập Đảng Cộng sản Pháp' },
        { value: 4, label: '1925–1927: Lập Hội VNCMTN ở Quảng Châu, ra báo Thanh niên & Đường Kách mệnh' },
        { value: 5, label: 'Đầu 1930: Chủ trì Hội nghị hợp nhất, soạn Cương lĩnh chính trị đầu tiên' },
      ] },
      { key: 'quoc_gia', label: 'Số quốc gia khảo sát thực tiễn (1911–1924)', unit: 'nước', min: 5, max: 30, step: 5, default: 25 },
      { key: 'can_bo_dao_tao', label: 'Số cán bộ cốt cán đào tạo tại Quảng Châu (1925–1927)', unit: 'người', min: 10, max: 75, step: 5, default: 75 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Mốc 2 (tháng 7/1920) để xác định bước ngoặt quyết định khi Nguyễn Ái Quốc đọc Sơ thảo Luận cương về vấn đề dân tộc và thuộc địa của V.I. Lê-nin.',
        check: { param: 'chang_hanh_trinh', op: 'eq', value: 2 },
      },
      {
        id: 's2',
        instruction: 'Chọn Mốc 4 (1925–1927) và giữ số cán bộ cốt cán đào tạo ở mức 75 học viên để thấy công tác chuẩn bị trực tiếp về chính trị, tư tưởng và tổ chức cho Đảng.',
        check: { param: 'can_bo_dao_tao', op: 'eq', value: 75 },
      },
      {
        id: 's3',
        instruction: 'Chuyển sang Mốc 5 (đầu 1930) để ghi nhận vai trò hợp nhất 3 tổ chức cộng sản thành Đảng Cộng sản Việt Nam tại Cửu Long (Hương Cảng).',
        check: { param: 'chang_hanh_trinh', op: 'eq', value: 5 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Mức độ hoàn thiện 3 điều kiện thành lập Đảng', latex: 'R = 20 \\cdot M_{\\text{mốc}} \\cdot \\frac{N_{\\text{cb}}}{75}' },
      ],
      readouts: [
        { label: 'Tiến độ chuẩn bị thành lập Đảng', expr: 'clamp(20 * chang_hanh_trinh, 20, 100)', unit: '%', precision: 0 },
        { label: 'Bề dày thực tiễn quốc tế tích lũy', expr: 'quoc_gia', unit: 'quốc gia', precision: 0 },
      ],
      chart: {
        kind: 'line',
        title: 'Tiến trình hình thành con đường cách mạng vô sản (1911–1930)',
        x_label: 'Năm (1911 → 1930)',
        y_label: 'Mức độ trưởng thành phong trào (%)',
        x_min: 1911,
        x_max: 1930,
        samples: 28,
        series: [
          { name: 'Trưởng thành tư tưởng & tổ chức', expr: 'clamp(8 + 2.2 * (x - 1911) + 22 * step(x - 1920) + 18 * step(x - 1925) + 16 * step(x - 1929.5), 8, 100)', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls12-hcm1920-1',
        question: 'Sự kiện nào đánh dấu Nguyễn Ái Quốc chính thức tìm ra con đường cứu nước đúng đắn cho dân tộc Việt Nam — con đường cách mạng vô sản?',
        options: [
          'Rời Bến cảng Nhà Rồng trên tàu Đô đốc La-tút-sơ Tơ-rê-vin (5/6/1911)',
          'Gửi Bản Yêu sách của nhân dân An Nam tới Hội nghị Véc-xai (6/1919)',
          'Đọc Sơ thảo lần thứ nhất Luận cương về vấn đề dân tộc và vấn đề thuộc địa của V.I. Lê-nin (7/1920)',
          'Xuất bản tác phẩm Bản án chế độ thực dân Pháp (1925)',
        ],
        answer_index: 2,
        explanation: 'Tháng 7/1920, khi đọc Luận cương của Lê-nin đăng trên báo Nhân Đạo, Nguyễn Ái Quốc khẳng định: "Muốn cứu nước và giải phóng dân tộc không có con đường nào khác con đường cách mạng vô sản".',
      },
    ],
  },
  {
    id: 'lich-su-09-thanh-lap-dang-va-xo-viet-nghe-tinh',
    subject: 'lich_su',
    title: 'Thành lập Đảng Cộng sản Việt Nam (1930) & Cao trào 1930–1931',
    grade: 9,
    chapter: 'Việt Nam từ năm 1918 đến năm 1945',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'timeline_era',
    summary:
      'Phân tích ý nghĩa bước ngoặt của sự ra đời Đảng Cộng sản Việt Nam (3/2/1930) chấm dứt khủng hoảng đường lối cứu nước, cùng cuộc tổng diễn tập đầu tiên 1930–1931 với đỉnh cao Xô viết Nghệ – Tĩnh.',
    tags: ['Đảng Cộng sản Việt Nam 1930', 'Cương lĩnh chính trị đầu tiên', 'Xô viết Nghệ – Tĩnh', 'liên minh công nông'],
    estimated_minutes: 14,
    preset_params: [
      { key: 'yeu_to_hop', label: '3 yếu tố hợp thành Đảng (Mác-Lênin + CN + Yêu nước)', unit: 'yếu tố', min: 1, max: 3, step: 1, default: 3 },
      { key: 'cuoc_dau_tranh', label: 'Số cuộc bãi công – biểu tình cao trào 1930–1931', unit: 'cuộc', min: 50, max: 400, step: 25, default: 350 },
      { key: 'lien_minh_cn', label: 'Mức độ gắn kết liên minh Công – Nông', unit: '%', min: 40, max: 100, step: 5, default: 90 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Đảm bảo đủ 3 yếu tố quy luật ra đời đặc thù của Đảng Cộng sản Việt Nam: Chủ nghĩa Mác – Lênin + Phong trào công nhân + Phong trào yêu nước.',
        check: { param: 'yeu_to_hop', op: 'eq', value: 3 },
      },
      {
        id: 's2',
        instruction: 'Tăng số cuộc bãi công – biểu tình lên từ 350 cuộc trở lên (mốc đỉnh 12/9/1930 ở Hưng Nguyên – Nghệ An) để mô phỏng khí thế Xô viết Nghệ – Tĩnh.',
        check: { param: 'cuoc_dau_tranh', op: 'gte', value: 350 },
      },
      {
        id: 's3',
        instruction: 'Nâng mức độ gắn kết liên minh Công – Nông lên 95% — thành quả căn bản nhất của phong trào 1930–1931.',
        check: { param: 'lien_minh_cn', op: 'gte', value: 95 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số sức mạnh phong trào cách mạng 1930–1931', latex: 'P = 0.12 \\cdot N_{\\text{đt}} + 0.52 \\cdot L_{\\text{CN}}' },
      ],
      readouts: [
        { label: 'Chỉ số khí thế cách mạng', expr: '0.12 * cuoc_dau_tranh + 0.52 * lien_minh_cn', unit: 'điểm', precision: 1 },
        { label: 'Quy luật sáng tạo của Đảng VN', expr: '(yeu_to_hop / 3) * 100', unit: '% hoàn chỉnh', precision: 0 },
      ],
      chart: {
        kind: 'area',
        title: 'Nhịp độ phong trào cách mạng 1930–1931 (tháng 2/1930 → tháng 5/1931)',
        x_label: 'Tháng kể từ 2/1930',
        y_label: 'Cường độ đấu tranh',
        x_min: 1,
        x_max: 16,
        samples: 30,
        series: [
          { name: 'Cường độ cao trào 30–31', expr: 'clamp(95 * exp(-pow(x - 8, 2) / 18) * (lien_minh_cn / 90), 10, 100)', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls09-dang1930-1',
        question: 'So với quy luật chung ra đời của các Đảng Cộng sản trên thế giới, Đảng Cộng sản Việt Nam (1930) có thêm yếu tố đặc thù nào?',
        options: [
          'Sự lãnh đạo trực tiếp của giai cấp đại địa chủ phong kiến',
          'Sự kết hợp thêm với phong trào yêu nước rộng lớn của toàn dân tộc Việt Nam',
          'Chỉ dựa vào phong trào công nhân công nghiệp nặng tại đô thị',
          'Ra đời từ sự cải tổ của các đảng phái tư sản Pháp',
        ],
        answer_index: 1,
        explanation: 'Tại nước thuộc địa nửa phong kiến, Đảng Cộng sản Việt Nam là sản phẩm kết hợp của 3 yếu tố: Chủ nghĩa Mác – Lênin, phong trào công nhân và phong trào yêu nước.',
      },
    ],
  },
  {
    id: 'lich-su-12-cach-mang-thang-tam-1945',
    subject: 'lich_su',
    title: 'Tổng khởi nghĩa Cách mạng tháng Tám (1945) & Tuyên ngôn Độc lập 2/9',
    grade: 12,
    chapter: 'Cách mạng tháng Tám năm 1945, chiến tranh giải phóng dân tộc và chiến tranh bảo vệ Tổ quốc',
    difficulty: 'nang_cao',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Tái hiện 15 ngày lịch sử "ngàn năm có một" (14–28/8/1945): chớp thời cơ Nhật đầu hàng Đồng minh trước khi quân Đồng minh vào Đông Dương, giành chính quyền nhanh gọn ở Hà Nội (19/8), Huế (23/8), Sài Gòn (25/8) và khai sinh nước Việt Nam Dân chủ Cộng hòa (2/9/1945).',
    tags: ['Cách mạng tháng Tám 1945', 'Việt Minh', 'Hà Nội 19/8', 'Tuyên ngôn Độc lập 2/9', 'thời cơ'],
    estimated_minutes: 16,
    preset_params: [
      { key: 'ngay_thang8', label: 'Ngày trong tháng 8/1945', unit: 'ngày', min: 14, max: 28, step: 1, default: 19 },
      { key: 'luc_luong_ct', label: 'Sức mạnh Mặt trận Việt Minh (chuẩn bị 15 năm)', unit: '%', min: 50, max: 100, step: 5, default: 95 },
      { key: 'do_chop_thoi_co', label: 'Tốc độ phát lệnh & chớp thời cơ (13–28/8)', unit: '%', min: 40, max: 100, step: 5, default: 95 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Kéo thanh Ngày tháng 8 về 19/8 (Hà Nội giành chính quyền thắng lợi) để thấy tác động dây chuyền mạnh mẽ tới toàn quốc.',
        check: { param: 'ngay_thang8', op: 'eq', value: 19 },
      },
      {
        id: 's2',
        instruction: 'Tiếp tục kéo Ngày tháng 8 lên 25/8 (Sài Gòn giành chính quyền sau Huế 23/8) — hoàn thành cơ bản Tổng khởi nghĩa trên cả nước trước khi quân Đồng minh vào.',
        check: { param: 'ngay_thang8', op: 'gte', value: 25 },
      },
      {
        id: 's3',
        instruction: 'Đảm bảo cả lực lượng chuẩn bị Việt Minh và tốc độ chớp thời cơ đạt từ 95% trở lên để giải thích thắng lợi nhanh chóng, ít đổ máu.',
        check: { param: 'do_chop_thoi_co', op: 'gte', value: 95 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Tỉ lệ tỉnh thành giành chính quyền theo ngày d (14→28/8)', latex: 'C(d) = \\frac{100}{1 + e^{-0.52 (d - 20.2)}}' },
      ],
      readouts: [
        { label: 'Phạm vi cả nước đã giành chính quyền', expr: '100 / (1 + exp(-0.52 * (ngay_thang8 - 20.2)))', unit: '%', precision: 1 },
        { label: 'Tổng hợp nhân tố chủ quan – thời cơ', expr: '0.6 * luc_luong_ct + 0.4 * do_chop_thoi_co', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'area',
        title: 'Làn sóng giành chính quyền thần tốc (14/8 → 28/8/1945)',
        x_label: 'Ngày trong tháng 8/1945',
        y_label: 'Tỉ lệ địa phương giải phóng (%)',
        x_min: 14,
        x_max: 28,
        samples: 29,
        series: [
          { name: 'Chính quyền cách mạng toàn quốc', expr: 'clamp((100 / (1 + exp(-0.52 * (x - 20.2)))) * (do_chop_thoi_co / 95), 2, 100)', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls12-cmt8-1',
        question: 'Khoảng thời gian "thời cơ ngàn năm có một" của Cách mạng tháng Tám năm 1945 tồn tại giữa hai mốc sự kiện nào?',
        options: [
          'Từ khi Nhật đảo chính Pháp (9/3/1945) đến khi Nhật tuyên bố đầu hàng (15/8/1945)',
          'Từ khi Chiến tranh thế giới thứ hai bùng nổ (1939) đến khi Đức đầu hàng (5/1945)',
          'Từ khi phát xít Nhật tuyên bố đầu hàng Đồng minh (15/8/1945) đến trước khi quân Đồng minh kéo vào Đông Dương giải giáp quân Nhật (đầu tháng 9/1945)',
          'Từ ngày 2/9/1945 đến ngày kí Hiệp định Sơ bộ 6/3/1946',
        ],
        answer_index: 2,
        explanation: 'Khi Nhật đầu hàng, quân Nhật ở Đông Dương rệu rã, chính quyền thân Nhật hoang mang, trong khi quân Đồng minh (Tưởng, Anh – Pháp) chưa kịp kéo vào — đó là khung thời cơ vàng 15 ngày lịch sử.',
      },
    ],
  },
  {
    id: 'lich-su-12-ngoai-giao-1945-1946-hiep-dinh-so-bo',
    subject: 'lich_su',
    title: 'Đấu tranh ngoại giao 1945–1946: Hiệp định Sơ bộ 6/3 & Tạm ước 14/9',
    grade: 12,
    chapter: 'Hoạt động đối ngoại của Việt Nam trong đấu tranh giành độc lập và xây dựng đất nước',
    difficulty: 'nang_cao',
    engine_type: 'history_timeline_campaign',
    scene: 'diplomacy_arc',
    summary:
      'Mô phỏng nghệ thuật ngoại giao "Dĩ bất biến, ứng vạn biến" của Chủ tịch Hồ Chí Minh trong tình thế "ngàn cân treo sợi tóc": hòa Tưởng đánh Pháp (trước 6/3/1946), rồi hòa Pháp đuổi 20 vạn quân Tưởng qua Hiệp định Sơ bộ 6/3 và Tạm ước 14/9/1946.',
    tags: ['Hiệp định Sơ bộ 6/3/1946', 'Tạm ước 14/9', 'Hồ Chí Minh', 'ngàn cân treo sợi tóc', 'ngoại giao'],
    estimated_minutes: 15,
    preset_params: [
      { key: 'sach_luoc', label: 'Giai đoạn sách lược ngoại giao', min: 1, max: 3, step: 1, default: 2, kind: 'select', options: [
        { value: 1, label: '9/1945–2/1946: Hòa hoãn với Tưởng ở Bắc, đánh Pháp ở Nam' },
        { value: 2, label: '6/3/1946: Kí Hiệp định Sơ bộ – Hòa Pháp để đuổi 20 vạn quân Tưởng' },
        { value: 3, label: '14/9/1946: Kí Tạm ước tại Pháp – Kéo dài thêm 3 tháng hòa bình' },
      ] },
      { key: 'thoi_gian_chuan_bi', label: 'Số tháng hòa hoãn giành được để xây dựng lực lượng', unit: 'tháng', min: 1, max: 15, step: 1, default: 15 },
      { key: 'cung_co_luc_luong', label: 'Mức độ củng cố chính quyền & diệt giặc đói, giặc dốt', unit: '%', min: 40, max: 100, step: 5, default: 90 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Sách lược 2 (Hiệp định Sơ bộ 6/3/1946) để phân tích lí do ta chấp nhận 15.000 quân Pháp ra Bắc thay thế 20 vạn quân Tưởng và tay sai.',
        check: { param: 'sach_luoc', op: 'eq', value: 2 },
      },
      {
        id: 's2',
        instruction: 'Chọn Sách lược 3 (Tạm ước 14/9/1946) và nâng tổng thời gian hòa hoãn lên đủ 15 tháng (từ 2/9/1945 đến 19/12/1946).',
        check: { param: 'thoi_gian_chuan_bi', op: 'eq', value: 15 },
      },
      {
        id: 's3',
        instruction: 'Đẩy chỉ số củng cố chính quyền – diệt giặc đói, giặc dốt lên 95% (Bầu Quốc hội 6/1/1946, Hiến pháp 1946, 2,5 triệu người thoát mù chữ).',
        check: { param: 'cung_co_luc_luong', op: 'gte', value: 95 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Sức đề kháng của nước VNDCCH trước 19/12/1946', latex: 'S = 2.8 \\cdot T_{\\text{tháng}} + 0.58 \\cdot C_{\\text{nội lực}}' },
      ],
      readouts: [
        { label: 'Chỉ số sẵn sàng kháng chiến toàn quốc', expr: '2.8 * thoi_gian_chuan_bi + 0.58 * cung_co_luc_luong', unit: 'điểm', precision: 1 },
        { label: 'Quân Tưởng rút khỏi miền Bắc nhờ 6/3', expr: '200 * step(sach_luoc - 2)', unit: 'nghìn quân', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Thành quả củng cố đất nước trong 15 tháng hòa hoãn (1945–1946)',
        x_label: 'Mặt trận',
        y_label: 'Mức độ hoàn thành (%)',
        bars: [
          { label: 'Diệt giặc đói (tăng gia)', expr: 'clamp(0.95 * cung_co_luc_luong, 0, 100)', color: '#10B981' },
          { label: 'Bình dân học vụ', expr: 'clamp(0.9 * cung_co_luc_luong, 0, 100)', color: '#0EA5E9' },
          { label: 'Quốc hội & Hiến pháp 1946', expr: 'clamp(50 + 3.2 * thoi_gian_chuan_bi, 0, 100)', color: '#E11D48' },
          { label: 'Loại trừ thế bao vây đa kẻ thù', expr: 'clamp(45 + 25 * step(sach_luoc - 2) + 25 * step(sach_luoc - 3), 0, 100)', color: '#F59E0B' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls12-hdsobo-1',
        question: 'Ý nghĩa chiến lược quan trọng nhất của việc Chính phủ Việt Nam Dân chủ Cộng hòa kí Hiệp định Sơ bộ (6/3/1946) với Pháp là gì?',
        options: [
          'Buộc Pháp ngay lập tức rút toàn bộ quân đội khỏi Nam Bộ',
          'Tránh cùng lúc phải chiến đấu với nhiều kẻ thù, mượn tay Pháp đuổi nhanh 20 vạn quân Tưởng về nước và giành thời gian quý báu củng cố lực lượng kháng chiến lâu dài',
          'Công nhận quyền cai trị vĩnh viễn của thực dân Pháp tại Bắc Bộ',
          'Nhận viện trợ quân sự trực tiếp từ chính phủ Tưởng Giới Thạch',
        ],
        answer_index: 1,
        explanation: 'Hiệp định Sơ bộ 6/3/1946 là mẫu mực của sách lược nhân nhượng có nguyên tắc: gạt nhanh 20 vạn quân Tưởng, buộc Pháp công nhận Việt Nam là quốc gia tự do và kéo dài thời gian chuẩn bị kháng chiến.',
      },
    ],
  },
  {
    id: 'lich-su-12-chien-dich-viet-bac-thu-dong-1947',
    subject: 'lich_su',
    title: 'Chiến dịch Việt Bắc thu – đông 1947: Đánh bại “đánh nhanh thắng nhanh”',
    grade: 12,
    chapter: 'Cách mạng tháng Tám năm 1945, chiến tranh giải phóng dân tộc và chiến tranh bảo vệ Tổ quốc',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Tái hiện chiến dịch phản công lớn đầu tiên (7/10 – 19/12/1947): bẻ gãy hai gọng kìm đường bộ (Đường số 4 – Đèo Bông Lau) và đường thủy (sông Lô – Đoan Hùng, Khe Lau) của 12.000 quân Pháp nhảy dù Bắc Kạn.',
    tags: ['Việt Bắc 1947', 'sông Lô', 'Đèo Bông Lau', 'đánh nhanh thắng nhanh', 'chống Pháp'],
    estimated_minutes: 15,
    preset_params: [
      { key: 'mat_tran_vb', label: 'Mặt trận trọng điểm Việt Bắc 1947', min: 1, max: 3, step: 1, default: 2, kind: 'select', options: [
        { value: 1, label: 'Mặt trận Bắc Kạn – Chợ Mới – Chợ Đồn (bao vây quân dù)' },
        { value: 2, label: 'Mặt trận Sông Lô (Đoan Hùng, Khe Lau – bắn chìm tàu chiến)' },
        { value: 3, label: 'Mặt trận Đường số 4 (Đèo Bông Lau – phục kích cơ giới)' },
      ] },
      { key: 'bao_ve_dau_nao', label: 'Mức độ bảo toàn cơ quan đầu não kháng chiến', unit: '%', min: 60, max: 100, step: 5, default: 100 },
      { key: 'chan_tiep_te', label: 'Cường độ cắt đứt tiếp tế hai gọng kìm Pháp', unit: '%', min: 40, max: 100, step: 5, default: 85 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Mặt trận Sông Lô (2) để quan sát pháo binh ta bắn chìm hàng loạt ca-nô, tàu chiến Pháp tại Đoan Hùng – Khe Lau (24/10/1947).',
        check: { param: 'mat_tran_vb', op: 'eq', value: 2 },
      },
      {
        id: 's2',
        instruction: 'Chuyển sang Mặt trận Đường số 4 (3) và nâng cường độ cắt tiếp tế lên 90% để bẻ gãy hoàn toàn hai gọng kìm hợp vây Việt Bắc.',
        check: { param: 'chan_tiep_te', op: 'gte', value: 90 },
      },
      {
        id: 's3',
        instruction: 'Giữ mức bảo toàn cơ quan đầu não tại 100% — mục tiêu chiến lược cao nhất buộc Pháp phải rút khỏi Việt Bắc ngày 19/12/1947.',
        check: { param: 'bao_ve_dau_nao', op: 'eq', value: 100 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Binh lực Pháp bị loại khỏi vòng chiến (trong 12.000 quân)', latex: 'L_{\\text{Pháp}} = 6000 \\cdot \\frac{C_{\\text{cắt}}}{85}' },
      ],
      readouts: [
        { label: 'Quân Pháp bị loại khỏi vòng chiến', expr: 'round(6000 * chan_tiep_te / 85)', unit: 'binh sĩ', precision: 0 },
        { label: 'Hiệu quả bảo vệ căn cứ địa', expr: '0.6 * bao_ve_dau_nao + 0.4 * chan_tiep_te', unit: '%', precision: 1 },
      ],
      chart: {
        kind: 'line',
        title: 'Sức tiến công của hai gọng kìm Pháp trong 75 ngày tại Việt Bắc (10–12/1947)',
        x_label: 'Ngày chiến dịch (1 → 75)',
        y_label: 'Sức tiến công còn lại (%)',
        x_min: 1,
        x_max: 75,
        samples: 26,
        series: [
          { name: 'Hai gọng kìm quân Pháp', expr: 'max(8, 100 * exp(-0.032 * x * (chan_tiep_te / 85)))', color: '#64748B' },
          { name: 'Thế phản công của ta', expr: 'min(100, 35 + 0.85 * x * (bao_ve_dau_nao / 100))', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls12-vietbac47-1',
        question: 'Thắng lợi của Chiến dịch Việt Bắc thu – đông năm 1947 đã làm phá sản hoàn toàn kế hoạch chiến lược nào của thực dân Pháp?',
        options: [
          'Kế hoạch Rơ-ve khóa chặt biên giới Việt – Trung',
          'Âm mưu "đánh nhanh, thắng nhanh" nhằm chụp bắt cơ quan đầu não kháng chiến, buộc Pháp chuyển sang đánh lâu dài với ta',
          'Kế hoạch Đờ Lát đơ Tát-xi-nhi xây dựng phòng tuyến boong-ke',
          'Kế hoạch Na-va tập trung binh lực ở Điện Biên Phủ',
        ],
        answer_index: 1,
        explanation: 'Thất bại tại Việt Bắc thu – đông 1947 đã đánh bại hoàn toàn chiến lược "đánh nhanh, thắng nhanh" của Pháp, đưa cuộc kháng chiến bước sang giai đoạn mới.',
      },
    ],
  },
  {
    id: 'lich-su-12-chien-dich-bien-gioi-thu-dong-1950',
    subject: 'lich_su',
    title: 'Chiến dịch Biên giới thu – đông 1950: Khai thông biên giới Việt – Trung',
    grade: 12,
    chapter: 'Cách mạng tháng Tám năm 1945, chiến tranh giải phóng dân tộc và chiến tranh bảo vệ Tổ quốc',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Mô phỏng chiến dịch chủ động tiến công lớn đầu tiên của bộ đội chủ lực ta (16/9 – 22/10/1950): đánh điểm diệt viện Đông Khê (18/9), tiêu diệt hai binh đoàn Lơ Pa-giơ và Sác-tông, giải phóng 750 km biên giới Việt – Trung và phá sản kế hoạch Rơ-ve.',
    tags: ['Biên giới 1950', 'Đông Khê', 'kế hoạch Rơ-ve', 'chủ động tiến công', 'Hồ Chí Minh'],
    estimated_minutes: 15,
    preset_params: [
      { key: 'muc_tieu_bg', label: 'Đòn đánh then chốt', min: 1, max: 3, step: 1, default: 1, kind: 'select', options: [
        { value: 1, label: 'Đánh cụm cứ điểm Đông Khê (16–18/9/1950) – chặt đôi Đường số 4' },
        { value: 2, label: 'Phục kích diệt binh đoàn Lơ Pa-giơ & Sác-tông trên Đường 4' },
        { value: 3, label: 'Giải phóng Cao Bằng – Lạng Sơn – 750 km biên giới' },
      ] },
      { key: 'danh_diem_diet_vien', label: 'Hiệu quả chiến thuật "Đánh điểm, diệt viện"', unit: '%', min: 50, max: 100, step: 5, default: 90 },
      { key: 'hanh_lang_bg', label: 'Chiều dài hành lang biên giới khai thông', unit: 'km', min: 100, max: 750, step: 50, default: 750 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Đòn đánh 1 (Đông Khê) để lý giải tại sao Bộ chỉ huy không đánh Cao Bằng trước mà đánh Đông Khê — vị trí yếu hơn nhưng có tầm quan trọng sống còn trên Đường số 4.',
        check: { param: 'muc_tieu_bg', op: 'eq', value: 1 },
      },
      {
        id: 's2',
        instruction: 'Nâng hiệu quả "Đánh điểm, diệt viện" lên 95% và chuyển sang bước 2 để tiêu diệt gọn cả hai binh đoàn viện binh và rút chạy của Pháp.',
        check: { param: 'danh_diem_diet_vien', op: 'gte', value: 95 },
      },
      {
        id: 's3',
        instruction: 'Đưa chiều dài biên giới khai thông đạt 750 km (từ Cao Bằng đến Đình Lập) để phá vỡ thế bị bao vây cô lập từ 1945.',
        check: { param: 'hanh_lang_bg', op: 'eq', value: 750 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Tỉ lệ giải phóng hành lang biên giới Việt – Trung', latex: 'P = \\frac{L_{\\text{khai thông}}}{750} \\times 100\\%' },
      ],
      readouts: [
        { label: 'Mức độ khai thông biên giới', expr: '(hanh_lang_bg / 750) * 100', unit: '%', precision: 0 },
        { label: 'Binh lực Pháp bị loại khỏi vòng chiến', expr: 'round(8000 * danh_diem_diet_vien / 90)', unit: 'binh sĩ', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Kết quả chiến lược Chiến dịch Biên giới thu – đông 1950',
        x_label: 'Thành quả chiến lược',
        y_label: 'Chỉ số hoàn thành (%)',
        bars: [
          { label: 'Phá sản kế hoạch Rơ-ve', expr: 'danh_diem_diet_vien', color: '#E11D48' },
          { label: 'Khai thông biên giới 750 km', expr: '(hanh_lang_bg / 750) * 100', color: '#10B981' },
          { label: 'Giành thế chủ động Bắc Bộ', expr: '0.5 * danh_diem_diet_vien + 50 * (hanh_lang_bg / 750)', color: '#F59E0B' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls12-biengioi50-1',
        question: 'Bước ngoặt quan trọng nhất về cục diện chiến trường mà Chiến dịch Biên giới thu – đông năm 1950 mang lại cho cuộc kháng chiến chống Pháp là gì?',
        options: [
          'Buộc Pháp phải kí ngay Hiệp định Giơ-ne-vơ rút quân về nước',
          'Quân dân ta giành được quyền chủ động trên chiến trường chính Bắc Bộ, khai thông biên giới Việt – Trung và phá sản kế hoạch Rơ-ve',
          'Làm phá sản hoàn toàn kế hoạch Na-va của Pháp – Mỹ',
          'Giải phóng hoàn toàn thủ đô Hà Nội ngay trong năm 1950',
        ],
        answer_index: 1,
        explanation: 'Từ Chiến dịch Biên giới 1950, ta chuyển từ thế phòng ngự – phản công sang chủ động tiến công chiến lược trên chiến trường chính Bắc Bộ.',
      },
    ],
  },
  {
    id: 'lich-su-12-chien-dich-dien-bien-phu-1954',
    subject: 'lich_su',
    title: 'Chiến dịch Điện Biên Phủ (13/3 – 7/5/1954): 56 ngày đêm lịch sử',
    grade: 12,
    chapter: 'Cách mạng tháng Tám năm 1945, chiến tranh giải phóng dân tộc và chiến tranh bảo vệ Tổ quốc',
    difficulty: 'nang_cao',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Mô phỏng toàn cảnh chiến dịch "lừng lẫy năm châu, chấn động địa cầu": quyết định chuyển phương châm từ "Đánh nhanh thắng nhanh" sang "Đánh chắc, tiến chắc" của Đại tướng Võ Nguyên Giáp, 3 đợt tiến công, mạng giao thông hào bóp nghẹt tập đoàn cứ điểm 49 cứ điểm (16.200 quân) và bắt sống tướng Đờ Ca-xtơ-ri (17h30 ngày 7/5/1954).',
    tags: ['Điện Biên Phủ 1954', 'Võ Nguyên Giáp', 'Đánh chắc tiến chắc', 'Đồi A1', 'Him Lam', '7/5/1954'],
    estimated_minutes: 18,
    preset_params: [
      { key: 'dot_tien_cong', label: 'Đợt tiến công (3 đợt trong 56 ngày đêm)', min: 1, max: 3, step: 1, default: 3, kind: 'select', options: [
        { value: 1, label: 'Đợt 1 (13–17/3): Hạ cụm Him Lam – Độc Lập – Bản Kéo' },
        { value: 2, label: 'Đợt 2 (30/3–26/4): Đánh dãy đồi phía Đông (A1, C1, D1, E1) & cắt sân bay Mường Thanh' },
        { value: 3, label: 'Đợt 3 (1–7/5): Bộc phá 960 kg Đồi A1, tổng công kích bắt sống Đờ Ca-xtơ-ri' },
      ] },
      { key: 'phuong_cham', label: 'Phương châm tác chiến (0=Đánh nhanh, 1=Đánh chắc tiến chắc)', min: 0, max: 1, step: 1, default: 1, kind: 'toggle' },
      { key: 'chieu_dai_hao', label: 'Hệ thống chiến hào vây lấn bao quanh Mường Thanh', unit: 'km', min: 40, max: 450, step: 10, default: 400 },
      { key: 'dan_cong', label: 'Huy động dân công hỏa tuyến & xe đạp thồ (nghìn người)', unit: 'nghìn', min: 50, max: 260, step: 10, default: 260 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Bật Phương châm tác chiến về 1 ("Đánh chắc, tiến chắc" — quyết định khó khăn nhất ngày 26/1/1954 của Đại tướng Võ Nguyên Giáp) để bảo đảm chắc thắng.',
        check: { param: 'phuong_cham', op: 'eq', value: 1 },
      },
      {
        id: 's2',
        instruction: 'Mở rộng hệ thống chiến hào vây lấn lên từ 400 km trở lên để siết chặt sân bay Mường Thanh, triệt tiêu hoàn toàn cầu hàng không tiếp tế của Pháp.',
        check: { param: 'chieu_dai_hao', op: 'gte', value: 400 },
      },
      {
        id: 's3',
        instruction: 'Chọn Đợt 3 (1–7/5/1954) với hậu cần 260 nghìn dân công hỏa tuyến để chứng kiến lá cờ "Quyết chiến Quyết thắng" tung bay trên nóc hầm Đờ Ca-xtơ-ri.',
        check: { param: 'dot_tien_cong', op: 'eq', value: 3 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Xác suất thắng lợi triệt để theo phương châm & hậu cần', latex: 'P = \\text{clamp}\\!\\left(38 + 32 \\cdot M + 0.045 \\cdot H + 0.05 \\cdot L,\\; 20,\\; 100\\right)' },
        { label: 'Cứ điểm địch bị tiêu diệt trong 49 cứ điểm', latex: 'K = \\text{round}\\!\\left(49 \\cdot \\frac{\\text{Đợt}}{3}\\right)' },
      ],
      readouts: [
        { label: 'Xác suất thắng lợi chiến dịch', expr: 'clamp(38 + 32 * phuong_cham + 0.045 * chieu_dai_hao + 0.05 * dan_cong, 20, 100)', unit: '%', precision: 1 },
        { label: 'Số cứ điểm tập đoàn ĐBP đã hạ (trên 49)', expr: 'round(49 * (dot_tien_cong / 3) * (0.4 + 0.6 * phuong_cham))', unit: 'cứ điểm', precision: 0 },
        { label: 'Bán kính vùng kiểm soát còn lại của địch', expr: 'max(0.2, 6.5 * (1 - 0.3 * dot_tien_cong) * (450 / (chieu_dai_hao + 50)))', unit: 'km', precision: 2 },
      ],
      chart: {
        kind: 'line',
        title: 'Quá trình siết chặt vòng vây Điện Biên Phủ (Ngày 1 → Ngày 56)',
        x_label: 'Ngày chiến dịch (13/3 → 7/5/1954)',
        y_label: 'Tỉ lệ cứ điểm Pháp còn giữ (%)',
        x_min: 1,
        x_max: 56,
        samples: 28,
        series: [
          { name: 'Cứ điểm địch còn giữ', expr: 'max(0, 100 - (100 * pow(x / 56, 1.35)) * (0.45 + 0.55 * phuong_cham) * (chieu_dai_hao / 400))', color: '#64748B' },
          { name: 'Vòng vây chiến hào của ta', expr: 'min(100, 12 + 88 * (x / 56) * (chieu_dai_hao / 400))', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls12-dbp54-1',
        question: 'Quyết định lịch sử ngày 26/1/1954 của Đại tướng Võ Nguyên Giáp chuyển phương châm tác chiến từ "Đánh nhanh, thắng nhanh" sang "Đánh chắc, tiến chắc" dựa trên cơ sở thực tiễn nào?',
        options: [
          'Quân Pháp đã tự động rút một nửa binh lực khỏi Điện Biên Phủ',
          'Địch đã củng cố Điện Biên Phủ thành tập đoàn cứ điểm phòng ngự cực mạnh trong khi bộ đội ta mới lần đầu đánh hiệp đồng quy mô lớn, cần khoét sâu điểm yếu tiếp tế bằng đánh vây lấn từng bước để chắc thắng',
          'Do Hội nghị Giơ-ne-vơ yêu cầu kéo dài thời gian chiến sự',
          'Vì bộ đội ta chưa có lực lượng pháo binh tham chiến',
        ],
        answer_index: 1,
        explanation: 'Chuyển sang "Đánh chắc, tiến chắc" là quyết định mang tầm vóc quyết định thắng lợi: phát huy tối đa sức mạnh hậu phương, pháo binh và chiến hào vây lấn để tiêu diệt gọn tập đoàn cứ điểm mạnh nhất Đông Dương.',
      },
    ],
  },
  {
    id: 'lich-su-12-hiep-dinh-gio-ne-vo-1954',
    subject: 'lich_su',
    title: 'Hội nghị & Hiệp định Giơ-ne-vơ (1954) về Đông Dương',
    grade: 12,
    chapter: 'Hoạt động đối ngoại của Việt Nam trong đấu tranh giành độc lập và xây dựng đất nước',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'diplomacy_arc',
    summary:
      'Phân tích cuộc đấu tranh ngoại giao đa phương đầu tiên của nước ta ngay sau chiến thắng Điện Biên Phủ (8/5 – 21/7/1954): công nhận độc lập, chủ quyền, thống nhất và toàn vẹn lãnh thổ 3 nước Đông Dương, vĩ tuyến 17 là giới tuyến quân sự tạm thời.',
    tags: ['Hiệp định Giơ-ne-vơ 1954', 'Phạm Văn Đồng', 'vĩ tuyến 17', 'ngoại giao đa phương', 'độc lập'],
    estimated_minutes: 14,
    preset_params: [
      { key: 'thang_loi_qs', label: 'Đòn bẩy chiến thắng Điện Biên Phủ trên bàn đàm phán', unit: '%', min: 40, max: 100, step: 5, default: 95 },
      { key: 'thoi_han_tong_tc', label: 'Thời hạn quy định tổng tuyển cử thống nhất (tháng 7/1956)', unit: 'năm', min: 1, max: 4, step: 0.5, default: 2 },
      { key: 'tuan_thu_quoc_te', label: 'Mức độ tôn trọng điều khoản (Pháp rút quân vs Mỹ can thiệp)', unit: '%', min: 20, max: 100, step: 5, default: 55 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Giữ đòn bẩy Điện Biên Phủ ở mức 95–100% để thấy vị thế phái đoàn Việt Nam DCCH (Phó Thủ tướng Phạm Văn Đồng) bước vào Hội nghị đúng ngày 8/5/1954.',
        check: { param: 'thang_loi_qs', op: 'gte', value: 95 },
      },
      {
        id: 's2',
        instruction: 'Đặt Thời hạn tổng tuyển cử về đúng 2 năm (7/1954 → 7/1956) — điều khoản khẳng định vĩ tuyến 17 tuyệt đối KHÔNG phải ranh giới chính trị hay lãnh thổ.',
        check: { param: 'thoi_han_tong_tc', op: 'eq', value: 2 },
      },
      {
        id: 's3',
        instruction: 'Hạ mức tuân thủ quốc tế xuống 40% để phản ánh việc Mỹ – chính quyền Ngô Đình Diệm phá hoại tổng tuyển cử 1956, mở đầu giai đoạn đất nước tạm chia cắt.',
        check: { param: 'tuan_thu_quoc_te', op: 'lte', value: 45 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Hiệu quả pháp lí quốc tế của Hiệp định Giơ-ne-vơ', latex: 'L = 0.65 \\cdot M_{\\text{ĐBP}} + 0.35 \\cdot C_{\\text{tuân thủ}}' },
      ],
      readouts: [
        { label: 'Giá trị pháp lí – thắng lợi ngoại giao', expr: '0.65 * thang_loi_qs + 0.35 * tuan_thu_quoc_te', unit: 'điểm', precision: 1 },
        { label: 'Thời gian rút quân Pháp khỏi miền Bắc', expr: '300', unit: 'ngày', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Những nội dung pháp lí cốt lõi của Hiệp định Giơ-ne-vơ (21/7/1954)',
        x_label: 'Điều khoản trọng yếu',
        y_label: 'Mức thực thi thực tế (%)',
        bars: [
          { label: 'Công nhận chủ quyền 3 nước', expr: 'thang_loi_qs', color: '#E11D48' },
          { label: 'Pháp rút khỏi miền Bắc (300 ngày)', expr: '98', color: '#10B981' },
          { label: 'Tổng tuyển cử thống nhất 7/1956', expr: 'clamp(tuan_thu_quoc_te * (2 / thoi_han_tong_tc), 10, 100)', color: '#F59E0B' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls12-gionevo-1',
        question: 'Hiệp định Giơ-ne-vơ năm 1954 quy định tính chất của giới tuyến quân sự vĩ tuyến 17 (sông Bến Hải) như thế nào?',
        options: [
          'Là đường biên giới chính trị vĩnh viễn chia cắt Việt Nam thành hai quốc gia',
          'Là đường ranh giới tạm thời kéo dài đến năm 1975',
          'Là khu vực quản lí chung của Liên Hợp Quốc trong 20 năm',
          'Chỉ là giới tuyến quân sự tạm thời để tập kết, chuyển quân và tuyệt đối không được coi là ranh giới chính trị hay lãnh thổ; tiến tới tổng tuyển cử thống nhất vào tháng 7/1956',
        ],
        answer_index: 3,
        explanation: 'Tuyên bố cuối cùng của Hội nghị Giơ-ne-vơ nêu rõ giới tuyến quân sự vĩ tuyến 17 hoàn toàn có tính chất tạm thời và đất nước Việt Nam sẽ thống nhất qua tổng tuyển cử tự do tháng 7/1956.',
      },
    ],
  },
  {
    id: 'lich-su-12-phong-trao-dong-khoi-1959-1960',
    subject: 'lich_su',
    title: 'Phong trào Đồng khởi (1959–1960) & Chống chiến lược “Chiến tranh đặc biệt”',
    grade: 12,
    chapter: 'Cách mạng tháng Tám năm 1945, chiến tranh giải phóng dân tộc và chiến tranh bảo vệ Tổ quốc',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Phân tích bước chuyển chiến lược từ Nghị quyết 15 (1/1959) với ngọn lửa Đồng khởi Bến Tre (17/1/1960), sự ra đời Mặt trận Dân tộc giải phóng miền Nam (20/12/1960) và chiến thắng Ấp Bắc (2/1/1963) đánh bại "Chiến tranh đặc biệt".',
    tags: ['Đồng khởi Bến Tre', 'Nghị quyết 15', 'Ấp Bắc 1963', 'Chiến tranh đặc biệt', 'ấp chiến lược'],
    estimated_minutes: 15,
    preset_params: [
      { key: 'giai_doan_mn', label: 'Mốc chiến trường miền Nam (1959–1965)', min: 1, max: 3, step: 1, default: 2, kind: 'select', options: [
        { value: 1, label: '1959–1960: Nghị quyết 15 & Đồng khởi Bến Tre (17/1/1960)' },
        { value: 2, label: '2/1/1963: Chiến thắng Ấp Bắc – bẻ gãy "Trực thăng vận, Thiết xa vận"' },
        { value: 3, label: '1964–1965: Bình Giã, Ba Gia, Đồng Xoài – phá sản Chiến tranh đặc biệt' },
      ] },
      { key: 'pha_ap', label: 'Tỉ lệ "Ấp chiến lược" bị nhân dân phá vỡ', unit: '%', min: 20, max: 90, step: 5, default: 75 },
      { key: 'ba_mui', label: 'Hiệp đồng "3 mũi giáp công" (Chính trị – Quân sự – Binh vận)', unit: '%', min: 40, max: 100, step: 5, default: 90 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Mốc 1 (Đồng khởi 1959–1960) để xác định bước nhảy vọt: chuyển cách mạng miền Nam từ thế giữ gìn lực lượng sang thế tiến công.',
        check: { param: 'giai_doan_mn', op: 'eq', value: 1 },
      },
      {
        id: 's2',
        instruction: 'Chọn Mốc 2 (Chiến thắng Ấp Bắc 2/1/1963) để thấy khả năng đánh bại hoàn toàn chiến thuật hiện đại "trực thăng vận, thiết xa vận" của Mỹ – Sài Gòn.',
        check: { param: 'giai_doan_mn', op: 'eq', value: 2 },
      },
      {
        id: 's3',
        instruction: 'Tăng tỉ lệ phá vỡ "Ấp chiến lược" (xương sống của Chiến tranh đặc biệt) lên từ 80% trở lên để đánh dấu sự phá sản hoàn toàn kế hoạch Staley – Taylor.',
        check: { param: 'pha_ap', op: 'gte', value: 80 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Tỉ lệ vùng giải phóng nông thôn miền Nam', latex: 'G = 0.55 \\cdot P_{\\text{phá ấp}} + 0.35 \\cdot M_{\\text{3 mũi}}' },
      ],
      readouts: [
        { label: 'Mức độ kiểm soát nông thôn của ta', expr: 'clamp(0.55 * pha_ap + 0.35 * ba_mui, 20, 88)', unit: '%', precision: 1 },
        { label: 'Sức kháng cự của "Ấp chiến lược"', expr: '100 - pha_ap', unit: '%', precision: 0 },
      ],
      chart: {
        kind: 'line',
        title: 'Thế tiến công của cách mạng miền Nam (1959–1965)',
        x_label: 'Năm (1959 → 1965)',
        y_label: 'Tỉ lệ vùng giải phóng / phá ấp (%)',
        x_min: 1959,
        x_max: 1965,
        samples: 25,
        series: [
          { name: 'Tỉ lệ phá vỡ ấp chiến lược', expr: 'clamp(10 + (pha_ap - 10) * pow((x - 1959) / 6, 1.15), 10, 92)', color: '#E11D48' },
          { name: 'Hiệu quả 3 mũi giáp công', expr: 'clamp(35 + (ba_mui - 35) * ((x - 1959) / 6), 35, 98)', color: '#10B981' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls12-dongkhoi-1',
        question: 'Ý nghĩa bước ngoặt lớn nhất của phong trào Đồng khởi (1959–1960) đối với cách mạng miền Nam là gì?',
        options: [
          'Đánh bại hoàn toàn chiến lược "Chiến tranh cục bộ" của Mỹ',
          'Giáng đòn nặng nề vào chính sách thực dân mới của Mỹ, chuyển cách mạng miền Nam từ thế giữ gìn lực lượng sang thế tiến công và dẫn tới sự ra đời Mặt trận Dân tộc giải phóng miền Nam (20/12/1960)',
          'Buộc Mỹ phải chấm dứt ném bom miền Bắc và kí Hiệp định Pa-ri',
          'Giải phóng hoàn toàn các đô thị lớn Sài Gòn, Huế, Đà Nẵng',
        ],
        answer_index: 1,
        explanation: 'Phong trào Đồng khởi mở đầu bước nhảy vọt về chất của cách mạng miền Nam, làm lung lay tận gốc chính quyền Ngô Đình Diệm và mở ra thời kì tiến công chiến lược.',
      },
    ],
  },
  {
    id: 'lich-su-12-tong-tien-cong-tet-mau-than-1968',
    subject: 'lich_su',
    title: 'Cuộc Tổng tiến công và nổi dậy Tết Mậu Thân (1968)',
    grade: 12,
    chapter: 'Cách mạng tháng Tám năm 1945, chiến tranh giải phóng dân tộc và chiến tranh bảo vệ Tổ quốc',
    difficulty: 'nang_cao',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Phân tích đòn tiến công chiến lược bất ngờ đêm 30 rạng 31/1/1968 đồng loạt vào 37/44 tỉnh lị, 4/6 thành phố lớn (Sài Gòn – Đại sứ quán Mỹ, Đài Phát thanh, Dinh Độc Lập; làm chủ Huế 25 ngày), làm lung lay tận gốc ý chí xâm lược của Mỹ và buộc Giôn-xơn chấp nhận đàm phán Pa-ri.',
    tags: ['Tết Mậu Thân 1968', 'Chiến tranh cục bộ', 'Sài Gòn', 'Huế', 'đàm phán Pa-ri'],
    estimated_minutes: 15,
    preset_params: [
      { key: 'do_thi_muc_tieu', label: 'Số tỉnh lị & thành phố bị tiến công đồng loạt', unit: 'đô thị', min: 10, max: 41, step: 1, default: 41 },
      { key: 'bat_ngo', label: 'Yếu tố bí mật – bất ngờ thời điểm giao thừa Tết', unit: '%', min: 50, max: 100, step: 5, default: 95 },
      { key: 'tac_dong_my', label: 'Mức độ rung chuyển chính trường & dư luận nước Mỹ', unit: '%', min: 40, max: 100, step: 5, default: 92 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Đưa số đô thị tiến công đồng loạt lên 41 (37 tỉnh lị + 4 thành phố lớn Sài Gòn, Huế, Đà Nẵng, Quy Nhơn) để thấy quy mô "đưa chiến tranh vào sào huyệt địch".',
        check: { param: 'do_thi_muc_tieu', op: 'eq', value: 41 },
      },
      {
        id: 's2',
        instruction: 'Giữ yếu tố bất ngờ chiến lược trên 90% để phân tích cú sốc tâm lí đánh thẳng vào Đại sứ quán Mỹ ở Sài Gòn khi quân Mỹ ở đỉnh điểm hơn 50 vạn binh sĩ.',
        check: { param: 'bat_ngo', op: 'gte', value: 90 },
      },
      {
        id: 's3',
        instruction: 'Quan sát tác động chính trường Mỹ vượt 90%: Tổng thống Johnson phải tuyên bố "phi Mỹ hóa" chiến tranh (31/3/1968), ngừng ném bom hạn chế và ngồi vào bàn đàm phán Pa-ri.',
        check: { param: 'tac_dong_my', op: 'gte', value: 90 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số chấn động chiến lược Tết Mậu Thân 1968', latex: 'S = 40 \\cdot \\frac{N_{\\text{ĐT}}}{41} + 0.3 \\cdot B + 0.3 \\cdot P_{\\text{Mỹ}}' },
      ],
      readouts: [
        { label: 'Chỉ số tác động chiến lược', expr: '40 * (do_thi_muc_tieu / 41) + 0.3 * bat_ngo + 0.3 * tac_dong_my', unit: 'điểm', precision: 1 },
        { label: 'Binh lực Mỹ tại miền Nam đầu 1968', expr: '536', unit: 'nghìn quân', precision: 0 },
      ],
      chart: {
        kind: 'bar',
        title: 'Bước ngoặt chiến lược do Tết Mậu Thân 1968 tạo ra (%)',
        x_label: 'Tác động chiến lược',
        y_label: 'Mức độ ảnh hưởng (%)',
        bars: [
          { label: 'Phá sản Chiến tranh cục bộ', expr: 'clamp(0.5 * bat_ngo + 0.5 * tac_dong_my, 0, 100)', color: '#E11D48' },
          { label: 'Buộc Mỹ đàm phán Pa-ri', expr: 'tac_dong_my', color: '#0EA5E9' },
          { label: 'Độ phủ đồng loạt đô thị', expr: '(do_thi_muc_tieu / 41) * 100', color: '#F59E0B' },
          { label: 'Cục diện "vừa đánh vừa đàm"', expr: 'clamp(0.4 * bat_ngo + 0.6 * tac_dong_my, 0, 100)', color: '#10B981' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls12-mauthan68-1',
        question: 'Hệ quả chiến lược quan trọng nhất của cuộc Tổng tiến công và nổi dậy Tết Mậu Thân năm 1968 là gì?',
        options: [
          'Làm lung lay ý chí xâm lược của quân Mỹ, làm phá sản chiến lược "Chiến tranh cục bộ", buộc Mỹ phải tuyên bố "phi Mỹ hóa" chiến tranh và chấp nhận đàm phán tại Pa-ri',
          'Giải phóng hoàn toàn miền Nam Việt Nam ngay trong năm 1968',
          'Đánh bại hoàn toàn chiến lược "Chiến tranh đặc biệt" của Mỹ',
          'Buộc Mỹ rút toàn bộ quân đội khỏi miền Nam ngay trong tháng 4/1968',
        ],
        answer_index: 0,
        explanation: 'Dù ta có tổn thất nhất định về lực lượng đô thị ở các đợt sau, Tết Mậu Thân 1968 đã tạo bước ngoặt quyết định: buộc Mỹ xuống thang chiến tranh và mở ra mặt trận ngoại giao Pa-ri (5/1968).',
      },
    ],
  },
  {
    id: 'lich-su-12-dien-bien-phu-tren-khong-1972',
    subject: 'lich_su',
    title: 'Trận “Điện Biên Phủ trên không” (18–29/12/1972) & Hiệp định Pa-ri (1973)',
    grade: 12,
    chapter: 'Cách mạng tháng Tám năm 1945, chiến tranh giải phóng dân tộc và chiến tranh bảo vệ Tổ quốc',
    difficulty: 'nang_cao',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Tái hiện 12 ngày đêm phòng không – không quân anh hùng bảo vệ bầu trời Hà Nội – Hải Phòng trước chiến dịch Linebacker II (B-52) của Mỹ: bắn rơi 81 máy bay (có 34 siêu pháo đài bay B-52), buộc Mỹ phải kí Hiệp định Pa-ri (27/1/1973) rút hết quân Mỹ.',
    tags: ['Điện Biên Phủ trên không', '12 ngày đêm 1972', 'B-52', 'SAM-2', 'Hiệp định Pa-ri 1973'],
    estimated_minutes: 16,
    preset_params: [
      { key: 'ngay_12dem', label: 'Ngày trong chiến dịch 12 ngày đêm (18–29/12/1972)', unit: 'ngày', min: 1, max: 12, step: 1, default: 9 },
      { key: 'chong_nhieu', label: 'Kĩ thuật "vạch nhiễu tìm thù" ra-đa & tên lửa SAM-2', unit: '%', min: 50, max: 100, step: 5, default: 95 },
      { key: 'phong_khong_3tang', label: 'Lưới lửa phòng không 3 tầng (SAM-2, MiG-21, Pháo cao xạ)', unit: '%', min: 50, max: 100, step: 5, default: 92 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Đưa kĩ thuật "vạch nhiễu tìm thù" lên 95% (Cẩm nang đánh B-52 do Quân chủng PK-KQ biên soạn) để phá giải hệ thống gây nhiễu điện tử dày đặc của B-52.',
        check: { param: 'chong_nhieu', op: 'gte', value: 95 },
      },
      {
        id: 's2',
        instruction: 'Kéo thanh ngày chiến dịch tới ngày thứ 9 (đêm 26/12/1972 — đêm ác liệt nhất ở Khâm Thiên, An Dương, ta bắn hạ 8 chiếc B-52 trong một đêm).',
        check: { param: 'ngay_12dem', op: 'eq', value: 9 },
      },
      {
        id: 's3',
        instruction: 'Kéo tới ngày thứ 12 (29/12/1972) với lưới lửa phòng không 3 tầng đạt 95% để ghi nhận tổng 34 chiếc B-52 bị bắn rơi, buộc Mỹ ngừng ném bom và kí Hiệp định Pa-ri 27/1/1973.',
        check: { param: 'ngay_12dem', op: 'eq', value: 12 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Số máy bay B-52 bị bắn rơi tích lũy sau d ngày (tổng 34)', latex: 'B(d) = \\text{round}\\!\\left(34 \\cdot \\frac{d}{12} \\cdot \\frac{E_{\\text{nhiễu}}}{95}\\right)' },
        { label: 'Tổng máy bay Mỹ bị bắn rơi (tổng 81 chiếc)', latex: 'T(d) = \\text{round}\\!\\left(81 \\cdot \\frac{d}{12} \\cdot \\frac{E_{\\text{PK}}}{92}\\right)' },
      ],
      readouts: [
        { label: 'Siêu pháo đài bay B-52 bị hạ (cộng dồn)', expr: 'min(34, round(34 * (ngay_12dem / 12) * (chong_nhieu / 95)))', unit: 'chiếc', precision: 0 },
        { label: 'Tổng máy bay Mỹ bị bắn rơi (cộng dồn)', expr: 'min(81, round(81 * (ngay_12dem / 12) * (phong_khong_3tang / 92)))', unit: 'chiếc', precision: 0 },
      ],
      chart: {
        kind: 'area',
        title: 'Số máy bay B-52 bị bắn rơi cộng dồn qua 12 ngày đêm (18–29/12/1972)',
        x_label: 'Ngày chiến dịch (1 → 12)',
        y_label: 'Số chiếc B-52 bị hạ',
        x_min: 1,
        x_max: 12,
        samples: 24,
        series: [
          { name: 'B-52 bị bắn rơi (cộng dồn)', expr: 'min(36, 34 * pow(x / 12, 1.05) * (chong_nhieu / 95))', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls12-dbptk72-1',
        question: 'Thắng lợi của trận "Điện Biên Phủ trên không" (12/1972) có ý nghĩa quyết định trực tiếp như thế nào đối với mặt trận ngoại giao?',
        options: [
          'Buộc Mỹ phải ngồi vào bàn đàm phán Pa-ri lần đầu tiên',
          'Đập tan hoàn toàn mưu đồ "đàm phán trên thế mạnh" của Mỹ, buộc chính quyền Ních-xơn tuyên bố ngừng ném bom miền Bắc và kí Hiệp định Pa-ri (27/1/1973) chấm dứt chiến tranh, rút hết quân Mỹ',
          'Mở đầu cuộc Tổng tiến công Mùa Xuân 1975 ngay lập tức',
          'Buộc thực dân Pháp rút khỏi bán đảo Đông Dương',
        ],
        answer_index: 1,
        explanation: 'Hiệp định Pa-ri 27/1/1973 là thắng lợi lịch sử biến khẩu hiệu "đánh cho Mỹ cút" thành hiện thực, tạo thời cơ chiến lược so sánh lực lượng hoàn toàn có lợi cho ta tiến lên "đánh cho ngụy nhào".',
      },
    ],
  },
  {
    id: 'lich-su-12-tong-tien-cong-mua-xuan-1975',
    subject: 'lich_su',
    title: 'Tổng tiến công Mùa Xuân 1975: Tây Nguyên, Huế – Đà Nẵng & Chiến dịch Hồ Chí Minh',
    grade: 12,
    chapter: 'Cách mạng tháng Tám năm 1945, chiến tranh giải phóng dân tộc và chiến tranh bảo vệ Tổ quốc',
    difficulty: 'nang_cao',
    engine_type: 'history_timeline_campaign',
    scene: 'campaign_map',
    summary:
      'Tái hiện 55 ngày đêm thần tốc toàn thắng (4/3 – 30/4/1975) với 3 chiến dịch lớn nối tiếp nhau: Tây Nguyên (đòn điểm huyệt Buôn Ma Thuột 10/3), Huế – Đà Nẵng (21–29/3) và Chiến dịch Hồ Chí Minh lịch sử (26–30/4/1975, 5 cánh quân tiến vào Dinh Độc Lập lúc 11h30 ngày 30/4/1975).',
    tags: ['Mùa Xuân 1975', 'Buôn Ma Thuột', 'Huế – Đà Nẵng', 'Chiến dịch Hồ Chí Minh', '30/4/1975', 'thống nhất'],
    estimated_minutes: 18,
    preset_params: [
      { key: 'chien_dich_75', label: '3 chiến dịch lịch sử Mùa Xuân 1975', min: 1, max: 3, step: 1, default: 3, kind: 'select', options: [
        { value: 1, label: '4–24/3: Chiến dịch Tây Nguyên (Điểm huyệt Buôn Ma Thuột 10/3)' },
        { value: 2, label: '21–29/3: Chiến dịch Huế (26/3) – Đà Nẵng (29/3)' },
        { value: 3, label: '26–30/4: Chiến dịch Hồ Chí Minh (5 cánh quân tiến vào Sài Gòn 30/4)' },
      ] },
      { key: 'ngay_55', label: 'Tiến độ 55 ngày đêm (4/3 → 30/4/1975)', unit: 'ngày', min: 1, max: 55, step: 2, default: 55 },
      { key: 'canh_quan_sg', label: 'Số cánh quân hợp đồng binh chủng đánh vào Sài Gòn', unit: 'cánh quân', min: 1, max: 5, step: 1, default: 5 },
      { key: 'than_toc', label: 'Chỉ số "Thần tốc, táo bạo, bất ngờ, chắc thắng"', unit: '%', min: 50, max: 100, step: 5, default: 100 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Chiến dịch 1 (Tây Nguyên) để phân tích nghệ thuật nghi binh chiến lược đánh thẳng vào Buôn Ma Thuột (10/3/1975), mở đầu quá trình tan rã dây chuyền của quân đội Sài Gòn.',
        check: { param: 'chien_dich_75', op: 'eq', value: 1 },
      },
      {
        id: 's2',
        instruction: 'Chọn Chiến dịch 3 (Chiến dịch Hồ Chí Minh 26–30/4) với đủ 5 cánh quân binh chủng hợp thành đánh chiếm 5 mục tiêu trọng yếu (Dinh Độc Lập, Bộ Tổng tham mưu, Sân bay Tân Sơn Nhất, Biệt khu Thủ đô, Tổng nha Cảnh sát).',
        check: { param: 'canh_quan_sg', op: 'eq', value: 5 },
      },
      {
        id: 's3',
        instruction: 'Đưa tiến độ ngày lên 55 (11h30 ngày 30/4/1975) với chỉ số thần tốc 100% để hoàn thành trọn vẹn sự nghiệp giải phóng miền Nam, thống nhất đất nước.',
        check: { param: 'ngay_55', op: 'eq', value: 55 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Phạm vi giải phóng miền Nam theo ngày d (1 → 55)', latex: 'L(d) = 100 \\cdot \\left(\\frac{d}{55}\\right)^{1.25} \\cdot \\frac{S_{\\text{thần tốc}}}{100}' },
      ],
      readouts: [
        { label: 'Diện tích miền Nam đã giải phóng', expr: 'clamp(100 * pow(ngay_55 / 55, 1.25) * (than_toc / 100), 2, 100)', unit: '%', precision: 1 },
        { label: 'Sức mạnh hợp vây 5 cánh quân', expr: '20 * canh_quan_sg * (than_toc / 100)', unit: 'điểm', precision: 0 },
        { label: 'Tổng thời gian hoàn tất kế hoạch giải phóng (rút từ 2 năm)', expr: '55', unit: 'ngày đêm', precision: 0 },
      ],
      chart: {
        kind: 'area',
        title: 'Tốc độ giải phóng miền Nam trong 55 ngày đêm (4/3 → 30/4/1975)',
        x_label: 'Ngày chiến dịch (1 = 4/3, 55 = 30/4/1975)',
        y_label: 'Phạm vi giải phóng (%)',
        x_min: 1,
        x_max: 55,
        samples: 28,
        series: [
          { name: 'Phạm vi giải phóng miền Nam', expr: 'clamp(100 * pow(x / 55, 1.25) * (than_toc / 100), 2, 100)', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls12-muaxuan75-1',
        question: 'Chiến thắng nào trong Tổng tiến công Mùa Xuân 1975 đã chuyển cuộc kháng chiến chống Mỹ, cứu nước từ tiến công chiến lược sang Tổng tiến công chiến lược trên toàn miền Nam?',
        options: [
          'Chiến thắng Đường 14 – Phước Long (1/1975)',
          'Thắng lợi của Chiến dịch Tây Nguyên (4–24/3/1975) với trận then chốt mở màn Buôn Ma Thuột',
          'Giải phóng quần đảo Trường Sa (4/1975)',
          'Trận mở màn Xuân Lộc (4/1975)',
        ],
        answer_index: 1,
        explanation: 'Chiến thắng Tây Nguyên đập tan quân đoàn II địch, tạo bước ngoặt chuyển sang Tổng tiến công chiến lược và giúp Bộ Chính trị hạ quyết tâm giải phóng miền Nam ngay trong năm 1975 (trước mùa mưa).',
      },
    ],
  },
  {
    id: 'lich-su-12-cong-cuoc-doi-moi-tu-1986',
    subject: 'lich_su',
    title: 'Công cuộc Đổi mới ở Việt Nam từ năm 1986 đến nay',
    grade: 12,
    chapter: 'Công cuộc Đổi mới ở Việt Nam từ năm 1986 đến nay',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'timeline_era',
    summary:
      'Khảo sát đường lối Đổi mới toàn diện từ Đại hội VI của Đảng (12/1986): xóa bỏ cơ chế tập trung quan liêu bao cấp, phát triển kinh tế nhiều thành phần vận hành theo cơ chế thị trường định hướng XHCN, kiểm soát lạm phát 774% (1986), xuất khẩu gạo (từ 1989) và vươn lên nhóm nền kinh tế năng động hàng đầu Đông Nam Á.',
    tags: ['Đổi mới 1986', 'Đại hội VI', 'kinh tế thị trường định hướng XHCN', 'Khoán 10', 'tăng trưởng GDP'],
    estimated_minutes: 15,
    preset_params: [
      { key: 'giai_doan_dm', label: 'Chặng Đổi mới (1986–nay)', min: 1, max: 3, step: 1, default: 3, kind: 'select', options: [
        { value: 1, label: '1986–1995: Khởi đầu Đổi mới, kiềm chế lạm phát, thoát khủng hoảng' },
        { value: 2, label: '1996–2006: Đẩy mạnh CNH–HĐH & chuẩn bị gia nhập WTO' },
        { value: 3, label: '2006–nay: Hội nhập quốc tế sâu rộng, chuyển đổi số & phát triển bền vững' },
      ] },
      { key: 'toc_do_vn', label: 'Tăng trưởng GDP bình quân giai đoạn Đổi mới', unit: '%/năm', min: 5, max: 8.5, step: 0.5, default: 6.5 },
      { key: 'kinh_te_tu_nhan', label: 'Phát huy kinh tế nhiều thành phần & thu hút FDI', unit: '%', min: 40, max: 100, step: 5, default: 85 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Chọn Giai đoạn 1 (1986–1995) để ghi nhận bước đột phá từ Khoán 10 (1988) biến Việt Nam từ nước thiếu lương thực thành nước xuất khẩu gạo hàng đầu thế giới (1989).',
        check: { param: 'giai_doan_dm', op: 'eq', value: 1 },
      },
      {
        id: 's2',
        instruction: 'Chuyển sang Giai đoạn 3 (2006–nay) và nâng mức phát huy kinh tế nhiều thành phần & FDI lên 90% để quan sát sự mở rộng quy mô GDP Việt Nam.',
        check: { param: 'kinh_te_tu_nhan', op: 'gte', value: 90 },
      },
      {
        id: 's3',
        instruction: 'Đặt tăng trưởng GDP bình quân ở 7%/năm để ước tính quy mô GDP năm 2025 so với xuất phát điểm năm 1986.',
        check: { param: 'toc_do_vn', op: 'gte', value: 7 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Hệ số tăng quy mô GDP từ 1986 đến 2025 (39 năm)', latex: 'K = \\left(1 + \\frac{g}{100}\\right)^{39}' },
        { label: 'Tỉ lệ hộ nghèo giảm mạnh theo tiến trình Đổi mới', latex: 'P_{\\text{nghèo}}(y) = 58 \\cdot e^{-0.088(y - 1990)}' },
      ],
      readouts: [
        { label: 'Quy mô GDP gấp so với năm 1986', expr: 'pow(1 + toc_do_vn / 100, 39)', unit: 'lần', precision: 1 },
        { label: 'Chỉ số năng động nền kinh tế', expr: '0.6 * kinh_te_tu_nhan + 5 * toc_do_vn', unit: 'điểm', precision: 1 },
      ],
      chart: {
        kind: 'line',
        title: 'Quỹ đạo tăng trưởng GDP (1986 = 1) & Giảm tỉ lệ hộ nghèo (%)',
        x_label: 'Năm (1986 → 2025)',
        y_label: 'Chỉ số tăng trưởng / Hộ nghèo (%)',
        x_min: 1986,
        x_max: 2025,
        samples: 28,
        series: [
          { name: 'Chỉ số quy mô GDP (x4)', expr: 'min(95, 4 * pow(1 + toc_do_vn / 100, x - 1986) * (kinh_te_tu_nhan / 85))', color: '#10B981' },
          { name: 'Tỉ lệ hộ nghèo (%)', expr: 'max(1.8, 62 * exp(-0.088 * (x - 1986)))', color: '#E11D48' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls12-doimoi86-1',
        question: 'Trọng tâm xuyên suốt của đường lối Đổi mới do Đại hội đại biểu toàn quốc lần thứ VI của Đảng (12/1986) đề ra là gì?',
        options: [
          'Thay đổi mục tiêu xã hội chủ nghĩa và chuyển sang đa đảng chính trị',
          'Đổi mới toàn diện và đồng bộ, lấy đổi mới kinh tế làm trọng tâm (xóa bỏ bao cấp, xây dựng nền kinh tế hàng hóa nhiều thành phần theo cơ chế thị trường định hướng XHCN)',
          'Tập trung hoàn toàn vào phát triển công nghiệp nặng theo kế hoạch hóa tập trung',
          'Hạn chế quan hệ đối ngoại để ưu tiên tự cung tự cấp nội địa',
        ],
        answer_index: 1,
        explanation: 'Đại hội VI xác định đổi mới không phải thay đổi mục tiêu XHCN mà làm cho mục tiêu ấy được thực hiện hiệu quả hơn bằng đổi mới tư duy, trọng tâm là đổi mới kinh tế kết hợp từng bước đổi mới chính trị.',
      },
    ],
  },
  {
    id: 'lich-su-12-hoat-dong-doi-ngoai-viet-nam-hoi-nhap',
    subject: 'lich_su',
    title: 'Hoạt động đối ngoại của Việt Nam thời kì Đổi mới & Hội nhập quốc tế',
    grade: 12,
    chapter: 'Hoạt động đối ngoại của Việt Nam trong đấu tranh giành độc lập và xây dựng đất nước',
    difficulty: 'van_dung',
    engine_type: 'history_timeline_campaign',
    scene: 'diplomacy_arc',
    summary:
      'Khảo sát đường lối đối ngoại độc lập, tự chủ, đa phương hóa, đa dạng hóa từ sau 1986: phá thế bao vây cấm vận, bình thường hóa quan hệ Trung Quốc (1991) – Mỹ (1995), gia nhập ASEAN (1995), APEC (1998), WTO (2007), các FTA thế hệ mới (CPTPP, EVFTA) và 2 lần làm Ủy viên không thường trực HĐBA LHQ.',
    tags: ['Đối ngoại Việt Nam', 'hội nhập quốc tế', 'ASEAN 1995', 'WTO 2007', 'EVFTA', 'ngoại giao cây tre'],
    estimated_minutes: 14,
    preset_params: [
      { key: 'quan_he_ng', label: 'Số quốc gia thiết lập quan hệ ngoại giao với VN', unit: 'nước', min: 30, max: 194, step: 4, default: 194 },
      { key: 'so_fta', label: 'Số Hiệp định thương mại tự do (FTA) đã kí kết', unit: 'FTA', min: 1, max: 17, step: 1, default: 17 },
      { key: 'doi_tac_cl', label: 'Số Đối tác chiến lược & Đối tác chiến lược toàn diện', unit: 'đối tác', min: 5, max: 32, step: 1, default: 30 },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction: 'Kéo số quốc gia có quan hệ ngoại giao lên 194 nước (từ vị thế bị bao vây cấm vận trước 1991 tới quan hệ với hầu hết các nước thành viên LHQ).',
        check: { param: 'quan_he_ng', op: 'gte', value: 190 },
      },
      {
        id: 's2',
        instruction: 'Tăng số Hiệp định FTA lên 16–17 hiệp định (bao gồm CPTPP, EVFTA, RCEP, UKVFTA) để thấy độ mở thương mại thuộc nhóm cao nhất thế giới.',
        check: { param: 'so_fta', op: 'gte', value: 16 },
      },
      {
        id: 's3',
        instruction: 'Đặt số Đối tác chiến lược đạt từ 30 đối tác trở lên (trong đó có cả 5 nước Ủy viên thường trực HĐBA LHQ) để đánh giá vị thế Việt Nam ngày nay.',
        check: { param: 'doi_tac_cl', op: 'gte', value: 30 },
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        { label: 'Chỉ số hội nhập & vị thế đối ngoại Việt Nam', latex: 'I = 40 \\cdot \\frac{N_{\\text{NG}}}{194} + 30 \\cdot \\frac{N_{\\text{FTA}}}{17} + 30 \\cdot \\frac{N_{\\text{CL}}}{32}' },
      ],
      readouts: [
        { label: 'Chỉ số hội nhập quốc tế toàn diện', expr: '40 * (quan_he_ng / 194) + 30 * (so_fta / 17) + 30 * (doi_tac_cl / 32)', unit: 'điểm', precision: 1 },
        { label: 'Kim ngạch XNK ước tính theo độ mở FTA', expr: '80 + 40 * so_fta', unit: 'tỉ USD', precision: 0 },
      ],
      chart: {
        kind: 'line',
        title: 'Mở rộng kim ngạch xuất nhập khẩu Việt Nam theo tiến trình hội nhập (1995–2025)',
        x_label: 'Năm (1995 → 2025)',
        y_label: 'Kim ngạch XNK ước tính (tỉ USD)',
        x_min: 1995,
        x_max: 2025,
        samples: 30,
        series: [
          { name: 'Tổng kim ngạch XNK (tỉ USD)', expr: '13 + 740 * pow((x - 1995) / 30, 1.9) * (so_fta / 17)', color: '#0EA5E9' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-ls12-doingoai-1',
        question: 'Năm 1995 đánh dấu hai sự kiện đối ngoại mang tính bước ngoặt lịch sử nào của Việt Nam trong thời kì Đổi mới?',
        options: [
          'Gia nhập Liên Hợp Quốc và kí Hiệp định thương mại Việt – Mỹ',
          'Gia nhập Tổ chức Thương mại Thế giới WTO và APEC',
          'Chính thức gia nhập ASEAN (28/7/1995) và bình thường hóa quan hệ ngoại giao với Hoa Kỳ (11/7/1995)',
          'Kí kết Hiệp định EVFTA và CPTPP',
        ],
        answer_index: 2,
        explanation: 'Tháng 7/1995, Việt Nam liên tiếp bình thường hóa quan hệ ngoại giao với Hoa Kỳ (11/7) và gia nhập ASEAN (28/7), phá tan hoàn toàn thế bao vây cấm vận và mở ra thời kì hội nhập sâu rộng.',
      },
    ],
  },
];
