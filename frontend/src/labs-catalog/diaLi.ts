import type { LabCatalogItem } from './types';

/**
 * MetaLearn AI — Danh mục 54 phòng thí nghiệm tương tác môn Địa lí (GDPT 2018, lớp 6–12).
 * Toàn bộ sử dụng engine `geo_earth_climate_3d` với 6 scene chuyên biệt:
 * `'solar_seasons' | 'climate_koppen' | 'tectonic_plates' | 'ocean_tides' | 'terrain_profile' | 'vn_regions'`.
 */
export const DIA_LI_LABS: LabCatalogItem[] = [
  // =========================================================================
  // NHÓM 1: TRÁI ĐẤT & THIÊN VĂN ĐỊA LÍ (1–6)
  // =========================================================================
  {
    id: 'dia-li-6-kinh-tuyen-goc-mui-gio-vn',
    subject: 'dia_li',
    title: 'Kinh tuyến gốc, tọa độ địa lí và múi giờ Việt Nam (UTC+7)',
    grade: 6,
    chapter: 'Bản đồ và hệ thống kinh vĩ tuyến',
    difficulty: 'co_ban',
    engine_type: 'geo_earth_climate_3d',
    scene: 'solar_seasons',
    summary:
      'Khám phá mối liên hệ giữa kinh độ Đông – Tây so với kinh tuyến gốc Greenwich (0°), cách chia 24 múi giờ trên Trái Đất và quy đổi giờ địa phương sang múi giờ Việt Nam (UTC+7).',
    tags: ['kinh tuyến gốc', 'múi giờ', 'UTC+7', 'tọa độ địa lí', 'Địa lí 6'],
    estimated_minutes: 10,
    preset_params: [
      {
        key: 'lon_deg',
        label: 'Kinh độ địa điểm (+Đông / -Tây)',
        unit: '°',
        min: -180,
        max: 180,
        step: 15,
        default: 105,
        kind: 'range',
      },
      {
        key: 'utc_hour',
        label: 'Giờ GMT tại kinh tuyến gốc',
        unit: 'giờ',
        min: 0,
        max: 23,
        step: 1,
        default: 12,
        kind: 'range',
      },
      {
        key: 'lat_deg',
        label: 'Vĩ độ quan sát',
        unit: '°',
        min: -60,
        max: 60,
        step: 5,
        default: 20,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Kéo kinh độ đến 105°Đ (Hà Nội) và điều chỉnh giờ GMT về 7 giờ để kiểm chứng giờ Việt Nam (UTC+7).',
        check: { param: 'utc_hour', op: 'eq', value: 7 },
        hint: 'Đặt thanh trượt "Giờ GMT tại kinh tuyến gốc" đúng bằng 7.',
      },
      {
        id: 's2',
        instruction:
          'Di chuyển kinh độ sang bán cầu Tây tới -75° (New York, múi giờ UTC-5) và quan sát độ chênh lệch giờ so với Việt Nam.',
        check: { param: 'lon_deg', op: 'lte', value: -75 },
        hint: 'Kéo thanh trượt kinh độ xuống giá trị <= -75°.',
      },
      {
        id: 's3',
        instruction:
          'Đưa kinh độ tới 135°Đ (Tokyo, UTC+9) và so sánh thời điểm đón bình minh sớm hơn Hà Nội mấy giờ.',
        check: { param: 'lon_deg', op: 'gte', value: 135 },
        hint: 'Kéo thanh trượt kinh độ lên từ 135° trở lên.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Múi giờ chuẩn theo kinh độ',
          latex: 'M = \\text{round}\\!\\left(\\frac{\\lambda}{15^\\circ}\\right), \\quad T_{\\text{đp}} = (T_{\\text{GMT}} + M) \\bmod 24',
        },
        {
          label: 'Chu vi vòng vĩ tuyến theo vĩ độ',
          latex: 'C(\\varphi) = 2\\pi R_\\oplus \\cos\\varphi',
        },
      ],
      readouts: [
        { label: 'Múi giờ lệch UTC', expr: 'round(lon_deg / 15)', unit: 'giờ', precision: 0 },
        {
          label: 'Giờ địa phương',
          expr: '(utc_hour + round(lon_deg / 15) + 48) % 24',
          unit: 'giờ',
          precision: 0,
        },
        {
          label: 'Giờ Việt Nam (UTC+7)',
          expr: '(utc_hour + 7) % 24',
          unit: 'giờ',
          precision: 0,
        },
        {
          label: 'Bề rộng 1° kinh tuyến tại vĩ độ này',
          expr: '111.32 * cos(rad(lat_deg))',
          unit: 'km',
          precision: 1,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Giờ địa phương theo kinh độ (với giờ GMT hiện tại)',
        x_label: 'Kinh độ (°)',
        y_label: 'Giờ trong ngày (h)',
        x_min: -180,
        x_max: 180,
        samples: 24,
        series: [
          {
            name: 'Giờ địa phương',
            expr: '(utc_hour + round(x / 15) + 48) % 24',
            color: '#0EA5E9',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-01',
        question:
          'Khi trận bóng đá tại London (múi giờ 0) bắt đầu lúc 14 giờ ngày 15/5, người hâm mộ tại Hà Nội (múi giờ +7) xem trực tiếp vào lúc mấy giờ cùng ngày?',
        options: ['7 giờ', '20 giờ', '21 giờ', '22 giờ'],
        answer_index: 2,
        explanation:
          'Việt Nam nằm ở múi giờ +7 (phía Đông kinh tuyến gốc) nên có giờ sớm hơn London 7 tiếng: 14 + 7 = 21 giờ cùng ngày.',
      },
    ],
  },

  {
    id: 'dia-li-6-chuyen-dong-tu-quay-ngay-dem',
    subject: 'dia_li',
    title: 'Chuyển động tự quay quanh trục và hiện tượng ngày đêm luân phiên',
    grade: 6,
    chapter: 'Trái Đất – hành tinh của hệ Mặt Trời',
    difficulty: 'co_ban',
    engine_type: 'geo_earth_climate_3d',
    scene: 'solar_seasons',
    summary:
      'Mô phỏng Trái Đất hình cầu tự quay từ Tây sang Đông quanh trục tưởng tượng với chu kì 24 giờ, tạo ra đường phân chia sáng tối và vận tốc dài khác nhau theo vĩ độ.',
    tags: ['tự quay quanh trục', 'ngày đêm', 'vận tốc dài', 'Địa lí 6'],
    estimated_minutes: 10,
    preset_params: [
      {
        key: 'spin_deg',
        label: 'Góc quay trong ngày',
        unit: '°',
        min: 0,
        max: 360,
        step: 15,
        default: 45,
        kind: 'range',
      },
      {
        key: 'obs_lat',
        label: 'Vĩ độ điểm quan sát',
        unit: '°',
        min: 0,
        max: 90,
        step: 5,
        default: 20,
        kind: 'range',
      },
      {
        key: 'day_period',
        label: 'Chu kì tự quay (giả lập)',
        unit: 'giờ',
        min: 12,
        max: 48,
        step: 2,
        default: 24,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Đưa điểm quan sát về Xích đạo (vĩ độ 0°) để đo vận tốc dài cực đại do tự quay của Trái Đất.',
        check: { param: 'obs_lat', op: 'eq', value: 0 },
        hint: 'Kéo thanh trượt "Vĩ độ điểm quan sát" về 0°.',
      },
      {
        id: 's2',
        instruction:
          'Quay Trái Đất đến góc 180° để quan sát vị trí điểm quan sát chuyển từ ban ngày sang nửa đêm.',
        check: { param: 'spin_deg', op: 'eq', value: 180 },
        hint: 'Đặt góc quay trong ngày đúng 180°.',
      },
      {
        id: 's3',
        instruction:
          'Tăng vĩ độ lên 60° để nhận xét tốc độ dài giảm còn một nửa so với tại Xích đạo.',
        check: { param: 'obs_lat', op: 'gte', value: 60 },
        hint: 'Đưa vĩ độ điểm quan sát lên từ 60° trở lên.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Vận tốc góc và vận tốc dài theo vĩ độ',
          latex: '\\omega = \\frac{360^\\circ}{T}, \\qquad v(\\varphi) = \\frac{2\\pi R_\\oplus \\cos\\varphi}{T}',
        },
      ],
      readouts: [
        { label: 'Vận tốc góc tự quay', expr: '360 / max(1, day_period)', unit: '°/giờ', precision: 2 },
        {
          label: 'Vận tốc dài tại vĩ độ',
          expr: '(2 * pi * 6371 * cos(rad(obs_lat))) / max(1, day_period)',
          unit: 'km/h',
          precision: 1,
        },
        {
          label: 'Cường độ chiếu sáng tương đối',
          expr: 'round(max(0, cos(rad(spin_deg)) * cos(rad(obs_lat))) * 1000) / 10',
          unit: '%',
          precision: 1,
        },
      ],
      chart: {
        kind: 'area',
        title: 'Vận tốc dài tự quay theo vĩ độ (0°–90°)',
        x_label: 'Vĩ độ (°)',
        y_label: 'Vận tốc dài (km/h)',
        x_min: 0,
        x_max: 90,
        samples: 30,
        series: [
          {
            name: 'Vận tốc dài v(φ)',
            expr: '(2 * pi * 6371 * cos(rad(x))) / max(1, day_period)',
            color: '#10B981',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-02',
        question: 'Nguyên nhân chính sinh ra hiện tượng luân phiên ngày và đêm trên Trái Đất là gì?',
        options: [
          'Trái Đất có dạng hình cầu và tự quay quanh trục từ Tây sang Đông',
          'Trái Đất chuyển động quanh Mặt Trời theo quỹ đạo hình elip',
          'Trục Trái Đất nghiêng một góc 23°27′ so với mặt phẳng quỹ đạo',
          'Mặt Trăng quay quanh Trái Đất che khuất ánh sáng Mặt Trời',
        ],
        answer_index: 0,
        explanation:
          'Do Trái Đất có dạng hình cầu nên Mặt Trời chỉ chiếu sáng được một nửa; đồng thời Trái Đất tự quay quanh trục nên mọi nơi lần lượt được chiếu sáng và chìm vào bóng tối.',
      },
    ],
  },

  {
    id: 'dia-li-10-he-qua-tu-quay-coriolis',
    subject: 'dia_li',
    title: 'Lực Cô-ri-ô-lít (Coriolis) và sự lệch hướng chuyển động',
    grade: 10,
    chapter: 'Trái Đất – Hệ quả chuyển động tự quay',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'solar_seasons',
    summary:
      'Phân tích gia tốc Cô-ri-ô-lít phụ thuộc vào vĩ độ và tốc độ chuyển động của vật thể (gió, dòng biển, dòng sông): lệch phải ở Bắc bán cầu, lệch trái ở Nam bán cầu và triệt tiêu tại Xích đạo.',
    tags: ['Coriolis', 'lệch hướng', 'gió', 'bão', 'Địa lí 10'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'lat_cor',
        label: 'Vĩ độ (+Bắc / -Nam)',
        unit: '°',
        min: -90,
        max: 90,
        step: 5,
        default: 20,
        kind: 'range',
      },
      {
        key: 'flow_speed',
        label: 'Tốc độ luồng gió / dòng chảy',
        unit: 'm/s',
        min: 2,
        max: 50,
        step: 2,
        default: 16,
        kind: 'range',
      },
      {
        key: 'travel_km',
        label: 'Quãng đường di chuyển',
        unit: 'km',
        min: 100,
        max: 2000,
        step: 100,
        default: 600,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Đưa vĩ độ về 0° (Xích đạo) để quan sát tham số Coriolis f = 0 và hiểu vì sao bão hiếm khi hình thành ngay trên Xích đạo.',
        check: { param: 'lat_cor', op: 'eq', value: 0 },
        hint: 'Kéo thanh trượt vĩ độ về chính xác 0°.',
      },
      {
        id: 's2',
        instruction:
          'Chuyển sang Nam bán cầu (vĩ độ <= -35°) để quan sát gia tốc Coriolis đổi dấu (lệch về bên trái hướng chuyển động).',
        check: { param: 'lat_cor', op: 'lte', value: -35 },
        hint: 'Kéo thanh trượt vĩ độ xuống -35° hoặc nhỏ hơn.',
      },
      {
        id: 's3',
        instruction:
          'Tăng tốc độ gió lên >= 36 m/s (cấp bão) để kiểm tra mức tăng tỉ lệ thuận của gia tốc lệch hướng.',
        check: { param: 'flow_speed', op: 'gte', value: 36 },
        hint: 'Kéo tốc độ luồng gió lên từ 36 m/s trở lên.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Gia tốc Cô-ri-ô-lít theo vĩ độ',
          latex: 'a_C = 2\\Omega v \\sin\\varphi, \\quad \\Omega = 7{,}292\\times 10^{-5}\\,\\text{rad/s}',
        },
        {
          label: 'Tham số Cô-ri-ô-lít',
          latex: 'f = 2\\Omega \\sin\\varphi',
        },
      ],
      readouts: [
        {
          label: 'Tham số Coriolis f',
          expr: '2 * 7.292e-5 * sin(rad(lat_cor)) * 1e5',
          unit: '×10⁻⁵ s⁻¹',
          precision: 2,
        },
        {
          label: 'Gia tốc Coriolis aC',
          expr: '2 * 7.292e-5 * flow_speed * sin(rad(lat_cor)) * 1000',
          unit: 'mm/s²',
          precision: 2,
        },
        {
          label: 'Bán kính vòng quán tính (ước lượng)',
          expr: 'flow_speed / max(1e-5, abs(2 * 7.292e-5 * sin(rad(lat_cor)))) / 1000',
          unit: 'km',
          precision: 0,
        },
        {
          label: 'Độ lệch ngang ước tính',
          expr: '0.5 * (2 * 7.292e-5 * sin(rad(lat_cor))) * (travel_km * 1000) / max(1, flow_speed) * travel_km * 0.01',
          unit: 'km',
          precision: 1,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Gia tốc Cô-ri-ô-lít (mm/s²) từ Nam cực đến Bắc cực',
        x_label: 'Vĩ độ (°)',
        y_label: 'Gia tốc Coriolis (mm/s²)',
        x_min: -90,
        x_max: 90,
        samples: 36,
        series: [
          {
            name: 'aC(φ) (+ lệch phải, - lệch trái)',
            expr: '2 * 7.292e-5 * flow_speed * sin(rad(x)) * 1000',
            color: '#6366F1',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-03',
        question:
          'Ở bán cầu Bắc, một luồng gió thổi từ áp cao chí tuyến về áp thấp Xích đạo sẽ chịu tác động của lực Cô-ri-ô-lít làm lệch hướng thành gió nào?',
        options: [
          'Gió Tín phong Đông Nam',
          'Gió Tín phong Đông Bắc',
          'Gió Tây ôn đới',
          'Gió Đông cực Nam',
        ],
        answer_index: 1,
        explanation:
          'Gió ban đầu thổi theo hướng Bắc → Nam; ở Bắc bán cầu lực Cô-ri-ô-lít làm lệch về bên phải hướng chuyển động nên gió chuyển thành hướng Đông Bắc (Tín phong Đông Bắc).',
      },
    ],
  },

  {
    id: 'dia-li-10-chuyen-dong-quanh-mat-troi-bon-mua',
    subject: 'dia_li',
    title: 'Chuyển động quanh Mặt Trời, độ nghiêng trục 23°27′ và 4 mùa',
    grade: 10,
    chapter: 'Trái Đất – Hệ quả chuyển động quanh Mặt Trời',
    difficulty: 'co_ban',
    engine_type: 'geo_earth_climate_3d',
    scene: 'solar_seasons',
    summary:
      'Khảo sát sự thay đổi vĩ độ Mặt Trời lên thiên đỉnh (góc xích vĩ δ) trong 365 ngày khi Trái Đất chuyển động tịnh tiến quanh Mặt Trời với trục nghiêng không đổi 23,44°.',
    tags: ['bốn mùa', 'chí tuyến', 'Xuân phân', 'Hạ chí', 'Địa lí 10'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'day_of_year',
        label: 'Ngày trong năm (Xuân phân = 80, Hạ chí = 172)',
        unit: 'ngày',
        min: 1,
        max: 365,
        step: 1,
        default: 80,
        kind: 'range',
      },
      {
        key: 'axial_tilt',
        label: 'Góc nghiêng trục Trái Đất',
        unit: '°',
        min: 0,
        max: 45,
        step: 0.5,
        default: 23.5,
        kind: 'range',
      },
      {
        key: 'hemi_lat',
        label: 'Vĩ độ quan sát (Hà Nội ≈ 21°B)',
        unit: '°',
        min: -66,
        max: 66,
        step: 3,
        default: 21,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Di chuyển ngày trong năm đến ngày Hạ chí (22/6, ngày thứ 172–173) để thấy Mặt Trời lên thiên đỉnh tại chí tuyến Bắc (+23,5°).',
        check: { param: 'day_of_year', op: 'approx', value: 172, tolerance: 3 },
        hint: 'Kéo thanh trượt ngày trong năm đến khoảng 172 (±3).',
      },
      {
        id: 's2',
        instruction:
          'Di chuyển đến ngày Đông chí (22/12, ngày thứ 355–356) để quan sát chí tuyến Nam nhận bức xạ cực đại còn Bắc bán cầu vào mùa đông.',
        check: { param: 'day_of_year', op: 'gte', value: 350 },
        hint: 'Kéo ngày trong năm lên >= 350.',
      },
      {
        id: 's3',
        instruction:
          'Thử đặt góc nghiêng trục bằng 0° để kiểm chứng kịch bản giả định: không còn sự phân hóa 4 mùa trong năm.',
        check: { param: 'axial_tilt', op: 'eq', value: 0 },
        hint: 'Đưa góc nghiêng trục Trái Đất về 0°.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Xích vĩ Mặt Trời (vĩ độ thiên đỉnh)',
          latex: '\\delta(N) \\approx \\varepsilon \\sin\\!\\left(\\frac{2\\pi(N - 80)}{365}\\right)',
        },
        {
          label: 'Góc nhập xạ trưa tại vĩ độ φ',
          latex: 'h_0 = 90^\\circ - |\\varphi - \\delta|',
        },
      ],
      readouts: [
        {
          label: 'Vĩ độ thiên đỉnh δ',
          expr: 'axial_tilt * sin(2 * pi * (day_of_year - 80) / 365)',
          unit: '°',
          precision: 2,
        },
        {
          label: 'Góc nhập xạ giữa trưa',
          expr: 'max(0, 90 - abs(hemi_lat - axial_tilt * sin(2 * pi * (day_of_year - 80) / 365)))',
          unit: '°',
          precision: 1,
        },
        {
          label: 'Vĩ độ vòng cực',
          expr: '90 - axial_tilt',
          unit: '°',
          precision: 1,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Biến thiên vĩ độ Mặt Trời lên thiên đỉnh δ theo 365 ngày',
        x_label: 'Ngày trong năm',
        y_label: 'Vĩ độ (°)',
        x_min: 1,
        x_max: 365,
        samples: 36,
        series: [
          {
            name: 'Xích vĩ Mặt Trời δ (°)',
            expr: 'axial_tilt * sin(2 * pi * (x - 80) / 365)',
            color: '#F59E0B',
          },
          {
            name: 'Vĩ độ quan sát',
            expr: 'hemi_lat',
            color: '#0EA5E9',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-04',
        question:
          'Việt Nam nằm hoàn toàn trong vùng nội chí tuyến Bắc (khoảng 8°34′B đến 23°23′B). Mỗi năm, hầu hết các địa điểm ở Việt Nam có bao nhiêu lần Mặt Trời lên thiên đỉnh?',
        options: ['Không có lần nào', '1 lần duy nhất', '2 lần trong năm', '4 lần tương ứng 4 mùa'],
        answer_index: 2,
        explanation:
          'Mọi địa điểm nằm giữa chí tuyến Bắc (23°27′B) và chí tuyến Nam (23°27′N) đều có 2 lần Mặt Trời lên thiên đỉnh trong năm khi chuyển động biểu kiến đi lên và đi xuống.',
      },
    ],
  },

  {
    id: 'dia-li-10-goc-nhap-xa-do-dai-ngay-vi-do',
    subject: 'dia_li',
    title: 'Góc nhập xạ và độ dài ngày đêm theo vĩ độ & mùa',
    grade: 10,
    chapter: 'Trái Đất – Hệ quả chuyển động quanh Mặt Trời',
    difficulty: 'nang_cao',
    engine_type: 'geo_earth_climate_3d',
    scene: 'solar_seasons',
    summary:
      'Tính toán chính xác góc nhập xạ trưa, bức xạ trực tiếp trên mặt ngang và số giờ chiếu sáng ban ngày từ Xích đạo tới vùng Cực (hiện tượng đêm trắng và ngày địa cực 24 giờ).',
    tags: ['góc nhập xạ', 'độ dài ngày đêm', 'vòng cực', 'bức xạ', 'Địa lí 10'],
    estimated_minutes: 14,
    preset_params: [
      {
        key: 'site_lat',
        label: 'Vĩ độ địa phương',
        unit: '°',
        min: -75,
        max: 75,
        step: 3,
        default: 21,
        kind: 'range',
      },
      {
        key: 'solar_decl',
        label: 'Xích vĩ Mặt Trời δ',
        unit: '°',
        min: -23.4,
        max: 23.4,
        step: 1.8,
        default: 0,
        kind: 'range',
      },
      {
        key: 'atmo_trans',
        label: 'Hệ số truyền qua khí quyển',
        unit: '',
        min: 0.4,
        max: 0.85,
        step: 0.05,
        default: 0.75,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Đặt xích vĩ δ = +23,4° (ngày Hạ chí 22/6) và quan sát độ dài ban ngày tại Hà Nội (21°B) tăng vượt quá 13 giờ.',
        check: { param: 'solar_decl', op: 'gte', value: 21.6 },
        hint: 'Kéo thanh trượt xích vĩ Mặt Trời lên >= 21,6°.',
      },
      {
        id: 's2',
        instruction:
          'Tăng vĩ độ lên >= 69°B (vượt qua vòng cực Bắc 66°33′) trong ngày Hạ chí để tái hiện hiện tượng "Mặt Trời nửa đêm" (ngày dài 24 giờ).',
        check: { param: 'site_lat', op: 'gte', value: 69 },
        hint: 'Kéo vĩ độ địa phương lên từ 69° trở lên.',
      },
      {
        id: 's3',
        instruction:
          'Đưa vĩ độ về 0° (Xích đạo) để kiểm chứng quanh năm ngày và đêm tại Xích đạo luôn xấp xỉ 12 giờ.',
        check: { param: 'site_lat', op: 'eq', value: 0 },
        hint: 'Đặt vĩ độ địa phương bằng 0°.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Độ dài ban ngày theo vĩ độ và xích vĩ',
          latex: 'D(\\varphi,\\delta) = \\frac{24}{\\pi}\\arccos\\!\\big(\\text{clamp}(-\\tan\\varphi\\tan\\delta,-1,1)\\big)',
        },
        {
          label: 'Cường độ bức xạ trưa trên mặt ngang',
          latex: 'I = I_0 \\cdot \\tau \\cdot \\sin(h_0), \\quad I_0 = 1361\\,\\text{W/m}^2',
        },
      ],
      readouts: [
        {
          label: 'Góc nhập xạ trưa h0',
          expr: 'max(0, 90 - abs(site_lat - solar_decl))',
          unit: '°',
          precision: 1,
        },
        {
          label: 'Độ dài ban ngày',
          expr: '(24 / pi) * acos(clamp(-tan(rad(site_lat)) * tan(rad(solar_decl)), -1, 1))',
          unit: 'giờ',
          precision: 2,
        },
        {
          label: 'Bức xạ trưa bề mặt',
          expr: '1361 * atmo_trans * sin(rad(max(0, 90 - abs(site_lat - solar_decl))))',
          unit: 'W/m²',
          precision: 0,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Độ dài ban ngày (giờ) theo vĩ độ từ 75°N đến 75°B',
        x_label: 'Vĩ độ (°)',
        y_label: 'Số giờ ban ngày (h)',
        x_min: -75,
        x_max: 75,
        samples: 36,
        series: [
          {
            name: 'Số giờ chiếu sáng',
            expr: '(24 / pi) * acos(clamp(-tan(rad(x)) * tan(rad(solar_decl)), -1, 1))',
            color: '#F59E0B',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-05',
        question:
          'Vào ngày 22 tháng 6 (Hạ chí), địa điểm nào sau đây có thời gian ban ngày dài nhất trong năm?',
        options: ['Cà Mau (8°34′B)', 'Đà Nẵng (16°04′B)', 'Hà Nội (21°02′B)', 'Lũng Cú – Hà Giang (23°23′B)'],
        answer_index: 3,
        explanation:
          'Vào mùa hạ Bắc bán cầu (22/6), càng đi về phía cực Bắc thì thời gian ban ngày càng dài; Lũng Cú có vĩ độ Bắc lớn nhất Việt Nam nên có ngày dài nhất.',
      },
    ],
  },

  {
    id: 'dia-li-6-nhat-thuc-nguyet-thuc-pha-mat-trang',
    subject: 'dia_li',
    title: 'Hệ Mặt Trời – Trái Đất – Mặt Trăng: Nhật thực & Nguyệt thực',
    grade: 6,
    chapter: 'Trái Đất – hành tinh của hệ Mặt Trời',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'solar_seasons',
    summary:
      'Mô phỏng chu kì tuần trăng 29,5 ngày và điều kiện thẳng hàng tại điểm nút quỹ đạo (độ nghiêng 5,1°) để hình thành hiện tượng Nhật thực (ngày không trăng) và Nguyệt thực (ngày trăng tròn).',
    tags: ['nhật thực', 'nguyệt thực', 'pha Mặt Trăng', 'quỹ đạo', 'Địa lí 6'],
    estimated_minutes: 11,
    preset_params: [
      {
        key: 'lunar_age',
        label: 'Tuổi Mặt Trăng (0: Sóc, 14.8: Vọng)',
        unit: 'ngày',
        min: 0,
        max: 29.5,
        step: 0.5,
        default: 7.5,
        kind: 'range',
      },
      {
        key: 'node_offset',
        label: 'Độ lệch góc so với mặt phẳng Hoàng đạo',
        unit: '°',
        min: 0,
        max: 5.1,
        step: 0.3,
        default: 2.1,
        kind: 'range',
      },
      {
        key: 'moon_dist_kkm',
        label: 'Khoảng cách Trái Đất – Mặt Trăng',
        unit: 'nghìn km',
        min: 356,
        max: 406,
        step: 5,
        default: 386,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Đưa tuổi Mặt Trăng về 0 ngày (pha không trăng) và giảm độ lệch Hoàng đạo về 0° để tạo điều kiện xảy ra Nhật thực.',
        check: { param: 'lunar_age', op: 'eq', value: 0 },
        hint: 'Kéo thanh trượt "Tuổi Mặt Trăng" về 0 ngày.',
      },
      {
        id: 's2',
        instruction:
          'Giảm độ lệch góc về <= 0,3° và kiểm tra đường kính góc Mặt Trăng khi khoảng cách ở cận địa (356 nghìn km) so với viễn địa (406 nghìn km).',
        check: { param: 'node_offset', op: 'lte', value: 0.3 },
        hint: 'Kéo độ lệch góc so với Hoàng đạo xuống <= 0,3°.',
      },
      {
        id: 's3',
        instruction:
          'Kéo tuổi Mặt Trăng đến 14,5–15 ngày (trăng tròn) để quan sát cấu hình Trái Đất nằm giữa Mặt Trời và Mặt Trăng gây Nguyệt thực.',
        check: { param: 'lunar_age', op: 'approx', value: 15, tolerance: 0.5 },
        hint: 'Đặt tuổi Mặt Trăng ở 14,5 hoặc 15 ngày.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Tỉ lệ đĩa Mặt Trăng được chiếu sáng',
          latex: 'k = \\frac{1 - \\cos\\!\\left(\\frac{2\\pi \\cdot \\tau}{29{,}53}\\right)}{2} \\times 100\\%',
        },
        {
          label: 'Đường kính góc biểu kiến Mặt Trăng',
          latex: '\\theta_M = 2\\arctan\\!\\left(\\frac{R_M}{d_{EM}}\\right)',
        },
      ],
      readouts: [
        {
          label: 'Độ sáng đĩa Mặt Trăng',
          expr: '50 * (1 - cos(2 * pi * lunar_age / 29.53))',
          unit: '%',
          precision: 1,
        },
        {
          label: 'Đường kính góc Mặt Trăng',
          expr: 'deg(2 * atan(1.7374 / max(300, moon_dist_kkm)))',
          unit: '°',
          precision: 3,
        },
        {
          label: 'Chỉ số thẳng hàng nhật/nguyệt thực',
          expr: 'round(100 * exp(-pow(node_offset / 0.8, 2)) * max(exp(-pow(min(lunar_age, 29.5 - lunar_age) / 1.2, 2)), exp(-pow((lunar_age - 14.76) / 1.2, 2))))',
          unit: '%',
          precision: 0,
        },
      ],
      chart: {
        kind: 'area',
        title: 'Chu kì pha chiếu sáng Mặt Trăng trong 1 tháng âm lịch',
        x_label: 'Tuổi Mặt Trăng (ngày)',
        y_label: 'Đĩa sáng (%)',
        x_min: 0,
        x_max: 29.5,
        samples: 30,
        series: [
          {
            name: 'Tỉ lệ phần sáng (%)',
            expr: '50 * (1 - cos(2 * pi * x / 29.53))',
            color: '#EAB308',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-06',
        question: 'Vì sao không phải cứ đến ngày mùng 1 hay ngày rằm hằng tháng đều xảy ra Nhật thực hoặc Nguyệt thực?',
        options: [
          'Vì quỹ đạo Mặt Trăng nghiêng khoảng 5,1° so với mặt phẳng quỹ đạo Trái Đất quanh Mặt Trời',
          'Vì Mặt Trăng không tự quay quanh trục của nó',
          'Vì Trái Đất có kích thước quá nhỏ để đổ bóng lên Mặt Trăng',
          'Vì khoảng cách Mặt Trời – Trái Đất luôn thay đổi quá lớn',
        ],
        answer_index: 0,
        explanation:
          'Mặt phẳng quỹ đạo Mặt Trăng nghiêng ~5,1° so với mặt phẳng Hoàng đạo nên phần lớn ngày Sóc/Vọng, bóng Mặt Trăng hoặc Trái Đất lệch lên trên hay xuống dưới; chỉ khi trùng gần điểm nút mới xảy ra thiên thực.',
      },
    ],
  },

  // =========================================================================
  // NHÓM 2: THẠCH QUYỂN, KIẾN TẠO MẢNG & ĐỊA HÌNH (7–15)
  // =========================================================================
  {
    id: 'dia-li-10-cau-truc-trai-dat-thuyet-kien-tao-mang',
    subject: 'dia_li',
    title: 'Cấu trúc Trái Đất và Thuyết Kiến tạo mảng thạch quyển',
    grade: 10,
    chapter: 'Thạch quyển – Thuyết Kiến tạo mảng',
    difficulty: 'co_ban',
    engine_type: 'geo_earth_climate_3d',
    scene: 'tectonic_plates',
    summary:
      'Khám phá các lớp vỏ Trái Đất (vỏ lục địa, vỏ đại dương, manti, nhân ngoài – nhân trong), địa nhiệt theo độ sâu và sự trôi dạt của 7 mảng kiến tạo lớn trên quyển mềm.',
    tags: ['cấu trúc Trái Đất', 'kiến tạo mảng', 'thạch quyển', 'địa nhiệt', 'Địa lí 10'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'depth_km',
        label: 'Độ sâu khảo sát tính từ bề mặt',
        unit: 'km',
        min: 0,
        max: 6350,
        step: 50,
        default: 100,
        kind: 'range',
      },
      {
        key: 'drift_rate',
        label: 'Tốc độ dịch chuyển mảng kiến tạo',
        unit: 'cm/năm',
        min: 1,
        max: 12,
        step: 0.5,
        default: 5,
        kind: 'range',
      },
      {
        key: 'time_myr',
        label: 'Thời gian địa chất',
        unit: 'triệu năm',
        min: 10,
        max: 200,
        step: 10,
        default: 50,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Tăng độ sâu khảo sát lên 2.900 km (ranh giới Gutenberg giữa Manti và Nhân ngoài) để xem bước nhảy áp suất và nhiệt độ.',
        check: { param: 'depth_km', op: 'approx', value: 2900, tolerance: 150 },
        hint: 'Kéo độ sâu khảo sát đến khoảng 2900 km (±150 km).',
      },
      {
        id: 's2',
        instruction:
          'Đặt thời gian địa chất 200 triệu năm (từ thời siêu lục địa Pangaea tách rã) với tốc độ 5 cm/năm để tính quãng đường trôi dạt lục địa.',
        check: { param: 'time_myr', op: 'eq', value: 200 },
        hint: 'Kéo thanh trượt thời gian địa chất lên 200 triệu năm.',
      },
      {
        id: 's3',
        instruction:
          'Tăng tốc độ mảng lên >= 9 cm/năm (tương đương mảng Thái Bình Dương) để so sánh quãng đường dịch chuyển.',
        check: { param: 'drift_rate', op: 'gte', value: 9 },
        hint: 'Kéo tốc độ dịch chuyển mảng lên từ 9 cm/năm trở lên.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Quãng đường dịch chuyển mảng kiến tạo',
          latex: 'S = v \\cdot \\Delta t \\;(\\text{cm/năm} \\times \\text{triệu năm} = 10\\,\\text{km})',
        },
        {
          label: 'Nhiệt độ địa nhiệt ước lượng theo độ sâu',
          latex: 'T(z) \\approx 300 + 5700\\left(1 - e^{-z/1600}\\right)\\;(\\text{K})',
        },
      ],
      readouts: [
        {
          label: 'Quãng đường trôi dạt lục địa',
          expr: 'drift_rate * time_myr * 10',
          unit: 'km',
          precision: 0,
        },
        {
          label: 'Nhiệt độ ước tính tại độ sâu z',
          expr: '20 + 5500 * (1 - exp(-depth_km / 1600))',
          unit: '°C',
          precision: 0,
        },
        {
          label: 'Áp suất thạch tĩnh ước tính',
          expr: '0.032 * depth_km + 0.000004 * depth_km * depth_km',
          unit: 'GPa',
          precision: 1,
        },
      ],
      chart: {
        kind: 'area',
        title: 'Biến thiên nhiệt độ (°C) từ bề mặt xuống tâm Trái Đất',
        x_label: 'Độ sâu (km)',
        y_label: 'Nhiệt độ (°C)',
        x_min: 0,
        x_max: 6370,
        samples: 32,
        series: [
          {
            name: 'Nhiệt độ địa nhiệt',
            expr: '20 + 5500 * (1 - exp(-x / 1600))',
            color: '#EF4444',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-07',
        question: 'Theo thuyết Kiến tạo mảng, thạch quyển bao gồm những thành phần nào?',
        options: [
          'Chỉ riêng tầng đá trầm tích trên bề mặt lục địa',
          'Toàn bộ vỏ Trái Đất và phần trên cùng của lớp Manti (phía trên quyển mềm)',
          'Lớp Manti dưới và nhân ngoài ở trạng thái lỏng',
          'Chỉ gồm vỏ đại dương có thành phần chủ yếu là ba-dan',
        ],
        answer_index: 1,
        explanation:
          'Thạch quyển dày khoảng 100 km gồm vỏ Trái Đất (lục địa + đại dương) và phần trên cùng rắn chắc của lớp Manti, nổi và dịch chuyển chậm trên quyển mềm (Asthenosphere).',
      },
    ],
  },

  {
    id: 'dia-li-10-ranh-gioi-hoi-tu-himalaya-andes',
    subject: 'dia_li',
    title: 'Ranh giới mảng hội tụ: Kiến tạo núi Hi-ma-lay-a & dãy Andes',
    grade: 10,
    chapter: 'Thạch quyển – Ranh giới kiến tạo',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'tectonic_plates',
    summary:
      'So sánh hai kiểu tiếp xúc xô vào nhau: va chạm lục địa – lục địa (mảng Ấn Độ – Ô-xtrây-li-a húc mảng Âu – Á nâng cao dãy Hi-ma-lay-a) và hút chìm đại dương – lục địa (tạo vực biển Peru – Chile và dãy Andes).',
    tags: ['ranh giới hội tụ', 'Himalaya', 'Andes', 'hút chìm', 'Địa lí 10'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'collision_mode',
        label: 'Kiểu ranh giới hội tụ',
        min: 0,
        max: 1,
        step: 1,
        default: 0,
        kind: 'select',
        options: [
          { value: 0, label: 'Lục địa – Lục địa (Hi-ma-lay-a)' },
          { value: 1, label: 'Đại dương – Lục địa (Andes)' },
        ],
      },
      {
        key: 'conv_speed',
        label: 'Tốc độ hội tụ hai mảng',
        unit: 'cm/năm',
        min: 2,
        max: 10,
        step: 0.5,
        default: 5,
        kind: 'range',
      },
      {
        key: 'uplift_myr',
        label: 'Thời gian kiến tạo',
        unit: 'triệu năm',
        min: 5,
        max: 50,
        step: 5,
        default: 20,
        kind: 'range',
      },
      {
        key: 'erosion_ratio',
        label: 'Tỉ lệ bào mòn ngoại lực',
        unit: '%',
        min: 20,
        max: 80,
        step: 5,
        default: 55,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Chọn kiểu "Lục địa – Lục địa (Hi-ma-lay-a)" và tăng thời gian kiến tạo lên 45 triệu năm để quan sát độ dày vỏ và chiều cao đỉnh Everest tiến tới ~8.800 m.',
        check: { param: 'uplift_myr', op: 'gte', value: 45 },
        hint: 'Kéo thời gian kiến tạo lên >= 45 triệu năm.',
      },
      {
        id: 's2',
        instruction:
          'Chuyển sang kiểu "Đại dương – Lục địa (Andes)" để so sánh độ sâu vực thẳm đại dương và hoạt động núi lửa trên đới hút chìm.',
        check: { param: 'collision_mode', op: 'eq', value: 1 },
        hint: 'Chọn tùy chọn "Đại dương – Lục địa (Andes)".',
      },
      {
        id: 's3',
        instruction:
          'Giảm tỉ lệ bào mòn xuống <= 35% để thấy địa hình núi nâng cao mạnh hơn khi nội lực thắng thế ngoại lực.',
        check: { param: 'erosion_ratio', op: 'lte', value: 35 },
        hint: 'Kéo tỉ lệ bào mòn ngoại lực xuống <= 35%.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chiều cao núi cân bằng nội – ngoại lực',
          latex: 'H_{\\text{núi}} = H_{\\max}\\left(1 - e^{-k v t}\\right)(1 - \\eta_{\\text{bào mòn}})',
        },
        {
          label: 'Độ dày vỏ lục địa nén ép',
          latex: 'Z_{\\text{vỏ}} = 35 + \\Delta Z(v,t)\\;(\\text{km})',
        },
      ],
      readouts: [
        {
          label: 'Độ cao đỉnh núi ước tính',
          expr: '(1 - collision_mode * 0.22) * 18500 * (1 - exp(-0.008 * conv_speed * uplift_myr)) * (1 - erosion_ratio / 100)',
          unit: 'm',
          precision: 0,
        },
        {
          label: 'Độ dày vỏ thạch quyển',
          expr: '35 + (1 - collision_mode * 0.45) * 40 * (1 - exp(-0.01 * conv_speed * uplift_myr))',
          unit: 'km',
          precision: 1,
        },
        {
          label: 'Độ sâu vực thẳm đại dương (nếu hút chìm)',
          expr: 'collision_mode * (4500 + 420 * conv_speed)',
          unit: 'm',
          precision: 0,
        },
      ],
      chart: {
        kind: 'area',
        title: 'Mặt cắt cao độ đới hội tụ theo khoảng cách ngang',
        x_label: 'Khoảng cách từ trục ranh giới (km)',
        y_label: 'Độ cao địa hình (m)',
        x_min: -300,
        x_max: 300,
        samples: 40,
        series: [
          {
            name: 'Độ cao bề mặt (m)',
            expr: '(1 - collision_mode * 0.22) * 18500 * (1 - exp(-0.008 * conv_speed * uplift_myr)) * (1 - erosion_ratio / 100) * exp(-pow((x - 40) / 90, 2)) - collision_mode * (4500 + 350 * conv_speed) * exp(-pow((x + 110) / 45, 2))',
            color: '#84CC16',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-08',
        question: 'Dãy núi trẻ Hi-ma-lay-a được hình thành do sự xô vào nhau của hai mảng kiến tạo nào?',
        options: [
          'Mảng Thái Bình Dương và mảng Bắc Mĩ',
          'Mảng Nazca và mảng Nam Mĩ',
          'Mảng Phi và mảng Nam Cực',
          'Mảng Ấn Độ – Ô-xtrây-li-a và mảng Âu – Á',
        ],
        answer_index: 3,
        explanation:
          'Mảng Ấn Độ – Ô-xtrây-li-a dịch chuyển lên phía Bắc va chạm trực diện với mảng Âu – Á (hai mảng lục địa) làm uốn nếp và nâng cao dãy Hi-ma-lay-a.',
      },
    ],
  },

  {
    id: 'dia-li-10-ranh-gioi-tach-gian-song-nui-dai-tay-duong',
    subject: 'dia_li',
    title: 'Ranh giới tách giãn và Sống núi ngầm giữa Đại Tây Dương',
    grade: 10,
    chapter: 'Thạch quyển – Kiến tạo mảng',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'tectonic_plates',
    summary:
      'Mô phỏng cơ chế hai mảng kiến tạo tách xa nhau, mắc-ma ba-dan phun trào tạo vỏ đại dương mới, đối xứng tuổi đá hai bên sống núi ngầm và mở rộng dần đáy Đại Tây Dương.',
    tags: ['tách giãn', 'sống núi ngầm', 'Đại Tây Dương', 'tuổi đáy biển', 'Địa lí 10'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'half_spread',
        label: 'Tốc độ tách giãn mỗi bên',
        unit: 'cm/năm',
        min: 0.8,
        max: 8,
        step: 0.4,
        default: 1.6,
        kind: 'range',
      },
      {
        key: 'dist_ridge',
        label: 'Khoảng cách tới trục sống núi',
        unit: 'km',
        min: 0,
        max: 2500,
        step: 100,
        default: 600,
        kind: 'range',
      },
      {
        key: 'ridge_depth',
        label: 'Độ sâu đỉnh sống núi ngầm',
        unit: 'm',
        min: 1800,
        max: 3000,
        step: 100,
        default: 2500,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Với tốc độ Đại Tây Dương (~1,6 cm/năm mỗi bên), tăng khoảng cách tới trục sống núi lên 1.600 km để đọc tuổi đá ba-dan đáy biển (~100 triệu năm).',
        check: { param: 'dist_ridge', op: 'gte', value: 1600 },
        hint: 'Kéo khoảng cách tới trục sống núi lên từ 1.600 km trở lên.',
      },
      {
        id: 's2',
        instruction:
          'Tăng tốc độ tách giãn mỗi bên lên >= 6,4 cm/năm (tương đương sống núi Đông Thái Bình Dương) và quan sát độ dốc sống núi thoải hơn cùng tuổi đá trẻ hơn ở cùng khoảng cách.',
        check: { param: 'half_spread', op: 'gte', value: 6.4 },
        hint: 'Kéo tốc độ tách giãn mỗi bên lên từ 6,4 cm/năm trở lên.',
      },
      {
        id: 's3',
        instruction:
          'Quan sát đồ thị độ sâu đáy biển: khi càng xa trục sống núi ngầm, vỏ đại dương nguội đi, nặng hơn và lún sâu dần theo căn bậc hai của tuổi đá.',
        hint: 'So sánh độ sâu tại 0 km và 2.500 km trên đồ thị mặt cắt đáy biển.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Tuổi vỏ đại dương theo khoảng cách',
          latex: 't(x) = \\frac{|x|}{v_{\\text{nửa}}} \\;(\\text{triệu năm})',
        },
        {
          label: 'Quy luật lún nguội đáy biển Parsons–Sclater',
          latex: 'd(t) = d_0 + 350\\sqrt{t}\\;(\\text{m})',
        },
      ],
      readouts: [
        {
          label: 'Tốc độ mở rộng toàn đại dương',
          expr: '2 * half_spread',
          unit: 'cm/năm',
          precision: 1,
        },
        {
          label: 'Tuổi đá đáy biển tại vị trí x',
          expr: 'dist_ridge / max(0.1, half_spread * 10)',
          unit: 'triệu năm',
          precision: 1,
        },
        {
          label: 'Độ sâu đáy biển ước tính',
          expr: 'min(6200, ridge_depth + 350 * sqrt(max(0, dist_ridge / max(0.1, half_spread * 10))))',
          unit: 'm',
          precision: 0,
        },
      ],
      chart: {
        kind: 'area',
        title: 'Mặt cắt địa hình đáy đại dương đối xứng qua sống núi ngầm',
        x_label: 'Khoảng cách so với trục sống núi (km)',
        y_label: 'Cao độ so với mực nước biển (m)',
        x_min: -2000,
        x_max: 2000,
        samples: 40,
        series: [
          {
            name: 'Đáy đại dương (m)',
            expr: '-min(6200, ridge_depth + 350 * sqrt(max(0, abs(x) / max(0.1, half_spread * 10))))',
            color: '#0284C7',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-09',
        question: 'Bằng chứng địa chất nào chứng tỏ đáy Đại Tây Dương đang giãn rộng từ sống núi ngầm ở giữa?',
        options: [
          'Đá ở gần sống núi ngầm có tuổi trẻ nhất và tuổi tăng dần đối xứng ra hai phía bờ lục địa',
          'Đá ở gần sống núi ngầm cổ hơn đá ven bờ châu Âu và châu Mĩ',
          'Ở giữa Đại Tây Dương hoàn toàn không có hoạt động núi lửa ngầm',
          'Lớp trầm tích biển ở ngay đỉnh sống núi ngầm dày nhất đại dương',
        ],
        answer_index: 0,
        explanation:
          'Mắc-ma trồi lên tại khe nứt sống núi ngầm đông đặc tạo vỏ ba-dan mới đẩy dần vỏ cũ sang hai bên nên đá ở trục giữa trẻ nhất và đối xứng tuổi đá cùng từ tính cổ.',
      },
    ],
  },

  {
    id: 'dia-li-10-dut-gay-truot-bang-san-andreas-dong-dat',
    subject: 'dia_li',
    title: 'Đứt gãy trượt bằng San Andreas, thang Richter và năng lượng động đất',
    grade: 10,
    chapter: 'Thạch quyển – Động đất & Đứt gãy',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'tectonic_plates',
    summary:
      'Khảo sát cơ chế tích tụ ứng suất đàn hồi trên đứt gãy trượt bằng (San Andreas), chu kì tái phát động đất và quy luật hàm mũ giải phóng năng lượng địa chấn theo thang độ Richter.',
    tags: ['San Andreas', 'trượt bằng', 'động đất', 'Richter', 'Địa lí 10'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'quake_mag',
        label: 'Độ lớn động đất (thang Mô-men / Richter)',
        unit: 'M',
        min: 3,
        max: 9,
        step: 0.5,
        default: 6,
        kind: 'range',
      },
      {
        key: 'slip_rate',
        label: 'Tốc độ trượt dọc đứt gãy',
        unit: 'mm/năm',
        min: 10,
        max: 60,
        step: 5,
        default: 35,
        kind: 'range',
      },
      {
        key: 'epicenter_km',
        label: 'Khoảng cách tới chấn tâm',
        unit: 'km',
        min: 10,
        max: 300,
        step: 10,
        default: 50,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Tăng độ lớn động đất từ M = 6,0 lên M = 7,0 để thấy năng lượng giải phóng tăng gấp ~31,6 lần chứ không chỉ tăng 1 đơn vị tuyến tính.',
        check: { param: 'quake_mag', op: 'eq', value: 7 },
        hint: 'Đặt thanh trượt độ lớn động đất đúng bằng 7,0.',
      },
      {
        id: 's2',
        instruction:
          'Tăng khoảng cách tới chấn tâm lên >= 150 km để đo thời gian cảnh báo sớm giữa sóng sơ cấp P (nhanh) và sóng thứ cấp S (gây phá hủy mạnh).',
        check: { param: 'epicenter_km', op: 'gte', value: 150 },
        hint: 'Kéo khoảng cách tới chấn tâm lên từ 150 km trở lên.',
      },
      {
        id: 's3',
        instruction:
          'Đặt độ lớn động đất đạt M = 8,0 (tương đương động đất San Francisco 1906) và quan sát độ trượt đứt gãy cùng sức công phá.',
        check: { param: 'quake_mag', op: 'gte', value: 8 },
        hint: 'Kéo độ lớn động đất lên >= 8,0.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Năng lượng địa chấn Gutenberg–Richter',
          latex: '\\log_{10} E = 4{,}8 + 1{,}5 M \\;(\\text{Joule})',
        },
        {
          label: 'Độ trễ sóng S so với sóng P',
          latex: '\\Delta t_{S-P} = d\\left(\\frac{1}{v_S} - \\frac{1}{v_P}\\right), \\; v_P \\approx 6{,}0,\\; v_S \\approx 3{,}5\\,\\text{km/s}',
        },
      ],
      readouts: [
        {
          label: 'Log10 năng lượng địa chấn',
          expr: '4.8 + 1.5 * quake_mag',
          unit: 'log₁₀(J)',
          precision: 2,
        },
        {
          label: 'Tỉ lệ năng lượng so với trận M=5',
          expr: 'pow(10, 1.5 * (quake_mag - 5))',
          unit: 'lần',
          precision: 1,
        },
        {
          label: 'Thời gian trễ sóng S sau sóng P',
          expr: 'epicenter_km * (1 / 3.5 - 1 / 6.0)',
          unit: 'giây',
          precision: 1,
        },
        {
          label: 'Ứng suất dịch chuyển tích lũy 100 năm',
          expr: 'slip_rate * 0.1',
          unit: 'm',
          precision: 2,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Thời gian truyền sóng P và sóng S theo khoảng cách chấn tâm',
        x_label: 'Khoảng cách tới chấn tâm (km)',
        y_label: 'Thời gian truyền (giây)',
        x_min: 10,
        x_max: 300,
        samples: 30,
        series: [
          { name: 'Sóng P (6,0 km/s)', expr: 'x / 6.0', color: '#10B981' },
          { name: 'Sóng S (3,5 km/s)', expr: 'x / 3.5', color: '#EF4444' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-10',
        question:
          'Một trận động đất độ lớn 7,0 Richter giải phóng năng lượng lớn gấp khoảng bao nhiêu lần một trận động đất độ lớn 5,0 Richter?',
        options: ['Gấp 2 lần', 'Gấp 20 lần', 'Gấp 100 lần', 'Gấp khoảng 1.000 lần'],
        answer_index: 3,
        explanation:
          'Mỗi bậc tăng thêm 1,0 trên thang Richter ứng với năng lượng tăng 10^1,5 ≈ 31,6 lần; tăng 2 bậc ứng với 10^3 = 1.000 lần.',
      },
    ],
  },

  {
    id: 'dia-li-10-vanh-dai-lua-thai-binh-duong-nui-lua',
    subject: 'dia_li',
    title: 'Vành đai lửa Thái Bình Dương và cơ chế phun trào núi lửa',
    grade: 10,
    chapter: 'Thạch quyển – Động đất & Núi lửa',
    difficulty: 'co_ban',
    engine_type: 'geo_earth_climate_3d',
    scene: 'tectonic_plates',
    summary:
      'Tìm hiểu sự phân bố tập trung ~75% núi lửa hoạt động dọc theo Vành đai lửa Thái Bình Dương và ảnh hưởng của hàm lượng silic (SiO₂) trong mắc-ma tới tính chất phun trào (êm dịu vs nổ dữ dội).',
    tags: ['vành đai lửa', 'núi lửa', 'mắc-ma', 'Thái Bình Dương', 'Địa lí 10'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'silica_pct',
        label: 'Hàm lượng SiO₂ trong mắc-ma',
        unit: '%',
        min: 48,
        max: 74,
        step: 2,
        default: 52,
        kind: 'range',
      },
      {
        key: 'gas_pct',
        label: 'Hàm lượng khí hòa tan (H₂O, CO₂, SO₂)',
        unit: '%',
        min: 0.5,
        max: 6,
        step: 0.5,
        default: 1.5,
        kind: 'range',
      },
      {
        key: 'magma_temp',
        label: 'Nhiệt độ mắc-ma',
        unit: '°C',
        min: 750,
        max: 1200,
        step: 50,
        default: 1100,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Tăng hàm lượng SiO₂ lên >= 68% (mắc-ma ri-ô-lít/an-đê-zít đặc trưng vùng hút chìm Vành đai lửa) để thấy độ nhớt tăng vọt và chỉ số nổ VEI tăng mạnh.',
        check: { param: 'silica_pct', op: 'gte', value: 68 },
        hint: 'Kéo hàm lượng SiO₂ lên từ 68% trở lên.',
      },
      {
        id: 's2',
        instruction:
          'Tăng hàm lượng khí hòa tan lên >= 4,5% và giảm nhiệt độ mắc-ma xuống <= 850°C để mô phỏng vụ phun trào nổ kiểu núi lửa dạng tầng (Phú Sĩ, Pinatubo).',
        check: { param: 'gas_pct', op: 'gte', value: 4.5 },
        hint: 'Kéo hàm lượng khí hòa tan lên >= 4,5%.',
      },
      {
        id: 's3',
        instruction:
          'Giảm SiO₂ về 48% và tăng nhiệt độ lên 1.200°C để so sánh với núi lửa hình khiên phun dung nham ba-dan lỏng (Hawaii).',
        check: { param: 'magma_temp', op: 'eq', value: 1200 },
        hint: 'Đặt nhiệt độ mắc-ma bằng 1.200°C.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số bùng nổ núi lửa ước lượng (VEI)',
          latex: '\\text{VEI} \\approx \\text{clamp}\\!\\left(0{,}16(\\text{SiO}_2 - 45) + 0{,}55\\,g_{\\text{khí}} - 0{,}003(T - 800),\\;0,\\;8\\right)',
        },
      ],
      readouts: [
        {
          label: 'Chỉ số nổ VEI ước tính',
          expr: 'clamp(0.16 * (silica_pct - 45) + 0.55 * gas_pct - 0.003 * (magma_temp - 800), 0, 8)',
          unit: 'cấp VEI',
          precision: 1,
        },
        {
          label: 'Độ nhớt tương đối (log₁₀ Pa·s)',
          expr: '2 + 0.25 * (silica_pct - 48) + 0.004 * (1200 - magma_temp)',
          unit: 'log₁₀',
          precision: 1,
        },
        {
          label: 'Chiều cao cột tro bụi ước tính',
          expr: '2 + 4.5 * clamp(0.16 * (silica_pct - 45) + 0.55 * gas_pct - 0.003 * (magma_temp - 800), 0, 8)',
          unit: 'km',
          precision: 1,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Chiều cao cột tro phun trào theo hàm lượng SiO₂',
        x_label: 'Hàm lượng SiO₂ (%)',
        y_label: 'Cột tro bụi (km)',
        x_min: 48,
        x_max: 74,
        samples: 26,
        series: [
          {
            name: 'Độ cao cột tro (km)',
            expr: '2 + 4.5 * clamp(0.16 * (x - 45) + 0.55 * gas_pct - 0.003 * (magma_temp - 800), 0, 8)',
            color: '#F97316',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-11',
        question: 'Vì sao phần lớn núi lửa và động đất mạnh trên thế giới tập trung ở "Vành đai lửa Thái Bình Dương"?',
        options: [
          'Vì đây là khu vực nhiệt đới có nhiệt độ không khí cao nhất',
          'Vì đây là nơi tiếp xúc và hút chìm của mảng Thái Bình Dương với các mảng lục địa xung quanh',
          'Vì đáy Thái Bình Dương có độ mặn nước biển lớn nhất',
          'Vì tác động của thủy triều Mặt Trăng mạnh hơn ở các đại dương khác',
        ],
        answer_index: 1,
        explanation:
          'Vành đai lửa Thái Bình Dương bao quanh các đới hút chìm và ranh giới kiến tạo năng động, nơi vỏ đại dương chìm xuống nóng chảy tạo mắc-ma và giải phóng ứng suất địa chấn.',
      },
    ],
  },

  {
    id: 'dia-li-6-noi-luc-ngoai-luc-uon-nep-dut-gay',
    subject: 'dia_li',
    title: 'Tác động của nội lực: Hiện tượng uốn nếp và đứt gãy địa tầng',
    grade: 6,
    chapter: 'Cấu tạo của Trái Đất – Nội lực và ngoại lực',
    difficulty: 'co_ban',
    engine_type: 'geo_earth_climate_3d',
    scene: 'tectonic_plates',
    summary:
      'Phân biệt phản ứng của các lớp đá mềm dẻo (tạo nếp uốn lồi – lõm) và tầng đá cứng giòn (tạo đứt gãy, địa lũy, địa hào) dưới tác dụng của lực nén ép nằm ngang từ nội lực.',
    tags: ['nội lực', 'uốn nếp', 'đứt gãy', 'địa lũy', 'địa hào', 'Địa lí 6'],
    estimated_minutes: 10,
    preset_params: [
      {
        key: 'rock_rigidity',
        label: 'Tính chất tầng đá',
        min: 0,
        max: 1,
        step: 1,
        default: 0,
        kind: 'select',
        options: [
          { value: 0, label: 'Đá trầm tích mềm dẻo (Uốn nếp)' },
          { value: 1, label: 'Đá cổ cứng giòn (Đứt gãy – Địa lũy/Địa hào)' },
        ],
      },
      {
        key: 'compress_mpa',
        label: 'Cường độ lực nén ngang',
        unit: 'MPa',
        min: 10,
        max: 120,
        step: 10,
        default: 40,
        kind: 'range',
      },
      {
        key: 'fold_freq',
        label: 'Mật độ nếp uốn / khối đứt gãy',
        unit: 'chu kì',
        min: 1,
        max: 4,
        step: 1,
        default: 2,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Ở chế độ đá mềm dẻo, tăng cường độ lực nén ngang lên >= 90 MPa để thấy biên độ nếp uốn nâng cao thành dãy núi uốn nếp.',
        check: { param: 'compress_mpa', op: 'gte', value: 90 },
        hint: 'Kéo cường độ lực nén ngang lên từ 90 MPa trở lên.',
      },
      {
        id: 's2',
        instruction:
          'Chuyển tính chất tầng đá sang "Đá cổ cứng giòn" để quan sát tầng đá gãy vỡ tạo khối nâng (địa lũy) và thung lũng sụt (địa hào, như thung lũng sông Hồng hoặc hồ Baikal).',
        check: { param: 'rock_rigidity', op: 'eq', value: 1 },
        hint: 'Chọn tùy chọn "Đá cổ cứng giòn".',
      },
      {
        id: 's3',
        instruction:
          'Tăng mật độ nếp uốn lên 4 chu kì và so sánh độ co ngắn chiều ngang của địa tầng.',
        check: { param: 'fold_freq', op: 'eq', value: 4 },
        hint: 'Đặt mật độ nếp uốn bằng 4.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Biên độ nâng kiến tạo',
          latex: 'A = 18 \\cdot \\sigma_{\\text{nén}} \\;(\\text{m})',
        },
        {
          label: 'Tỉ lệ co ngắn ngang của địa tầng',
          latex: '\\epsilon_x = \\frac{\\Delta L}{L_0} \\approx 0{,}25\\,\\frac{\\sigma_{\\text{nén}}}{120}\\times 100\\%',
        },
      ],
      readouts: [
        { label: 'Chênh cao đỉnh – đáy địa tầng', expr: '36 * compress_mpa', unit: 'm', precision: 0 },
        {
          label: 'Tỉ lệ co ngắn ngang',
          expr: '(25 * compress_mpa) / 120',
          unit: '%',
          precision: 1,
        },
        {
          label: 'Cự li dịch chuyển đứt gãy',
          expr: 'rock_rigidity * 16 * compress_mpa',
          unit: 'm',
          precision: 0,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Mặt cắt địa tầng sau khi chịu lực nén ngang',
        x_label: 'Khoảng cách ngang (km)',
        y_label: 'Độ cao địa tầng (m)',
        x_min: 0,
        x_max: 100,
        samples: 50,
        series: [
          {
            name: 'Địa tầng bị biến dạng',
            expr: '(1 - rock_rigidity) * 18 * compress_mpa * sin(2 * pi * fold_freq * x / 100) + rock_rigidity * 18 * compress_mpa * sign(sin(2 * pi * fold_freq * x / 100))',
            color: '#A855F7',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-12',
        question:
          'Khi nội lực tác động theo phương nằm ngang lên các vùng đá cổ cứng, không còn độ dẻo sẽ sinh ra dạng địa hình nào?',
        options: [
          'Nếp uốn mềm mại liên tục không bị gãy vỡ',
          'Cồn cát lưỡi liềm do gió thổi',
          'Bãi bồi phù sa châu thổ ven biển',
          'Đứt gãy, địa lũy (khối nâng) và địa hào (khối sụt)',
        ],
        answer_index: 3,
        explanation:
          'Vùng đá cứng khi chịu lực nén hoặc kéo mạnh sẽ bị đứt gãy, dịch chuyển tương đối tạo nên các khối nâng (địa lũy) và các rãnh sụt (địa hào).',
      },
    ],
  },

  {
    id: 'dia-li-10-phong-hoa-xam-thuc-karst-ha-long-phong-nha',
    subject: 'dia_li',
    title: 'Phong hóa hóa học và địa hình Karst (Hạ Long – Phong Nha)',
    grade: 10,
    chapter: 'Ngoại lực – Phong hóa và xâm thực',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'terrain_profile',
    summary:
      'Khảo sát phản ứng hòa tan đá vôi CaCO₃ bởi nước mưa giàu khí CO₂ trong điều kiện nhiệt đới ẩm, tạo nên hệ thống hang động tráng lệ (Sơn Đoòng, Phong Nha) và vịnh đá vôi Hạ Long.',
    tags: ['Karst', 'phong hóa hóa học', 'Hạ Long', 'Phong Nha', 'đá vôi', 'Địa lí 10'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'rain_mm',
        label: 'Lượng mưa trung bình năm',
        unit: 'mm',
        min: 400,
        max: 3600,
        step: 200,
        default: 2200,
        kind: 'range',
      },
      {
        key: 'soil_co2',
        label: 'Áp suất riêng phần CO₂ trong đất/rừng',
        unit: '%',
        min: 0.1,
        max: 3.0,
        step: 0.1,
        default: 1.2,
        kind: 'range',
      },
      {
        key: 'karst_kyr',
        label: 'Thời gian hòa tan Karst',
        unit: 'nghìn năm',
        min: 50,
        max: 1000,
        step: 50,
        default: 300,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Tăng lượng mưa lên >= 3.000 mm/năm (điều kiện sườn núi Quảng Bình – Phong Nha) để xem tốc độ hạ thấp bề mặt đá vôi (mm/nghìn năm) tăng nhanh.',
        check: { param: 'rain_mm', op: 'gte', value: 3000 },
        hint: 'Kéo lượng mưa trung bình năm lên từ 3.000 mm trở lên.',
      },
      {
        id: 's2',
        instruction:
          'Tăng nồng độ CO₂ đất rừng nhiệt đới lên >= 2,2% để thấy vai trò thúc đẩy của thảm thực vật rừng lên phản ứng hòa tan đá vôi.',
        check: { param: 'soil_co2', op: 'gte', value: 2.2 },
        hint: 'Kéo CO₂ trong đất lên >= 2,2%.',
      },
      {
        id: 's3',
        instruction:
          'Kéo thời gian địa chất đến 800 nghìn năm để ước tính chiều sâu xâm thực tạo hố sụt và vòm hang động lớn.',
        check: { param: 'karst_kyr', op: 'gte', value: 800 },
        hint: 'Đặt thời gian hòa tan Karst từ 800 nghìn năm trở lên.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Phản ứng hòa tan và kết tủa nhũ đá Karst',
          latex: '\\text{CaCO}_3 + \\text{H}_2\\text{O} + \\text{CO}_2 \\rightleftharpoons \\text{Ca(HCO}_3)_2',
        },
        {
          label: 'Tốc độ hòa tan bề mặt đá vôi (mô hình Corbel–Gomis)',
          latex: 'D_K = 0{,}042 \\cdot P \\cdot (p\\text{CO}_2)^{1/3} \\;(\\text{mm/nghìn năm})',
        },
      ],
      readouts: [
        {
          label: 'Tốc độ hòa tan đá vôi',
          expr: '0.042 * rain_mm * pow(max(0.05, soil_co2), 0.333)',
          unit: 'mm/1000 năm',
          precision: 1,
        },
        {
          label: 'Tổng chiều sâu bóc mòn Karst',
          expr: '0.042 * rain_mm * pow(max(0.05, soil_co2), 0.333) * karst_kyr / 1000',
          unit: 'm',
          precision: 1,
        },
        {
          label: 'Độ khoáng CaCO₃ hòa tan trong nước',
          expr: '130 * pow(max(0.05, soil_co2), 0.333)',
          unit: 'mg/L',
          precision: 0,
        },
      ],
      chart: {
        kind: 'area',
        title: 'Mặt cắt địa hình tháp Karst & thung lũng hòa tan theo thời gian',
        x_label: 'Cự li mặt cắt (m)',
        y_label: 'Độ cao khối đá vôi (m)',
        x_min: 0,
        x_max: 500,
        samples: 40,
        series: [
          {
            name: 'Đỉnh tháp đá vôi & hố sụt (m)',
            expr: 'max(5, 180 - 0.042 * rain_mm * pow(max(0.05, soil_co2), 0.333) * karst_kyr / 1000 * (0.4 + 0.6 * pow(sin(pi * x / 125), 2)))',
            color: '#14B8A6',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-13',
        question:
          'Loại quá trình ngoại lực chủ yếu tạo nên hệ thống hang động Phong Nha – Kẻ Bàng và các đảo đá vôi Vịnh Hạ Long là gì?',
        options: [
          'Phong hóa vật lí do đóng băng – tan băng',
          'Phong hóa hóa học hòa tan đá vôi (quá trình Karst) bởi nước mưa chứa CO₂',
          'Mài mòn do băng hà lục địa cổ đại',
          'Thổi mòn và bồi tụ cát do gió khô nóng',
        ],
        answer_index: 1,
        explanation:
          'Khí hậu nhiệt đới ẩm mưa nhiều kết hợp với các khối đá vôi dày khiến nước chứa CO₂ hòa tan CaCO₃ thành Ca(HCO₃)₂, tạo hang động và tháp Karst đặc trưng.',
      },
    ],
  },

  {
    id: 'dia-li-8-dia-hinh-boi-tu-chau-tho-song-viet-nam',
    subject: 'dia_li',
    title: 'Quá trình bồi tụ ngoại lực và hình thành đồng bằng châu thổ Việt Nam',
    grade: 8,
    chapter: 'Địa hình Việt Nam – Đồng bằng châu thổ',
    difficulty: 'co_ban',
    engine_type: 'geo_earth_climate_3d',
    scene: 'terrain_profile',
    summary:
      'Mô phỏng sự lắng đọng phù sa khi sông chảy từ vùng núi dốc ra cửa biển, tốc độ lấn biển của châu thổ sông Hồng và sông Cửu Long cùng ảnh hưởng của đập giữ phù sa thượng nguồn.',
    tags: ['bồi tụ', 'châu thổ', 'phù sa', 'sông Hồng', 'sông Cửu Long', 'Địa lí 8'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'sediment_mt',
        label: 'Tổng lượng phù sa về hạ lưu',
        unit: 'triệu tấn/năm',
        min: 10,
        max: 160,
        step: 10,
        default: 100,
        kind: 'range',
      },
      {
        key: 'dam_trap_pct',
        label: 'Tỉ lệ phù sa bị giữ lại ở hồ chứa',
        unit: '%',
        min: 0,
        max: 80,
        step: 5,
        default: 20,
        kind: 'range',
      },
      {
        key: 'wave_erode',
        label: 'Cường độ sóng biển bào mòn bờ',
        unit: 'm/năm',
        min: 5,
        max: 60,
        step: 5,
        default: 20,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Tăng lượng phù sa về hạ lưu lên 140 triệu tấn/năm và đặt tỉ lệ giữ phù sa ở hồ chứa = 0% (trạng thái tự nhiên trước đây) để đo tốc độ lấn biển tích cực của mũi Cà Mau / Kim Sơn.',
        check: { param: 'sediment_mt', op: 'gte', value: 140 },
        hint: 'Kéo tổng lượng phù sa lên >= 140 triệu tấn/năm.',
      },
      {
        id: 's2',
        instruction:
          'Tăng tỉ lệ phù sa bị giữ ở hồ chứa thượng nguồn lên >= 65% để thấy tốc độ lấn biển chuyển thành giá trị âm (sạt lở bờ biển).',
        check: { param: 'dam_trap_pct', op: 'gte', value: 65 },
        hint: 'Kéo tỉ lệ giữ phù sa ở hồ chứa lên >= 65%.',
      },
      {
        id: 's3',
        instruction:
          'Tăng cường độ sóng biển lên >= 45 m/năm và quan sát sự thu hẹp đường bờ sau 50 năm trên đồ thị.',
        check: { param: 'wave_erode', op: 'gte', value: 45 },
        hint: 'Kéo cường độ sóng biển bào mòn bờ lên >= 45 m/năm.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Tốc độ tiến/lùi đường bờ châu thổ',
          latex: 'v_{\\text{bờ}} = 0{,}65\\,Q_s(1 - \\alpha_{\\text{đập}}) - E_{\\text{sóng}} \\;(\\text{m/năm})',
        },
      ],
      readouts: [
        {
          label: 'Phù sa thực tế tới cửa biển',
          expr: 'sediment_mt * (1 - dam_trap_pct / 100)',
          unit: 'triệu tấn/năm',
          precision: 1,
        },
        {
          label: 'Tốc độ lấn biển (+) / sạt lở (-)',
          expr: '0.65 * sediment_mt * (1 - dam_trap_pct / 100) - wave_erode',
          unit: 'm/năm',
          precision: 1,
        },
        {
          label: 'Biến động đường bờ sau 50 năm',
          expr: '(0.65 * sediment_mt * (1 - dam_trap_pct / 100) - wave_erode) * 50 / 1000',
          unit: 'km',
          precision: 2,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Biến động tiến (+) / lùi (-) đường bờ châu thổ trong 50 năm',
        x_label: 'Thời gian (năm)',
        y_label: 'Dịch chuyển đường bờ (m)',
        x_min: 0,
        x_max: 50,
        samples: 25,
        series: [
          {
            name: 'Dịch chuyển đường bờ (m)',
            expr: '(0.65 * sediment_mt * (1 - dam_trap_pct / 100) - wave_erode) * x',
            color: '#0EA5E9',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-14',
        question:
          'Điểm khác biệt địa hình nổi bật nhất giữa Đồng bằng sông Hồng và Đồng bằng sông Cửu Long là gì?',
        options: [
          'Đồng bằng sông Hồng có hệ thống đê ngăn lũ lâu đời chia cắt thành nhiều ô trũng, trong khi ĐBSCL không có đê lớn nên ngập lũ và bồi tụ phù sa rộng vào mùa mưa',
          'Đồng bằng sông Hồng rộng hơn Đồng bằng sông Cửu Long gấp đôi',
          'Đồng bằng sông Cửu Long cao hơn mực nước biển trung bình trên 50 m',
          'Đồng bằng sông Hồng hoàn toàn không giáp biển Đông',
        ],
        answer_index: 0,
        explanation:
          'ĐBSH có hệ thống đê điều hơn 1.000 năm ngăn lũ làm bề mặt trong đê không được bồi phù sa hằng năm và bị chia thành ô trũng; ĐBSCL thấp phẳng, có mạng lưới kênh rạch chằng chịt đón nước lũ phù sa.',
      },
    ],
  },

  {
    id: 'dia-li-8-lat-cat-dia-hinh-tay-bac-dong-bac',
    subject: 'dia_li',
    title: 'Đặc điểm địa hình Việt Nam & Lát cắt Hoàng Liên Sơn (Tây Bắc – Đông Bắc)',
    grade: 8,
    chapter: 'Đặc điểm chung của địa hình Việt Nam',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'terrain_profile',
    summary:
      'Khảo sát hai hướng cấu trúc địa hình chính của Việt Nam (Tây Bắc – Đông Nam và vòng cung), độ cao đồi núi chiếm 3/4 diện tích và lát cắt xuyên qua dãy Hoàng Liên Sơn xuống Đồng bằng sông Hồng.',
    tags: ['địa hình Việt Nam', 'Hoàng Liên Sơn', 'Tây Bắc', 'Đông Bắc', 'Địa lí 8'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'transect_pos',
        label: 'Vị trí điểm đo dọc lát cắt (0: Lai Châu → 320: Hải Phòng)',
        unit: 'km',
        min: 0,
        max: 320,
        step: 10,
        default: 20,
        kind: 'range',
      },
      {
        key: 'base_temp_sea',
        label: 'Nhiệt độ không khí tại mực nước biển',
        unit: '°C',
        min: 18,
        max: 32,
        step: 1,
        default: 26,
        kind: 'range',
      },
      {
        key: 'slope_scale',
        label: 'Hệ số nâng kiến tạo Tân kiến tạo',
        unit: 'lần',
        min: 0.6,
        max: 1.2,
        step: 0.1,
        default: 1.0,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Di chuyển vị trí điểm đo đến km 90 (đỉnh Phan Xi Păng trên dãy Hoàng Liên Sơn) để đo độ cao ~3.143 m và mức giảm nhiệt độ so với đồng bằng.',
        check: { param: 'transect_pos', op: 'approx', value: 90, tolerance: 10 },
        hint: 'Kéo vị trí điểm đo đến 80–100 km.',
      },
      {
        id: 's2',
        instruction:
          'Di chuyển điểm đo về km 260 (vùng Đồng bằng sông Hồng) để quan sát địa hình thấp phẳng dưới 50 m và hướng nghiêng chung Tây Bắc – Đông Nam.',
        check: { param: 'transect_pos', op: 'gte', value: 250 },
        hint: 'Kéo vị trí điểm đo lên >= 250 km.',
      },
      {
        id: 's3',
        instruction:
          'Hạ nhiệt độ mực nước biển xuống 18°C (một đợt gió mùa Đông Bắc mạnh) rồi quay lại đỉnh Hoàng Liên Sơn để kiểm tra khả năng xuất hiện băng giá (<= 0°C).',
        check: { param: 'base_temp_sea', op: 'lte', value: 19 },
        hint: 'Đặt nhiệt độ mực nước biển <= 19°C.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Nhiệt độ giảm theo độ cao địa hình',
          latex: 'T(h) = T_0 - 0{,}006\\,h \\;(^\\circ\\text{C})',
        },
        {
          label: 'Độ dốc trung bình sườn núi',
          latex: 'i = \\frac{\\Delta h}{\\Delta d}\\times 100\\%',
        },
      ],
      readouts: [
        {
          label: 'Độ cao địa hình tại vị trí đo',
          expr: 'slope_scale * (2950 * exp(-pow((transect_pos - 90) / 36, 2)) + 1150 * exp(-pow((transect_pos - 25) / 28, 2)) + 480 * exp(-pow((transect_pos - 165) / 30, 2)) + 15)',
          unit: 'm',
          precision: 0,
        },
        {
          label: 'Nhiệt độ không khí tại vị trí đo',
          expr: 'base_temp_sea - 0.006 * slope_scale * (2950 * exp(-pow((transect_pos - 90) / 36, 2)) + 1150 * exp(-pow((transect_pos - 25) / 28, 2)) + 480 * exp(-pow((transect_pos - 165) / 30, 2)) + 15)',
          unit: '°C',
          precision: 1,
        },
        {
          label: 'Đai khí hậu tương ứng (0:Nhiệt đới, 1:Cận nhiệt, 2:Ôn đới)',
          expr: 'step(slope_scale * (2950 * exp(-pow((transect_pos - 90) / 36, 2)) + 1150 * exp(-pow((transect_pos - 25) / 28, 2)) + 480 * exp(-pow((transect_pos - 165) / 30, 2)) + 15) - 650) + step(slope_scale * (2950 * exp(-pow((transect_pos - 90) / 36, 2)) + 1150 * exp(-pow((transect_pos - 25) / 28, 2)) + 480 * exp(-pow((transect_pos - 165) / 30, 2)) + 15) - 2600)',
          unit: 'đai',
          precision: 0,
        },
      ],
      chart: {
        kind: 'area',
        title: 'Lát cắt địa hình Tây Bắc – Đông Nam (Lai Châu – Phan Xi Păng – Hải Phòng)',
        x_label: 'Khoảng cách theo tuyến (km)',
        y_label: 'Độ cao (m)',
        x_min: 0,
        x_max: 320,
        samples: 48,
        series: [
          {
            name: 'Độ cao địa hình (m)',
            expr: 'slope_scale * (2950 * exp(-pow((x - 90) / 36, 2)) + 1150 * exp(-pow((x - 25) / 28, 2)) + 480 * exp(-pow((x - 165) / 30, 2)) + 15)',
            color: '#65A30D',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-15',
        question: 'Địa hình vùng núi Tây Bắc và vùng núi Đông Bắc Việt Nam khác nhau rõ rệt nhất ở đặc điểm nào?',
        options: [
          'Tây Bắc gồm các dãy núi cao đồ sộ hướng Tây Bắc – Đông Nam; Đông Bắc chủ yếu là núi trung bình và thấp theo hướng vòng cung',
          'Đông Bắc có đỉnh Phan Xi Păng cao nhất Đông Dương còn Tây Bắc toàn đồi thấp',
          'Tây Bắc thấp dần về phía Tây, còn Đông Bắc cao dần về phía biển',
          'Cả hai vùng đều chỉ có đồng bằng phù sa không có đá vôi',
        ],
        answer_index: 0,
        explanation:
          'Vùng núi Tây Bắc có địa hình cao nhất nước (Hoàng Liên Sơn, Pu Đen Đinh) chạy theo hướng Tây Bắc – Đông Nam; vùng núi Đông Bắc nổi bật với 4 cánh cung mở rộng về phía Bắc và Đông (Sông Gâm, Ngân Sơn, Bắc Sơn, Đông Triều).',
      },
    ],
  },

  // =========================================================================
  // NHÓM 3: KHÍ QUYỂN, KHÍ HẬU & BIẾN ĐỔI KHÍ HẬU (16–27)
  // =========================================================================
  {
    id: 'dia-li-10-can-bang-buc-xa-hieu-ung-nha-kinh',
    subject: 'dia_li',
    title: 'Cân bằng bức xạ Mặt Trời, suất phản chiếu Albedo và Hiệu ứng nhà kính',
    grade: 10,
    chapter: 'Khí quyển – Nhiệt độ không khí',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'climate_koppen',
    summary:
      'Mô hình cân bằng năng lượng hành tinh: khám phá vai trò suất phản chiếu bề mặt (Albedo của băng, rừng, đại dương) và tỉ lệ hấp thụ bức xạ hồng ngoại của khí nhà kính (CO₂, CH₄, hơi nước) quyết định nhiệt độ trung bình Trái Đất.',
    tags: ['cân bằng bức xạ', 'Albedo', 'hiệu ứng nhà kính', 'CO2', 'Địa lí 10'],
    estimated_minutes: 14,
    preset_params: [
      {
        key: 'albedo_val',
        label: 'Suất phản chiếu Albedo Trái Đất',
        unit: '',
        min: 0.1,
        max: 0.65,
        step: 0.05,
        default: 0.3,
        kind: 'range',
      },
      {
        key: 'ghg_abs',
        label: 'Độ hấp thụ hồng ngoại khí nhà kính',
        unit: '',
        min: 0.0,
        max: 0.92,
        step: 0.04,
        default: 0.76,
        kind: 'range',
      },
      {
        key: 'co2_ppm',
        label: 'Nồng độ CO₂ khí quyển',
        unit: 'ppm',
        min: 280,
        max: 700,
        step: 20,
        default: 420,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Đưa độ hấp thụ khí nhà kính về 0 để tính nhiệt độ Trái Đất nếu không có hiệu ứng nhà kính tự nhiên (≈ -18°C, băng giá toàn cầu).',
        check: { param: 'ghg_abs', op: 'eq', value: 0 },
        hint: 'Kéo độ hấp thụ hồng ngoại khí nhà kính về 0.',
      },
      {
        id: 's2',
        instruction:
          'Khôi phục khí nhà kính về 0,76 và tăng nồng độ CO₂ lên >= 560 ppm (gấp đôi thời tiền công nghiệp 280 ppm) để đọc mức nóng lên cưỡng bức bức xạ.',
        check: { param: 'co2_ppm', op: 'gte', value: 560 },
        hint: 'Kéo nồng độ CO₂ khí quyển lên từ 560 ppm trở lên.',
      },
      {
        id: 's3',
        instruction:
          'Giảm Albedo xuống <= 0,20 (mô phỏng băng Bắc Cực tan làm lộ mặt biển sẫm màu) để quan sát vòng phản hồi dương làm nhiệt độ tăng nhanh.',
        check: { param: 'albedo_val', op: 'lte', value: 0.2 },
        hint: 'Kéo suất phản chiếu Albedo xuống <= 0,20.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Nhiệt độ cân bằng bức xạ với hiệu ứng nhà kính',
          latex: 'T_s = \\left(\\frac{S_0(1 - \\alpha)}{4\\sigma(1 - \\varepsilon/2)}\\right)^{1/4} + 0{,}8\\,\\Delta F_{\\text{CO}_2}',
        },
        {
          label: 'Cưỡng bức bức xạ CO₂ (Myhre)',
          latex: '\\Delta F_{\\text{CO}_2} = 5{,}35\\,\\ln\\!\\left(\\frac{\\text{CO}_2}{280}\\right)\\;(\\text{W/m}^2)',
        },
      ],
      readouts: [
        {
          label: 'Bức xạ Mặt Trời hấp thụ trung bình',
          expr: '340.25 * (1 - albedo_val)',
          unit: 'W/m²',
          precision: 1,
        },
        {
          label: 'Cưỡng bức bức xạ CO₂ (so với 280 ppm)',
          expr: '5.35 * ln(max(100, co2_ppm) / 280)',
          unit: 'W/m²',
          precision: 2,
        },
        {
          label: 'Nhiệt độ trung bình bề mặt Trái Đất',
          expr: 'pow(max(1, (340.25 * (1 - albedo_val)) / (5.67e-8 * max(0.3, 1 - 0.5 * ghg_abs))), 0.25) - 273.15 + 0.65 * 5.35 * ln(max(100, co2_ppm) / 280)',
          unit: '°C',
          precision: 1,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Nhiệt độ bề mặt Trái Đất theo nồng độ CO₂ (280–700 ppm)',
        x_label: 'Nồng độ CO₂ (ppm)',
        y_label: 'Nhiệt độ bề mặt (°C)',
        x_min: 280,
        x_max: 700,
        samples: 30,
        series: [
          {
            name: 'Nhiệt độ trung bình (°C)',
            expr: 'pow(max(1, (340.25 * (1 - albedo_val)) / (5.67e-8 * max(0.3, 1 - 0.5 * ghg_abs))), 0.25) - 273.15 + 0.65 * 5.35 * ln(max(100, x) / 280)',
            color: '#EF4444',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-16',
        question:
          'Khi diện tích băng tuyết ở Bắc Cực bị thu hẹp mạnh do nóng lên toàn cầu, điều gì xảy ra với suất phản chiếu Albedo của bề mặt Trái Đất?',
        options: [
          'Albedo tăng lên làm Trái Đất nguội đi nhanh chóng',
          'Albedo không thay đổi vì diện tích đại dương cố định',
          'Bức xạ Mặt Trời bị khí quyển chặn hoàn toàn không xuống được mặt đất',
          'Albedo giảm xuống vì mặt nước biển tối màu hấp thụ nhiều bức xạ Mặt Trời hơn băng tuyết, càng thúc đẩy ấm lên',
        ],
        answer_index: 3,
        explanation:
          'Băng tuyết có Albedo rất cao (~0,8) phản xạ mạnh ánh sáng; khi băng tan để lộ đại dương (Albedo ~0,07), bề mặt hấp thụ nhiều nhiệt hơn tạo vòng phản hồi dương khuếch đại ấm lên.',
      },
    ],
  },

  {
    id: 'dia-li-10-khi-ap-gio-hanh-tinh-tin-phong-tay-on-doi',
    subject: 'dia_li',
    title: 'Các đai khí áp và hệ thống gió hành tinh (Tín phong, Tây ôn đới, Đông cực)',
    grade: 10,
    chapter: 'Khí quyển – Khí áp và gió',
    difficulty: 'co_ban',
    engine_type: 'geo_earth_climate_3d',
    scene: 'climate_koppen',
    summary:
      'Khám phá sự phân bố xen kẽ 7 đai khí áp từ Xích đạo về hai cực (vòng hoàn lưu Hadley, Ferrel, Polar) và sự hình thành ba đới gió thường xuyên trên Trái Đất.',
    tags: ['khí áp', 'gió Tín phong', 'gió Tây ôn đới', 'gió Đông cực', 'Địa lí 10'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'belt_lat',
        label: 'Vĩ độ khảo sát (0°–90°B)',
        unit: '°B',
        min: 0,
        max: 90,
        step: 5,
        default: 15,
        kind: 'range',
      },
      {
        key: 'season_shift',
        label: 'Độ dịch chuyển đới khí áp theo mùa',
        unit: '°',
        min: -8,
        max: 8,
        step: 2,
        default: 0,
        kind: 'range',
      },
      {
        key: 'grad_boost',
        label: 'Cường độ chênh lệch khí áp',
        unit: 'lần',
        min: 0.7,
        max: 1.5,
        step: 0.1,
        default: 1.0,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Di chuyển vĩ độ đến 30°B (đai áp cao cận chí tuyến) để quan sát khí áp cực đại và dòng khí giáng gây khô hạn (vành đai hoang mạc Sahara, Ả Rập).',
        check: { param: 'belt_lat', op: 'eq', value: 30 },
        hint: 'Đặt vĩ độ khảo sát đúng bằng 30°B.',
      },
      {
        id: 's2',
        instruction:
          'Đưa vĩ độ lên 45°B (giữa áp cao 30° và áp thấp 60°) để khảo sát đới gió Tây ôn đới mang ẩm từ đại dương vào lục địa.',
        check: { param: 'belt_lat', op: 'approx', value: 45, tolerance: 5 },
        hint: 'Kéo vĩ độ đến 45°B (±5°).',
      },
      {
        id: 's3',
        instruction:
          'Dịch chuyển đới khí áp lên +6° (mùa hạ Bắc bán cầu) để thấy rãnh áp thấp Xích đạo (ITCZ) tiến về phía Bắc.',
        check: { param: 'season_shift', op: 'gte', value: 6 },
        hint: 'Kéo độ dịch chuyển theo mùa lên >= +6°.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Phân bố khí áp trung bình theo vĩ độ',
          latex: 'P(\\varphi) = 1013 - 10\\,k\\cos\\!\\big(6(\\varphi - \\Delta\\varphi_s)\\big)\\;(\\text{hPa})',
        },
        {
          label: 'Thành phần gió vĩ hướng (đông/tây)',
          latex: 'u(\\varphi) \\propto -\\frac{\\partial P}{\\partial \\varphi}',
        },
      ],
      readouts: [
        {
          label: 'Khí áp mực biển tại vĩ độ',
          expr: '1013 - 10 * grad_boost * cos(rad(6 * (belt_lat - season_shift)))',
          unit: 'hPa',
          precision: 1,
        },
        {
          label: 'Tốc độ gió vĩ hướng (+Tây→Đông, -Đông→Tây)',
          expr: '-12 * grad_boost * sin(rad(6 * (belt_lat - season_shift)))',
          unit: 'm/s',
          precision: 1,
        },
        {
          label: 'Chỉ số đối lưu gây mưa (+mạnh, -khô)',
          expr: 'round(100 * cos(rad(6 * (belt_lat - season_shift)))) / 10',
          unit: 'đv',
          precision: 1,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Khí áp mực biển (hPa) từ Xích đạo (0°) tới Bắc cực (90°)',
        x_label: 'Vĩ độ (°B)',
        y_label: 'Khí áp (hPa)',
        x_min: 0,
        x_max: 90,
        samples: 36,
        series: [
          {
            name: 'Khí áp mực biển (hPa)',
            expr: '1013 - 10 * grad_boost * cos(rad(6 * (x - season_shift)))',
            color: '#0EA5E9',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-17',
        question: 'Gió Tây ôn đới thổi từ đai khí áp nào về đai khí áp nào?',
        options: [
          'Từ áp cao cận chí tuyến (~30°) về áp thấp Xích đạo (~0°)',
          'Từ áp cao cận chí tuyến (~30°) về áp thấp ôn đới (~60°)',
          'Từ áp cao cực (~90°) về áp thấp ôn đới (~60°)',
          'Từ áp thấp ôn đới (~60°) về áp cao cận chí tuyến (~30°)',
        ],
        answer_index: 1,
        explanation:
          'Gió Tây ôn đới thổi thường xuyên quanh năm từ đai áp cao cận chí tuyến (khoảng 30°) về phía đai áp thấp ôn đới (khoảng 60°), chịu lực Coriolis lệch thành hướng Tây Nam ở Bắc bán cầu và Tây Bắc ở Nam bán cầu.',
      },
    ],
  },

  {
    id: 'dia-li-7-gio-mua-chau-a-hoan-luu-mua-ha-mua-dong',
    subject: 'dia_li',
    title: 'Hoàn lưu gió mùa châu Á: Cơ chế gió mùa mùa hạ và mùa đông',
    grade: 7,
    chapter: 'Thiên nhiên châu Á – Khí hậu gió mùa',
    difficulty: 'co_ban',
    engine_type: 'geo_earth_climate_3d',
    scene: 'climate_koppen',
    summary:
      'Giải thích cơ chế chênh lệch nhiệt dung giữa lục địa Á – Âu rộng lớn và Ấn Độ Dương / Thái Bình Dương làm đảo chiều hoàn toàn hướng gió, độ ẩm và lượng mưa giữa mùa đông (áp cao Xi-bia) và mùa hạ (áp thấp I-ran / Bắc Bộ).',
    tags: ['gió mùa châu Á', 'áp cao Xi-bia', 'gió mùa Tây Nam', 'gió mùa Đông Bắc', 'Địa lí 7'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'month_idx',
        label: 'Tháng trong năm',
        unit: 'tháng',
        min: 1,
        max: 12,
        step: 1,
        default: 1,
        kind: 'range',
      },
      {
        key: 'continent_heat',
        label: 'Biên độ nhiệt lục địa Á – Âu',
        unit: '°C',
        min: 15,
        max: 35,
        step: 2,
        default: 25,
        kind: 'range',
      },
      {
        key: 'ocean_moist',
        label: 'Nguồn ẩm đại dương (Thái Bình Dương / Ấn Độ Dương)',
        unit: '%',
        min: 50,
        max: 100,
        step: 5,
        default: 85,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Quan sát tháng 1 (giữa mùa đông): áp cao Xi-bia đạt đỉnh (~1035 hPa), chênh áp lục địa – biển dương nên gió thổi từ lục địa ra biển (khô, lạnh).',
        hint: 'Đọc các chỉ số khí áp lục địa và lượng mưa ở tháng 1 mặc định.',
      },
      {
        id: 's2',
        instruction:
          'Chuyển sang tháng 7 (giữa mùa hạ): lục địa nóng mạnh hình thành áp thấp sâu, gió đảo chiều thổi từ đại dương giàu ẩm vào đất liền gây mưa lớn.',
        check: { param: 'month_idx', op: 'eq', value: 7 },
        hint: 'Kéo thanh trượt "Tháng trong năm" đến tháng 7.',
      },
      {
        id: 's3',
        instruction:
          'Tăng biên độ nhiệt lục địa lên >= 31°C để thấy chênh lệch khí áp mùa đông – mùa hạ càng mạnh khiến cường độ gió mùa châu Á mạnh nhất thế giới.',
        check: { param: 'continent_heat', op: 'gte', value: 31 },
        hint: 'Kéo biên độ nhiệt lục địa lên >= 31°C.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chênh lệch khí áp lục địa – đại dương theo tháng',
          latex: '\\Delta P(m) = P_{\\text{lục địa}} - P_{\\text{biển}} \\approx 1{,}0\\,\\Delta T_L \\cos\\!\\left(\\frac{2\\pi(m - 1)}{12}\\right)',
        },
        {
          label: 'Lượng mưa tháng khu vực gió mùa',
          latex: 'R(m) = 35 + 2{,}8\\,H_{\\text{biển}}\\max\\!\\left(0,\\,-\\cos\\!\\left(\\frac{2\\pi(m - 1)}{12}\\right)\\right)',
        },
      ],
      readouts: [
        {
          label: 'Khí áp tâm lục địa Á – Âu',
          expr: '1013 + 0.9 * continent_heat * cos(2 * pi * (month_idx - 1) / 12)',
          unit: 'hPa',
          precision: 1,
        },
        {
          label: 'Chênh áp Lục địa – Biển (+Đông, -Hạ)',
          expr: '1.0 * continent_heat * cos(2 * pi * (month_idx - 1) / 12)',
          unit: 'hPa',
          precision: 1,
        },
        {
          label: 'Lượng mưa tháng khu vực gió mùa',
          expr: '35 + 3.2 * ocean_moist * max(0, -cos(2 * pi * (month_idx - 1) / 12))',
          unit: 'mm',
          precision: 0,
        },
      ],
      chart: {
        kind: 'bar',
        title: 'Phân bố lượng mưa đặc trưng 4 thời điểm gió mùa châu Á',
        x_label: 'Thời điểm',
        y_label: 'Lượng mưa tháng (mm)',
        bars: [
          { label: 'Tháng 1 (Đông)', expr: '35 + 0.15 * ocean_moist', color: '#38BDF8' },
          { label: 'Tháng 4 (Chuyển)', expr: '75 + 0.45 * ocean_moist', color: '#A3E635' },
          { label: 'Tháng 7 (Hạ)', expr: '35 + 3.2 * ocean_moist', color: '#2563EB' },
          { label: 'Tháng 10 (Thu)', expr: '90 + 0.8 * ocean_moist', color: '#F59E0B' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-18',
        question:
          'Nguyên nhân sâu xa khiến Đông Á, Đông Nam Á và Nam Á có hoàn lưu gió mùa điển hình và mạnh nhất hành tinh là gì?',
        options: [
          'Sự tương phản nhiệt độ và khí áp theo mùa rất mạnh giữa lục địa Á – Âu rộng lớn nhất thế giới với hai đại dương lớn là Thái Bình Dương và Ấn Độ Dương',
          'Châu Á nằm hoàn toàn ở bán cầu Nam nên gió thổi ngược chiều',
          'Châu Á không có các dãy núi cao chắn gió',
          'Do dòng biển lạnh chảy bao quanh toàn bộ bờ biển Nam Á',
        ],
        answer_index: 0,
        explanation:
          'Lục địa Á – Âu khổng lồ tỏa nhiệt rất nhanh vào mùa đông (tạo áp cao Xi-bia) và hấp thụ nhiệt mạnh vào mùa hạ (tạo áp thấp lục địa), đối lập với các đại dương lớn tạo chênh áp đổi chiều rõ rệt theo mùa.',
      },
    ],
  },

  {
    id: 'dia-li-10-phan-loai-khi-hau-koppen',
    subject: 'dia_li',
    title: 'Hệ thống phân loại khí hậu Köppen–Geiger (Af, Aw, BWh, Cfa, Dfc, ET)',
    grade: 10,
    chapter: 'Khí quyển – Các đới và kiểu khí hậu trên Trái Đất',
    difficulty: 'nang_cao',
    engine_type: 'geo_earth_climate_3d',
    scene: 'climate_koppen',
    summary:
      'Đối chiếu 6 kiểu khí hậu đại diện trong hệ thống Köppen–Geiger (xích đạo ẩm Af, xavan Aw, hoang mạc nóng BWh, cận nhiệt ẩm Cfa, ôn đới lục địa lạnh Dfc và đài nguyên cực ET) thông qua biểu đồ nhiệt – ẩm 12 tháng và ngưỡng khô hạn.',
    tags: ['Köppen', 'đới khí hậu', 'biểu đồ nhiệt ẩm', 'hoang mạc', 'đài nguyên', 'Địa lí 10'],
    estimated_minutes: 15,
    preset_params: [
      {
        key: 'koppen_type',
        label: 'Kiểu khí hậu Köppen mẫu',
        min: 0,
        max: 5,
        step: 1,
        default: 0,
        kind: 'select',
        options: [
          { value: 0, label: 'Af – Xích đạo ẩm (Singapore)' },
          { value: 1, label: 'Aw – Nhiệt đới Xavan (TP.HCM)' },
          { value: 2, label: 'BWh – Hoang mạc nóng (Sahara)' },
          { value: 3, label: 'Cfa – Cận nhiệt ẩm (Thượng Hải)' },
          { value: 4, label: 'Dfc – Ôn đới lạnh Taiga (Yakutsk)' },
          { value: 5, label: 'ET – Đài nguyên cực (Barrow)' },
        ],
      },
      {
        key: 'rain_factor',
        label: 'Hệ số biến động lượng mưa',
        unit: 'lần',
        min: 0.5,
        max: 1.5,
        step: 0.1,
        default: 1.0,
        kind: 'range',
      },
      {
        key: 'warming_c',
        label: 'Mức ấm lên khí hậu',
        unit: '°C',
        min: 0,
        max: 4,
        step: 0.5,
        default: 0,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Chọn kiểu "BWh – Hoang mạc nóng (Sahara)" để kiểm chứng tổng lượng mưa năm thấp hơn nhiều so với ngưỡng khô hạn Köppen (20·T + 140 mm).',
        check: { param: 'koppen_type', op: 'eq', value: 2 },
        hint: 'Chọn tùy chọn BWh trong danh sách kiểu khí hậu Köppen.',
      },
      {
        id: 's2',
        instruction:
          'Chuyển sang kiểu "Dfc – Ôn đới lạnh Taiga" để quan sát biên độ nhiệt năm rất lớn (>35°C) và tháng lạnh nhất xuống sâu dưới 0°C.',
        check: { param: 'koppen_type', op: 'eq', value: 4 },
        hint: 'Chọn kiểu Dfc – Ôn đới lạnh Taiga.',
      },
      {
        id: 's3',
        instruction:
          'Chọn "ET – Đài nguyên cực" rồi tăng mức ấm lên khí hậu lên >= 3°C để thấy nhiệt độ tháng nóng nhất vượt ngưỡng 10°C (ranh giới đường cây rừng).',
        check: { param: 'warming_c', op: 'gte', value: 3 },
        hint: 'Kéo thanh trượt "Mức ấm lên khí hậu" lên từ 3°C trở lên.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Ngưỡng lượng mưa khô hạn Köppen (nhóm B)',
          latex: 'P_{\\text{th}} = 20\\,T_{\\text{tb}} + 140\\;(\\text{mm/năm})',
        },
        {
          label: 'Chỉ số khô hạn De Martonne',
          latex: 'I_{DM} = \\frac{P_{\\text{năm}}}{T_{\\text{tb}} + 10}',
        },
      ],
      readouts: [
        {
          label: 'Nhiệt độ trung bình năm',
          expr: 'warming_c + 27 * step(0.5 - abs(koppen_type - 0)) + 27.5 * step(0.5 - abs(koppen_type - 1)) + 24.5 * step(0.5 - abs(koppen_type - 2)) + 16.5 * step(0.5 - abs(koppen_type - 3)) + (-6.5) * step(0.5 - abs(koppen_type - 4)) + (-10.5) * step(0.5 - abs(koppen_type - 5))',
          unit: '°C',
          precision: 1,
        },
        {
          label: 'Biên độ nhiệt năm',
          expr: '2 * step(0.5 - abs(koppen_type - 0)) + 3.5 * step(0.5 - abs(koppen_type - 1)) + 20 * step(0.5 - abs(koppen_type - 2)) + 23 * step(0.5 - abs(koppen_type - 3)) + 52 * step(0.5 - abs(koppen_type - 4)) + 30 * step(0.5 - abs(koppen_type - 5))',
          unit: '°C',
          precision: 1,
        },
        {
          label: 'Tổng lượng mưa năm',
          expr: 'rain_factor * (2450 * step(0.5 - abs(koppen_type - 0)) + 1900 * step(0.5 - abs(koppen_type - 1)) + 65 * step(0.5 - abs(koppen_type - 2)) + 1180 * step(0.5 - abs(koppen_type - 3)) + 240 * step(0.5 - abs(koppen_type - 4)) + 125 * step(0.5 - abs(koppen_type - 5)))',
          unit: 'mm',
          precision: 0,
        },
        {
          label: 'Ngưỡng khô hạn Köppen Pth',
          expr: 'max(100, 20 * (warming_c + 27 * step(0.5 - abs(koppen_type - 0)) + 27.5 * step(0.5 - abs(koppen_type - 1)) + 24.5 * step(0.5 - abs(koppen_type - 2)) + 16.5 * step(0.5 - abs(koppen_type - 3)) + (-6.5) * step(0.5 - abs(koppen_type - 4)) + (-10.5) * step(0.5 - abs(koppen_type - 5))) + 140)',
          unit: 'mm',
          precision: 0,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Đường biểu diễn nhiệt độ trung bình 12 tháng theo kiểu khí hậu Köppen',
        x_label: 'Tháng',
        y_label: 'Nhiệt độ (°C)',
        x_min: 1,
        x_max: 12,
        samples: 22,
        series: [
          {
            name: 'Nhiệt độ tháng (°C)',
            expr: '(warming_c + 27 * step(0.5 - abs(koppen_type - 0)) + 27.5 * step(0.5 - abs(koppen_type - 1)) + 24.5 * step(0.5 - abs(koppen_type - 2)) + 16.5 * step(0.5 - abs(koppen_type - 3)) + (-6.5) * step(0.5 - abs(koppen_type - 4)) + (-10.5) * step(0.5 - abs(koppen_type - 5))) - 0.5 * (2 * step(0.5 - abs(koppen_type - 0)) + 3.5 * step(0.5 - abs(koppen_type - 1)) + 20 * step(0.5 - abs(koppen_type - 2)) + 23 * step(0.5 - abs(koppen_type - 3)) + 52 * step(0.5 - abs(koppen_type - 4)) + 30 * step(0.5 - abs(koppen_type - 5))) * cos(2 * pi * (x - 1) / 12)',
            color: '#F59E0B',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-19',
        question: 'Trong phân loại khí hậu Köppen, tiêu chuẩn đặc trưng của nhóm khí hậu nhiệt đới (A – Af, Am, Aw) là gì?',
        options: [
          'Nhiệt độ trung bình tất cả 12 tháng đều >= 18°C và không thuộc vùng khô hạn',
          'Nhiệt độ tháng lạnh nhất dưới 0°C và mùa hè mát mẻ',
          'Tổng lượng mưa năm nhỏ hơn 100 mm',
          'Nhiệt độ tháng nóng nhất không vượt quá 10°C',
        ],
        answer_index: 0,
        explanation:
          'Nhóm khí hậu nhiệt đới A của Köppen có đặc điểm nóng quanh năm với nhiệt độ trung bình của tháng lạnh nhất vẫn >= 18°C.',
      },
    ],
  },

  {
    id: 'dia-li-12-hieu-ung-phon-truong-son-gio-lao',
    subject: 'dia_li',
    title: 'Hiệu ứng Phơn vượt dãy Trường Sơn (Gió Tây khô nóng – Gió Lào)',
    grade: 12,
    chapter: 'Thiên nhiên nhiệt đới ẩm gió mùa Việt Nam',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'terrain_profile',
    summary:
      'Mô phỏng nhiệt động lực học của khối khí ẩm từ vịnh Bengal vượt dãy Trường Sơn vào đầu mùa hạ: giảm 0,6°C/100 m ở sườn đón gió (ngưng tụ gây mưa lớn bên Lào) và tăng nhanh 1,0°C/100 m ở sườn khuất gió tạo nên gió Phơn Tây Nam khô nóng (gió Lào) tại Nghệ An, Hà Tĩnh, Quảng Trị.',
    tags: ['hiệu ứng Phơn', 'gió Lào', 'Trường Sơn', 'Bắc Trung Bộ', 'Địa lí 12'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'peak_m',
        label: 'Độ cao đỉnh dãy Trường Sơn',
        unit: 'm',
        min: 800,
        max: 2600,
        step: 100,
        default: 1800,
        kind: 'range',
      },
      {
        key: 'cond_m',
        label: 'Mực ngưng tụ mây (sườn đón gió)',
        unit: 'm',
        min: 200,
        max: 1000,
        step: 100,
        default: 400,
        kind: 'range',
      },
      {
        key: 'west_temp',
        label: 'Nhiệt độ chân núi sườn Tây (Lào)',
        unit: '°C',
        min: 22,
        max: 32,
        step: 1,
        default: 28,
        kind: 'range',
      },
      {
        key: 'west_rh',
        label: 'Độ ẩm tương đối ban đầu sườn Tây',
        unit: '%',
        min: 65,
        max: 95,
        step: 5,
        default: 85,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Tăng độ cao đỉnh Trường Sơn lên >= 2.200 m (tương đương khu vực Pu Xai Lai Leng) để thấy nhiệt độ chân núi sườn Đông (Bắc Trung Bộ) vượt 35°C.',
        check: { param: 'peak_m', op: 'gte', value: 2200 },
        hint: 'Kéo độ cao đỉnh dãy Trường Sơn lên từ 2.200 m trở lên.',
      },
      {
        id: 's2',
        instruction:
          'Hạ mực ngưng tụ mây về 200 m (không khí sườn Tây rất ẩm) để kiểm chứng chênh lệch nhiệt Phơn đạt cực đại giữa hai sườn núi.',
        check: { param: 'cond_m', op: 'lte', value: 200 },
        hint: 'Kéo mực ngưng tụ mây xuống 200 m.',
      },
      {
        id: 's3',
        instruction:
          'Tăng nhiệt độ chân núi sườn Tây lên 31°C và đọc nhiệt độ cùng độ ẩm gió Phơn khắc nghiệt ở đồng bằng Nghệ An – Quảng Bình.',
        check: { param: 'west_temp', op: 'gte', value: 31 },
        hint: 'Đặt nhiệt độ chân núi sườn Tây từ 31°C trở lên.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Nhiệt độ đỉnh núi và sườn khuất gió (đoạn nhiệt ẩm 0,6°C & khô 1,0°C / 100m)',
          latex: 'T_{\\text{đỉnh}} = T_T - 0{,}01\\,h_c - 0{,}006\\,(H - h_c), \\qquad T_{\\text{Đông}} = T_{\\text{đỉnh}} + 0{,}01\\,H',
        },
        {
          label: 'Chênh lệch nhiệt Phơn giữa hai chân núi',
          latex: '\\Delta T_{\\text{Phơn}} = T_{\\text{Đông}} - T_T = 0{,}004\\,(H - h_c)',
        },
      ],
      readouts: [
        {
          label: 'Nhiệt độ trên đỉnh Trường Sơn',
          expr: 'west_temp - 0.01 * min(cond_m, peak_m) - 0.006 * max(0, peak_m - cond_m)',
          unit: '°C',
          precision: 1,
        },
        {
          label: 'Nhiệt độ sườn Đông (Vinh – Đồng Hới)',
          expr: 'west_temp + 0.004 * max(0, peak_m - cond_m)',
          unit: '°C',
          precision: 1,
        },
        {
          label: 'Chênh lệch nóng thêm do Phơn',
          expr: '0.004 * max(0, peak_m - cond_m)',
          unit: '°C',
          precision: 1,
        },
        {
          label: 'Độ ẩm tương đối sườn Đông',
          expr: 'clamp(west_rh - 0.028 * max(0, peak_m - cond_m), 22, 95)',
          unit: '%',
          precision: 0,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Biến thiên nhiệt độ khối khí khi vượt dãy Trường Sơn từ Tây sang Đông',
        x_label: 'Vị trí lát cắt (-100: Sườn Tây, 0: Đỉnh núi, +100: Sườn Đông)',
        y_label: 'Nhiệt độ không khí (°C)',
        x_min: -100,
        x_max: 100,
        samples: 40,
        series: [
          {
            name: 'Nhiệt độ khối khí (°C)',
            expr: '(1 - step(x)) * (west_temp - 0.01 * min(cond_m, peak_m * (1 + x / 100)) - 0.006 * max(0, peak_m * (1 + x / 100) - cond_m)) + step(x) * (west_temp - 0.01 * min(cond_m, peak_m) - 0.006 * max(0, peak_m - cond_m) + 0.01 * peak_m * (x / 100))',
            color: '#EF4444',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-20',
        question:
          'Khối khí có nhiệt độ 28°C ở chân núi sườn đón gió (0 m) vượt qua đỉnh núi cao 2.000 m, bắt đầu ngưng tụ gây mưa từ độ cao 500 m. Khi xuống chân núi sườn khuất gió (0 m), nhiệt độ khối khí xấp xỉ bao nhiêu?',
        options: ['28°C', '31°C', '34°C', '38°C'],
        answer_index: 2,
        explanation:
          'Từ 0→500 m giảm 5°C (còn 23°C); từ 500→2.000 m ngưng tụ ẩm giảm 15×0,6 = 9°C (đỉnh còn 14°C); xuống sườn khuất gió khô tăng 20×1,0 = 20°C nên chân núi sườn Đông đạt 14 + 20 = 34°C.',
      },
    ],
  },

  {
    id: 'dia-li-10-mua-dia-hinh-suon-don-gio-bach-ma',
    subject: 'dia_li',
    title: 'Mưa địa hình theo độ cao & tâm mưa sườn đón gió (Bạch Mã – Hoàng Liên Sơn)',
    grade: 10,
    chapter: 'Khí quyển – Mưa và các nhân tố ảnh hưởng lượng mưa',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'terrain_profile',
    summary:
      'Khảo sát quy luật lượng mưa tăng theo độ cao ở sườn đón gió ẩm cho đến mực mưa cực đại (thường 1.400–2.000 m), sau đó giảm dần lên đỉnh núi cao vì độ ẩm không khí đã cạn kiệt (điển hình: đỉnh Bạch Mã, Sa Pa, Bắc Quang).',
    tags: ['mưa địa hình', 'Bạch Mã', 'sườn đón gió', 'bóng mưa', 'Địa lí 10'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'site_elev',
        label: 'Độ cao trạm đo khí tượng',
        unit: 'm',
        min: 0,
        max: 3200,
        step: 100,
        default: 500,
        kind: 'range',
      },
      {
        key: 'moisture_flux',
        label: 'Cường độ gió ẩm từ biển thổi vào',
        unit: 'm/s',
        min: 4,
        max: 20,
        step: 2,
        default: 12,
        kind: 'range',
      },
      {
        key: 'opt_elev',
        label: 'Mực độ cao mưa cực đại',
        unit: 'm',
        min: 1000,
        max: 2200,
        step: 200,
        default: 1600,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Nâng độ cao trạm đo lên 1.500–1.600 m (tương đương đỉnh Bạch Mã cao 1.450 m, mưa tới ~7.000–8.000 mm/năm) để ghi nhận cực đại lượng mưa địa hình.',
        check: { param: 'site_elev', op: 'approx', value: 1600, tolerance: 200 },
        hint: 'Kéo độ cao trạm đo đến khoảng 1.400–1.800 m.',
      },
      {
        id: 's2',
        instruction:
          'Tiếp tục nâng độ cao trạm lên >= 2.900 m để quan sát hiện tượng lượng mưa bắt đầu suy giảm rõ rệt do không khí trên cao lạnh và chứa ít hơi nước.',
        check: { param: 'site_elev', op: 'gte', value: 2900 },
        hint: 'Kéo độ cao trạm đo lên từ 2.900 m trở lên.',
      },
      {
        id: 's3',
        instruction:
          'Tăng cường độ gió ẩm từ biển lên >= 18 m/s (tổ hợp gió mùa Đông Bắc + dải hội tụ nhiệt đới miền Trung) và so sánh lượng mưa hai sườn đón – khuất gió.',
        check: { param: 'moisture_flux', op: 'gte', value: 18 },
        hint: 'Kéo cường độ gió ẩm từ biển lên >= 18 m/s.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Phân bố mưa địa hình theo độ cao h',
          latex: 'R(h) = R_0 + R_{\\text{đh}}\\,\\frac{h}{h^*}\\exp\\!\\left(1 - \\frac{h}{h^*}\\right)',
        },
      ],
      readouts: [
        {
          label: 'Lượng mưa năm sườn đón gió',
          expr: '1600 + 360 * moisture_flux * (site_elev / max(500, opt_elev)) * exp(1 - site_elev / max(500, opt_elev))',
          unit: 'mm/năm',
          precision: 0,
        },
        {
          label: 'Lượng mưa sườn khuất gió (bóng mưa)',
          expr: '750 + 65 * moisture_flux * exp(-site_elev / 2000)',
          unit: 'mm/năm',
          precision: 0,
        },
        {
          label: 'Tỉ số mưa đón gió / khuất gió',
          expr: '(1600 + 360 * moisture_flux * (site_elev / max(500, opt_elev)) * exp(1 - site_elev / max(500, opt_elev))) / max(100, 750 + 65 * moisture_flux * exp(-site_elev / 2000))',
          unit: 'lần',
          precision: 2,
        },
      ],
      chart: {
        kind: 'area',
        title: 'Biến thiên lượng mưa năm theo độ cao ở sườn đón gió và khuất gió',
        x_label: 'Độ cao địa hình (m)',
        y_label: 'Lượng mưa năm (mm)',
        x_min: 0,
        x_max: 3200,
        samples: 32,
        series: [
          {
            name: 'Sườn đón gió (mm)',
            expr: '1600 + 360 * moisture_flux * (x / max(500, opt_elev)) * exp(1 - x / max(500, opt_elev))',
            color: '#0284C7',
          },
          {
            name: 'Sườn khuất gió (mm)',
            expr: '750 + 65 * moisture_flux * exp(-x / 2000)',
            color: '#F59E0B',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-21',
        question: 'Theo quy luật mưa theo độ cao địa hình trên cùng một sườn núi đón gió ẩm, lượng mưa thay đổi như thế nào?',
        options: [
          'Càng lên cao lượng mưa càng giảm liên tục ngay từ chân núi',
          'Càng lên cao lượng mưa càng tăng mãi không có giới hạn đến tận đỉnh 8.000 m',
          'Lượng mưa tăng dần theo độ cao tới một giới hạn nhất định rồi giảm dần khi lên cao hơn nữa',
          'Lượng mưa hoàn toàn bằng nhau ở mọi độ cao của dãy núi',
        ],
        answer_index: 2,
        explanation:
          'Không khí ẩm bốc lên gặp lạnh ngưng tụ làm mưa tăng theo độ cao; nhưng vượt qua mực mưa cực đại (thường 1.500–2.000 m), độ ẩm đã rơi xuống gần hết nên càng lên đỉnh cao mưa càng giảm.',
      },
    ],
  },

  {
    id: 'dia-li-10-el-nino-la-nina-enso',
    subject: 'dia_li',
    title: 'Dao động Nam bán cầu ENSO: El Niño – La Niña và tác động tới Việt Nam',
    grade: 10,
    chapter: 'Khí quyển & Thủy quyển – Tương tác biển – khí quyển',
    difficulty: 'nang_cao',
    engine_type: 'geo_earth_climate_3d',
    scene: 'ocean_tides',
    summary:
      'Mô phỏng hoàn lưu Walker trên Thái Bình Dương xích đạo, chỉ số chuẩn sai nhiệt độ mặt nước biển Niño 3.4 (ONI) và hệ quả trái ngược giữa El Niño (hạn hán, xâm nhập mặn ở VN) với La Niña (mưa bão dồn dập, lũ lụt miền Trung).',
    tags: ['ENSO', 'El Niño', 'La Niña', 'hoàn lưu Walker', 'hạn hán', 'Địa lí 10'],
    estimated_minutes: 14,
    preset_params: [
      {
        key: 'oni_anom',
        label: 'Chỉ số chuẩn sai nhiệt biển Niño 3.4 (ONI)',
        unit: '°C',
        min: -2.5,
        max: 2.5,
        step: 0.25,
        default: 0,
        kind: 'range',
      },
      {
        key: 'trade_boost',
        label: 'Cường độ gió Tín phong Đông Thái Bình Dương',
        unit: '%',
        min: 40,
        max: 150,
        step: 10,
        default: 100,
        kind: 'range',
      },
      {
        key: 'vn_region_sel',
        label: 'Khu vực Việt Nam theo dõi tác động',
        min: 0,
        max: 2,
        step: 1,
        default: 1,
        kind: 'select',
        options: [
          { value: 0, label: 'Bắc Bộ' },
          { value: 1, label: 'Trung Bộ & Tây Nguyên' },
          { value: 2, label: 'Nam Bộ & ĐBSCL' },
        ],
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Tăng chỉ số ONI lên >= +1,75°C (kịch bản El Niño mạnh như 2015–2016, 2023–2024) và giảm gió Tín phong xuống <= 60% để thấy hụt lượng mưa nghiêm trọng ở Việt Nam.',
        check: { param: 'oni_anom', op: 'gte', value: 1.75 },
        hint: 'Kéo chỉ số ONI lên từ +1,75°C trở lên.',
      },
      {
        id: 's2',
        instruction:
          'Đưa chỉ số ONI xuống <= -1,5°C (La Niña mạnh như cuối 2020) để quan sát lượng mưa miền Trung tăng vượt chuẩn và số cơn bão Biển Đông gia tăng.',
        check: { param: 'oni_anom', op: 'lte', value: -1.5 },
        hint: 'Kéo chỉ số ONI xuống từ -1,5°C trở xuống.',
      },
      {
        id: 's3',
        instruction:
          'Chọn khu vực "Nam Bộ & ĐBSCL" khi ONI dương để so sánh nguy cơ hạn mặn và độ sâu tầng hòa trộn nước ấm phía Tây Thái Bình Dương.',
        check: { param: 'vn_region_sel', op: 'eq', value: 2 },
        hint: 'Chọn "Nam Bộ & ĐBSCL" trong mục khu vực theo dõi.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Ngưỡng phân loại pha ENSO (NOAA ONI)',
          latex: '\\text{El Ni\\~no: } \\text{ONI} \\ge +0{,}5^\\circ\\text{C}, \\qquad \\text{La Ni\\~na: } \\text{ONI} \\le -0{,}5^\\circ\\text{C}',
        },
        {
          label: 'Chuẩn sai lượng mưa ước tính ở Việt Nam theo ONI',
          latex: '\\Delta R_{\\text{VN}} \\approx -k_{\\text{vùng}} \\cdot \\text{ONI}\\;(\\%)',
        },
      ],
      readouts: [
        {
          label: 'Chuẩn sai lượng mưa tại khu vực VN',
          expr: '-(10 * step(0.5 - abs(vn_region_sel - 0)) + 16 * step(0.5 - abs(vn_region_sel - 1)) + 14 * step(0.5 - abs(vn_region_sel - 2))) * oni_anom',
          unit: '%',
          precision: 1,
        },
        {
          label: 'Nhiệt độ nước mặt Đông TBD (Peru)',
          expr: '22.5 + 1.3 * oni_anom - 0.02 * (trade_boost - 100)',
          unit: '°C',
          precision: 1,
        },
        {
          label: 'Số cơn bão/ATNĐ trung bình Biển Đông',
          expr: 'clamp(11.5 - 1.8 * oni_anom, 5, 18)',
          unit: 'cơn/năm',
          precision: 1,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Nhiệt độ mặt biển (°C) dọc Xích đạo từ Tây (120°Đ) sang Đông TBD (80°T)',
        x_label: 'Kinh độ quy đổi (0: Indonesia/VN → 100: Bờ Peru)',
        y_label: 'Nhiệt độ mặt biển (°C)',
        x_min: 0,
        x_max: 100,
        samples: 30,
        series: [
          {
            name: 'SST hiện tại (°C)',
            expr: '29.5 - 0.07 * x + oni_anom * (0.018 * x - 0.35)',
            color: '#EF4444',
          },
          {
            name: 'Trung bình nhiều năm (°C)',
            expr: '29.5 - 0.07 * x',
            color: '#94A3B8',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-22',
        question: 'Trong những năm xảy ra hiện tượng El Niño mạnh, thời tiết – khí hậu Việt Nam thường có xu thế nổi bật nào?',
        options: [
          'Nhiệt độ thấp hơn trung bình nhiều năm và mưa lũ cực lớn ở Tây Nguyên',
          'Gió mùa Đông Bắc tăng cường kéo dài suốt mùa hè',
          'Mực nước sông Mê Kông dâng cao kỷ lục gây lũ lớn trên toàn ĐBSCL',
          'Nhiệt độ trung bình cao hơn chuẩn, thiếu hụt lượng mưa, nguy cơ hạn hán và xâm nhập mặn nghiêm trọng ở Nam Bộ và Tây Nguyên',
        ],
        answer_index: 3,
        explanation:
          'El Niño làm suy yếu hoàn lưu gió Tín phong và dịch vùng đối lưu mưa ra giữa Thái Bình Dương, khiến khu vực Việt Nam thường nóng hơn, hụt mưa và gia tăng hạn hán, xâm nhập mặn.',
      },
    ],
  },

  {
    id: 'dia-li-12-bien-doi-khi-hau-nuoc-bien-dang-dbscl',
    subject: 'dia_li',
    title: 'Biến đổi khí hậu, kịch bản nước biển dâng & xâm nhập mặn ĐBSCL',
    grade: 12,
    chapter: 'Vấn đề sử dụng hợp lí tự nhiên và ứng phó BĐKH ở ĐBSCL',
    difficulty: 'nang_cao',
    engine_type: 'geo_earth_climate_3d',
    scene: 'climate_koppen',
    summary:
      'Đánh giá rủi ro ngập lụt và ranh giới độ mặn 4‰ ăn sâu vào nội đồng Đồng bằng sông Cửu Long dưới tác động kép của nước biển dâng (kịch bản Bộ TN&MT RCP4.5 / RCP8.5), sụt lún nền đất và suy giảm dòng chảy mùa khô sông Mê Kông.',
    tags: ['biến đổi khí hậu', 'nước biển dâng', 'xâm nhập mặn', 'ĐBSCL', 'Địa lí 12'],
    estimated_minutes: 15,
    preset_params: [
      {
        key: 'slr_cm',
        label: 'Mức nước biển dâng kịch bản đến 2100',
        unit: 'cm',
        min: 20,
        max: 100,
        step: 10,
        default: 50,
        kind: 'range',
      },
      {
        key: 'subsid_cm',
        label: 'Sụt lún nền đất tích lũy (khai thác nước ngầm)',
        unit: 'cm',
        min: 0,
        max: 60,
        step: 10,
        default: 20,
        kind: 'range',
      },
      {
        key: 'mekong_dry_pct',
        label: 'Lưu lượng mùa khô sông Mê Kông so với chuẩn',
        unit: '%',
        min: 50,
        max: 120,
        step: 10,
        default: 90,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Đặt nước biển dâng ở mức 100 cm (kịch bản cực đoan RCP8.5 cuối thế kỉ XXI) để xem tỉ lệ diện tích ĐBSCL có nguy cơ ngập vượt 38%.',
        check: { param: 'slr_cm', op: 'eq', value: 100 },
        hint: 'Kéo thanh trượt nước biển dâng lên 100 cm.',
      },
      {
        id: 's2',
        instruction:
          'Giảm lưu lượng mùa khô sông Mê Kông xuống <= 60% (tương đương hạn mặn lịch sử 2016/2020) để theo dõi ranh mặn 4‰ tiến sâu vào đất liền.',
        check: { param: 'mekong_dry_pct', op: 'lte', value: 60 },
        hint: 'Kéo lưu lượng mùa khô sông Mê Kông xuống <= 60%.',
      },
      {
        id: 's3',
        instruction:
          'Giảm sụt lún nền đất về 0 cm (quản lí chặt nước ngầm) để thấy hiệu quả cắt giảm đáng kể mực dâng tương đối và diện tích ngập.',
        check: { param: 'subsid_cm', op: 'eq', value: 0 },
        hint: 'Đưa sụt lún nền đất tích lũy về 0 cm.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Mực nước biển dâng tương đối',
          latex: 'H_{\\text{tương đối}} = H_{\\text{NBD}} + H_{\\text{sụt lún}} \\;(\\text{cm})',
        },
        {
          label: 'Cự li xâm nhập mặn 4‰ vào cửa sông',
          latex: 'L_{4\\text{‰}} \\approx 32 \\cdot \\left(\\frac{100}{Q_{\\text{khô}}}\\right)^{0{,}7} + 0{,}28\\,H_{\\text{tương đối}} \\;(\\text{km})',
        },
      ],
      readouts: [
        {
          label: 'Mực nước biển dâng tương đối',
          expr: 'slr_cm + subsid_cm',
          unit: 'cm',
          precision: 0,
        },
        {
          label: 'Tỉ lệ diện tích ĐBSCL nguy cơ ngập',
          expr: 'clamp(0.39 * (slr_cm + subsid_cm) + 0.0012 * pow(slr_cm + subsid_cm, 2), 2, 85)',
          unit: '%',
          precision: 1,
        },
        {
          label: 'Khoảng cách xâm nhập mặn 4‰',
          expr: '32 * pow(100 / max(40, mekong_dry_pct), 0.7) + 0.28 * (slr_cm + subsid_cm)',
          unit: 'km',
          precision: 1,
        },
      ],
      chart: {
        kind: 'area',
        title: 'Tỉ lệ diện tích ĐBSCL bị ảnh hưởng ngập (%) theo mực nước dâng tương đối',
        x_label: 'Mực nước dâng tương đối (cm)',
        y_label: 'Diện tích nguy cơ ngập (%)',
        x_min: 10,
        x_max: 160,
        samples: 30,
        series: [
          {
            name: 'Diện tích ngập (%)',
            expr: 'clamp(0.39 * x + 0.0012 * x * x, 0, 90)',
            color: '#0284C7',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-23',
        question:
          'Giải pháp thích ứng lâu dài, thuận thiên quan trọng nhất cho Đồng bằng sông Cửu Long trước nước biển dâng và xâm nhập mặn (Nghị quyết 120/CP) là gì?',
        options: [
          'Đắp đê bê tông khép kín toàn bộ đường bờ và trồng độc canh 3 vụ lúa mọi nơi',
          'Chuyển đổi cơ cấu sản xuất linh hoạt theo 3 vùng sinh thái (ngọt – lợ – mặn), phục hồi rừng ngập mặn và hạn chế khai thác nước ngầm gây sụt lún',
          'Di dời toàn bộ dân cư Đồng bằng sông Cửu Long lên miền núi phía Bắc',
          'Tăng cường khai thác cát sông và nước ngầm để lấy nước ngọt rửa mặn',
        ],
        answer_index: 1,
        explanation:
          'Chiến lược "thuận thiên" coi nước lợ – nước mặn cũng là tài nguyên, phân vùng sinh thái hợp lí (lúa – tôm, cây ăn quả, rừng ngập mặn) đi đôi kiểm soát khai thác nước ngầm chống sụt lún.',
      },
    ],
  },

  {
    id: 'dia-li-12-bao-nhiet-doi-bien-dong',
    subject: 'dia_li',
    title: 'Bão nhiệt đới trên Biển Đông: Cấu trúc xoáy thuận và quy luật mùa bão',
    grade: 12,
    chapter: 'Thiên tai và phòng chống thiên tai ở Việt Nam',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'climate_koppen',
    summary:
      'Khảo sát điều kiện hình thành bão nhiệt đới (nhiệt độ mặt biển >= 26,5°C, vĩ độ >= 5°), cấu trúc gió mắt bão – thành mắt bão và quy luật mùa bão Việt Nam chậm dần từ Bắc (tháng 7–8) vào Trung Bộ (tháng 9–11) tới Nam Bộ (tháng 11–12).',
    tags: ['bão Biển Đông', 'xoáy thuận nhiệt đới', 'mắt bão', 'thiên tai', 'Địa lí 12'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'sea_temp',
        label: 'Nhiệt độ mặt nước Biển Đông (SST)',
        unit: '°C',
        min: 24,
        max: 31.5,
        step: 0.5,
        default: 29,
        kind: 'range',
      },
      {
        key: 'eye_pressure',
        label: 'Khí áp tâm bão',
        unit: 'hPa',
        min: 900,
        max: 1005,
        step: 5,
        default: 965,
        kind: 'range',
      },
      {
        key: 'eye_radius',
        label: 'Bán kính thành mắt bão Rmax',
        unit: 'km',
        min: 15,
        max: 75,
        step: 5,
        default: 35,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Hạ khí áp tâm bão xuống <= 925 hPa (tương đương siêu bão Yagi 2024 cấp 16–17) để quan sát tốc độ gió cực đại gần thành mắt bão vượt 190 km/h.',
        check: { param: 'eye_pressure', op: 'lte', value: 925 },
        hint: 'Kéo thanh trượt khí áp tâm bão xuống <= 925 hPa.',
      },
      {
        id: 's2',
        instruction:
          'Hạ nhiệt độ mặt biển xuống <= 25,5°C để kiểm tra chỉ số tiềm năng nhiệt đại dương giảm về 0 (bão suy yếu nhanh khi đi vào vùng biển lạnh hoặc vào đất liền).',
        check: { param: 'sea_temp', op: 'lte', value: 25.5 },
        hint: 'Kéo nhiệt độ mặt nước Biển Đông xuống <= 25,5°C.',
      },
      {
        id: 's3',
        instruction:
          'Quan sát đồ thị phân bố tốc độ gió theo bán kính r: trong lòng mắt bão gió lặng, đạt cực đại ngay tại thành mắt bão Rmax rồi giảm dần ra rìa.',
        hint: 'Thay đổi bán kính thành mắt bão Rmax và quan sát vị trí đỉnh gió trên đồ thị.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Vận tốc gió cực đại theo chênh áp tâm bão (Atkinson–Holliday)',
          latex: 'V_{\\max} \\approx 3{,}44\\,(1010 - P_c)^{0{,}644} \\times 3{,}6 \\;(\\text{km/h})',
        },
        {
          label: 'Phân bố tốc độ gió Rankine theo bán kính r',
          latex: 'V(r) = V_{\\max}\\cdot\\frac{2(r/R_{\\max})}{1 + (r/R_{\\max})^2}',
        },
      ],
      readouts: [
        {
          label: 'Gió mạnh nhất gần tâm bão',
          expr: '12.4 * pow(max(1, 1010 - eye_pressure), 0.644)',
          unit: 'km/h',
          precision: 0,
        },
        {
          label: 'Cấp gió Beaufort ước tính',
          expr: 'clamp(round(pow(max(1, 12.4 * pow(max(1, 1010 - eye_pressure), 0.644)) / 3.01, 0.667)), 1, 17)',
          unit: 'cấp',
          precision: 0,
        },
        {
          label: 'Năng lượng nhiệt biển cấp bão (vượt 26,5°C)',
          expr: 'max(0, (sea_temp - 26.5) * 28)',
          unit: 'kJ/cm²',
          precision: 1,
        },
      ],
      chart: {
        kind: 'area',
        title: 'Phân bố tốc độ gió (km/h) từ tâm mắt bão ra bán kính 250 km',
        x_label: 'Khoảng cách từ tâm bão r (km)',
        y_label: 'Tốc độ gió (km/h)',
        x_min: 0,
        x_max: 250,
        samples: 40,
        series: [
          {
            name: 'Tốc độ gió V(r) (km/h)',
            expr: '12.4 * pow(max(1, 1010 - eye_pressure), 0.644) * (2 * (x / max(5, eye_radius))) / (1 + pow(x / max(5, eye_radius), 2))',
            color: '#6366F1',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-24',
        question: 'Mùa bão ở Việt Nam diễn biến theo quy luật không gian và thời gian như thế nào?',
        options: [
          'Tập trung mạnh nhất vào tháng 1–3 ở miền Bắc và kết thúc ở miền Nam vào tháng 5',
          'Chậm dần từ Bắc vào Nam: Bắc Bộ tập trung tháng 7–8, Bắc Trung Bộ tháng 9, Trung và Nam Trung Bộ tháng 10–11',
          'Chỉ xảy ra duy nhất ở Đồng bằng sông Cửu Long vào mùa khô',
          'Xảy ra đồng đều tất cả 12 tháng trên cả nước',
        ],
        answer_index: 1,
        explanation:
          'Do sự lùi dần về phía Nam của dải hội tụ nhiệt đới và biến động hoàn lưu gió mùa, mùa bão nước ta dịch chuyển chậm dần từ Bắc vào Nam từ tháng 6 đến tháng 12.',
      },
    ],
  },

  {
    id: 'dia-li-12-thien-nhien-nhiet-doi-am-gio-mua-vn',
    subject: 'dia_li',
    title: 'Thiên nhiên nhiệt đới ẩm gió mùa Việt Nam: Nhiệt, ẩm và cân bằng ẩm',
    grade: 12,
    chapter: 'Thiên nhiên nhiệt đới ẩm gió mùa',
    difficulty: 'co_ban',
    engine_type: 'geo_earth_climate_3d',
    scene: 'climate_koppen',
    summary:
      'Kiểm chứng 3 chỉ tiêu đặc trưng của khí hậu nhiệt đới ẩm gió mùa Việt Nam tại các trạm chuẩn (Hà Nội, Huế, TP. Hồ Chí Minh): nhiệt độ trung bình năm >20°C, lượng mưa 1.500–2.000 mm, độ ẩm >80% và cân bằng ẩm luôn dương.',
    tags: ['nhiệt đới ẩm gió mùa', 'cân bằng ẩm', 'Hà Nội', 'Huế', 'TP.HCM', 'Địa lí 12'],
    estimated_minutes: 11,
    preset_params: [
      {
        key: 'vn_station',
        label: 'Trạm khí tượng tiêu biểu',
        min: 0,
        max: 2,
        step: 1,
        default: 0,
        kind: 'select',
        options: [
          { value: 0, label: 'Hà Nội (21°B – Mùa đông lạnh)' },
          { value: 1, label: 'Huế (16°B – Mưa thu đông lớn)' },
          { value: 2, label: 'TP. Hồ Chí Minh (10°45′B – Nóng quanh năm)' },
        ],
      },
      {
        key: 'rain_shift_pct',
        label: 'Biến động lượng mưa năm',
        unit: '%',
        min: -25,
        max: 25,
        step: 5,
        default: 0,
        kind: 'range',
      },
      {
        key: 'evap_shift_pct',
        label: 'Biến động lượng bốc hơi năm',
        unit: '%',
        min: -15,
        max: 25,
        step: 5,
        default: 0,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Chọn trạm Huế (16°B) để ghi nhận lượng mưa năm rất lớn (~2.868 mm) và cân bằng ẩm dương cao nhất trong 3 trạm nhờ đón gió mùa Đông Bắc qua Biển Đông và dải hội tụ nhiệt đới.',
        check: { param: 'vn_station', op: 'eq', value: 1 },
        hint: 'Chọn "Huế (16°B – Mưa thu đông lớn)".',
      },
      {
        id: 's2',
        instruction:
          'Chuyển sang TP. Hồ Chí Minh để so sánh lượng bốc hơi lớn hơn Hà Nội nhưng cân bằng ẩm vẫn dương rõ rệt (~+240 mm) và nhiệt độ trung bình ~27,1°C.',
        check: { param: 'vn_station', op: 'eq', value: 2 },
        hint: 'Chọn "TP. Hồ Chí Minh".',
      },
      {
        id: 's3',
        instruction:
          'Giảm lượng mưa -20% và tăng bốc hơi +20% để thử kịch bản năm khô hạn cực đoan khiến cân bằng ẩm tiến về âm.',
        check: { param: 'evap_shift_pct', op: 'gte', value: 20 },
        hint: 'Kéo biến động lượng bốc hơi năm lên >= +20%.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Phương trình cân bằng ẩm địa lí',
          latex: '\\text{CBA} = P_{\\text{mưa}} - E_{\\text{bốc hơi}} \\;(\\text{mm/năm})',
        },
        {
          label: 'Tổng nhiệt hoạt động năm',
          latex: '\\Sigma T \\approx 365 \\cdot T_{\\text{tb}} \\;(^\\circ\\text{C})',
        },
      ],
      readouts: [
        {
          label: 'Nhiệt độ trung bình năm',
          expr: '23.5 * step(0.5 - abs(vn_station - 0)) + 25.1 * step(0.5 - abs(vn_station - 1)) + 27.1 * step(0.5 - abs(vn_station - 2))',
          unit: '°C',
          precision: 1,
        },
        {
          label: 'Lượng mưa trung bình năm',
          expr: '(1 + rain_shift_pct / 100) * (1676 * step(0.5 - abs(vn_station - 0)) + 2868 * step(0.5 - abs(vn_station - 1)) + 1931 * step(0.5 - abs(vn_station - 2)))',
          unit: 'mm',
          precision: 0,
        },
        {
          label: 'Lượng bốc hơi năm',
          expr: '(1 + evap_shift_pct / 100) * (989 * step(0.5 - abs(vn_station - 0)) + 1000 * step(0.5 - abs(vn_station - 1)) + 1686 * step(0.5 - abs(vn_station - 2)))',
          unit: 'mm',
          precision: 0,
        },
        {
          label: 'Cân bằng ẩm năm (Mưa − Bốc hơi)',
          expr: '(1 + rain_shift_pct / 100) * (1676 * step(0.5 - abs(vn_station - 0)) + 2868 * step(0.5 - abs(vn_station - 1)) + 1931 * step(0.5 - abs(vn_station - 2))) - (1 + evap_shift_pct / 100) * (989 * step(0.5 - abs(vn_station - 0)) + 1000 * step(0.5 - abs(vn_station - 1)) + 1686 * step(0.5 - abs(vn_station - 2)))',
          unit: 'mm',
          precision: 0,
        },
      ],
      chart: {
        kind: 'bar',
        title: 'So sánh Mưa – Bốc hơi – Cân bằng ẩm (mm) tại trạm đang chọn',
        x_label: 'Chỉ tiêu khí hậu',
        y_label: 'Giá trị (mm/năm)',
        bars: [
          {
            label: 'Lượng mưa',
            expr: '(1 + rain_shift_pct / 100) * (1676 * step(0.5 - abs(vn_station - 0)) + 2868 * step(0.5 - abs(vn_station - 1)) + 1931 * step(0.5 - abs(vn_station - 2)))',
            color: '#0EA5E9',
          },
          {
            label: 'Bốc hơi',
            expr: '(1 + evap_shift_pct / 100) * (989 * step(0.5 - abs(vn_station - 0)) + 1000 * step(0.5 - abs(vn_station - 1)) + 1686 * step(0.5 - abs(vn_station - 2)))',
            color: '#F59E0B',
          },
          {
            label: 'Cân bằng ẩm',
            expr: '(1 + rain_shift_pct / 100) * (1676 * step(0.5 - abs(vn_station - 0)) + 2868 * step(0.5 - abs(vn_station - 1)) + 1931 * step(0.5 - abs(vn_station - 2))) - (1 + evap_shift_pct / 100) * (989 * step(0.5 - abs(vn_station - 0)) + 1000 * step(0.5 - abs(vn_station - 1)) + 1686 * step(0.5 - abs(vn_station - 2)))',
            color: '#10B981',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-25',
        question:
          'Nhân tố nào giúp Việt Nam không bị khô hạn như các nước cùng vĩ độ ở Tây Á hay Bắc Phi mà có khí hậu ẩm, mưa nhiều và cân bằng ẩm luôn dương?',
        options: [
          'Nằm hoàn toàn ở bán cầu Nam gần Nam Cực',
          'Toàn bộ lãnh thổ có độ cao trên 3.000 m so với mực nước biển',
          'Nằm trong vùng ảnh hưởng quanh năm của dòng biển lạnh ven bờ',
          'Nằm tiếp giáp Biển Đông rộng lớn giàu nguồn nhiệt ẩm kết hợp hoạt động của các khối khí gió mùa qua biển',
        ],
        answer_index: 3,
        explanation:
          'Biển Đông là nguồn dự trữ nhiệt ẩm khổng lồ làm biến tính các khối khí đi qua, mang lại lượng mưa lớn (1.500–2.000 mm/năm) và độ ẩm không khí trên 80%.',
      },
    ],
  },

  {
    id: 'dia-li-12-phan-hoa-thien-nhien-bac-nam-dong-tay-vn',
    subject: 'dia_li',
    title: 'Phân hóa thiên nhiên Việt Nam theo chiều Bắc – Nam và Đông – Tây',
    grade: 12,
    chapter: 'Thiên nhiên phân hóa đa dạng',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'vn_regions',
    summary:
      'Phân tích ranh giới khí hậu dãy Bạch Mã (16°B) chia phần lãnh thổ phía Bắc (có mùa đông lạnh, biên độ nhiệt năm lớn) với phía Nam (cận xích đạo nóng quanh năm) và sự đối lập Đông – Tây Trường Sơn, Đông Bắc – Tây Bắc.',
    tags: ['phân hóa Bắc Nam', 'dãy Bạch Mã', 'Đông Tây', 'khí hậu Việt Nam', 'Địa lí 12'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'vn_lat',
        label: 'Vĩ độ địa điểm Việt Nam (Cà Mau 9°B → Lạng Sơn 22°B)',
        unit: '°B',
        min: 9,
        max: 23,
        step: 1,
        default: 16,
        kind: 'range',
      },
      {
        key: 'ts_side',
        label: 'Vị trí so với dãy Trường Sơn',
        min: 0,
        max: 1,
        step: 1,
        default: 0,
        kind: 'select',
        options: [
          { value: 0, label: 'Đông Trường Sơn (Duyên hải Trung Bộ)' },
          { value: 1, label: 'Tây Trường Sơn (Tây Nguyên – Nam Bộ)' },
        ],
      },
      {
        key: 'winter_surge',
        label: 'Cường độ gió mùa Đông Bắc',
        unit: 'lần',
        min: 0.6,
        max: 1.4,
        step: 0.2,
        default: 1.0,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Kéo vĩ độ lên >= 21°B (miền Bắc – Hà Nội/Lạng Sơn) để thấy nhiệt độ tháng 1 giảm sâu dưới 17°C và biên độ nhiệt năm tăng vượt 12°C.',
        check: { param: 'vn_lat', op: 'gte', value: 21 },
        hint: 'Kéo vĩ độ lên từ 21°B trở lên.',
      },
      {
        id: 's2',
        instruction:
          'Kéo vĩ độ xuống <= 11°B (miền Nam – TP.HCM/Cần Thơ) để kiểm chứng thiên nhiên cận xích đạo: tháng lạnh nhất vẫn > 25°C, biên độ nhiệt năm nhỏ (< 4°C).',
        check: { param: 'vn_lat', op: 'lte', value: 11 },
        hint: 'Kéo vĩ độ xuống <= 11°B.',
      },
      {
        id: 's3',
        instruction:
          'Chuyển sang "Tây Trường Sơn (Tây Nguyên – Nam Bộ)" để đối chiếu sự lệch pha mùa mưa (Tây Trường Sơn mưa hạ tháng 5–10; Đông Trường Sơn mưa thu đông tháng 9–12).',
        check: { param: 'ts_side', op: 'eq', value: 1 },
        hint: 'Chọn tùy chọn "Tây Trường Sơn".',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Biến thiên nhiệt độ tháng 1 theo vĩ độ Việt Nam',
          latex: 'T_{\\text{T1}}(\\varphi) \\approx 26{,}5 - 0{,}65\\,k_{\\text{ĐB}}\\max(0,\\varphi - 11) - 0{,}35\\,k_{\\text{ĐB}}\\max(0,\\varphi - 16)',
        },
        {
          label: 'Biên độ nhiệt năm theo vĩ độ',
          latex: '\\Delta T_{\\text{năm}}(\\varphi) = T_{\\text{T7}}(\\varphi) - T_{\\text{T1}}(\\varphi)',
        },
      ],
      readouts: [
        {
          label: 'Nhiệt độ trung bình tháng 1',
          expr: '26.5 - 0.65 * winter_surge * max(0, vn_lat - 11) - 0.35 * winter_surge * max(0, vn_lat - 16)',
          unit: '°C',
          precision: 1,
        },
        {
          label: 'Nhiệt độ trung bình tháng 7',
          expr: '27.5 + 0.14 * (vn_lat - 9)',
          unit: '°C',
          precision: 1,
        },
        {
          label: 'Biên độ nhiệt năm',
          expr: '(27.5 + 0.14 * (vn_lat - 9)) - (26.5 - 0.65 * winter_surge * max(0, vn_lat - 11) - 0.35 * winter_surge * max(0, vn_lat - 16))',
          unit: '°C',
          precision: 1,
        },
        {
          label: 'Tháng đỉnh mưa cực đại (Đông vs Tây Trường Sơn)',
          expr: '10.5 * (1 - ts_side) + 8.0 * ts_side',
          unit: 'tháng',
          precision: 1,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Nhiệt độ tháng 1 và tháng 7 dọc chiều dài Bắc – Nam Việt Nam (9°B–23°B)',
        x_label: 'Vĩ độ (°B)',
        y_label: 'Nhiệt độ (°C)',
        x_min: 9,
        x_max: 23,
        samples: 28,
        series: [
          {
            name: 'Nhiệt độ tháng 7 (°C)',
            expr: '27.5 + 0.14 * (x - 9)',
            color: '#EF4444',
          },
          {
            name: 'Nhiệt độ tháng 1 (°C)',
            expr: '26.5 - 0.65 * winter_surge * max(0, x - 11) - 0.35 * winter_surge * max(0, x - 16)',
            color: '#0EA5E9',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-26',
        question:
          'Ranh giới tự nhiên quan trọng nhất phân chia phần lãnh thổ phía Bắc (khí hậu nhiệt đới ẩm gió mùa có mùa đông lạnh) và phần lãnh thổ phía Nam (khí hậu cận xích đạo gió mùa) của Việt Nam là gì?',
        options: ['Dãy Hoàng Liên Sơn', 'Dãy Hoành Sơn', 'Dãy Bạch Mã (vĩ tuyến 16°B)', 'Sông Tiền'],
        answer_index: 2,
        explanation:
          'Dãy Bạch Mã chạy ngang ra sát biển ở khoảng vĩ tuyến 16°B chặn hầu hết các đợt gió mùa Đông Bắc suy yếu, trở thành ranh giới phân hóa thiên nhiên Bắc – Nam rõ rệt.',
      },
    ],
  },

  {
    id: 'dia-li-12-phan-hoa-theo-dai-cao-phan-xi-pang',
    subject: 'dia_li',
    title: 'Phân hóa thiên nhiên theo độ cao: Ba đai cao ở đỉnh Phan Xi Păng',
    grade: 12,
    chapter: 'Thiên nhiên phân hóa đa dạng – Ba đai cao',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'terrain_profile',
    summary:
      'Khảo sát sự thay đổi nhiệt độ, thổ nhưỡng và sinh vật từ chân núi lên đỉnh Phan Xi Păng (3.143 m) qua đầy đủ 3 đai cao của Việt Nam: đai nhiệt đới gió mùa (<600–700 m), đai cận nhiệt đới gió mùa trên núi (600–2.600 m) và đai ôn đới gió mùa trên núi (>2.600 m).',
    tags: ['đai cao', 'Phan Xi Păng', 'đất mùn thô', 'đỗ quyên', 'lãnh sam', 'Địa lí 12'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'alt_m',
        label: 'Độ cao trên sườn Phan Xi Păng',
        unit: 'm',
        min: 140,
        max: 3140,
        step: 100,
        default: 440,
        kind: 'range',
      },
      {
        key: 'season_mode',
        label: 'Mùa khảo sát tại Lào Cai',
        min: 0,
        max: 1,
        step: 1,
        default: 0,
        kind: 'select',
        options: [
          { value: 0, label: 'Mùa hạ (chân núi 28°C)' },
          { value: 1, label: 'Mùa đông (chân núi 16°C)' },
        ],
      },
      {
        key: 'region_north',
        label: 'So sánh ranh giới đai 1 (0: Miền Nam 950m, 1: Miền Bắc 650m)',
        min: 0,
        max: 1,
        step: 1,
        default: 1,
        kind: 'toggle',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Leo lên độ cao 1.600 m (thị xã Sa Pa, thuộc đai cận nhiệt đới gió mùa trên núi) để thấy nhiệt độ mát mẻ và xuất hiện rừng lá rộng – lá kim cận nhiệt trên đất feralit có mùn.',
        check: { param: 'alt_m', op: 'approx', value: 1600, tolerance: 200 },
        hint: 'Kéo độ cao lên khoảng 1.400–1.800 m.',
      },
      {
        id: 's2',
        instruction:
          'Tiếp tục lên độ cao >= 2.700 m (đai ôn đới gió mùa trên núi, chỉ có ở Hoàng Liên Sơn) nơi nhiệt độ quanh năm dưới 15°C và xuất hiện đỗ quyên, lãnh sam, thiết sam trên đất mùn thô.',
        check: { param: 'alt_m', op: 'gte', value: 2700 },
        hint: 'Kéo độ cao trên sườn Phan Xi Păng lên >= 2.700 m.',
      },
      {
        id: 's3',
        instruction:
          'Chuyển sang "Mùa đông (chân núi 16°C)" ở đỉnh trên 2.700 m để kiểm tra nhiệt độ giảm xuống âm độ gây băng giá/tuyết rơi.',
        check: { param: 'season_mode', op: 'eq', value: 1 },
        hint: 'Chọn mùa khảo sát là "Mùa đông".',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Gradient nhiệt độ theo độ cao',
          latex: 'T(z) = T_0 - 0{,}6\\,\\frac{z}{100} \\;(^\\circ\\text{C})',
        },
        {
          label: 'Áp suất khí quyển theo độ cao (công thức khí áp)',
          latex: 'P(z) = 1013{,}25\\exp\\!\\left(-\\frac{z}{8400}\\right)\\;(\\text{hPa})',
        },
      ],
      readouts: [
        {
          label: 'Nhiệt độ tại độ cao z',
          expr: '(28 * (1 - season_mode) + 16 * season_mode) - 0.006 * alt_m',
          unit: '°C',
          precision: 1,
        },
        {
          label: 'Áp suất khí quyển tại độ cao z',
          expr: '1013.25 * exp(-alt_m / 8400)',
          unit: 'hPa',
          precision: 0,
        },
        {
          label: 'Hàm lượng mùn hữu cơ đất ước tính',
          expr: 'clamp(2.2 + 0.0038 * alt_m, 2, 15)',
          unit: '%',
          precision: 1,
        },
        {
          label: 'Số thứ tự đai cao (1:NĐ, 2:Cận NĐ, 3:Ôn đới)',
          expr: '1 + step(alt_m - (950 - 300 * region_north)) + step(alt_m - 2600)',
          unit: 'đai',
          precision: 0,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Biến thiên nhiệt độ (°C) từ chân núi lên đỉnh Phan Xi Păng (3.143 m)',
        x_label: 'Độ cao (m)',
        y_label: 'Nhiệt độ (°C)',
        x_min: 0,
        x_max: 3140,
        samples: 32,
        series: [
          {
            name: 'Nhiệt độ mùa hạ (°C)',
            expr: '28 - 0.006 * x',
            color: '#F97316',
          },
          {
            name: 'Nhiệt độ mùa đông (°C)',
            expr: '16 - 0.006 * x',
            color: '#38BDF8',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-27',
        question: 'Đai ôn đới gió mùa trên núi (độ cao từ 2.600 m trở lên) ở Việt Nam chỉ xuất hiện ở dãy núi nào?',
        options: [
          'Dãy Trường Sơn Nam',
          'Dãy Bạch Mã',
          'Dãy Hoàng Liên Sơn',
          'Cánh cung Đông Triều',
        ],
        answer_index: 2,
        explanation:
          'Chỉ có dãy Hoàng Liên Sơn ở Tây Bắc mới có đỉnh và sống núi vượt độ cao 2.600 m (đỉnh Phan Xi Păng 3.143 m), tạo nên đầy đủ cả 3 đai cao khí hậu – sinh vật.',
      },
    ],
  },

  // =========================================================================
  // NHÓM 4: THỦY QUYỂN & BIỂN ĐÔNG (28–33)
  // =========================================================================
  {
    id: 'dia-li-10-thuy-trieu-trieu-cuong-hon-dau',
    subject: 'dia_li',
    title: 'Thủy triều: Triều cường, triều kém và nhật triều đều Hòn Dáu',
    grade: 10,
    chapter: 'Thủy quyển – Sóng, thủy triều và dòng biển',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'ocean_tides',
    summary:
      'Mô phỏng lực hấp dẫn tổng hợp của Mặt Trăng và Mặt Trời tạo nên chu kì triều cường (ngày Sóc/Vọng, thẳng hàng) và triều kém (ngày Trăng khuyết, vuông góc), đồng thời so sánh chế độ nhật triều đều ở Hòn Dáu (Hải Phòng) với bán nhật triều ven biển Nam Bộ.',
    tags: ['thủy triều', 'triều cường', 'triều kém', 'Hòn Dáu', 'nhật triều', 'Địa lí 10'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'moon_phase_deg',
        label: 'Góc pha Mặt Trăng – Mặt Trời (0°/180°: Cường, 90°: Kém)',
        unit: '°',
        min: 0,
        max: 360,
        step: 15,
        default: 90,
        kind: 'range',
      },
      {
        key: 'tide_regime',
        label: 'Chế độ thủy triều bờ biển VN',
        min: 0,
        max: 1,
        step: 1,
        default: 0,
        kind: 'select',
        options: [
          { value: 0, label: 'Nhật triều đều (Hòn Dáu – vịnh Bắc Bộ)' },
          { value: 1, label: 'Bán nhật triều không đều (Vũng Tàu – TP.HCM)' },
        ],
      },
      {
        key: 'base_amp_m',
        label: 'Biên độ triều Mặt Trăng cơ sở',
        unit: 'm',
        min: 0.6,
        max: 2.0,
        step: 0.2,
        default: 1.2,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Đưa góc pha Mặt Trăng – Mặt Trời về 0° (hoặc 180°, ngày mùng 1 hoặc ngày rằm) để tái hiện hiện tượng Triều cường khi lực hút Mặt Trăng và Mặt Trời cộng hưởng.',
        check: { param: 'moon_phase_deg', op: 'eq', value: 0 },
        hint: 'Kéo thanh trượt góc pha về 0°.',
      },
      {
        id: 's2',
        instruction:
          'Chuyển sang chế độ "Bán nhật triều không đều (Vũng Tàu – TP.HCM)" để thấy trong 24 giờ có 2 lần triều lên và 2 lần triều xuống.',
        check: { param: 'tide_regime', op: 'eq', value: 1 },
        hint: 'Chọn chế độ "Bán nhật triều không đều".',
      },
      {
        id: 's3',
        instruction:
          'So sánh đồ thị dao động mực nước 24 giờ khi góc pha là 0° (triều cường) và 90° (triều kém): biên độ triều cường lớn gấp ~2,7 lần triều kém.',
        check: { param: 'base_amp_m', op: 'gte', value: 1.6 },
        hint: 'Tăng biên độ triều Mặt Trăng cơ sở lên >= 1,6 m.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Biên độ triều tổng hợp theo góc pha θ (F_Mặt Trời ≈ 0,46 F_Mặt Trăng)',
          latex: 'A(\\theta) = A_M\\sqrt{1 + 0{,}46^2 + 2(0{,}46)\\cos(2\\theta)}',
        },
        {
          label: 'Dao động mực nước thủy triều trong ngày',
          latex: 'h(t) = A(\\theta)\\left[(1-\\beta)\\cos\\!\\left(\\frac{2\\pi t}{24{,}8}\\right) + \\beta\\cos\\!\\left(\\frac{2\\pi t}{12{,}4}\\right)\\right]',
        },
      ],
      readouts: [
        {
          label: 'Biên độ triều tổng hợp',
          expr: 'base_amp_m * sqrt(max(0.01, 1.2116 + 0.92 * cos(rad(2 * moon_phase_deg))))',
          unit: 'm',
          precision: 2,
        },
        {
          label: 'Độ lớn triều (Đỉnh – Chân triều)',
          expr: '2 * base_amp_m * sqrt(max(0.01, 1.2116 + 0.92 * cos(rad(2 * moon_phase_deg))))',
          unit: 'm',
          precision: 2,
        },
        {
          label: 'Số lần đỉnh triều trong 1 ngày',
          expr: '1 + tide_regime',
          unit: 'lần/ngày',
          precision: 0,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Đường biểu diễn mực nước thủy triều trong 24 giờ',
        x_label: 'Thời gian trong ngày (giờ)',
        y_label: 'Mực nước so với trung bình (m)',
        x_min: 0,
        x_max: 24,
        samples: 48,
        series: [
          {
            name: 'Mực nước triều (m)',
            expr: 'base_amp_m * sqrt(max(0.01, 1.2116 + 0.92 * cos(rad(2 * moon_phase_deg)))) * ((1 - 0.72 * tide_regime) * cos(2 * pi * x / 24.84) + 0.72 * tide_regime * cos(2 * pi * x / 12.42))',
            color: '#0284C7',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-28',
        question: 'Dao động thủy triều lớn nhất trong tháng (triều cường) xảy ra khi nào?',
        options: [
          'Khi Mặt Trăng, Trái Đất và Mặt Trời nằm vuông góc nhau (ngày Trăng khuyết)',
          'Khi Mặt Trăng, Trái Đất và Mặt Trời nằm thẳng hàng nhau (ngày không trăng và ngày trăng tròn)',
          'Chỉ xảy ra duy nhất vào ngày Đông chí hằng năm',
          'Khi gió mùa Đông Bắc thổi yếu nhất',
        ],
        answer_index: 1,
        explanation:
          'Vào ngày không trăng (Sóc) và trăng tròn (Vọng), Mặt Trăng – Trái Đất – Mặt Trời thẳng hàng nên lực hút gây triều cộng hưởng tạo triều cường lớn nhất.',
      },
    ],
  },

  {
    id: 'dia-li-7-hai-luu-dai-duong-kuroshio-gulf-stream',
    subject: 'dia_li',
    title: 'Hải lưu đại dương: Dòng nóng Kuroshio, Gulf Stream và khí hậu ven bờ',
    grade: 7,
    chapter: 'Thiên nhiên các châu lục – Ảnh hưởng của dòng biển tới khí hậu',
    difficulty: 'co_ban',
    engine_type: 'geo_earth_climate_3d',
    scene: 'ocean_tides',
    summary:
      'Khảo sát các vòng hoàn lưu dòng biển lớn (theo chiều kim đồng hồ ở Bắc bán cầu) và cơ chế dòng biển nóng (Gulf Stream, Kuroshio) làm ấm ẩm bờ lục địa trong khi dòng biển lạnh (Peru, Benguela) tạo hoang mạc ven biển.',
    tags: ['hải lưu', 'Gulf Stream', 'Kuroshio', 'dòng biển lạnh', 'khí hậu', 'Địa lí 7'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'current_kind',
        label: 'Dòng biển đại dương khảo sát',
        min: 0,
        max: 3,
        step: 1,
        default: 0,
        kind: 'select',
        options: [
          { value: 0, label: 'Gulf Stream / Bắc Đại Tây Dương (Nóng – Tây Âu)' },
          { value: 1, label: 'Kuroshio (Nóng – Nhật Bản)' },
          { value: 2, label: 'Humboldt / Peru (Lạnh – Hoang mạc Atacama)' },
          { value: 3, label: 'Labrador (Lạnh – Đông Canada)' },
        ],
      },
      {
        key: 'transport_sv',
        label: 'Lưu lượng vận chuyển nước biển',
        unit: 'Sv (triệu m³/s)',
        min: 10,
        max: 90,
        step: 5,
        default: 40,
        kind: 'range',
      },
      {
        key: 'coast_dist',
        label: 'Khoảng cách vào sâu trong đất liền',
        unit: 'km',
        min: 0,
        max: 600,
        step: 50,
        default: 50,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Chọn dòng biển nóng Gulf Stream và tăng lưu lượng lên >= 70 Sv để thấy nhiệt độ ven biển Tây Âu ấm hơn mức chuẩn vĩ độ tới +6 đến +8°C.',
        check: { param: 'transport_sv', op: 'gte', value: 70 },
        hint: 'Kéo lưu lượng vận chuyển nước biển lên >= 70 Sv.',
      },
      {
        id: 's2',
        instruction:
          'Chuyển sang dòng biển lạnh "Humboldt / Peru" để quan sát nhiệt độ không khí ven bờ hạ mạnh, hạn chế bốc hơi khiến lượng mưa giảm sâu (tạo hoang mạc Atacama).',
        check: { param: 'current_kind', op: 'eq', value: 2 },
        hint: 'Chọn tùy chọn "Humboldt / Peru (Lạnh)".',
      },
      {
        id: 's3',
        instruction:
          'Tăng khoảng cách vào sâu trong đất liền lên >= 400 km để nhận xét ảnh hưởng điều hòa nhiệt – ẩm của dòng biển suy giảm nhanh theo hàm mũ.',
        check: { param: 'coast_dist', op: 'gte', value: 400 },
        hint: 'Kéo khoảng cách vào sâu trong đất liền lên >= 400 km.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chuẩn sai nhiệt độ ven bờ do dòng biển',
          latex: '\\Delta T(d) = \\Delta T_0 \\cdot \\frac{Q}{40} \\cdot e^{-d/260}',
        },
        {
          label: 'Thông lượng nhiệt vận chuyển bởi hải lưu',
          latex: '\\Phi_Q = \\rho c_p Q \\Delta T_{\\text{biển}} \\;(\\text{PW})',
        },
      ],
      readouts: [
        {
          label: 'Chênh nhiệt độ khí hậu ven bờ so với chuẩn vĩ độ',
          expr: '(6.5 * step(0.5 - abs(current_kind - 0)) + 4.8 * step(0.5 - abs(current_kind - 1)) - 5.5 * step(0.5 - abs(current_kind - 2)) - 6.0 * step(0.5 - abs(current_kind - 3))) * (transport_sv / 40) * exp(-coast_dist / 260)',
          unit: '°C',
          precision: 1,
        },
        {
          label: 'Lượng mưa ven bờ ước tính',
          expr: 'clamp(900 + (650 * step(0.5 - abs(current_kind - 0)) + 900 * step(0.5 - abs(current_kind - 1)) - 820 * step(0.5 - abs(current_kind - 2)) - 350 * step(0.5 - abs(current_kind - 3))) * exp(-coast_dist / 300), 30, 2400)',
          unit: 'mm/năm',
          precision: 0,
        },
        {
          label: 'Công suất vận chuyển nhiệt đại dương',
          expr: '0.025 * transport_sv',
          unit: 'PW',
          precision: 2,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Ảnh hưởng điều hòa nhiệt độ (°C) của dòng biển giảm dần vào nội địa',
        x_label: 'Khoảng cách từ bờ biển (km)',
        y_label: 'Chuẩn sai nhiệt độ (°C)',
        x_min: 0,
        x_max: 600,
        samples: 30,
        series: [
          {
            name: 'Chuẩn sai nhiệt độ ΔT (°C)',
            expr: '(6.5 * step(0.5 - abs(current_kind - 0)) + 4.8 * step(0.5 - abs(current_kind - 1)) - 5.5 * step(0.5 - abs(current_kind - 2)) - 6.0 * step(0.5 - abs(current_kind - 3))) * (transport_sv / 40) * exp(-x / 260)',
            color: '#0EA5E9',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-29',
        question:
          'Tại sao cảng Murmansk (Nga) ở tận 69°B không bị đóng băng vào mùa đông, trong khi nhiều cảng ở bờ Đông Canada cùng vĩ độ thấp hơn lại bị đóng băng?',
        options: [
          'Do bờ Tây Âu và bán đảo Kola chịu ảnh hưởng của dòng biển nóng Bắc Đại Tây Dương (nhánh Gulf Stream), còn bờ Đông Canada chịu dòng biển lạnh Labrador',
          'Do vùng Murmansk nằm gần Xích đạo hơn Canada',
          'Do nước biển Bắc Băng Dương ngọt hoàn toàn nên không đóng băng',
          'Do gió mùa Tây Nam thổi suốt mùa đông ở Bắc Âu',
        ],
        answer_index: 0,
        explanation:
          'Nhánh dòng biển nóng Bắc Đại Tây Dương đưa khối nước ấm từ vịnh Mexico lên tận Bắc Âu giữ nhiệt độ ấm hơn chuẩn, trái ngược hoàn toàn với dòng biển lạnh Labrador làm lạnh bờ Đông Bắc Mĩ.',
      },
    ],
  },

  {
    id: 'dia-li-8-che-do-nuoc-song-hong-va-song-me-kong',
    subject: 'dia_li',
    title: 'So sánh chế độ nước sông Hồng và sông Mê Kông theo mùa mưa lũ',
    grade: 8,
    chapter: 'Thủy văn Việt Nam – Các hệ thống sông lớn',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'terrain_profile',
    summary:
      'Đối chiếu biểu đồ lưu lượng nước 12 tháng của sông Hồng (tại Hà Nội: lũ lên nhanh, thất thường, đỉnh tháng 8) và sông Mê Kông (tại Mỹ Thuận: lưu lượng lớn gấp ~4 lần, điều hòa hơn nhờ Biển Hồ Tonlé Sap, đỉnh lũ tháng 9–10).',
    tags: ['sông Hồng', 'sông Mê Kông', 'Biển Hồ', 'chế độ nước', 'thủy văn', 'Địa lí 8'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'river_month',
        label: 'Tháng quan trắc dòng chảy',
        unit: 'tháng',
        min: 1,
        max: 12,
        step: 1,
        default: 3,
        kind: 'range',
      },
      {
        key: 'tonle_sap_buf',
        label: 'Khả năng điều tiết của Biển Hồ (Tonlé Sap)',
        unit: '%',
        min: 20,
        max: 100,
        step: 10,
        default: 80,
        kind: 'range',
      },
      {
        key: 'monsoon_rain',
        label: 'Cường độ mưa mùa lũ lưu vực',
        unit: 'lần',
        min: 0.7,
        max: 1.4,
        step: 0.1,
        default: 1.0,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Chuyển tháng quan trắc sang tháng 8 để ghi nhận đỉnh lũ sông Hồng tại Hà Nội (~6.600 m³/s) — sớm hơn đỉnh lũ sông Mê Kông 1–2 tháng.',
        check: { param: 'river_month', op: 'eq', value: 8 },
        hint: 'Kéo thanh trượt tháng quan trắc đến tháng 8.',
      },
      {
        id: 's2',
        instruction:
          'Di chuyển sang tháng 10 để quan sát đỉnh lũ sông Mê Kông tại hạ lưu ĐBSCL đạt trên 24.000–27.000 m³/s.',
        check: { param: 'river_month', op: 'eq', value: 10 },
        hint: 'Đặt tháng quan trắc đúng bằng tháng 10.',
      },
      {
        id: 's3',
        instruction:
          'Giảm khả năng điều tiết của Biển Hồ xuống <= 30% để nhận xét lưu lượng mùa kiệt sông Mê Kông sụt mạnh và đỉnh lũ gắt hơn.',
        check: { param: 'tonle_sap_buf', op: 'lte', value: 30 },
        hint: 'Kéo thanh trượt điều tiết Biển Hồ xuống <= 30%.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Hệ số bất điều hòa dòng chảy (K = Q_max / Q_min)',
          latex: 'K_{\\text{điều hòa}} = \\frac{Q_{\\text{đỉnh lũ}}}{Q_{\\text{kiệt nhất}}}',
        },
        {
          label: 'Tỉ trọng dòng chảy mùa lũ',
          latex: 'W_{\\text{lũ}} \\approx 70\\%\\text{–}80\\%\\,W_{\\text{năm}}',
        },
      ],
      readouts: [
        {
          label: 'Lưu lượng sông Hồng (Hà Nội)',
          expr: 'monsoon_rain * (950 + 5700 * exp(-pow((river_month - 8) / 2.1, 2)))',
          unit: 'm³/s',
          precision: 0,
        },
        {
          label: 'Lưu lượng sông Mê Kông (hạ lưu VN)',
          expr: 'monsoon_rain * ((3200 + 2200 * tonle_sap_buf / 100) + (24500 - 4500 * tonle_sap_buf / 100) * exp(-pow((river_month - 9.8) / 2.3, 2)))',
          unit: 'm³/s',
          precision: 0,
        },
        {
          label: 'Tỉ số lưu lượng Mê Kông / Sông Hồng',
          expr: '((3200 + 2200 * tonle_sap_buf / 100) + (24500 - 4500 * tonle_sap_buf / 100) * exp(-pow((river_month - 9.8) / 2.3, 2))) / max(100, 950 + 5700 * exp(-pow((river_month - 8) / 2.1, 2)))',
          unit: 'lần',
          precision: 2,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Biểu đồ lưu lượng nước 12 tháng: Sông Hồng vs Sông Mê Kông (m³/s)',
        x_label: 'Tháng',
        y_label: 'Lưu lượng (m³/s)',
        x_min: 1,
        x_max: 12,
        samples: 24,
        series: [
          {
            name: 'Sông Mê Kông (m³/s)',
            expr: 'monsoon_rain * ((3200 + 2200 * tonle_sap_buf / 100) + (24500 - 4500 * tonle_sap_buf / 100) * exp(-pow((x - 9.8) / 2.3, 2)))',
            color: '#0284C7',
          },
          {
            name: 'Sông Hồng (m³/s)',
            expr: 'monsoon_rain * (950 + 5700 * exp(-pow((x - 8) / 2.1, 2)))',
            color: '#EF4444',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-30',
        question: 'Vì sao chế độ lũ của sông Mê Kông ở ĐBSCL lên xuống điều hòa hơn rất nhiều so với sông Hồng?',
        options: [
          'Vì sông Mê Kông không có mùa mưa ở thượng nguồn',
          'Vì sông Mê Kông có mạng lưới sông dạng lông chim hẹp và dốc hơn sông Hồng',
          'Vì sông Mê Kông có dạng lông chim dài và đặc biệt được Biển Hồ (Campuchia) đóng vai trò túi chứa điều tiết nước tự nhiên khổng lồ',
          'Vì sông Mê Kông ngắn hơn sông Hồng nhiều lần',
        ],
        answer_index: 2,
        explanation:
          'Mùa lũ Biển Hồ thu hút lượng nước khổng lồ giúp hạ đỉnh lũ ĐBSCL, mùa cạn lại xả ngược ra sông Tiền – sông Hậu giúp tăng lưu lượng mùa kiệt; trong khi sông Hồng có dạng nan quạt hội tụ nước nhanh vào một đỉnh lũ.',
      },
    ],
  },

  {
    id: 'dia-li-6-vong-tuan-hoan-nuoc-can-bang-am',
    subject: 'dia_li',
    title: 'Vòng tuần hoàn nước trên Trái Đất và phương trình cân bằng nước lưu vực',
    grade: 6,
    chapter: 'Nước trên Trái Đất – Vòng tuần hoàn nước',
    difficulty: 'co_ban',
    engine_type: 'geo_earth_climate_3d',
    scene: 'climate_koppen',
    summary:
      'Khảo sát chu trình khép kín Bốc hơi → Ngưng tụ → Mưa → Dòng chảy mặt & Thấm ngầm trên một lưu vực sông, qua đó thấy rõ vai trò của độ che phủ rừng trong việc điều tiết dòng chảy ngầm và hạn chế lũ quét.',
    tags: ['vòng tuần hoàn nước', 'cân bằng nước', 'dòng chảy ngầm', 'che phủ rừng', 'Địa lí 6'],
    estimated_minutes: 10,
    preset_params: [
      {
        key: 'basin_rain',
        label: 'Tổng lượng mưa lưu vực',
        unit: 'mm/năm',
        min: 600,
        max: 3000,
        step: 200,
        default: 1800,
        kind: 'range',
      },
      {
        key: 'forest_cov',
        label: 'Độ che phủ rừng lưu vực',
        unit: '%',
        min: 5,
        max: 85,
        step: 5,
        default: 45,
        kind: 'range',
      },
      {
        key: 'air_temp_c',
        label: 'Nhiệt độ trung bình lưu vực',
        unit: '°C',
        min: 10,
        max: 32,
        step: 2,
        default: 24,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Giảm độ che phủ rừng xuống <= 15% (mất rừng đầu nguồn) để quan sát dòng chảy mặt tăng vọt (nguy cơ lũ quét, xói mòn) trong khi lượng nước thấm bổ cập tầng ngầm giảm mạnh.',
        check: { param: 'forest_cov', op: 'lte', value: 15 },
        hint: 'Kéo độ che phủ rừng lưu vực xuống <= 15%.',
      },
      {
        id: 's2',
        instruction:
          'Khôi phục độ che phủ rừng lên >= 75% để kiểm chứng tác dụng giữ nước, tăng thấm ngầm và điều hòa dòng chảy của rừng.',
        check: { param: 'forest_cov', op: 'gte', value: 75 },
        hint: 'Kéo độ che phủ rừng lên >= 75%.',
      },
      {
        id: 's3',
        instruction:
          'Tăng lượng mưa lưu vực lên 2.600 mm/năm và đối chiếu tổng 3 thành phần Bốc hơi + Dòng chảy mặt + Thấm ngầm luôn bảo toàn đúng bằng lượng mưa.',
        check: { param: 'basin_rain', op: 'gte', value: 2600 },
        hint: 'Kéo tổng lượng mưa lưu vực lên >= 2.600 mm/năm.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Phương trình cân bằng nước lưu vực',
          latex: 'P = E_{\\text{bốc thoát hơi}} + Q_{\\text{mặt}} + G_{\\text{ngầm}}',
        },
      ],
      readouts: [
        {
          label: 'Lượng bốc – thoát hơi nước E',
          expr: 'min(basin_rain * 0.72, (220 + 24 * air_temp_c) * (0.85 + 0.003 * forest_cov))',
          unit: 'mm/năm',
          precision: 0,
        },
        {
          label: 'Nước thấm bổ cập nước ngầm G',
          expr: 'max(0, basin_rain - min(basin_rain * 0.72, (220 + 24 * air_temp_c) * (0.85 + 0.003 * forest_cov))) * (0.14 + 0.0065 * forest_cov)',
          unit: 'mm/năm',
          precision: 0,
        },
        {
          label: 'Dòng chảy mặt Qmặt (gây lũ nhanh)',
          expr: 'max(0, basin_rain - min(basin_rain * 0.72, (220 + 24 * air_temp_c) * (0.85 + 0.003 * forest_cov))) * (0.86 - 0.0065 * forest_cov)',
          unit: 'mm/năm',
          precision: 0,
        },
      ],
      chart: {
        kind: 'bar',
        title: 'Phân rã cân bằng nước lưu vực (mm/năm)',
        x_label: 'Thành phần chu trình nước',
        y_label: 'Lượng nước (mm/năm)',
        bars: [
          {
            label: 'Bốc thoát hơi',
            expr: 'min(basin_rain * 0.72, (220 + 24 * air_temp_c) * (0.85 + 0.003 * forest_cov))',
            color: '#F59E0B',
          },
          {
            label: 'Thấm ngầm',
            expr: 'max(0, basin_rain - min(basin_rain * 0.72, (220 + 24 * air_temp_c) * (0.85 + 0.003 * forest_cov))) * (0.14 + 0.0065 * forest_cov)',
            color: '#10B981',
          },
          {
            label: 'Dòng chảy mặt',
            expr: 'max(0, basin_rain - min(basin_rain * 0.72, (220 + 24 * air_temp_c) * (0.85 + 0.003 * forest_cov))) * (0.86 - 0.0065 * forest_cov)',
            color: '#0EA5E9',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-31',
        question: 'Nguồn năng lượng chính vận hành vòng tuần hoàn lớn của nước trên Trái Đất là gì?',
        options: [
          'Năng lượng thủy triều của Mặt Trăng',
          'Năng lượng bức xạ Mặt Trời (làm bốc hơi nước) kết hợp trọng lực Trái Đất (làm nước mưa rơi và chảy về biển)',
          'Năng lượng địa nhiệt từ tâm Trái Đất',
          'Từ trường của Trái Đất',
        ],
        answer_index: 1,
        explanation:
          'Bức xạ Mặt Trời cung cấp nhiệt làm nước từ đại dương và lục địa bốc hơi lên cao, sau đó ngưng tụ rơi xuống và chảy về biển dưới tác dụng của trọng lực.',
      },
    ],
  },

  {
    id: 'dia-li-10-song-bien-va-song-than-tsunami',
    subject: 'dia_li',
    title: 'Sóng biển do gió và động lực lan truyền sóng thần (Tsunami)',
    grade: 10,
    chapter: 'Thủy quyển – Sóng biển và sóng thần',
    difficulty: 'nang_cao',
    engine_type: 'geo_earth_climate_3d',
    scene: 'ocean_tides',
    summary:
      'Phân biệt sóng biển do gió với sóng thần (do động đất đứt gãy đáy biển): ở ngoài khơi sâu 4.000 m sóng thần cao chưa đầy 1 m nhưng lao đi tới ~720 km/h; khi tiến vào bờ nông tốc độ giảm đột ngột khiến năng lượng dồn nén nâng biên độ sóng lên hàng chục mét (định luật Green).',
    tags: ['sóng biển', 'sóng thần', 'Tsunami', 'định luật Green', 'Địa lí 10'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'ocean_depth',
        label: 'Độ sâu đáy biển tại vị trí quan sát',
        unit: 'm',
        min: 5,
        max: 4505,
        step: 50,
        default: 4005,
        kind: 'range',
      },
      {
        key: 'open_amp',
        label: 'Chiều cao sóng thần ngoài khơi sâu (4.000 m)',
        unit: 'm',
        min: 0.3,
        max: 2.5,
        step: 0.2,
        default: 0.9,
        kind: 'range',
      },
      {
        key: 'dist_fault',
        label: 'Khoảng cách tới đới hút chìm rãnh Manila',
        unit: 'km',
        min: 200,
        max: 1600,
        step: 100,
        default: 1000,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Quan sát tại độ sâu 4.000 m ngoài khơi: tốc độ sóng thần đạt ~713 km/h (ngang máy bay phản lực) nhưng chiều cao chỉ ~0,9 m nên tàu ngoài khơi hầu như không cảm thấy.',
        hint: 'Đọc giá trị vận tốc truyền sóng thần ở độ sâu mặc định 4.000 m.',
      },
      {
        id: 's2',
        instruction:
          'Giảm độ sâu đáy biển xuống <= 55 m (tiến sát thềm lục địa ven bờ) để thấy tốc độ chậm xuống còn ~80 km/h nhưng chiều cao sóng dựng vọt lên theo quy luật H ∝ d^(-1/4).',
        check: { param: 'ocean_depth', op: 'lte', value: 55 },
        hint: 'Kéo thanh trượt độ sâu đáy biển xuống <= 55 m.',
      },
      {
        id: 's3',
        instruction:
          'Tăng chiều cao sóng thần ngoài khơi lên >= 1,9 m (siêu động đất M >= 8,8) để ước lượng chiều cao sóng ập vào bờ biển nông.',
        check: { param: 'open_amp', op: 'gte', value: 1.9 },
        hint: 'Kéo chiều cao sóng thần ngoài khơi lên >= 1,9 m.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Vận tốc truyền sóng thần (sóng nước nông)',
          latex: 'c = \\sqrt{g\\,d} \\;(\\text{m/s}), \\qquad g = 9{,}81\\,\\text{m/s}^2',
        },
        {
          label: 'Định luật bảo toàn thông lượng năng lượng (Green)',
          latex: 'H(d) = H_0\\left(\\frac{d_0}{d}\\right)^{1/4}',
        },
      ],
      readouts: [
        {
          label: 'Tốc độ lan truyền sóng thần',
          expr: 'sqrt(max(1, 9.81 * ocean_depth)) * 3.6',
          unit: 'km/h',
          precision: 0,
        },
        {
          label: 'Chiều cao sóng tại độ sâu d',
          expr: 'open_amp * pow(4000 / max(5, ocean_depth), 0.25)',
          unit: 'm',
          precision: 2,
        },
        {
          label: 'Thời gian sóng đến bờ (từ đới đứt gãy)',
          expr: 'dist_fault / max(50, sqrt(9.81 * 2200) * 3.6)',
          unit: 'giờ',
          precision: 2,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Chiều cao sóng thần (m) dâng vọt khi tiến từ biển sâu (500 m) vào bờ nông (5 m)',
        x_label: 'Độ sâu đáy biển d (m)',
        y_label: 'Chiều cao sóng thần (m)',
        x_min: 5,
        x_max: 500,
        samples: 40,
        series: [
          {
            name: 'Chiều cao sóng H(d) (m)',
            expr: 'open_amp * pow(4000 / max(5, x), 0.25)',
            color: '#0284C7',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-32',
        question:
          'Vì sao sóng thần ở giữa đại dương sâu thường chỉ cao dưới 1 m nhưng khi ập vào bờ biển nông lại có thể dựng thành bức tường nước cao 10–20 m?',
        options: [
          'Do khi vào vùng nước nông, tốc độ sóng giảm đột ngột, bước sóng ngắn lại và năng lượng khổng lồ bị dồn nén theo chiều thẳng đứng',
          'Do gió thổi ngược từ đất liền ra biển đẩy sóng lên cao',
          'Do nước biển ven bờ mặn hơn ngoài khơi nên nhẹ hơn',
          'Do lực hút của Mặt Trời tăng mạnh ở gần bờ biển',
        ],
        answer_index: 0,
        explanation:
          'Sóng thần có vận tốc c = √(gd); khi độ sâu d giảm gần bờ, phần đầu sóng chậm lại trong khi phần sau vẫn dồn tới khiến bước sóng co ngắn và biên độ dâng cao đột ngột theo định luật Green.',
      },
    ],
  },

  {
    id: 'dia-li-12-bien-dong-chu-quyen-hoang-sa-truong-sa',
    subject: 'dia_li',
    title: 'Biển Đông, vùng đặc quyền kinh tế 200 hải lí và chủ quyền Hoàng Sa – Trường Sa',
    grade: 12,
    chapter: 'Vị trí địa lí, phạm vi lãnh thổ & Biển Đông Việt Nam',
    difficulty: 'co_ban',
    engine_type: 'geo_earth_climate_3d',
    scene: 'ocean_tides',
    summary:
      'Khảo sát các vùng biển của Việt Nam theo Công ước Liên hợp quốc về Luật Biển UNCLOS 1982 (Nội thủy, Lãnh hải 12 hải lí, Vùng tiếp giáp lãnh hải 24 hải lí, Vùng đặc quyền kinh tế 200 hải lí và Thềm lục địa) cùng vị trí chiến lược của hai quần đảo Hoàng Sa và Trường Sa.',
    tags: ['Biển Đông', 'UNCLOS 1982', 'Hoàng Sa', 'Trường Sa', 'chủ quyền biển đảo', 'Địa lí 12'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'offshore_nm',
        label: 'Khoảng cách tính từ đường cơ sở ra khơi',
        unit: 'hải lí',
        min: 0,
        max: 252,
        step: 6,
        default: 12,
        kind: 'range',
      },
      {
        key: 'archipelago_sel',
        label: 'Quần đảo / Vùng biển khảo sát',
        min: 0,
        max: 2,
        step: 1,
        default: 0,
        kind: 'select',
        options: [
          { value: 0, label: 'Đường cơ sở đất liền Việt Nam (3.260 km bờ biển)' },
          { value: 1, label: 'Quần đảo Hoàng Sa (TP. Đà Nẵng)' },
          { value: 2, label: 'Quần đảo Trường Sa (Tỉnh Khánh Hòa)' },
        ],
      },
      {
        key: 'shelf_ext_nm',
        label: 'Độ mở rộng thềm lục địa tự nhiên',
        unit: 'hải lí',
        min: 200,
        max: 350,
        step: 25,
        default: 200,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Đặt khoảng cách ra khơi = 24 hải lí để xác định ranh giới ngoài của Vùng tiếp giáp lãnh hải (nơi Việt Nam thực thi kiểm soát hải quan, thuế khóa, y tế, nhập cư).',
        check: { param: 'offshore_nm', op: 'eq', value: 24 },
        hint: 'Kéo khoảng cách tính từ đường cơ sở đến đúng 24 hải lí.',
      },
      {
        id: 's2',
        instruction:
          'Kéo khoảng cách ra tới 198–204 hải lí (ranh giới Vùng đặc quyền kinh tế EEZ = 200 hải lí ≈ 370,4 km) để quan sát phạm vi quyền chủ quyền kinh tế biển.',
        check: { param: 'offshore_nm', op: 'approx', value: 200, tolerance: 6 },
        hint: 'Đặt khoảng cách ở 198 hoặc 204 hải lí.',
      },
      {
        id: 's3',
        instruction:
          'Chuyển sang "Quần đảo Trường Sa (Tỉnh Khánh Hòa)" để xem khoảng cách từ đất liền Cam Ranh (~248 hải lí) và vai trò chiến lược về ngư trường, hàng hải, quốc phòng.',
        check: { param: 'archipelago_sel', op: 'eq', value: 2 },
        hint: 'Chọn "Quần đảo Trường Sa (Tỉnh Khánh Hòa)".',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Quy đổi hải lí sang ki-lô-mét (UNCLOS 1982)',
          latex: '1\\,\\text{hải lí} = 1{,}852\\,\\text{km}, \\quad 12\\,\\text{NM} = 22{,}22\\,\\text{km}, \\quad 200\\,\\text{NM} = 370{,}4\\,\\text{km}',
        },
      ],
      readouts: [
        {
          label: 'Khoảng cách quy đổi sang km',
          expr: 'offshore_nm * 1.852',
          unit: 'km',
          precision: 1,
        },
        {
          label: 'Phân vùng UNCLOS (1:Lãnh hải, 2:Tiếp giáp, 3:EEZ, 4:Biển cả)',
          expr: '1 + step(offshore_nm - 12.1) + step(offshore_nm - 24.1) + step(offshore_nm - 200.1)',
          unit: 'vùng',
          precision: 0,
        },
        {
          label: 'Khoảng cách từ đất liền tới mục tiêu chọn',
          expr: '0 * step(0.5 - abs(archipelago_sel - 0)) + 170 * step(0.5 - abs(archipelago_sel - 1)) + 248 * step(0.5 - abs(archipelago_sel - 2))',
          unit: 'hải lí',
          precision: 0,
        },
        {
          label: 'Giới hạn thềm lục địa khảo sát',
          expr: 'shelf_ext_nm * 1.852',
          unit: 'km',
          precision: 0,
        },
      ],
      chart: {
        kind: 'bar',
        title: 'Bề rộng các vùng biển theo UNCLOS 1982 tính từ đường cơ sở (km)',
        x_label: 'Vùng biển theo Luật Biển 1982',
        y_label: 'Khoảng cách (km)',
        bars: [
          { label: 'Lãnh hải (12 NM)', expr: '12 * 1.852', color: '#EF4444' },
          { label: 'Tiếp giáp (24 NM)', expr: '24 * 1.852', color: '#F59E0B' },
          { label: 'ĐQKT EEZ (200 NM)', expr: '200 * 1.852', color: '#0EA5E9' },
          { label: 'Thềm lục địa', expr: 'shelf_ext_nm * 1.852', color: '#6366F1' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-33',
        question:
          'Theo Công ước Liên hợp quốc về Luật Biển năm 1982 và Luật Biển Việt Nam 2012, vùng biển rộng 12 hải lí tính từ đường cơ sở ra phía ngoài được gọi là gì?',
        options: ['Lãnh hải', 'Nội thủy', 'Vùng tiếp giáp lãnh hải', 'Vùng đặc quyền kinh tế'],
        answer_index: 0,
        explanation:
          'Lãnh hải có chiều rộng 12 hải lí tính từ đường cơ sở ra phía biển; ranh giới ngoài của lãnh hải chính là đường biên giới quốc gia trên biển của Việt Nam.',
      },
    ],
  },

  // =========================================================================
  // NHÓM 5: THỔ NHƯỠNG, SINH QUYỂN & QUY LUẬT ĐỊA LÍ (34–37)
  // =========================================================================
  {
    id: 'dia-li-12-dat-feralit-doi-nui-viet-nam',
    subject: 'dia_li',
    title: 'Quá trình feralit hóa, xói mòn và bảo vệ đất đồi núi Việt Nam',
    grade: 12,
    chapter: 'Thiên nhiên nhiệt đới ẩm gió mùa – Đất và sinh vật',
    difficulty: 'co_ban',
    engine_type: 'geo_earth_climate_3d',
    scene: 'terrain_profile',
    summary:
      'Khảo sát cơ chế hình thành đất feralit đỏ vàng (rửa trôi bazơ dễ tan, tích tụ ôxít sắt Fe₂O₃ và nhôm Al₂O₃) ở đồi núi nhiệt đới ẩm Việt Nam, đồng thời tính toán mức xói mòn đất theo độ dốc và biện pháp canh tác chống xói mòn (ruộng bậc thang, trồng cây theo đường đồng mức).',
    tags: ['đất feralit', 'xói mòn đất', 'đồi núi', 'ruộng bậc thang', 'Địa lí 12'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'slope_deg',
        label: 'Độ dốc sườn đồi núi',
        unit: '°',
        min: 3,
        max: 35,
        step: 2,
        default: 15,
        kind: 'range',
      },
      {
        key: 'veg_cover',
        label: 'Độ che phủ thực vật / rừng',
        unit: '%',
        min: 10,
        max: 95,
        step: 5,
        default: 50,
        kind: 'range',
      },
      {
        key: 'terrace_on',
        label: 'Làm ruộng bậc thang / đào hố vảy cá',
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
        instruction:
          'Tăng độ dốc sườn lên >= 25° và giảm độ che phủ thực vật xuống <= 20% (đất trống đồi trọc) để thấy tốc độ xói mòn đất mặt vượt 100 tấn/ha/năm.',
        check: { param: 'veg_cover', op: 'lte', value: 20 },
        hint: 'Kéo độ che phủ thực vật xuống <= 20%.',
      },
      {
        id: 's2',
        instruction:
          'Bật biện pháp "Làm ruộng bậc thang / đào hố vảy cá" để kiểm tra mức giảm xói mòn đất tới ~65% ngay trên sườn dốc.',
        check: { param: 'terrace_on', op: 'eq', value: 1 },
        hint: 'Bật công tắc ruộng bậc thang lên 1.',
      },
      {
        id: 's3',
        instruction:
          'Tăng độ che phủ rừng lên >= 80% để thấy đất mặt được bảo vệ gần như hoàn toàn (< 10 tấn/ha/năm) và tầng mùn dần phục hồi.',
        check: { param: 'veg_cover', op: 'gte', value: 80 },
        hint: 'Kéo độ che phủ thực vật lên >= 80%.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Phương trình mất đất phổ quát rút gọn (RUSLE)',
          latex: 'A = R \\cdot K \\cdot LS(\\theta) \\cdot C(\\text{rừng}) \\cdot P_{\\text{bậc thang}} \\;(\\text{tấn/ha/năm})',
        },
      ],
      readouts: [
        {
          label: 'Lượng đất mặt bị xói mòn',
          expr: '180 * pow(sin(rad(slope_deg)), 1.35) * pow(max(0.05, 1 - veg_cover / 100), 1.6) * (1 - 0.65 * terrace_on)',
          unit: 'tấn/ha/năm',
          precision: 1,
        },
        {
          label: 'Độ dày đất mặt mất đi trong 10 năm',
          expr: '180 * pow(sin(rad(slope_deg)), 1.35) * pow(max(0.05, 1 - veg_cover / 100), 1.6) * (1 - 0.65 * terrace_on) * 0.77',
          unit: 'mm',
          precision: 1,
        },
        {
          label: 'Độ pH đặc trưng đất feralit chua',
          expr: '4.3 + 0.012 * veg_cover',
          unit: 'pH',
          precision: 2,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Tốc độ xói mòn đất feralit (tấn/ha/năm) theo độ dốc sườn núi',
        x_label: 'Độ dốc sườn (°)',
        y_label: 'Xói mòn (tấn/ha/năm)',
        x_min: 3,
        x_max: 35,
        samples: 32,
        series: [
          {
            name: 'Không ruộng bậc thang',
            expr: '180 * pow(sin(rad(x)), 1.35) * pow(max(0.05, 1 - veg_cover / 100), 1.6)',
            color: '#EF4444',
          },
          {
            name: 'Có ruộng bậc thang',
            expr: '180 * pow(sin(rad(x)), 1.35) * pow(max(0.05, 1 - veg_cover / 100), 1.6) * 0.35',
            color: '#10B981',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-34',
        question: 'Nguyên nhân trực tiếp khiến đất feralit ở vùng đồi núi nước ta thường có màu đỏ vàng và tính chua là gì?',
        options: [
          'Do khí hậu khô lạnh làm muối canxi tích tụ mạnh trên bề mặt',
          'Do mưa nhiều rửa trôi các chất bazơ dễ tan (Ca²⁺, Mg²⁺, K⁺), làm tích tụ ôxít sắt (Fe₂O₃) và ôxít nhôm (Al₂O₃)',
          'Do phù sa sông Hồng bồi đắp hằng năm lên đỉnh núi cao',
          'Do nước biển tràn ngập vào các vùng đồi núi trung du',
        ],
        answer_index: 1,
        explanation:
          'Trong khí hậu nhiệt đới ẩm mưa nhiều, quá trình phong hóa mạnh rửa trôi các bazơ dễ tan (làm đất chua) và tích tụ lại các ôxít sắt, nhôm tạo nên màu đỏ vàng đặc trưng của đất feralit.',
      },
    ],
  },

  {
    id: 'dia-li-8-dat-phu-sa-dong-bang-chong-man-phen',
    subject: 'dia_li',
    title: 'Đất phù sa đồng bằng, đất phèn – đất mặn và biện pháp cải tạo',
    grade: 8,
    chapter: 'Thổ nhưỡng Việt Nam – Nhóm đất phù sa',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'terrain_profile',
    summary:
      'Khảo sát cơ cấu nhóm đất ở đồng bằng châu thổ Việt Nam (đất phù sa ngọt màu mỡ, đất phèn giàu lưu huỳnh/nhôm ở Đồng Tháp Mười – Tứ giác Long Xuyên, đất mặn ven biển) và đánh giá hiệu quả rửa mặn, bón vôi khử phèn nâng cao năng suất lúa.',
    tags: ['đất phù sa', 'đất phèn', 'đất mặn', 'cải tạo đất', 'Địa lí 8'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'soil_type',
        label: 'Loại đất đồng bằng khảo sát',
        min: 0,
        max: 2,
        step: 1,
        default: 0,
        kind: 'select',
        options: [
          { value: 0, label: 'Đất phù sa ngọt (ven sông Tiền, sông Hậu, sông Hồng)' },
          { value: 1, label: 'Đất phèn (Đồng Tháp Mười, Tứ giác Long Xuyên)' },
          { value: 2, label: 'Đất mặn ven biển (Bạc Liêu, Cà Mau, Bến Tre)' },
        ],
      },
      {
        key: 'flush_water',
        label: 'Lượng nước ngọt thau chua rửa mặn',
        unit: 'm³/ha',
        min: 0,
        max: 6000,
        step: 500,
        default: 1500,
        kind: 'range',
      },
      {
        key: 'lime_ton',
        label: 'Lượng vôi CaCO₃ cải tạo đất',
        unit: 'tấn/ha',
        min: 0,
        max: 4,
        step: 0.5,
        default: 0.5,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Chọn "Đất phèn (Đồng Tháp Mười, Tứ giác Long Xuyên)" để thấy độ pH ban đầu rất thấp (~3,6) làm hạn chế mạnh năng suất lúa nếu chưa cải tạo.',
        check: { param: 'soil_type', op: 'eq', value: 1 },
        hint: 'Chọn tùy chọn "Đất phèn".',
      },
      {
        id: 's2',
        instruction:
          'Tăng lượng vôi cải tạo lên >= 2,5 tấn/ha và nước ngọt thau chua lên >= 4.000 m³/ha để nâng độ pH lên mức thích hợp (> 5,5) và cải thiện năng suất lúa rõ rệt.',
        check: { param: 'lime_ton', op: 'gte', value: 2.5 },
        hint: 'Kéo lượng vôi CaCO₃ lên >= 2,5 tấn/ha.',
      },
      {
        id: 's3',
        instruction:
          'Chuyển sang "Đất mặn ven biển" và tăng lượng nước ngọt rửa mặn lên >= 4.500 m³/ha để theo dõi độ mặn dung dịch đất giảm xuống dưới ngưỡng chịu mặn của lúa (4‰).',
        check: { param: 'flush_water', op: 'gte', value: 4500 },
        hint: 'Kéo lượng nước ngọt thau chua rửa mặn lên >= 4.500 m³/ha.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Cải thiện độ pH đất phèn bằng bón vôi và thau chua',
          latex: '\\text{pH} = \\text{pH}_0 + 0{,}48\\,L_{\\text{vôi}} + 0{,}15\\,\\frac{W_{\\text{ngọt}}}{1000}',
        },
        {
          label: 'Giảm độ mặn đất theo lượng nước rửa mặn',
          latex: 'S = S_0 \\exp\\!\\left(-\\frac{W_{\\text{ngọt}}}{3500}\\right)\\;(\\text{‰})',
        },
      ],
      readouts: [
        {
          label: 'Độ pH đất sau cải tạo',
          expr: 'clamp((6.6 * step(0.5 - abs(soil_type - 0)) + 3.6 * step(0.5 - abs(soil_type - 1)) + 6.9 * step(0.5 - abs(soil_type - 2))) + step(0.5 - abs(soil_type - 1)) * (0.48 * lime_ton + 0.00015 * flush_water), 3.4, 7.6)',
          unit: 'pH',
          precision: 2,
        },
        {
          label: 'Độ mặn dung dịch đất',
          expr: '(0.3 * step(0.5 - abs(soil_type - 0)) + 0.8 * step(0.5 - abs(soil_type - 1)) + 10.5 * step(0.5 - abs(soil_type - 2))) * exp(-flush_water / 3500)',
          unit: '‰',
          precision: 2,
        },
        {
          label: 'Năng suất lúa ước tính',
          expr: 'clamp(6.8 - 1.4 * max(0, 5.6 - clamp((6.6 * step(0.5 - abs(soil_type - 0)) + 3.6 * step(0.5 - abs(soil_type - 1)) + 6.9 * step(0.5 - abs(soil_type - 2))) + step(0.5 - abs(soil_type - 1)) * (0.48 * lime_ton + 0.00015 * flush_water), 3.4, 7.6)) - 0.55 * max(0, (0.3 * step(0.5 - abs(soil_type - 0)) + 0.8 * step(0.5 - abs(soil_type - 1)) + 10.5 * step(0.5 - abs(soil_type - 2))) * exp(-flush_water / 3500) - 2.0), 1.5, 7.4)',
          unit: 'tấn/ha',
          precision: 2,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Năng suất lúa ước tính (tấn/ha) theo lượng nước ngọt thau chua rửa mặn',
        x_label: 'Lượng nước ngọt rửa mặn/phèn (m³/ha)',
        y_label: 'Năng suất lúa (tấn/ha)',
        x_min: 0,
        x_max: 6000,
        samples: 24,
        series: [
          {
            name: 'Năng suất lúa (tấn/ha)',
            expr: 'clamp(6.8 - 1.4 * max(0, 5.6 - clamp((6.6 * step(0.5 - abs(soil_type - 0)) + 3.6 * step(0.5 - abs(soil_type - 1)) + 6.9 * step(0.5 - abs(soil_type - 2))) + step(0.5 - abs(soil_type - 1)) * (0.48 * lime_ton + 0.00015 * x), 3.4, 7.6)) - 0.55 * max(0, (0.3 * step(0.5 - abs(soil_type - 0)) + 0.8 * step(0.5 - abs(soil_type - 1)) + 10.5 * step(0.5 - abs(soil_type - 2))) * exp(-x / 3500) - 2.0), 1.5, 7.4)',
            color: '#84CC16',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-35',
        question:
          'Ở Đồng bằng sông Cửu Long, hai vùng nào tập trung diện tích đất phèn lớn nhất cả nước và cần giải pháp thủy lợi thau chua kết hợp bón vôi?',
        options: [
          'Đồng Tháp Mười và Tứ giác Long Xuyên',
          'Bán đảo Cà Mau và ven biển Bến Tre',
          'Cù lao giữa sông Tiền và sông Hậu',
          'Vùng núi Thất Sơn và đảo Phú Quốc',
        ],
        answer_index: 0,
        explanation:
          'Đồng Tháp Mười và Tứ giác Long Xuyên là hai vùng trũng ngập lũ tiêu biểu có diện tích đất phèn rộng lớn nhất Việt Nam, đã được cải tạo thành công nhờ hệ thống kênh đào dẫn nước ngọt thau chua.',
      },
    ],
  },

  {
    id: 'dia-li-10-rung-ngap-man-ven-bien-sinh-quyen',
    subject: 'dia_li',
    title: 'Hệ sinh thái rừng ngập mặn ven biển: Hấp thụ các-bon & chắn sóng bảo vệ bờ',
    grade: 10,
    chapter: 'Sinh quyển – Hệ sinh thái ven biển nhiệt đới',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'ocean_tides',
    summary:
      'Định lượng hai chức năng sinh thái thiết yếu của rừng ngập mặn ven biển Việt Nam (Cần Giờ, Mũi Cà Mau, Xuân Thủy): suy giảm năng lượng sóng bão theo bề rộng đai rừng và lưu giữ "các-bon xanh" (Blue Carbon) cao gấp 3–5 lần rừng trên cạn.',
    tags: ['rừng ngập mặn', 'các-bon xanh', 'chắn sóng', 'Cần Giờ', 'Cà Mau', 'Địa lí 10'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'belt_width_m',
        label: 'Bề rộng đai rừng ngập mặn chắn sóng',
        unit: 'm',
        min: 0,
        max: 500,
        step: 25,
        default: 100,
        kind: 'range',
      },
      {
        key: 'tree_density',
        label: 'Mật độ cây đước / mắm trưởng thành',
        unit: 'nghìn cây/ha',
        min: 1,
        max: 8,
        step: 0.5,
        default: 3.5,
        kind: 'range',
      },
      {
        key: 'storm_wave_m',
        label: 'Chiều cao sóng bão ngoài mép rừng',
        unit: 'm',
        min: 0.5,
        max: 3.5,
        step: 0.25,
        default: 2.0,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Mở rộng bề rộng đai rừng ngập mặn lên >= 300 m để quan sát chiều cao sóng bão suy giảm trên 70% trước khi chạm vào tuyến đê biển.',
        check: { param: 'belt_width_m', op: 'gte', value: 300 },
        hint: 'Kéo bề rộng đai rừng ngập mặn lên từ 300 m trở lên.',
      },
      {
        id: 's2',
        instruction:
          'Tăng mật độ cây đước/mắm lên >= 6 nghìn cây/ha để đánh giá khả năng lưu trữ "các-bon xanh" trên mỗi km bờ biển.',
        check: { param: 'tree_density', op: 'gte', value: 6 },
        hint: 'Kéo mật độ cây đước/mắm lên >= 6 nghìn cây/ha.',
      },
      {
        id: 's3',
        instruction:
          'Thử giảm bề rộng đai rừng về 0 m (phá rừng ngập mặn nuôi tôm quảng canh) để thấy 100% năng lượng sóng bão đập thẳng vào đê biển.',
        check: { param: 'belt_width_m', op: 'eq', value: 0 },
        hint: 'Đưa bề rộng đai rừng ngập mặn về 0 m.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Suy giảm chiều cao sóng qua đai rừng ngập mặn',
          latex: 'H(x) = H_0\\exp\\!\\left(-k\\,\\rho_{\\text{cây}}\\,x\\right)',
        },
        {
          label: 'Trữ lượng Các-bon xanh (sinh khối + trầm tích đáy)',
          latex: 'C_{\\text{blue}} \\approx A_{\\text{ha}} \\cdot (180 + 42\\,\\rho_{\\text{cây}})\\;(\\text{tấn C})',
        },
      ],
      readouts: [
        {
          label: 'Chiều cao sóng còn lại tại chân đê',
          expr: 'storm_wave_m * exp(-0.0014 * tree_density * belt_width_m)',
          unit: 'm',
          precision: 2,
        },
        {
          label: 'Tỉ lệ năng lượng sóng bị triệt tiêu',
          expr: '(1 - exp(-0.0028 * tree_density * belt_width_m)) * 100',
          unit: '%',
          precision: 1,
        },
        {
          label: 'Trữ lượng Các-bon xanh trên 1 km bờ biển',
          expr: '(belt_width_m / 10) * (180 + 42 * tree_density)',
          unit: 'tấn C',
          precision: 0,
        },
      ],
      chart: {
        kind: 'area',
        title: 'Suy giảm chiều cao sóng bão (m) khi đi xuyên qua đai rừng ngập mặn',
        x_label: 'Khoảng cách xuyên qua đai rừng (m)',
        y_label: 'Chiều cao sóng (m)',
        x_min: 0,
        x_max: 500,
        samples: 30,
        series: [
          {
            name: 'Chiều cao sóng H(x) (m)',
            expr: 'storm_wave_m * exp(-0.0014 * tree_density * x)',
            color: '#10B981',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-36',
        question:
          'Vì sao hệ sinh thái rừng ngập mặn được mệnh danh là "bể chứa các-bon xanh" hiệu quả gấp nhiều lần rừng nhiệt đới trên cạn?',
        options: [
          'Vì ngoài sinh khối cây, tầng bùn lầy ngập triều yếm khí bên dưới rễ đước giữ lại lượng lớn vật chất hữu cơ bị phân hủy rất chậm suốt hàng nghìn năm',
          'Vì cây rừng ngập mặn không cần ánh sáng Mặt Trời để quang hợp',
          'Vì nước biển mặn trực tiếp biến thành than đá trong thân cây',
          'Vì rừng ngập mặn chỉ phân bố ở vùng cực băng giá',
        ],
        answer_index: 0,
        explanation:
          'Môi trường bùn lầy ngập triều thiếu ôxi (yếm khí) làm chậm quá trình phân hủy xác thực vật, giúp trầm tích rừng ngập mặn tích lũy lượng các-bon hữu cơ khổng lồ qua nhiều thế kỉ.',
      },
    ],
  },

  {
    id: 'dia-li-10-quy-luat-dia-doi-va-phi-dia-doi',
    subject: 'dia_li',
    title: 'Quy luật thống nhất, hoàn chỉnh, địa đới và phi địa đới của lớp vỏ địa lí',
    grade: 10,
    chapter: 'Một số quy luật của lớp vỏ địa lí',
    difficulty: 'nang_cao',
    engine_type: 'geo_earth_climate_3d',
    scene: 'solar_seasons',
    summary:
      'Phân tích tương tác giữa quy luật địa đới (biến thiên nhiệt – sinh vật từ Xích đạo về Cực do dạng cầu Trái Đất và góc nhập xạ) với quy luật phi địa đới (đai cao theo độ cao núi và địa ô theo khoảng cách từ bờ đại dương vào sâu lục địa).',
    tags: ['quy luật địa đới', 'phi địa đới', 'địa ô', 'đai cao', 'lớp vỏ địa lí', 'Địa lí 10'],
    estimated_minutes: 14,
    preset_params: [
      {
        key: 'zonal_lat',
        label: 'Vĩ độ địa lí (quy luật địa đới)',
        unit: '°',
        min: 0,
        max: 80,
        step: 5,
        default: 20,
        kind: 'range',
      },
      {
        key: 'mountain_m',
        label: 'Độ cao địa hình (quy luật đai cao)',
        unit: 'm',
        min: 0,
        max: 4500,
        step: 250,
        default: 250,
        kind: 'range',
      },
      {
        key: 'inland_km',
        label: 'Khoảng cách vào sâu lục địa (quy luật địa ô)',
        unit: 'km',
        min: 0,
        max: 2500,
        step: 250,
        default: 250,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Giữ độ cao = 0 m gần biển và tăng vĩ độ lên >= 60° để thấy nhiệt độ giảm dần đều theo quy luật địa đới từ Xích đạo về Cực.',
        check: { param: 'zonal_lat', op: 'gte', value: 60 },
        hint: 'Kéo thanh trượt vĩ độ địa lí lên >= 60°.',
      },
      {
        id: 's2',
        instruction:
          'Đưa vĩ độ về gần Xích đạo (<= 10°) nhưng nâng độ cao núi lên >= 4.000 m (như đỉnh Kilimanjaro) để thấy quy luật đai cao tạo băng tuyết ngay tại Xích đạo.',
        check: { param: 'mountain_m', op: 'gte', value: 4000 },
        hint: 'Kéo độ cao địa hình lên >= 4.000 m.',
      },
      {
        id: 's3',
        instruction:
          'Tăng khoảng cách vào sâu trong lục địa lên >= 2.000 km (quy luật địa ô) để quan sát lượng mưa giảm mạnh và biên độ nhiệt lục địa mở rộng.',
        check: { param: 'inland_km', op: 'gte', value: 2000 },
        hint: 'Kéo khoảng cách vào sâu lục địa lên >= 2.000 km.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Nhiệt độ tổng hợp theo địa đới (φ) và đai cao (h)',
          latex: 'T(\\varphi,h) = 28\\cos^{1{,}15}\\varphi - 6(1 - \\cos\\varphi) - 0{,}006\\,h',
        },
        {
          label: 'Tính lục địa (biên độ nhiệt năm) theo quy luật địa ô',
          latex: '\\Delta T_{\\text{năm}}(d) = 4 + 0{,}32\\,\\varphi + 0{,}012\\,d',
        },
      ],
      readouts: [
        {
          label: 'Nhiệt độ trung bình năm T(φ, h)',
          expr: '28 * pow(max(0.01, cos(rad(zonal_lat))), 1.15) - 6 * (1 - cos(rad(zonal_lat))) - 0.006 * mountain_m',
          unit: '°C',
          precision: 1,
        },
        {
          label: 'Biên độ nhiệt năm (tính địa ô)',
          expr: '4 + 0.32 * zonal_lat + 0.012 * inland_km',
          unit: '°C',
          precision: 1,
        },
        {
          label: 'Lượng mưa ước tính theo địa đới & địa ô',
          expr: 'clamp((1900 * exp(-pow(zonal_lat / 24, 2)) + 700 * exp(-pow((zonal_lat - 55) / 14, 2)) + 200) * exp(-inland_km / 2200), 80, 2600)',
          unit: 'mm/năm',
          precision: 0,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Biến thiên nhiệt độ trung bình năm theo vĩ độ ở mực biển vs đỉnh núi',
        x_label: 'Vĩ độ (°)',
        y_label: 'Nhiệt độ trung bình năm (°C)',
        x_min: 0,
        x_max: 80,
        samples: 32,
        series: [
          {
            name: 'Tại mực nước biển (h = 0 m)',
            expr: '28 * pow(max(0.01, cos(rad(x))), 1.15) - 6 * (1 - cos(rad(x)))',
            color: '#F59E0B',
          },
          {
            name: 'Tại độ cao hiện tại',
            expr: '28 * pow(max(0.01, cos(rad(x))), 1.15) - 6 * (1 - cos(rad(x))) - 0.006 * mountain_m',
            color: '#0EA5E9',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-37',
        question:
          'Nguyên nhân sâu xa tạo nên quy luật phi địa đới (quy luật đai cao và quy luật địa ô) trên Trái Đất là gì?',
        options: [
          'Dạng hình cầu của Trái Đất và góc nhập xạ Mặt Trời giảm về hai cực',
          'Chuyển động tự quay quanh trục của Trái Đất từ Tây sang Đông',
          'Nguồn năng lượng bên trong Trái Đất (nội lực) tạo nên sự phân chia lục địa – đại dương và địa hình núi cao',
          'Lực hút thủy triều của Mặt Trăng',
        ],
        answer_index: 2,
        explanation:
          'Quy luật địa đới do năng lượng bức xạ Mặt Trời và hình cầu Trái Đất tạo ra; còn quy luật phi địa đới do nguồn năng lượng nội lực tạo ra lục địa, đại dương và các dãy núi cao.',
      },
    ],
  },

  // =========================================================================
  // NHÓM 6: DÂN CƯ, ĐÔ THỊ HÓA & ĐỊA LÍ KINH TẾ (38–45)
  // =========================================================================
  {
    id: 'dia-li-11-thap-dan-so-co-cau-dan-so-vang-vn',
    subject: 'dia_li',
    title: 'Tháp dân số: Cơ cấu trẻ, thời kì dân số vàng và già hóa ở Việt Nam',
    grade: 11,
    chapter: 'Một số vấn đề dân số thế giới và Việt Nam',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'vn_regions',
    summary:
      'Phân tích 3 nhóm tuổi (0–14, 15–64, >=65), tỉ số phụ thuộc chung và ngưỡng bước vào "cơ cấu dân số vàng" (tỉ số phụ thuộc < 50%) cũng như tốc độ già hóa dân số nhanh tại Việt Nam và các nước phát triển (Nhật Bản, EU).',
    tags: ['tháp dân số', 'dân số vàng', 'già hóa dân số', 'tỉ số phụ thuộc', 'Địa lí 11'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'share_young',
        label: 'Tỉ trọng nhóm 0–14 tuổi',
        unit: '%',
        min: 10,
        max: 45,
        step: 1,
        default: 24,
        kind: 'range',
      },
      {
        key: 'share_old',
        label: 'Tỉ trọng nhóm từ 65 tuổi trở lên',
        unit: '%',
        min: 3,
        max: 32,
        step: 1,
        default: 9,
        kind: 'range',
      },
      {
        key: 'labor_prod',
        label: 'Tỉ lệ lao động qua đào tạo có bằng cấp',
        unit: '%',
        min: 15,
        max: 75,
        step: 5,
        default: 30,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Mô phỏng cấu trúc dân số trẻ (như Việt Nam năm 1989 hoặc châu Phi): tăng nhóm 0–14 tuổi lên >= 38% và giảm nhóm >= 65 tuổi xuống <= 5% để thấy tỉ số phụ thuộc vượt 75%.',
        check: { param: 'share_young', op: 'gte', value: 38 },
        hint: 'Kéo tỉ trọng nhóm 0–14 tuổi lên >= 38%.',
      },
      {
        id: 's2',
        instruction:
          'Mô phỏng kịch bản già hóa nhanh của Việt Nam năm 2045–2050 hoặc Nhật Bản: tăng nhóm >= 65 tuổi lên >= 22% và giảm nhóm 0–14 tuổi xuống <= 17%.',
        check: { param: 'share_old', op: 'gte', value: 22 },
        hint: 'Kéo tỉ trọng nhóm >= 65 tuổi lên >= 22%.',
      },
      {
        id: 's3',
        instruction:
          'Nâng tỉ lệ lao động qua đào tạo lên >= 55% để thấy chỉ số tận dụng lợi thế dân số vàng tăng mạnh trước khi cửa sổ dân số vàng khép lại.',
        check: { param: 'labor_prod', op: 'gte', value: 55 },
        hint: 'Kéo tỉ lệ lao động qua đào tạo lên >= 55%.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Tỉ số phụ thuộc chung (ngưỡng Dân số vàng < 50%)',
          latex: 'D_{\\text{pt}} = \\frac{P_{0\\text{–}14} + P_{65+}}{P_{15\\text{–}64}} \\times 100\\%',
        },
        {
          label: 'Chỉ số già hóa dân số',
          latex: 'I_{\\text{già}} = \\frac{P_{65+}}{P_{0\\text{–}14}} \\times 100\\%',
        },
      ],
      readouts: [
        {
          label: 'Tỉ trọng độ tuổi lao động (15–64)',
          expr: 'max(10, 100 - share_young - share_old)',
          unit: '%',
          precision: 0,
        },
        {
          label: 'Tỉ số phụ thuộc chung (<50% là Dân số vàng)',
          expr: '((share_young + share_old) / max(10, 100 - share_young - share_old)) * 100',
          unit: '%',
          precision: 1,
        },
        {
          label: 'Chỉ số già hóa (65+ / 0–14)',
          expr: '(share_old / max(1, share_young)) * 100',
          unit: '%',
          precision: 1,
        },
        {
          label: 'Chỉ số chất lượng lực lượng lao động',
          expr: 'max(10, 100 - share_young - share_old) * (0.5 + 0.01 * labor_prod)',
          unit: 'điểm',
          precision: 1,
        },
      ],
      chart: {
        kind: 'bar',
        title: 'Cơ cấu 3 nhóm tuổi dân số (%)',
        x_label: 'Nhóm tuổi',
        y_label: 'Tỉ trọng (%)',
        bars: [
          { label: 'Trẻ em (0–14)', expr: 'share_young', color: '#10B981' },
          { label: 'Lao động (15–64)', expr: 'max(10, 100 - share_young - share_old)', color: '#6366F1' },
          { label: 'Cao tuổi (65+)', expr: 'share_old', color: '#F59E0B' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-38',
        question: 'Một quốc gia được xem là đang trong "thời kì cơ cấu dân số vàng" khi thỏa mãn điều kiện nhân khẩu học nào?',
        options: [
          'Nhóm tuổi 0–14 chiếm trên 50% tổng dân số',
          'Nhóm người từ 65 tuổi trở lên chiếm trên 30% dân số',
          'Tỉ số phụ thuộc chung dưới 50% (tức cứ mỗi người phụ thuộc có ít nhất 2 người trong độ tuổi lao động 15–64)',
          'Tỉ suất sinh thô luôn lớn hơn 35‰ mỗi năm',
        ],
        answer_index: 2,
        explanation:
          'Thời kì cơ cấu dân số vàng diễn ra khi dân số trong độ tuổi lao động (15–64) chiếm từ khoảng 67% trở lên, ứng với tỉ số phụ thuộc chung < 50% (2 người lao động nuôi dưới 1 người phụ thuộc).',
      },
    ],
  },

  {
    id: 'dia-li-9-ti-suat-sinh-tu-gia-tang-tu-nhien',
    subject: 'dia_li',
    title: 'Tỉ suất sinh thô, tử thô, gia tăng tự nhiên và mô hình quá độ dân số',
    grade: 9,
    chapter: 'Địa lí dân cư – Gia tăng dân số',
    difficulty: 'co_ban',
    engine_type: 'geo_earth_climate_3d',
    scene: 'vn_regions',
    summary:
      'Tính toán tỉ suất gia tăng tự nhiên (Tg = S − T), thời gian tăng gấp đôi quy mô dân số theo quy tắc 70 và dự báo đường cong tăng trưởng dân số 50 năm qua các giai đoạn của mô hình quá độ dân số.',
    tags: ['tỉ suất sinh', 'tỉ suất tử', 'gia tăng tự nhiên', 'quy tắc 70', 'Địa lí 9'],
    estimated_minutes: 11,
    preset_params: [
      {
        key: 'cbr_permil',
        label: 'Tỉ suất sinh thô (CBR)',
        unit: '‰',
        min: 6,
        max: 42,
        step: 1,
        default: 15,
        kind: 'range',
      },
      {
        key: 'cdr_permil',
        label: 'Tỉ suất tử thô (CDR)',
        unit: '‰',
        min: 4,
        max: 24,
        step: 1,
        default: 6,
        kind: 'range',
      },
      {
        key: 'pop_init_m',
        label: 'Quy mô dân số ban đầu (Việt Nam ≈ 100 triệu)',
        unit: 'triệu người',
        min: 20,
        max: 150,
        step: 10,
        default: 100,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Mô phỏng giai đoạn bùng nổ dân số (giai đoạn 2 mô hình quá độ): tăng CBR lên >= 34‰ trong khi CDR giữ ở mức thấp 6‰ để xem thời gian nhân đôi dân số rút ngắn xuống dưới 25 năm.',
        check: { param: 'cbr_permil', op: 'gte', value: 34 },
        hint: 'Kéo tỉ suất sinh thô CBR lên >= 34‰.',
      },
      {
        id: 's2',
        instruction:
          'Mô phỏng quốc gia dân số suy giảm tự nhiên (Nhật Bản, Đức, Hàn Quốc): hạ CBR xuống <= 8‰ và tăng CDR lên >= 11‰ để thấy tỉ suất gia tăng tự nhiên âm.',
        check: { param: 'cbr_permil', op: 'lte', value: 8 },
        hint: 'Kéo tỉ suất sinh thô xuống <= 8‰.',
      },
      {
        id: 's3',
        instruction:
          'Tăng tỉ suất tử thô lên >= 11‰ khi CBR thấp và quan sát đường cong dân số 50 năm đi xuống trên đồ thị.',
        check: { param: 'cdr_permil', op: 'gte', value: 11 },
        hint: 'Đặt tỉ suất tử thô CDR >= 11‰.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Tỉ suất gia tăng dân số tự nhiên (%)',
          latex: 'T_g = \\frac{\\text{CBR} - \\text{CDR}}{10} \\;(\\%)',
        },
        {
          label: 'Dân số sau n năm và Thời gian nhân đôi (quy tắc 70)',
          latex: 'P_n = P_0\\left(1 + \\frac{T_g}{100}\\right)^n, \\qquad t_{\\times 2} \\approx \\frac{70}{T_g}',
        },
      ],
      readouts: [
        {
          label: 'Tỉ suất gia tăng tự nhiên Tg',
          expr: '(cbr_permil - cdr_permil) / 10',
          unit: '%/năm',
          precision: 2,
        },
        {
          label: 'Số dân tăng (+) / giảm (-) mỗi năm hiện tại',
          expr: 'pop_init_m * ((cbr_permil - cdr_permil) / 1000)',
          unit: 'triệu người',
          precision: 2,
        },
        {
          label: 'Quy mô dân số dự báo sau 30 năm',
          expr: 'pop_init_m * pow(max(0.95, 1 + (cbr_permil - cdr_permil) / 1000), 30)',
          unit: 'triệu người',
          precision: 1,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Dự báo biến động quy mô dân số trong 50 năm tới (triệu người)',
        x_label: 'Số năm tính từ hiện tại',
        y_label: 'Quy mô dân số (triệu người)',
        x_min: 0,
        x_max: 50,
        samples: 25,
        series: [
          {
            name: 'Quy mô dân số (triệu người)',
            expr: 'pop_init_m * pow(max(0.95, 1 + (cbr_permil - cdr_permil) / 1000), x)',
            color: '#6366F1',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-39',
        question:
          'Năm 2023, một quốc gia có tỉ suất sinh thô là 14,5‰ và tỉ suất tử thô là 5,8‰. Tỉ suất gia tăng dân số tự nhiên của quốc gia đó bằng bao nhiêu?',
        options: ['8,7%', '2,03%', '0,203%', '0,87%'],
        answer_index: 3,
        explanation:
          'Tỉ suất gia tăng tự nhiên Tg = (CBR − CDR) / 10 = (14,5 − 5,8) / 10 = 8,7‰ = 0,87%.',
      },
    ],
  },

  {
    id: 'dia-li-12-chuyen-dich-co-cau-kinh-te-do-thi-hoa',
    subject: 'dia_li',
    title: 'Chuyển dịch cơ cấu kinh tế theo ngành GDP và Đô thị hóa Việt Nam',
    grade: 12,
    chapter: 'Chuyển dịch cơ cấu kinh tế & Đô thị hóa',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'vn_regions',
    summary:
      'Theo dõi tiến trình công nghiệp hóa – hiện đại hóa ở Việt Nam từ năm 1990 đến 2030: tỉ trọng Nông – Lâm – Thủy sản giảm mạnh, Công nghiệp – Xây dựng và Dịch vụ tăng vươn lên làm trụ cột song song với nâng cao tỉ lệ dân thành thị và GDP bình quân đầu người.',
    tags: ['cơ cấu kinh tế', 'đô thị hóa', 'công nghiệp hóa', 'GDP', 'Địa lí 12'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'hist_year',
        label: 'Mốc năm phát triển (1990 → 2030)',
        unit: 'năm',
        min: 1990,
        max: 2030,
        step: 5,
        default: 2005,
        kind: 'range',
      },
      {
        key: 'fdi_accel',
        label: 'Tốc độ chuyển dịch công nghiệp – dịch vụ số',
        unit: 'lần',
        min: 0.7,
        max: 1.3,
        step: 0.1,
        default: 1.0,
        kind: 'range',
      },
      {
        key: 'urban_boost',
        label: 'Hiệu quả đầu tư hạ tầng đô thị vệ tinh',
        unit: '%',
        min: 0,
        max: 20,
        step: 5,
        default: 5,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Đưa mốc năm về 1990 (đầu thời kì Đổi Mới) để thấy tỉ trọng Nông – Lâm – Thủy sản từng chiếm gần 39% GDP và tỉ lệ dân thành thị chỉ ~19,5%.',
        check: { param: 'hist_year', op: 'eq', value: 1990 },
        hint: 'Kéo thanh trượt mốc năm về 1990.',
      },
      {
        id: 's2',
        instruction:
          'Tiến tới năm 2025 để đối chiếu cơ cấu kinh tế hiện đại: Nông – Lâm – Thủy sản giảm còn ~11–12%, Công nghiệp – Xây dựng ~38% và Dịch vụ ~43–46%, đô thị hóa vượt 40%.',
        check: { param: 'hist_year', op: 'eq', value: 2025 },
        hint: 'Kéo mốc năm phát triển đến đúng 2025.',
      },
      {
        id: 's3',
        instruction:
          'Đặt năm 2030 kết hợp tăng tốc độ chuyển dịch số lên >= 1,2 để mô phỏng mục tiêu nước đang phát triển có công nghiệp hiện đại, tỉ lệ đô thị hóa đạt ~50%.',
        check: { param: 'fdi_accel', op: 'gte', value: 1.2 },
        hint: 'Kéo tốc độ chuyển dịch công nghiệp – dịch vụ số lên >= 1,2.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Bảo toàn cơ cấu 3 khu vực kinh tế (chưa tính thuế sản phẩm)',
          latex: 'S_{\\text{NLTS}} + S_{\\text{CNXD}} + S_{\\text{DV}} = 100\\%',
        },
        {
          label: 'Tương quan đô thị hóa và GDP bình quân đầu người',
          latex: 'U(t) = \\frac{P_{\\text{thành thị}}}{P_{\\text{cả nước}}}\\times 100\\%',
        },
      ],
      readouts: [
        {
          label: 'Tỉ trọng Nông – Lâm – Thủy sản',
          expr: 'clamp(38.7 - 0.72 * fdi_accel * (hist_year - 1990), 8, 42)',
          unit: '%',
          precision: 1,
        },
        {
          label: 'Tỉ trọng Công nghiệp – Xây dựng',
          expr: 'clamp(22.7 + 0.45 * fdi_accel * (hist_year - 1990), 20, 44)',
          unit: '%',
          precision: 1,
        },
        {
          label: 'Tỉ trọng Dịch vụ',
          expr: '100 - clamp(38.7 - 0.72 * fdi_accel * (hist_year - 1990), 8, 42) - clamp(22.7 + 0.45 * fdi_accel * (hist_year - 1990), 20, 44)',
          unit: '%',
          precision: 1,
        },
        {
          label: 'Tỉ lệ dân thành thị (Đô thị hóa)',
          expr: 'clamp(19.5 + 0.62 * (hist_year - 1990) + 0.25 * urban_boost, 18, 65)',
          unit: '%',
          precision: 1,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Xu hướng chuyển dịch cơ cấu GDP (%) theo 3 khu vực (1990–2030)',
        x_label: 'Năm',
        y_label: 'Tỉ trọng trong GDP (%)',
        x_min: 1990,
        x_max: 2030,
        samples: 20,
        series: [
          {
            name: 'Nông – Lâm – Thủy sản (%)',
            expr: 'clamp(38.7 - 0.72 * fdi_accel * (x - 1990), 8, 42)',
            color: '#84CC16',
          },
          {
            name: 'Công nghiệp – Xây dựng (%)',
            expr: 'clamp(22.7 + 0.45 * fdi_accel * (x - 1990), 20, 44)',
            color: '#0EA5E9',
          },
          {
            name: 'Dịch vụ (%)',
            expr: '100 - clamp(38.7 - 0.72 * fdi_accel * (x - 1990), 8, 42) - clamp(22.7 + 0.45 * fdi_accel * (x - 1990), 20, 44)',
            color: '#A855F7',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-40',
        question:
          'Xu hướng chuyển dịch cơ cấu ngành kinh tế của Việt Nam phù hợp với công nghiệp hóa, hiện đại hóa hiện nay là gì?',
        options: [
          'Tăng nhanh tỉ trọng nông nghiệp, giảm tỉ trọng công nghiệp và dịch vụ',
          'Giữ nguyên tỉ trọng 3 khu vực không thay đổi suốt nhiều thập kỉ',
          'Giảm mạnh tỉ trọng nông nghiệp – lâm nghiệp – thủy sản, tăng tỉ trọng công nghiệp – xây dựng và dịch vụ',
          'Xóa bỏ hoàn toàn sản xuất nông nghiệp để chỉ làm dịch vụ tài chính',
        ],
        answer_index: 2,
        explanation:
          'Quá trình CNH–HĐH làm tỉ trọng khu vực I (Nông – Lâm – Thủy sản) giảm dần, trong khi khu vực II (Công nghiệp – Xây dựng) và khu vực III (Dịch vụ) tăng nhanh và chiếm tỉ trọng áp đảo trong GDP.',
      },
    ],
  },

  {
    id: 'dia-li-12-nong-nghiep-nhiet-doi-lua-gao-ca-phe',
    subject: 'dia_li',
    title: 'Nông nghiệp nhiệt đới hàng hóa: Vùng chuyên canh lúa gạo & cà phê Tây Nguyên',
    grade: 12,
    chapter: 'Địa lí các ngành kinh tế – Nông nghiệp Việt Nam',
    difficulty: 'co_ban',
    engine_type: 'geo_earth_climate_3d',
    scene: 'vn_regions',
    summary:
      'Phân tích hai trụ cột nông sản xuất khẩu hàng đầu thế giới của Việt Nam: lúa gạo chất lượng cao (ST25, ĐBSCL & ĐBSH) và cà phê Robusta/Arabica trên đất đỏ ba-dan Tây Nguyên, đánh giá tác động của thâm canh, chế biến sâu và tưới tiết kiệm nước.',
    tags: ['nông nghiệp nhiệt đới', 'lúa gạo', 'cà phê Tây Nguyên', 'xuất khẩu', 'Địa lí 12'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'crop_sector',
        label: 'Ngành hàng nông sản chủ lực',
        min: 0,
        max: 1,
        step: 1,
        default: 0,
        kind: 'select',
        options: [
          { value: 0, label: 'Lúa gạo hàng hóa (ĐBSCL – ĐBSH)' },
          { value: 1, label: 'Cà phê chuyên canh (Đất ba-dan Tây Nguyên)' },
        ],
      },
      {
        key: 'tech_yield',
        label: 'Mức ứng dụng giống mới & tưới thông minh',
        unit: '%',
        min: 20,
        max: 100,
        step: 10,
        default: 50,
        kind: 'range',
      },
      {
        key: 'deep_proc_pct',
        label: 'Tỉ lệ chế biến sâu & truy xuất nguồn gốc',
        unit: '%',
        min: 10,
        max: 80,
        step: 10,
        default: 20,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Ở ngành Lúa gạo, nâng mức ứng dụng giống mới & công nghệ cao lên >= 80% để xem năng suất bình quân đạt trên 6,5 tấn/ha và sản lượng vượt 45 triệu tấn/năm.',
        check: { param: 'tech_yield', op: 'gte', value: 80 },
        hint: 'Kéo mức ứng dụng giống mới lên >= 80%.',
      },
      {
        id: 's2',
        instruction:
          'Chuyển sang "Cà phê chuyên canh (Đất ba-dan Tây Nguyên)" để khảo sát năng suất cà phê Việt Nam dẫn đầu thế giới (~2,8–3,2 tấn nhân/ha).',
        check: { param: 'crop_sector', op: 'eq', value: 1 },
        hint: 'Chọn tùy chọn "Cà phê chuyên canh".',
      },
      {
        id: 's3',
        instruction:
          'Tăng tỉ lệ chế biến sâu (cà phê rang xay, hòa tan đặc sản; gạo hữu cơ thương hiệu) lên >= 60% để thấy kim ngạch giá trị gia tăng tăng vọt mà không cần mở rộng diện tích phá rừng.',
        check: { param: 'deep_proc_pct', op: 'gte', value: 60 },
        hint: 'Kéo tỉ lệ chế biến sâu lên >= 60%.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Sản lượng và Giá trị gia tăng xuất khẩu',
          latex: 'Q = S \\cdot N_{\\text{suất}}, \\qquad V_{\\text{XK}} = Q_{\\text{XK}} \\cdot P_0(1 + 0{,}85\\,\\eta_{\\text{chế biến}})',
        },
      ],
      readouts: [
        {
          label: 'Năng suất bình quân',
          expr: '(1 - crop_sector) * (5.2 + 0.018 * tech_yield) + crop_sector * (2.1 + 0.012 * tech_yield)',
          unit: 'tấn/ha',
          precision: 2,
        },
        {
          label: 'Tổng sản lượng quốc gia ước tính',
          expr: '(1 - crop_sector) * 7.1 * (5.2 + 0.018 * tech_yield) + crop_sector * 0.71 * (2.1 + 0.012 * tech_yield)',
          unit: 'triệu tấn',
          precision: 2,
        },
        {
          label: 'Giá trị xuất khẩu ước tính (nhờ chế biến sâu)',
          expr: '(1 - crop_sector) * (4.1 * (1 + 0.008 * deep_proc_pct) * (0.85 + 0.003 * tech_yield)) + crop_sector * (3.8 * (1 + 0.012 * deep_proc_pct) * (0.85 + 0.003 * tech_yield))',
          unit: 'tỉ USD',
          precision: 2,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Giá trị xuất khẩu (tỉ USD) tăng theo tỉ lệ chế biến sâu & thương hiệu',
        x_label: 'Tỉ lệ chế biến sâu (%)',
        y_label: 'Kim ngạch xuất khẩu (tỉ USD)',
        x_min: 10,
        x_max: 80,
        samples: 24,
        series: [
          {
            name: 'Lúa gạo (tỉ USD)',
            expr: '4.1 * (1 + 0.008 * x) * (0.85 + 0.003 * tech_yield)',
            color: '#84CC16',
          },
          {
            name: 'Cà phê (tỉ USD)',
            expr: '3.8 * (1 + 0.012 * x) * (0.85 + 0.003 * tech_yield)',
            color: '#D97706',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-41',
        question:
          'Yếu tố kinh tế – kĩ thuật then chốt nhất giúp nâng cao giá trị gia tăng của ngành cà phê và lúa gạo Việt Nam trên thị trường quốc tế hiện nay là gì?',
        options: [
          'Phá thêm rừng tự nhiên để mở rộng diện tích gieo trồng tối đa',
          'Chỉ bán nông sản thô chưa qua sơ chế để giảm chi phí đầu tư',
          'Đẩy mạnh công nghiệp chế biến sâu, xây dựng thương hiệu, đạt chuẩn hữu cơ và giảm phát thải',
          'Chuyển toàn bộ đất trồng lúa ĐBSCL sang trồng cà phê',
        ],
        answer_index: 2,
        explanation:
          'Diện tích đất nông nghiệp có giới hạn; con đường bền vững là đẩy mạnh chế biến sâu, nâng chuẩn chất lượng – truy xuất nguồn gốc và xây dựng thương hiệu quốc gia.',
      },
    ],
  },

  {
    id: 'dia-li-12-cong-nghiep-nang-luong-thuy-dien-dien-tai-tao',
    subject: 'dia_li',
    title: 'Công nghiệp năng lượng Việt Nam: Thủy điện Sơn La, điện mặt trời & điện gió',
    grade: 12,
    chapter: 'Địa lí các ngành công nghiệp chủ yếu',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'terrain_profile',
    summary:
      'Tính toán công suất thủy điện theo cột nước và lưu lượng (điển hình bậc thang sông Đà: Sơn La 2.400 MW, Hòa Bình 1.920 MW) kết hợp mô phỏng cơ cấu chuyển dịch năng lượng Quy hoạch điện VIII sang điện mặt trời, điện gió ngoài khơi nhằm đạt mục tiêu Net Zero 2050.',
    tags: ['công nghiệp năng lượng', 'thủy điện Sơn La', 'điện mặt trời', 'điện gió', 'Net Zero', 'Địa lí 12'],
    estimated_minutes: 14,
    preset_params: [
      {
        key: 'dam_head_m',
        label: 'Cột nước đập thủy điện H (Sơn La ≈ 100 m)',
        unit: 'm',
        min: 40,
        max: 140,
        step: 10,
        default: 100,
        kind: 'range',
      },
      {
        key: 'turbine_flow',
        label: 'Lưu lượng nước qua tua-bin Q',
        unit: 'm³/s',
        min: 500,
        max: 3200,
        step: 150,
        default: 2450,
        kind: 'range',
      },
      {
        key: 'renew_share',
        label: 'Tỉ trọng điện gió & mặt trời trong cơ cấu nguồn',
        unit: '%',
        min: 10,
        max: 65,
        step: 5,
        default: 25,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Tăng lưu lượng nước qua tua-bin lên >= 2.750 m³/s với cột nước 100 m (nhà máy thủy điện Sơn La trên sông Đà) để kiểm chứng công suất đạt ~2.400 MW (lớn nhất Đông Nam Á).',
        check: { param: 'turbine_flow', op: 'gte', value: 2750 },
        hint: 'Kéo lưu lượng nước qua tua-bin lên >= 2.750 m³/s.',
      },
      {
        id: 's2',
        instruction:
          'Đẩy tỉ trọng điện gió và điện mặt trời lên >= 50% (hướng tới mục tiêu Quy hoạch điện VIII năm 2050) để theo dõi lượng phát thải CO₂ của ngành điện giảm mạnh.',
        check: { param: 'renew_share', op: 'gte', value: 50 },
        hint: 'Kéo tỉ trọng điện gió & mặt trời lên >= 50%.',
      },
      {
        id: 's3',
        instruction:
          'Giảm cột nước đập xuống <= 60 m (mô phỏng mùa khô cạn kiệt hồ chứa thủy điện) để thấy công suất phát giảm tuyến tính và cần nguồn điện linh hoạt bù tải.',
        check: { param: 'dam_head_m', op: 'lte', value: 60 },
        hint: 'Kéo cột nước đập thủy điện xuống <= 60 m.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Công suất phát của nhà máy thủy điện',
          latex: 'P = \\eta\\,\\rho g Q H \\;(\\text{MW}), \\quad \\eta \\approx 0{,}89',
        },
        {
          label: 'Cường độ phát thải CO₂ trung bình hệ thống điện',
          latex: 'E_{\\text{CO}_2} = 0{,}85\\,S_{\\text{nhiệt điện}} + 0{,}04\\,S_{\\text{tái tạo}}\\;(t\\text{CO}_2/\\text{MWh})',
        },
      ],
      readouts: [
        {
          label: 'Công suất thủy điện tính toán',
          expr: '(0.89 * 1000 * 9.81 * turbine_flow * dam_head_m) / 1e6',
          unit: 'MW',
          precision: 0,
        },
        {
          label: 'Sản lượng điện thủy điện năm (hệ số 4200h)',
          expr: '((0.89 * 1000 * 9.81 * turbine_flow * dam_head_m) / 1e6) * 4.2 / 1000',
          unit: 'tỉ kWh',
          precision: 2,
        },
        {
          label: 'Hệ số phát thải CO₂ lưới điện quốc gia',
          expr: '0.82 * max(0.05, (72 - renew_share) / 100) + 0.03 * (renew_share / 100)',
          unit: 'tấn CO₂/MWh',
          precision: 2,
        },
      ],
      chart: {
        kind: 'bar',
        title: 'Cơ cấu công suất nguồn điện quốc gia theo kịch bản chuyển dịch (%)',
        x_label: 'Loại hình nguồn điện',
        y_label: 'Tỉ trọng (%)',
        bars: [
          { label: 'Gió & Mặt trời', expr: 'renew_share', color: '#10B981' },
          { label: 'Thủy điện', expr: '26', color: '#0EA5E9' },
          { label: 'Nhiệt điện than/khí', expr: 'max(4, 74 - renew_share)', color: '#64748B' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-42',
        question:
          'Hệ thống sông nào tập trung trữ năng thủy điện lớn nhất cả nước với chuỗi bậc thang Lai Châu – Sơn La – Hòa Bình?',
        options: [
          'Hệ thống sông Cửu Long',
          'Hệ thống sông Thu Bồn',
          'Hệ thống sông Mã',
          'Hệ thống sông Hồng (đặc biệt là nhánh sông Đà)',
        ],
        answer_index: 3,
        explanation:
          'Hệ thống sông Hồng chiếm khoảng 37% tổng trữ năng thủy điện cả nước, trong đó riêng nhánh sông Đà có độ dốc lớn, lưu lượng dồi dào, đặt các nhà máy lớn nhất nước là Sơn La (2.400 MW), Hòa Bình (1.920 MW) và Lai Châu (1.200 MW).',
      },
    ],
  },

  {
    id: 'dia-li-12-giao-thong-van-tai-logistics-bac-nam',
    subject: 'dia_li',
    title: 'Mạng lưới giao thông Bắc – Nam, cảng biển và tối ưu chi phí logistics',
    grade: 12,
    chapter: 'Địa lí ngành Giao thông vận tải và Bưu chính viễn thông',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'vn_regions',
    summary:
      'So sánh hiệu quả kinh tế, tốc độ và phát thải giữa 4 phương thức vận tải trên hành lang Bắc – Nam (Hà Nội ↔ TP. Hồ Chí Minh ~1.720 km): đường bộ cao tốc, đường sắt, đường biển ven bờ (Hải Phòng – Cái Mép) và đường hàng không.',
    tags: ['giao thông vận tải', 'logistics', 'cao tốc Bắc Nam', 'cảng biển', 'Địa lí 12'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'cargo_tons',
        label: 'Khối lượng lô hàng vận chuyển',
        unit: 'tấn',
        min: 10,
        max: 500,
        step: 10,
        default: 100,
        kind: 'range',
      },
      {
        key: 'haul_km',
        label: 'Cự li vận chuyển dọc trục Bắc – Nam',
        unit: 'km',
        min: 200,
        max: 1800,
        step: 100,
        default: 1700,
        kind: 'range',
      },
      {
        key: 'transport_mode',
        label: 'Phương thức vận tải chính',
        min: 0,
        max: 3,
        step: 1,
        default: 0,
        kind: 'select',
        options: [
          { value: 0, label: 'Đường bộ (Cao tốc Bắc – Nam)' },
          { value: 1, label: 'Đường sắt (Thống Nhất)' },
          { value: 2, label: 'Đường biển (Hải Phòng – Cái Mép)' },
          { value: 3, label: 'Đường hàng không (Nội Bài – Tân Sơn Nhất)' },
        ],
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Chuyển phương thức sang "Đường biển (Hải Phòng – Cái Mép)" cho tuyến 1.700 km để thấy chi phí logistics mỗi tấn-km và phát thải CO₂ thấp nhất trong cả 4 phương thức.',
        check: { param: 'transport_mode', op: 'eq', value: 2 },
        hint: 'Chọn tùy chọn "Đường biển".',
      },
      {
        id: 's2',
        instruction:
          'Chuyển sang "Đường hàng không" để so sánh tốc độ giao hàng cực nhanh (~4–6 giờ tính cả làm thủ tục) nhưng chi phí cao gấp hàng chục lần đường biển.',
        check: { param: 'transport_mode', op: 'eq', value: 3 },
        hint: 'Chọn tùy chọn "Đường hàng không".',
      },
      {
        id: 's3',
        instruction:
          'Tăng khối lượng lô hàng lên >= 300 tấn và so sánh biểu đồ cột tổng chi phí giữa 4 phương thức để thấy vì sao hàng cồng kềnh cần chuyển dịch sang đường sắt & đường biển.',
        check: { param: 'cargo_tons', op: 'gte', value: 300 },
        hint: 'Kéo khối lượng lô hàng lên >= 300 tấn.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Khối lượng luân chuyển hàng hóa',
          latex: 'L = Q_{\\text{tấn}} \\cdot d_{\\text{km}} \\;(\\text{tấn}\\cdot\\text{km})',
        },
        {
          label: 'Chi phí vận tải đa phương thức',
          latex: 'C = c_{\\text{đơn giá}} \\cdot Q \\cdot d + C_{\\text{bốc xếp}}',
        },
      ],
      readouts: [
        {
          label: 'Khối lượng luân chuyển',
          expr: 'cargo_tons * haul_km / 1000',
          unit: 'nghìn tấn·km',
          precision: 1,
        },
        {
          label: 'Tổng chi phí vận chuyển ước tính',
          expr: 'cargo_tons * haul_km * (1.55 * step(0.5 - abs(transport_mode - 0)) + 0.72 * step(0.5 - abs(transport_mode - 1)) + 0.34 * step(0.5 - abs(transport_mode - 2)) + 14.5 * step(0.5 - abs(transport_mode - 3))) / 1000',
          unit: 'triệu VNĐ',
          precision: 1,
        },
        {
          label: 'Thời gian vận chuyển dự kiến',
          expr: '(haul_km / 65 + 4) * step(0.5 - abs(transport_mode - 0)) + (haul_km / 48 + 8) * step(0.5 - abs(transport_mode - 1)) + (haul_km / 26 + 24) * step(0.5 - abs(transport_mode - 2)) + (haul_km / 750 + 4) * step(0.5 - abs(transport_mode - 3))',
          unit: 'giờ',
          precision: 1,
        },
        {
          label: 'Phát thải CO₂ của lô hàng',
          expr: 'cargo_tons * haul_km * (95 * step(0.5 - abs(transport_mode - 0)) + 28 * step(0.5 - abs(transport_mode - 1)) + 16 * step(0.5 - abs(transport_mode - 2)) + 580 * step(0.5 - abs(transport_mode - 3))) / 1e6',
          unit: 'tấn CO₂',
          precision: 2,
        },
      ],
      chart: {
        kind: 'bar',
        title: 'So sánh chi phí vận chuyển (triệu VNĐ) 3 phương thức mặt đất/biển',
        x_label: 'Phương thức vận tải',
        y_label: 'Chi phí (triệu VNĐ)',
        bars: [
          { label: 'Đường bộ', expr: 'cargo_tons * haul_km * 1.55 / 1000', color: '#F59E0B' },
          { label: 'Đường sắt', expr: 'cargo_tons * haul_km * 0.72 / 1000', color: '#6366F1' },
          { label: 'Đường biển', expr: 'cargo_tons * haul_km * 0.34 / 1000', color: '#0EA5E9' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-43',
        question:
          'Loại hình giao thông vận tải nào hiện chiếm tỉ trọng lớn nhất về khối lượng vận chuyển hàng hóa ở Việt Nam, và loại hình nào có khối lượng luân chuyển (tấn·km) lớn nhất?',
        options: [
          'Đường hàng không đứng đầu cả hai chỉ tiêu',
          'Đường sắt đứng đầu vận chuyển; đường sông đứng đầu luân chuyển',
          'Đường bộ đứng đầu về khối lượng vận chuyển (tấn), trong khi đường biển đứng đầu về khối lượng luân chuyển (tấn·km) nhờ cự li rất dài',
          'Đường ống đứng đầu cả vận chuyển lẫn luân chuyển',
        ],
        answer_index: 2,
        explanation:
          'Đường bộ cơ động nên dẫn đầu khối lượng hàng hóa vận chuyển (tấn); đường biển chuyên chở khối lượng lớn đi các tuyến Bắc–Nam và quốc tế rất xa nên dẫn đầu về khối lượng luân chuyển (tấn·km).',
      },
    ],
  },

  {
    id: 'dia-li-9-du-lich-va-di-san-viet-nam',
    subject: 'dia_li',
    title: 'Tài nguyên du lịch, Di sản UNESCO và phát triển du lịch bền vững Việt Nam',
    grade: 9,
    chapter: 'Địa lí ngành Dịch vụ – Du lịch Việt Nam',
    difficulty: 'co_ban',
    engine_type: 'geo_earth_climate_3d',
    scene: 'vn_regions',
    summary:
      'Khảo sát sức chứa sinh thái (Carrying Capacity) và cân bằng giữa tăng trưởng doanh thu với bảo tồn tài nguyên tại các cụm Di sản Thế giới UNESCO tiêu biểu của Việt Nam (Vịnh Hạ Long, Tràng An, Phong Nha – Kẻ Bàng, Phố cổ Hội An – Cố đô Huế).',
    tags: ['du lịch', 'di sản UNESCO', 'Vịnh Hạ Long', 'Tràng An', 'du lịch bền vững', 'Địa lí 9'],
    estimated_minutes: 11,
    preset_params: [
      {
        key: 'annual_visitors',
        label: 'Lượng khách du lịch hằng năm tại khu di sản',
        unit: 'triệu lượt',
        min: 1,
        max: 14,
        step: 1,
        default: 5,
        kind: 'range',
      },
      {
        key: 'avg_stay_days',
        label: 'Số ngày lưu trú trung bình mỗi khách',
        unit: 'ngày',
        min: 1,
        max: 6,
        step: 0.5,
        default: 2.0,
        kind: 'range',
      },
      {
        key: 'green_reinvest',
        label: 'Tỉ lệ doanh thu tái đầu tư bảo tồn & xử lí rác',
        unit: '%',
        min: 5,
        max: 35,
        step: 5,
        default: 10,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Tăng lượng khách lên >= 12 triệu lượt/năm trong khi giữ tỉ lệ tái đầu tư bảo tồn thấp (10%) để thấy áp lực quá tải sinh thái vượt ngưỡng 100% sức chứa.',
        check: { param: 'annual_visitors', op: 'gte', value: 12 },
        hint: 'Kéo lượng khách du lịch hằng năm lên >= 12 triệu lượt.',
      },
      {
        id: 's2',
        instruction:
          'Tăng số ngày lưu trú trung bình lên >= 4 ngày (phát triển du lịch trải nghiệm văn hóa, ẩm thực, nghỉ dưỡng chất lượng cao) để nâng doanh thu mà không cần tăng ồ ạt số lượt khách.',
        check: { param: 'avg_stay_days', op: 'gte', value: 4 },
        hint: 'Kéo số ngày lưu trú trung bình lên >= 4 ngày.',
      },
      {
        id: 's3',
        instruction:
          'Tăng tỉ lệ tái đầu tư bảo tồn lên >= 25% để cải thiện chỉ số bền vững di sản.',
        check: { param: 'green_reinvest', op: 'gte', value: 25 },
        hint: 'Kéo tỉ lệ tái đầu tư bảo tồn lên >= 25%.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Doanh thu du lịch theo lượt khách và chi tiêu lưu trú',
          latex: 'R = N_{\\text{khách}} \\cdot D_{\\text{lưu trú}} \\cdot c_{\\text{ngày}}',
        },
        {
          label: 'Chỉ số áp lực sức chứa sinh thái',
          latex: 'P_{\\text{tải}} = \\frac{N_{\\text{khách}}}{K_0(1 + 0{,}015\\,\\beta_{\\text{bảo tồn}})}\\times 100\\%',
        },
      ],
      readouts: [
        {
          label: 'Tổng doanh thu khu du lịch ước tính',
          expr: 'annual_visitors * avg_stay_days * 1.45',
          unit: 'nghìn tỉ VNĐ',
          precision: 2,
        },
        {
          label: 'Mức sử dụng sức chứa sinh thái (<100% an toàn)',
          expr: '(annual_visitors / (7.5 * (1 + 0.015 * green_reinvest))) * 100',
          unit: '%',
          precision: 0,
        },
        {
          label: 'Quỹ bảo tồn di sản & môi trường',
          expr: 'annual_visitors * avg_stay_days * 1.45 * (green_reinvest / 100)',
          unit: 'nghìn tỉ VNĐ',
          precision: 2,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Doanh thu du lịch (nghìn tỉ VNĐ) theo số ngày lưu trú trung bình',
        x_label: 'Số ngày lưu trú trung bình (ngày)',
        y_label: 'Doanh thu (nghìn tỉ VNĐ)',
        x_min: 1,
        x_max: 6,
        samples: 20,
        series: [
          {
            name: 'Doanh thu du lịch (nghìn tỉ VNĐ)',
            expr: 'annual_visitors * x * 1.45',
            color: '#EC4899',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-44',
        question:
          'Di sản nào của Việt Nam là Di sản Thế giới hỗn hợp đầu tiên ở Đông Nam Á (được UNESCO công nhận cả về tiêu chí văn hóa lẫn thiên nhiên)?',
        options: [
          'Phố cổ Hội An',
          'Thánh địa Mỹ Sơn',
          'Vịnh Hạ Long',
          'Quần thể danh thắng Tràng An (Ninh Bình)',
        ],
        answer_index: 3,
        explanation:
          'Năm 2014, Quần thể danh thắng Tràng An (Ninh Bình) được UNESCO ghi danh là Di sản Văn hóa và Thiên nhiên Thế giới (di sản hỗn hợp) đầu tiên của Việt Nam và Đông Nam Á.',
      },
    ],
  },

  {
    id: 'dia-li-11-toan-cau-hoa-khu-vuc-hoa-asean-thuong-mai',
    subject: 'dia_li',
    title: 'Toàn cầu hóa, hội nhập ASEAN và cán cân xuất nhập khẩu Việt Nam',
    grade: 11,
    chapter: 'Toàn cầu hóa, khu vực hóa kinh tế & ASEAN',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'vn_regions',
    summary:
      'Phân tích cán cân thương mại (Xuất siêu / Nhập siêu), độ mở nền kinh tế (Tổng kim ngạch XNK / GDP) và vai trò của các hiệp định thương mại tự do thế hệ mới (AFTA/ASEAN, CPTPP, EVFTA, RCEP) đối với tăng trưởng xuất khẩu Việt Nam.',
    tags: ['toàn cầu hóa', 'ASEAN', 'xuất nhập khẩu', 'cán cân thương mại', 'Địa lí 11'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'export_bn',
        label: 'Kim ngạch xuất khẩu (Việt Nam 2024 ≈ 405 tỉ USD)',
        unit: 'tỉ USD',
        min: 150,
        max: 550,
        step: 25,
        default: 375,
        kind: 'range',
      },
      {
        key: 'import_bn',
        label: 'Kim ngạch nhập khẩu',
        unit: 'tỉ USD',
        min: 150,
        max: 550,
        step: 25,
        default: 350,
        kind: 'range',
      },
      {
        key: 'gdp_bn',
        label: 'Quy mô GDP quốc gia',
        unit: 'tỉ USD',
        min: 250,
        max: 700,
        step: 25,
        default: 450,
        kind: 'range',
      },
      {
        key: 'domestic_val_pct',
        label: 'Tỉ lệ nội địa hóa (giá trị gia tăng trong nước)',
        unit: '%',
        min: 20,
        max: 75,
        step: 5,
        default: 35,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Tăng kim ngạch xuất khẩu lên >= 425 tỉ USD trong khi giữ nhập khẩu ở 350 tỉ USD để quan sát trạng thái xuất siêu (+75 tỉ USD) và tỉ lệ xuất/nhập > 120%.',
        check: { param: 'export_bn', op: 'gte', value: 425 },
        hint: 'Kéo kim ngạch xuất khẩu lên >= 425 tỉ USD.',
      },
      {
        id: 's2',
        instruction:
          'Tăng tỉ lệ nội địa hóa (công nghiệp hỗ trợ trong nước) lên >= 60% để thấy giá trị giữ lại thực chất cho nền kinh tế Việt Nam tăng mạnh.',
        check: { param: 'domestic_val_pct', op: 'gte', value: 60 },
        hint: 'Kéo tỉ lệ nội địa hóa lên >= 60%.',
      },
      {
        id: 's3',
        instruction:
          'Đọc chỉ số Độ mở thương mại (Tổng XNK / GDP): Việt Nam nằm trong nhóm có độ mở kinh tế hàng đầu ASEAN (>150% GDP), vừa tạo cơ hội tăng trưởng vừa đòi hỏi chống chịu tốt trước biến động toàn cầu.',
        hint: 'Quan sát giá trị "Độ mở thương mại (XNK / GDP)" ở bảng chỉ số trực tiếp.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Cán cân thương mại và Tổng kim ngạch XNK',
          latex: 'B = X - M, \\qquad T = X + M',
        },
        {
          label: 'Độ mở thương mại của nền kinh tế',
          latex: 'O_{\\text{TM}} = \\frac{X + M}{\\text{GDP}}\\times 100\\%',
        },
      ],
      readouts: [
        {
          label: 'Tổng kim ngạch XNK',
          expr: 'export_bn + import_bn',
          unit: 'tỉ USD',
          precision: 0,
        },
        {
          label: 'Cán cân thương mại (+Xuất siêu / -Nhập siêu)',
          expr: 'export_bn - import_bn',
          unit: 'tỉ USD',
          precision: 0,
        },
        {
          label: 'Độ mở thương mại (XNK / GDP)',
          expr: '((export_bn + import_bn) / max(50, gdp_bn)) * 100',
          unit: '% GDP',
          precision: 1,
        },
        {
          label: 'Giá trị gia tăng nội địa từ xuất khẩu',
          expr: 'export_bn * (domestic_val_pct / 100)',
          unit: 'tỉ USD',
          precision: 1,
        },
      ],
      chart: {
        kind: 'bar',
        title: 'Cấu trúc Xuất khẩu – Nhập khẩu – Giá trị giữ lại nội địa (tỉ USD)',
        x_label: 'Chỉ tiêu thương mại',
        y_label: 'Tỉ USD',
        bars: [
          { label: 'Xuất khẩu', expr: 'export_bn', color: '#10B981' },
          { label: 'Nhập khẩu', expr: 'import_bn', color: '#F59E0B' },
          { label: 'Giá trị nội địa', expr: 'export_bn * (domestic_val_pct / 100)', color: '#6366F1' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-45',
        question: 'Mục tiêu cốt lõi của Khu vực Mậu dịch Tự do ASEAN (AFTA) và Cộng đồng Kinh tế ASEAN (AEC) là gì?',
        options: [
          'Tăng thuế quan giữa các nước thành viên ASEAN lên mức tối đa',
          'Cắt giảm hàng rào thuế quan, thúc đẩy tự do lưu chuyển hàng hóa, dịch vụ, đầu tư và lao động có tay nghề trong khu vực',
          'Thay thế toàn bộ tiền tệ các nước Đông Nam Á bằng một đồng tiền chung duy nhất từ năm 2015',
          'Cấm các doanh nghiệp ngoài Đông Nam Á đầu tư vào khu vực',
        ],
        answer_index: 1,
        explanation:
          'AFTA và AEC hướng tới hình thành thị trường và cơ sở sản xuất thống nhất, cắt giảm thuế quan nội khối về 0–5% và thuận lợi hóa thương mại, đầu tư, dịch vụ trong ASEAN.',
      },
    ],
  },

  // =========================================================================
  // NHÓM 7: 7 VÙNG KINH TẾ VIỆT NAM, KINH TẾ BIỂN & VÙNG KTTĐ (46–54)
  // =========================================================================
  {
    id: 'dia-li-12-vung-trung-du-mien-nui-bac-bo',
    subject: 'dia_li',
    title: 'Vùng Trung du và miền núi Bắc Bộ: Thủy điện, khoáng sản & cây cận nhiệt',
    grade: 12,
    chapter: 'Phát triển các vùng kinh tế – Trung du và miền núi Bắc Bộ',
    difficulty: 'co_ban',
    engine_type: 'geo_earth_climate_3d',
    scene: 'vn_regions',
    summary:
      'Khám phá thế mạnh độc đáo của vùng có diện tích lớn nhất cả nước (14 tỉnh): trữ năng thủy điện lớn nhất (sông Đà, sông Chảy), giàu khoáng sản bậc nhất (than Quảng Ninh liền kề, sắt, apatit Lào Cai, bô-xít), cây công nghiệp – dược liệu cận nhiệt ôn đới (chè Thái Nguyên, Mộc Châu) và chăn nuôi gia súc lớn.',
    tags: ['Trung du miền núi Bắc Bộ', 'thủy điện', 'chè', 'khoáng sản', 'vùng kinh tế', 'Địa lí 12'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'hydro_gw',
        label: 'Công suất khai thác thủy điện toàn vùng',
        unit: 'GW',
        min: 4,
        max: 12,
        step: 1,
        default: 8,
        kind: 'range',
      },
      {
        key: 'tea_area_kha',
        label: 'Diện tích chuyên canh chè & cây ăn quả cận nhiệt',
        unit: 'nghìn ha',
        min: 60,
        max: 160,
        step: 10,
        default: 100,
        kind: 'range',
      },
      {
        key: 'forest_prot_pct',
        label: 'Độ che phủ rừng phòng hộ đầu nguồn',
        unit: '%',
        min: 35,
        max: 68,
        step: 3,
        default: 53,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Tăng công suất khai thác thủy điện lên >= 10 GW để tính sản lượng điện cung cấp cho hệ thống lưới điện quốc gia từ bậc thang sông Đà và sông Gâm.',
        check: { param: 'hydro_gw', op: 'gte', value: 10 },
        hint: 'Kéo công suất khai thác thủy điện lên >= 10 GW.',
      },
      {
        id: 's2',
        instruction:
          'Mở rộng diện tích chè đặc sản & cây ăn quả ôn đới (mận, đào, hồi, quế) lên >= 130 nghìn ha và quan sát giá trị nông – lâm sản vùng.',
        check: { param: 'tea_area_kha', op: 'gte', value: 130 },
        hint: 'Kéo diện tích chuyên canh chè & cây ăn quả lên >= 130 nghìn ha.',
      },
      {
        id: 's3',
        instruction:
          'Nâng độ che phủ rừng đầu nguồn lên >= 62% để đảm bảo ổn định nguồn nước hồ thủy điện và giảm thiểu nguy cơ lũ quét, sạt lở đất.',
        check: { param: 'forest_prot_pct', op: 'gte', value: 62 },
        hint: 'Kéo độ che phủ rừng phòng hộ lên >= 62%.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số phát triển bền vững vùng miền núi',
          latex: 'I_{\\text{BV}} = 0{,}45\\,E_{\\text{thủy điện}} + 0{,}30\\,V_{\\text{chè/quả}} + 0{,}25\\,C_{\\text{rừng}}',
        },
      ],
      readouts: [
        {
          label: 'Sản lượng thủy điện toàn vùng ước tính',
          expr: 'hydro_gw * 3.85 * (0.85 + 0.003 * forest_prot_pct)',
          unit: 'tỉ kWh/năm',
          precision: 1,
        },
        {
          label: 'Giá trị sản lượng chè & cây cận nhiệt',
          expr: 'tea_area_kha * 0.24',
          unit: 'nghìn tỉ VNĐ',
          precision: 1,
        },
        {
          label: 'Chỉ số giảm thiểu rủi ro lũ quét – sạt lở',
          expr: 'clamp((forest_prot_pct - 25) * 2.1, 15, 96)',
          unit: 'điểm/100',
          precision: 0,
        },
      ],
      chart: {
        kind: 'bar',
        title: 'Đóng góp giá trị kinh tế quy đổi 3 trụ cột thế mạnh TDMN Bắc Bộ',
        x_label: 'Thế mạnh vùng',
        y_label: 'Giá trị quy đổi (nghìn tỉ VNĐ)',
        bars: [
          { label: 'Thủy điện', expr: 'hydro_gw * 3.85 * 1.4', color: '#0EA5E9' },
          { label: 'Chè & Cây cận nhiệt', expr: 'tea_area_kha * 0.24', color: '#84CC16' },
          { label: 'Dịch vụ MT rừng', expr: 'forest_prot_pct * 0.45', color: '#10B981' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-46',
        question:
          'Nhờ đặc điểm tự nhiên nổi bật nào mà Trung du và miền núi Bắc Bộ có thế mạnh đặc biệt về trồng cây công nghiệp, cây dược liệu và rau quả có nguồn gốc cận nhiệt – ôn đới?',
        options: [
          'Khí hậu cận xích đạo nóng quanh năm không có mùa đông',
          'Địa hình đồng bằng phù sa ven biển rộng và bằng phẳng nhất nước',
          'Lượng mưa rất ít dưới 500 mm/năm trên toàn vùng',
          'Khí hậu nhiệt đới ẩm gió mùa có mùa đông lạnh nhất cả nước kết hợp sự phân hóa theo độ cao địa hình',
        ],
        answer_index: 3,
        explanation:
          'Trung du và miền núi Bắc Bộ đón gió mùa Đông Bắc sớm và mạnh nhất, kết hợp địa hình núi cao nên có mùa đông lạnh kéo dài, cực kì thích hợp cho chè, hồi, quế, tam thất, mận, đào và rau ôn đới (Sa Pa).',
      },
    ],
  },

  {
    id: 'dia-li-12-vung-dong-bang-song-hong',
    subject: 'dia_li',
    title: 'Vùng Đồng bằng sông Hồng: Chuyển dịch cơ cấu kinh tế, công nghiệp cao & thâm canh',
    grade: 12,
    chapter: 'Phát triển các vùng kinh tế – Đồng bằng sông Hồng',
    difficulty: 'co_ban',
    engine_type: 'geo_earth_climate_3d',
    scene: 'vn_regions',
    summary:
      'Phân tích bài toán cân đối dân số mật độ cao nhất cả nước (>1.000 người/km²) với đất nông nghiệp bình quân đầu người thấp ở Đồng bằng sông Hồng thông qua chuyển dịch mạnh sang công nghiệp điện tử – bán dẫn (Hà Nội, Bắc Ninh, Hải Phòng), kinh tế biển và vụ đông ưa lạnh giá trị cao.',
    tags: ['Đồng bằng sông Hồng', 'mật độ dân số', 'vụ đông', 'công nghiệp công nghệ cao', 'Địa lí 12'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'hitech_share',
        label: 'Tỉ trọng công nghiệp công nghệ cao & dịch vụ',
        unit: '%',
        min: 60,
        max: 95,
        step: 5,
        default: 80,
        kind: 'range',
      },
      {
        key: 'winter_crop_pct',
        label: 'Tỉ lệ mở rộng vụ đông rau quả ưa lạnh',
        unit: '%',
        min: 10,
        max: 60,
        step: 5,
        default: 30,
        kind: 'range',
      },
      {
        key: 'pop_density_k',
        label: 'Mật độ dân số toàn vùng',
        unit: 'nghìn người/km²',
        min: 0.9,
        max: 1.5,
        step: 0.1,
        default: 1.1,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Tăng tỉ trọng công nghiệp công nghệ cao & dịch vụ lên >= 90% để theo dõi GRDP bình quân đầu người và năng suất lao động vùng tăng vượt bậc.',
        check: { param: 'hitech_share', op: 'gte', value: 90 },
        hint: 'Kéo tỉ trọng công nghiệp công nghệ cao & dịch vụ lên >= 90%.',
      },
      {
        id: 's2',
        instruction:
          'Mở rộng tỉ lệ gieo trồng vụ đông ưa lạnh (khoai tây, su hào, cải bắp, hoa xuất khẩu) lên >= 50% để nâng hệ số sử dụng đất nông nghiệp lên gần 3 vụ/năm.',
        check: { param: 'winter_crop_pct', op: 'gte', value: 50 },
        hint: 'Kéo tỉ lệ mở rộng vụ đông lên >= 50%.',
      },
      {
        id: 's3',
        instruction:
          'Quan sát diện tích đất nông nghiệp bình quân đầu người giảm khi mật độ dân số tăng lên 1,4 nghìn người/km², lý giải vì sao ĐBSH bắt buộc phải thâm canh và chuyển dịch cơ cấu kinh tế.',
        check: { param: 'pop_density_k', op: 'gte', value: 1.4 },
        hint: 'Kéo mật độ dân số toàn vùng lên >= 1,4 nghìn người/km².',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Hệ số sử dụng đất nông nghiệp với vụ đông',
          latex: 'K_{\\text{đất}} = 2{,}0 + \\frac{W_{\\text{vụ đông}}}{100}',
        },
        {
          label: 'Đất canh tác bình quân đầu người',
          latex: 's_{\\text{người}} = \\frac{0{,}38\\times 10^6}{\\rho_{\\text{dân}}}\\;(\\text{m}^2/\\text{người})',
        },
      ],
      readouts: [
        {
          label: 'Đất nông nghiệp bình quân đầu người',
          expr: '380 / max(0.5, pop_density_k)',
          unit: 'm²/người',
          precision: 0,
        },
        {
          label: 'Hệ số sử dụng đất gieo trồng',
          expr: '2.0 + winter_crop_pct / 100',
          unit: 'vụ/năm',
          precision: 2,
        },
        {
          label: 'GRDP bình quân đầu người ước tính',
          expr: '2.4 + 0.085 * (hitech_share - 50) + 0.012 * winter_crop_pct',
          unit: 'nghìn USD',
          precision: 2,
        },
      ],
      chart: {
        kind: 'line',
        title: 'GRDP bình quân đầu người (nghìn USD) theo mức chuyển dịch công nghệ cao',
        x_label: 'Tỉ trọng CN công nghệ cao & Dịch vụ (%)',
        y_label: 'GRDP/người (nghìn USD)',
        x_min: 60,
        x_max: 95,
        samples: 20,
        series: [
          {
            name: 'GRDP/người (nghìn USD)',
            expr: '2.4 + 0.085 * (x - 50) + 0.012 * winter_crop_pct',
            color: '#6366F1',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-47',
        question:
          'Nhờ có một mùa đông lạnh, hoạt động sản xuất nông nghiệp đặc trưng mang lại hiệu quả kinh tế cao tại Đồng bằng sông Hồng mà Đồng bằng sông Cửu Long không có là gì?',
        options: [
          'Trồng cây cao su quy mô công nghiệp lớn nhất cả nước',
          'Đánh bắt cá ngừ đại dương xa bờ lớn nhất cả nước',
          'Trồng hồ tiêu trên đất đỏ ba-dan',
          'Phát triển vụ đông thành vụ sản xuất chính với nhiều loại rau, củ, quả ưa lạnh',
        ],
        answer_index: 3,
        explanation:
          'Mùa đông lạnh do gió mùa Đông Bắc giúp nông dân ĐBSH phát triển vụ đông với các cây ưa lạnh (khoai tây, su hào, bắp cải, cà chua, ngô đông) nâng cao giá trị trên mỗi ha đất.',
      },
    ],
  },

  {
    id: 'dia-li-12-vung-bac-trung-bo',
    subject: 'dia_li',
    title: 'Vùng Bắc Trung Bộ: Cơ cấu nông – lâm – ngư nghiệp liên hoàn Tây – Đông',
    grade: 12,
    chapter: 'Phát triển các vùng kinh tế – Bắc Trung Bộ',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'vn_regions',
    summary:
      'Khảo sát mô hình tổ chức không gian kinh tế đặc thù theo lát cắt hẹp ngang Tây – Đông của 6 tỉnh Bắc Trung Bộ (Thanh Hóa đến Thừa Thiên Huế): đồi núi phía Tây (lâm nghiệp, cây công nghiệp lâu năm, chăn nuôi trâu bò) → đồng bằng hẹp (cây công nghiệp hằng năm lạc/mía, lúa) → ven biển (rừng phi lao chắn cát, ngư nghiệp & cảng Nghi Sơn – Vũng Áng).',
    tags: ['Bắc Trung Bộ', 'nông lâm ngư nghiệp', 'lát cắt Tây Đông', 'rừng chắn cát', 'Địa lí 12'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'west_forest',
        label: 'Đầu tư lâm nghiệp & bảo vệ rừng đầu nguồn phía Tây',
        unit: '%',
        min: 30,
        max: 90,
        step: 10,
        default: 50,
        kind: 'range',
      },
      {
        key: 'plain_crops',
        label: 'Tỉ lệ cây công nghiệp ngắn ngày (lạc, mía) vùng đồng bằng cát pha',
        unit: '%',
        min: 15,
        max: 65,
        step: 5,
        default: 35,
        kind: 'range',
      },
      {
        key: 'coast_fish_port',
        label: 'Năng lực đánh bắt xa bờ & rừng phi lao chắn cát ven biển',
        unit: '%',
        min: 30,
        max: 95,
        step: 5,
        default: 55,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Tăng đầu tư lâm nghiệp & rừng phòng hộ phía Tây lên >= 80% để giảm thiệt hại lũ ống, lũ quét trên các sông ngắn và dốc của Bắc Trung Bộ.',
        check: { param: 'west_forest', op: 'gte', value: 80 },
        hint: 'Kéo đầu tư lâm nghiệp phía Tây lên >= 80%.',
      },
      {
        id: 's2',
        instruction:
          'Tăng năng lực ngư nghiệp & rừng phòng hộ chắn cát ven biển lên >= 80% để ngăn cát bay, cát chảy và nâng cao sản lượng thủy sản biển.',
        check: { param: 'coast_fish_port', op: 'gte', value: 80 },
        hint: 'Kéo thanh trượt ven biển lên >= 80%.',
      },
      {
        id: 's3',
        instruction:
          'So sánh biểu đồ 3 dải địa hình Tây – Giữa – Đông: chỉ số liên hoàn đạt cực đại khi cả 3 phân vùng đều phát triển cân bằng và bổ trợ lẫn nhau.',
        hint: 'Quan sát chỉ số liên hoàn Tây – Đông khi điều chỉnh đồng đều 3 thanh trượt.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số hiệu quả cơ cấu liên hoàn Nông – Lâm – Ngư nghiệp',
          latex: 'I_{\\text{LH}} = \\left(W_{\\text{lâm}}\\cdot M_{\\text{nông}}\\cdot E_{\\text{ngư}}\\right)^{1/3}',
        },
      ],
      readouts: [
        {
          label: 'Chỉ số liên hoàn Tây – Đông (trung bình nhân)',
          expr: 'cbrt(max(1, west_forest * (plain_crops + 25) * coast_fish_port))',
          unit: 'điểm',
          precision: 1,
        },
        {
          label: 'Mức giảm thiệt hại thiên tai (bão, lũ, cát bay)',
          expr: 'clamp(0.45 * west_forest + 0.45 * coast_fish_port, 20, 88)',
          unit: '%',
          precision: 0,
        },
        {
          label: 'Giá trị nông – lâm – thủy sản quy đổi',
          expr: '0.55 * west_forest + 0.65 * plain_crops + 0.8 * coast_fish_port',
          unit: 'nghìn tỉ VNĐ',
          precision: 1,
        },
      ],
      chart: {
        kind: 'bar',
        title: 'Đóng góp giá trị kinh tế theo 3 dải lãnh thổ Tây → Đông Bắc Trung Bộ',
        x_label: 'Phân vùng địa hình Bắc Trung Bộ',
        y_label: 'Giá trị quy đổi (nghìn tỉ VNĐ)',
        bars: [
          { label: 'Đồi núi phía Tây (Lâm)', expr: '0.55 * west_forest', color: '#10B981' },
          { label: 'Đồng bằng (Nông)', expr: '0.65 * plain_crops + 16', color: '#EAB308' },
          { label: 'Ven biển (Ngư)', expr: '0.8 * coast_fish_port', color: '#0EA5E9' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-48',
        question:
          'Vì sao mọi tỉnh ở Bắc Trung Bộ đều có thể và cần thiết phải hình thành cơ cấu nông – lâm – ngư nghiệp liên hoàn?',
        options: [
          'Vì các tỉnh Bắc Trung Bộ đều không giáp biển Đông',
          'Vì mọi tỉnh trong vùng đều trải dài theo chiều Tây – Đông với đủ 3 dạng địa hình: núi và gò đồi phía Tây, đồng bằng ở giữa và biển – đảo phía Đông',
          'Vì vùng không có tài nguyên khoáng sản và công nghiệp',
          'Vì đây là vùng có diện tích đồng bằng châu thổ lớn nhất cả nước',
        ],
        answer_index: 1,
        explanation:
          'Đặc thù hình thể hẹp ngang nhưng mọi tỉnh từ Thanh Hóa đến Thừa Thiên Huế đều kéo dài từ biên giới Lào ra Biển Đông nên đều sở hữu đầy đủ núi – đồng bằng – biển, tạo điều kiện liên kết lâm – nông – ngư nghiệp.',
      },
    ],
  },

  {
    id: 'dia-li-12-vung-duyen-hai-nam-trung-bo',
    subject: 'dia_li',
    title: 'Vùng Duyên hải Nam Trung Bộ: Kinh tế biển tổng hợp, cảng nước sâu & năng lượng tái tạo',
    grade: 12,
    chapter: 'Phát triển các vùng kinh tế – Duyên hải Nam Trung Bộ',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'vn_regions',
    summary:
      'Khảo sát lợi thế đặc sắc của Duyên hải Nam Trung Bộ (Đà Nẵng đến Bình Thuận): bờ biển khúc khuỷu nhiều vũng vịnh nước sâu kín gió (Vân Phong, Cam Ranh, Quy Nhơn, Dung Quất), ngư trường lớn (Hoàng Sa – Trường Sa, Ninh Thuận – Bình Thuận), du lịch biển đảo và thủ phủ điện mặt trời – điện gió nhờ số giờ nắng cao nhất cả nước.',
    tags: ['Duyên hải Nam Trung Bộ', 'cảng nước sâu', 'Vân Phong', 'điện mặt trời', 'kinh tế biển', 'Địa lí 12'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'port_throughput',
        label: 'Sản lượng thông qua cụm cảng nước sâu',
        unit: 'triệu tấn/năm',
        min: 20,
        max: 120,
        step: 10,
        default: 50,
        kind: 'range',
      },
      {
        key: 'solar_wind_gw',
        label: 'Công suất điện mặt trời & điện gió (Ninh Thuận – Bình Thuận)',
        unit: 'GW',
        min: 2,
        max: 20,
        step: 2,
        default: 8,
        kind: 'range',
      },
      {
        key: 'coastal_tour_m',
        label: 'Lượng khách du lịch biển đảo (Đà Nẵng, Nha Trang, Mũi Né)',
        unit: 'triệu lượt',
        min: 10,
        max: 45,
        step: 5,
        default: 25,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Tăng sản lượng thông qua cụm cảng nước sâu (Đà Nẵng – Dung Quất – Quy Nhơn – Vân Phong – Cam Ranh) lên >= 90 triệu tấn/năm để mở rộng vai trò cửa ngõ ra biển cho Tây Nguyên và Nam Lào.',
        check: { param: 'port_throughput', op: 'gte', value: 90 },
        hint: 'Kéo sản lượng thông qua cảng nước sâu lên >= 90 triệu tấn/năm.',
      },
      {
        id: 's2',
        instruction:
          'Tăng công suất điện mặt trời và điện gió vùng cực Nam Trung Bộ lên >= 16 GW (tận dụng >2.500 giờ nắng/năm và gió mạnh ổn định) để tính sản lượng điện sạch hằng năm.',
        check: { param: 'solar_wind_gw', op: 'gte', value: 16 },
        hint: 'Kéo công suất điện mặt trời & gió lên >= 16 GW.',
      },
      {
        id: 's3',
        instruction:
          'Đẩy lượng khách du lịch biển đảo lên >= 35 triệu lượt và đối chiếu cơ cấu doanh thu 3 trụ cột kinh tế biển của vùng trên biểu đồ.',
        check: { param: 'coastal_tour_m', op: 'gte', value: 35 },
        hint: 'Kéo lượng khách du lịch biển đảo lên >= 35 triệu lượt.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Sản lượng điện sạch năng lượng tái tạo vùng cực Nam Trung Bộ',
          latex: 'E_{\\text{NLTT}} = P_{\\text{GW}} \\cdot 2{,}15 \\;(\\text{tỉ kWh/năm})',
        },
      ],
      readouts: [
        {
          label: 'Sản lượng điện gió & mặt trời hằng năm',
          expr: 'solar_wind_gw * 2.15',
          unit: 'tỉ kWh/năm',
          precision: 1,
        },
        {
          label: 'Doanh thu cảng biển & logistics hàng hải',
          expr: 'port_throughput * 0.62',
          unit: 'nghìn tỉ VNĐ',
          precision: 1,
        },
        {
          label: 'Tổng giá trị 3 trụ cột kinh tế biển vùng',
          expr: 'port_throughput * 0.62 + solar_wind_gw * 4.2 + coastal_tour_m * 3.1',
          unit: 'nghìn tỉ VNĐ',
          precision: 1,
        },
      ],
      chart: {
        kind: 'bar',
        title: 'Đóng góp 3 trụ cột kinh tế biển – năng lượng Duyên hải Nam Trung Bộ',
        x_label: 'Trụ cột kinh tế',
        y_label: 'Giá trị quy đổi (nghìn tỉ VNĐ)',
        bars: [
          { label: 'Cảng nước sâu', expr: 'port_throughput * 0.62', color: '#0284C7' },
          { label: 'Điện gió/mặt trời', expr: 'solar_wind_gw * 4.2', color: '#F59E0B' },
          { label: 'Du lịch biển đảo', expr: 'coastal_tour_m * 3.1', color: '#EC4899' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-49',
        question:
          'Điều kiện tự nhiên nào giúp Duyên hải Nam Trung Bộ có lợi thế hàng đầu cả nước để xây dựng các cảng biển nước sâu quốc tế như Vân Phong, Cam Ranh, Dung Quất?',
        options: [
          'Bờ biển có nhiều bãi lầy sú vẹt và cửa sông bồi tụ mạnh',
          'Đường bờ biển khúc khuỷu với nhiều vũng, vịnh sâu, kín gió nằm sát các tuyến hàng hải quốc tế',
          'Nằm hoàn toàn trong vịnh Bắc Bộ tránh được sóng đại dương',
          'Vùng thềm lục địa rất rộng và cực nông',
        ],
        answer_index: 1,
        explanation:
          'Các nhánh núi Trường Sơn Nam đâm sát ra biển tạo nên bờ biển khúc khuỷu, thềm lục địa hẹp sâu cùng nhiều vũng vịnh kín gió như Vân Phong, Cam Ranh, Quy Nhơn rất lí tưởng xây cảng nước sâu.',
      },
    ],
  },

  {
    id: 'dia-li-12-vung-tay-nguyen',
    subject: 'dia_li',
    title: 'Vùng Tây Nguyên: Đất đỏ ba-dan, cây công nghiệp lâu năm & rừng đầu nguồn',
    grade: 12,
    chapter: 'Phát triển các vùng kinh tế – Tây Nguyên',
    difficulty: 'co_ban',
    engine_type: 'geo_earth_climate_3d',
    scene: 'vn_regions',
    summary:
      'Phân tích cấu trúc các cao nguyên xếp tầng đất đỏ ba-dan giàu dinh dưỡng (Đắk Lắk, Pleiku, Lâm Viên, Di Linh), vùng chuyên canh cà phê – hồ tiêu – sầu riêng lớn nhất nước, khai thác bô-xít gắn với bảo vệ rừng đầu nguồn và giải quyết bài toán nước tưới mùa khô.',
    tags: ['Tây Nguyên', 'đất đỏ ba-dan', 'cà phê', 'bô-xít', 'rừng đầu nguồn', 'Địa lí 12'],
    estimated_minutes: 12,
    preset_params: [
      {
        key: 'plateau_elev',
        label: 'Độ cao bậc cao nguyên (Đắk Lắk 500m → Lâm Viên 1.500m)',
        unit: 'm',
        min: 400,
        max: 1600,
        step: 100,
        default: 600,
        kind: 'range',
      },
      {
        key: 'drip_irrig_pct',
        label: 'Tỉ lệ diện tích áp dụng tưới nhỏ giọt tiết kiệm nước mùa khô',
        unit: '%',
        min: 10,
        max: 90,
        step: 10,
        default: 30,
        kind: 'range',
      },
      {
        key: 'tn_forest_pct',
        label: 'Độ che phủ rừng Tây Nguyên',
        unit: '%',
        min: 35,
        max: 65,
        step: 5,
        default: 45,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Nâng độ cao cao nguyên lên 1.500 m (cao nguyên Lâm Viên – Đà Lạt) để thấy nhiệt độ trung bình giảm xuống ~18–19°C, thuận lợi trồng cà phê chè Arabica, chè, hoa và rau ôn đới.',
        check: { param: 'plateau_elev', op: 'gte', value: 1400 },
        hint: 'Kéo độ cao bậc cao nguyên lên >= 1.400 m.',
      },
      {
        id: 's2',
        instruction:
          'Tăng tỉ lệ tưới nhỏ giọt tiết kiệm nước mùa khô lên >= 70% để kiểm tra mức tiết kiệm nguồn nước ngầm (4–5 tháng mùa khô khắc nghiệt ở Tây Nguyên).',
        check: { param: 'drip_irrig_pct', op: 'gte', value: 70 },
        hint: 'Kéo tỉ lệ áp dụng tưới nhỏ giọt lên >= 70%.',
      },
      {
        id: 's3',
        instruction:
          'Nâng độ che phủ rừng lên >= 55% để thấy mực nước ngầm mùa khô ổn định hơn, hỗ trợ các bậc thang thủy điện sông Sê San, Srê Pôk và Đồng Nai.',
        check: { param: 'tn_forest_pct', op: 'gte', value: 55 },
        hint: 'Kéo độ che phủ rừng Tây Nguyên lên >= 55%.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Lượng nước tưới tiết kiệm nhờ công nghệ tưới nhỏ giọt',
          latex: 'W_{\\text{tưới}} = W_0\\left(1 - 0{,}45\\,\\eta_{\\text{nhỏ giọt}}\\right)',
        },
        {
          label: 'Nhiệt độ trung bình theo bậc cao nguyên Tây Nguyên',
          latex: 'T(h) \\approx 27{,}2 - 0{,}0058\\,h\\;(^\\circ\\text{C})',
        },
      ],
      readouts: [
        {
          label: 'Nhiệt độ trung bình năm bậc cao nguyên',
          expr: '27.2 - 0.0058 * plateau_elev',
          unit: '°C',
          precision: 1,
        },
        {
          label: 'Nhu cầu nước tưới mùa khô/ha cà phê',
          expr: '2600 * (1 - 0.0045 * drip_irrig_pct)',
          unit: 'm³/ha',
          precision: 0,
        },
        {
          label: 'Chỉ số an ninh nguồn nước ngầm mùa khô',
          expr: 'clamp(0.8 * tn_forest_pct + 0.45 * drip_irrig_pct, 25, 98)',
          unit: 'điểm/100',
          precision: 0,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Phân hóa nhiệt độ trung bình năm theo độ cao các cao nguyên Tây Nguyên',
        x_label: 'Độ cao cao nguyên (m)',
        y_label: 'Nhiệt độ trung bình năm (°C)',
        x_min: 400,
        x_max: 1600,
        samples: 24,
        series: [
          {
            name: 'Nhiệt độ TB năm (°C)',
            expr: '27.2 - 0.0058 * x',
            color: '#10B981',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-50',
        question:
          'Khó khăn tự nhiên lớn nhất ảnh hưởng trực tiếp tới sản xuất cây công nghiệp lâu năm và thủy điện ở Tây Nguyên là gì?',
        options: [
          'Mùa đông lạnh giá kéo dài kèm sương muối trên toàn vùng',
          'Thường xuyên bị nước biển dâng và triều cường xâm nhập mặn',
          'Mùa khô kéo dài 4–5 tháng gây thiếu nước tưới nghiêm trọng và nguy cơ cháy rừng cao',
          'Thiếu hoàn toàn đất đỏ ba-dan màu mỡ',
        ],
        answer_index: 2,
        explanation:
          'Khí hậu cận xích đạo Tây Nguyên phân hóa sâu sắc hai mùa mưa – khô; mùa khô (tháng 11 đến tháng 4) kéo dài, bốc hơi mạnh làm hạ thấp mực nước ngầm, đe dọa vùng cà phê – hồ tiêu và gây cháy rừng.',
      },
    ],
  },

  {
    id: 'dia-li-12-vung-dong-nam-bo',
    subject: 'dia_li',
    title: 'Vùng Đông Nam Bộ: Đầu tàu công nghiệp, dịch vụ, dầu khí & đổi mới sáng tạo',
    grade: 12,
    chapter: 'Phát triển các vùng kinh tế – Đông Nam Bộ',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'vn_regions',
    summary:
      'Khảo sát vùng dẫn đầu cả nước về quy mô GRDP (~31% GDP quốc gia), thu hút FDI, xuất khẩu và đô thị hóa (tứ giác TP. Hồ Chí Minh – Bình Dương – Đồng Nai – Bà Rịa–Vũng Tàu), giải quyết bài toán liên kết giao thông (Vành đai 3, sân bay Long Thành, cảng Cái Mép – Thị Vải) và bảo vệ môi trường lưu vực sông Đồng Nai.',
    tags: ['Đông Nam Bộ', 'TP. Hồ Chí Minh', 'FDI', 'Cái Mép', 'dầu khí', 'Địa lí 12'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'fdi_tech_idx',
        label: 'Chỉ số công nghiệp công nghệ cao & dịch vụ tài chính',
        unit: 'điểm',
        min: 50,
        max: 100,
        step: 5,
        default: 70,
        kind: 'range',
      },
      {
        key: 'infra_connect',
        label: 'Mức hoàn thiện hạ tầng liên kết (Vành đai, Long Thành, Cái Mép)',
        unit: '%',
        min: 30,
        max: 100,
        step: 10,
        default: 50,
        kind: 'range',
      },
      {
        key: 'green_treat_pct',
        label: 'Tỉ lệ xử lí nước thải khu công nghiệp đạt chuẩn',
        unit: '%',
        min: 50,
        max: 100,
        step: 5,
        default: 75,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Tăng mức hoàn thiện hạ tầng liên kết vùng lên >= 90% (cao tốc, Vành đai 3–4, cảng hàng không Long Thành) để quan sát chi phí logistics giảm và tốc độ tăng trưởng GRDP tăng tốc.',
        check: { param: 'infra_connect', op: 'gte', value: 90 },
        hint: 'Kéo mức hoàn thiện hạ tầng liên kết lên >= 90%.',
      },
      {
        id: 's2',
        instruction:
          'Nâng chỉ số công nghệ cao & dịch vụ tài chính lên >= 90 điểm để mô phỏng chuyển đổi từ gia công thâm dụng lao động sang trung tâm tài chính – công nghệ khu vực.',
        check: { param: 'fdi_tech_idx', op: 'gte', value: 90 },
        hint: 'Kéo chỉ số công nghệ cao & dịch vụ tài chính lên >= 90.',
      },
      {
        id: 's3',
        instruction:
          'Đẩy tỉ lệ xử lí nước thải KCN đạt 95–100% để bảo vệ chất lượng nước hệ thống sông Đồng Nai – Sài Gòn.',
        check: { param: 'green_treat_pct', op: 'gte', value: 95 },
        hint: 'Kéo tỉ lệ xử lí nước thải KCN lên >= 95%.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Tốc độ tăng trưởng GRDP Đông Nam Bộ theo hạ tầng và công nghệ',
          latex: 'g_{\\text{GRDP}} = 5{,}2 + 0{,}035\\,I_{\\text{HT}} + 0{,}04\\,(I_{\\text{CNC}} - 50)\\;(\\%/\\text{năm})',
        },
      ],
      readouts: [
        {
          label: 'Tăng trưởng GRDP vùng dự kiến',
          expr: '5.2 + 0.035 * infra_connect + 0.04 * (fdi_tech_idx - 50)',
          unit: '%/năm',
          precision: 2,
        },
        {
          label: 'Chi phí logistics doanh nghiệp (% GDP vùng)',
          expr: '18.5 - 0.075 * infra_connect',
          unit: '%',
          precision: 1,
        },
        {
          label: 'Chỉ số chất lượng môi trường lưu vực Đồng Nai',
          expr: 'clamp(0.85 * green_treat_pct + 0.15 * fdi_tech_idx, 40, 99)',
          unit: 'điểm/100',
          precision: 0,
        },
      ],
      chart: {
        kind: 'line',
        title: 'Chi phí logistics (%) giảm dần khi nâng cấp hạ tầng kết nối Đông Nam Bộ',
        x_label: 'Mức hoàn thiện hạ tầng liên kết (%)',
        y_label: 'Chi phí logistics (% GDP)',
        x_min: 30,
        x_max: 100,
        samples: 24,
        series: [
          {
            name: 'Chi phí logistics (% GDP)',
            expr: '18.5 - 0.075 * x',
            color: '#0EA5E9',
          },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-51',
        question:
          'Vấn đề cấp bách hàng đầu cần giải quyết để Đông Nam Bộ tiếp tục phát huy vai trò đầu tàu kinh tế bền vững của cả nước là gì?',
        options: [
          'Đẩy mạnh khai thác cát sông và mở rộng diện tích trồng lúa nước',
          'Tháo gỡ điểm nghẽn hạ tầng giao thông kết nối vùng, chuyển sang công nghiệp công nghệ cao và bảo vệ môi trường nước – đô thị',
          'Ngừng thu hút đầu tư nước ngoài FDI vào các khu công nghiệp',
          'Chuyển toàn bộ hoạt động thương mại sang giao thông đường bộ thuần túy',
        ],
        answer_index: 1,
        explanation:
          'Đông Nam Bộ có tốc độ đô thị hóa và mật độ công nghiệp rất cao; việc phát triển hạ tầng kết nối (Vành đai, cao tốc, Long Thành, Cái Mép), đổi mới sáng tạo và kiểm soát ô nhiễm là chìa khóa phát triển bền vững.',
      },
    ],
  },

  {
    id: 'dia-li-12-vung-dong-bang-song-cuu-long',
    subject: 'dia_li',
    title: 'Vùng Đồng bằng sông Cửu Long: Vựa lúa – thủy sản lớn nhất & chuyển đổi thích ứng',
    grade: 12,
    chapter: 'Phát triển các vùng kinh tế – Đồng bằng sông Cửu Long',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'vn_regions',
    summary:
      'Khảo sát đóng góp vượt trội của Đồng bằng sông Cửu Long (13 tỉnh/thành): hơn 50% sản lượng lúa, >90% lượng gạo xuất khẩu, ~65% sản lượng thủy sản và ~70% trái cây cả nước; đồng thời mô phỏng chuyển dịch cơ cấu nông nghiệp sinh thái lúa chất lượng cao – tôm – cây ăn quả thích ứng biến đổi khí hậu.',
    tags: ['ĐBSCL', 'vựa lúa', 'thủy sản', 'tôm cá tra', 'cây ăn quả', 'Địa lí 12'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'shrimp_fruit_pct',
        label: 'Tỉ trọng thủy sản & cây ăn quả giá trị cao',
        unit: '%',
        min: 25,
        max: 70,
        step: 5,
        default: 40,
        kind: 'range',
      },
      {
        key: 'low_carbon_rice',
        label: 'Tỉ lệ áp dụng quy trình 1 triệu ha lúa chất lượng cao giảm phát thải',
        unit: '%',
        min: 10,
        max: 90,
        step: 10,
        default: 30,
        kind: 'range',
      },
      {
        key: 'hway_delta_pct',
        label: 'Độ phủ mạng lưới cao tốc & trung tâm logistics nông sản ĐBSCL',
        unit: '%',
        min: 20,
        max: 100,
        step: 10,
        default: 40,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Nâng tỉ trọng thủy sản & cây ăn quả (tôm, cá tra, xoài, sầu riêng) lên >= 60% để thấy thu nhập bình quân trên mỗi ha đất sản xuất tăng mạnh so với độc canh lúa.',
        check: { param: 'shrimp_fruit_pct', op: 'gte', value: 60 },
        hint: 'Kéo tỉ trọng thủy sản & cây ăn quả lên >= 60%.',
      },
      {
        id: 's2',
        instruction:
          'Tăng tỉ lệ áp dụng đề án 1 triệu ha lúa chất lượng cao giảm phát thải (tưới ngập khô xen kẽ AWD) lên >= 80% để cắt giảm phát thải khí mê-tan (CH₄) và nâng giá bán gạo.',
        check: { param: 'low_carbon_rice', op: 'gte', value: 80 },
        hint: 'Kéo tỉ lệ áp dụng lúa giảm phát thải lên >= 80%.',
      },
      {
        id: 's3',
        instruction:
          'Mở rộng mạng lưới cao tốc & kho lạnh logistics lên >= 80% để cắt giảm tỉ lệ tổn thất sau thu hoạch nông thủy sản xuống dưới 10%.',
        check: { param: 'hway_delta_pct', op: 'gte', value: 80 },
        hint: 'Kéo độ phủ cao tốc & logistics ĐBSCL lên >= 80%.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Giá trị sản xuất bình quân trên 1 ha đất nông nghiệp ĐBSCL',
          latex: 'V_{\\text{ha}} = (1 - s)\\,V_{\\text{lúa}} + s\\,V_{\\text{tôm/quả}} \\;(\\text{triệu VNĐ/ha})',
        },
      ],
      readouts: [
        {
          label: 'Giá trị bình quân mỗi ha đất nông nghiệp',
          expr: '(1 - shrimp_fruit_pct / 100) * (120 + 0.55 * low_carbon_rice) + (shrimp_fruit_pct / 100) * 340',
          unit: 'triệu VNĐ/ha',
          precision: 0,
        },
        {
          label: 'Mức giảm phát thải khí nhà kính CH₄ canh tác lúa',
          expr: '0.32 * low_carbon_rice',
          unit: '%',
          precision: 1,
        },
        {
          label: 'Tỉ lệ tổn thất sau thu hoạch nông – thủy sản',
          expr: 'clamp(22 - 0.14 * hway_delta_pct, 6, 22)',
          unit: '%',
          precision: 1,
        },
      ],
      chart: {
        kind: 'bar',
        title: 'Tỉ trọng đóng góp của ĐBSCL trong tổng sản lượng cả nước (%)',
        x_label: 'Ngành hàng chủ lực',
        y_label: 'Thị phần cả nước (%)',
        bars: [
          { label: 'Gạo xuất khẩu', expr: '90', color: '#EAB308' },
          { label: 'Trái cây nhiệt đới', expr: 'clamp(62 + 0.2 * shrimp_fruit_pct, 60, 82)', color: '#10B981' },
          { label: 'Thủy sản nuôi trồng', expr: 'clamp(58 + 0.25 * shrimp_fruit_pct, 58, 80)', color: '#0EA5E9' },
          { label: 'Tổng sản lượng lúa', expr: '54', color: '#84CC16' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-52',
        question:
          'Trong Nghị quyết phát triển Đồng bằng sông Cửu Long, thứ tự ưu tiên chuyển dịch cơ cấu nông nghiệp hàng hóa phù hợp với điều kiện sinh thái hiện nay là gì?',
        options: [
          'Lúa gạo → Chăn nuôi đại gia súc → Lâm nghiệp',
          'Công nghiệp khai khoáng → Lúa gạo → Thủy sản',
          'Thủy sản – Cây ăn quả – Lúa gạo (giảm diện tích lúa kém hiệu quả ở vùng mặn/lợ, nâng chất lượng lúa và phát triển mạnh thủy sản, trái cây)',
          'Chỉ trồng duy nhất cây công nghiệp lâu năm trên đất ba-dan',
        ],
        answer_index: 2,
        explanation:
          'Định hướng mới chuyển trục trọng tâm sang "Thủy sản – Cây ăn quả – Lúa gạo" gắn với chế biến sâu và thích ứng nguồn nước ngọt – lợ – mặn để nâng cao thu nhập nông dân và bảo đảm an ninh lương thực.',
      },
    ],
  },

  {
    id: 'dia-li-12-kinh-te-bien-dao-viet-nam',
    subject: 'dia_li',
    title: 'Phát triển tổng hợp kinh tế biển đảo Việt Nam (Hàng hải, dầu khí, thủy sản, du lịch)',
    grade: 12,
    chapter: 'Phát triển tổng hợp kinh tế và bảo vệ tài nguyên, môi trường biển đảo',
    difficulty: 'van_dung',
    engine_type: 'geo_earth_climate_3d',
    scene: 'ocean_tides',
    summary:
      'Đánh giá tổng hợp 4 ngành kinh tế biển mũi nhọn của Việt Nam cùng trụ cột mới (điện gió ngoài khơi & nuôi biển công nghệ cao), đảm bảo cân bằng giữa khai thác bền vững nguồn lợi thủy sản (chống khai thác IUU) với bảo vệ chủ quyền và môi trường biển đảo.',
    tags: ['kinh tế biển đảo', 'hàng hải', 'thủy sản xa bờ', 'điện gió ngoài khơi', 'Địa lí 12'],
    estimated_minutes: 13,
    preset_params: [
      {
        key: 'maritime_idx',
        label: 'Chỉ số năng lực cảng biển & vận tải biển quốc tế',
        unit: 'điểm',
        min: 40,
        max: 100,
        step: 10,
        default: 60,
        kind: 'range',
      },
      {
        key: 'offshore_fish_pct',
        label: 'Tỉ lệ đánh bắt xa bờ kết hợp nuôi biển công nghệ cao',
        unit: '%',
        min: 30,
        max: 90,
        step: 10,
        default: 50,
        kind: 'range',
      },
      {
        key: 'offshore_wind_gw',
        label: 'Công suất điện gió ngoài khơi & năng lượng biển mới',
        unit: 'GW',
        min: 0,
        max: 15,
        step: 3,
        default: 3,
        kind: 'range',
      },
      {
        key: 'marine_protect_pct',
        label: 'Tỉ lệ khu bảo tồn biển & giám sát chống IUU',
        unit: '%',
        min: 20,
        max: 95,
        step: 15,
        default: 50,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Tăng tỉ lệ đánh bắt xa bờ & nuôi biển công nghệ cao lên >= 80% để giảm áp lực khai thác tận diệt vùng ven bờ và nâng cao giá trị thủy sản.',
        check: { param: 'offshore_fish_pct', op: 'gte', value: 80 },
        hint: 'Kéo tỉ lệ đánh bắt xa bờ & nuôi biển lên >= 80%.',
      },
      {
        id: 's2',
        instruction:
          'Phát triển công suất điện gió ngoài khơi lên >= 12 GW (tiềm năng kỹ thuật biển Việt Nam > 160 GW) để bổ sung trụ cột kinh tế biển xanh hiện đại.',
        check: { param: 'offshore_wind_gw', op: 'gte', value: 12 },
        hint: 'Kéo công suất điện gió ngoài khơi lên >= 12 GW.',
      },
      {
        id: 's3',
        instruction:
          'Tăng tỉ lệ khu bảo tồn biển & kiểm soát chống khai thác IUU lên >= 80% để phục hồi trữ lượng cá tự nhiên và gỡ cảnh báo xuất khẩu thủy sản.',
        check: { param: 'marine_protect_pct', op: 'gte', value: 80 },
        hint: 'Kéo tỉ lệ bảo tồn biển & chống IUU lên >= 80%.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Chỉ số Kinh tế biển xanh bền vững (Blue Economy Index)',
          latex: 'I_{\\text{Biển}} = 0{,}30\\,H_{\\text{hàng hải}} + 0{,}25\\,F_{\\text{thủy sản}} + 0{,}25\\,E_{\\text{gió biển}} + 0{,}20\\,M_{\\text{bảo tồn}}',
        },
      ],
      readouts: [
        {
          label: 'Chỉ số Kinh tế biển xanh tổng hợp',
          expr: '0.30 * maritime_idx + 0.25 * offshore_fish_pct + 0.25 * (offshore_wind_gw * 6.5) + 0.20 * marine_protect_pct',
          unit: 'điểm/100',
          precision: 1,
        },
        {
          label: 'Sản lượng điện gió ngoài khơi ước tính',
          expr: 'offshore_wind_gw * 4.1',
          unit: 'tỉ kWh/năm',
          precision: 1,
        },
        {
          label: 'Chỉ số phục hồi hệ sinh thái rạn san hô & nguồn lợi',
          expr: 'clamp(0.55 * marine_protect_pct + 0.45 * offshore_fish_pct, 20, 96)',
          unit: '%',
          precision: 0,
        },
      ],
      chart: {
        kind: 'bar',
        title: 'Điểm đóng góp các trụ cột Chiến lược Kinh tế biển Việt Nam',
        x_label: 'Lĩnh vực kinh tế biển',
        y_label: 'Điểm đánh giá (0–100)',
        bars: [
          { label: 'Hàng hải & Cảng', expr: 'maritime_idx', color: '#0284C7' },
          { label: 'Thủy sản xa bờ', expr: 'offshore_fish_pct', color: '#10B981' },
          { label: 'Điện gió biển', expr: 'clamp(offshore_wind_gw * 6.5, 0, 100)', color: '#F59E0B' },
          { label: 'Bảo tồn & IUU', expr: 'marine_protect_pct', color: '#6366F1' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-53',
        question: 'Tại sao Việt Nam cần phát triển tổng hợp kinh tế biển đảo thay vì chỉ phát triển đơn lẻ một ngành?',
        options: [
          'Vì môi trường biển là thể thống nhất, các ngành kinh tế biển (hàng hải, du lịch, dầu khí, thủy sản, điện gió) có tác động tương hỗ và cạnh tranh không gian nên cần quy hoạch tích hợp để phát triển bền vững',
          'Vì biển Việt Nam chỉ có duy nhất một loại tài nguyên là muối ăn',
          'Vì phát triển tổng hợp giúp loại bỏ hoàn toàn ảnh hưởng của bão nhiệt đới',
          'Vì các ngành kinh tế trên đất liền không còn cần thiết nữa',
        ],
        answer_index: 0,
        explanation:
          'Môi trường biển không bị chia cắt bởi ranh giới hành chính; hoạt động dầu khí, hàng hải, thủy sản và du lịch biển tác động trực tiếp qua lại nên phải quy hoạch tổng hợp gắn chặt bảo vệ môi trường và an ninh quốc phòng.',
      },
    ],
  },

  {
    id: 'dia-li-12-cac-vung-kinh-te-trong-diem-viet-nam',
    subject: 'dia_li',
    title: 'Bốn vùng kinh tế trọng điểm & các cực tăng trưởng của Việt Nam',
    grade: 12,
    chapter: 'Tổ chức lãnh thổ – Các vùng kinh tế trọng điểm',
    difficulty: 'nang_cao',
    engine_type: 'geo_earth_climate_3d',
    scene: 'vn_regions',
    summary:
      'So sánh quy mô, tỉ trọng đóng góp GDP, thu ngân sách, kim ngạch xuất khẩu và vai trò đầu tàu lan tỏa của 4 Vùng kinh tế trọng điểm (Bắc Bộ, Miền Trung, Phía Nam và Đồng bằng sông Cửu Long) trong chiến lược phát triển các vùng động lực quốc gia.',
    tags: ['vùng kinh tế trọng điểm', 'cực tăng trưởng', 'Hà Nội', 'Đà Nẵng', 'TP.HCM', 'Cần Thơ', 'Địa lí 12'],
    estimated_minutes: 14,
    preset_params: [
      {
        key: 'kttd_sel',
        label: 'Vùng kinh tế trọng điểm khảo sát',
        min: 0,
        max: 3,
        step: 1,
        default: 0,
        kind: 'select',
        options: [
          { value: 0, label: 'VKTTĐ Bắc Bộ (Hà Nội – Hải Phòng – Quảng Ninh)' },
          { value: 1, label: 'VKTTĐ Miền Trung (Huế – Đà Nẵng – Dung Quất)' },
          { value: 2, label: 'VKTTĐ Phía Nam (TP.HCM – Bình Dương – Đồng Nai – BR-VT)' },
          { value: 3, label: 'VKTTĐ vùng ĐBSCL (Cần Thơ – An Giang – Kiên Giang – Cà Mau)' },
        ],
      },
      {
        key: 'rd_invest_pct',
        label: 'Tỉ lệ đầu tư đổi mới sáng tạo & R&D (% GRDP)',
        unit: '%',
        min: 0.5,
        max: 3.5,
        step: 0.5,
        default: 1.0,
        kind: 'range',
      },
      {
        key: 'spillover_coeff',
        label: 'Hệ số liên kết lan tỏa tới các tỉnh lân cận',
        unit: 'lần',
        min: 0.8,
        max: 1.6,
        step: 0.2,
        default: 1.0,
        kind: 'range',
      },
    ],
    guided_experiment_steps: [
      {
        id: 's1',
        instruction:
          'Chọn "VKTTĐ Phía Nam" để ghi nhận đây là vùng kinh tế trọng điểm dẫn đầu cả nước về tỉ trọng GDP (~35–38% GDP cả nước) và thu ngân sách quốc gia.',
        check: { param: 'kttd_sel', op: 'eq', value: 2 },
        hint: 'Chọn tùy chọn "VKTTĐ Phía Nam".',
      },
      {
        id: 's2',
        instruction:
          'So sánh với "VKTTĐ Miền Trung" và "VKTTĐ ĐBSCL" để thấy vai trò chiến lược riêng: Miền Trung mạnh kinh tế biển & hành lang Đông–Tây; ĐBSCL là trung tâm nông nghiệp – thủy sản – năng lượng khí điện đạm.',
        check: { param: 'kttd_sel', op: 'eq', value: 1 },
        hint: 'Chọn tùy chọn "VKTTĐ Miền Trung".',
      },
      {
        id: 's3',
        instruction:
          'Tăng đầu tư R&D lên >= 2,5% GRDP và hệ số liên kết lan tỏa lên >= 1,4 để đánh giá sức bật tăng trưởng của các cực động lực quốc gia.',
        check: { param: 'rd_invest_pct', op: 'gte', value: 2.5 },
        hint: 'Kéo tỉ lệ đầu tư R&D lên >= 2,5% GRDP.',
      },
    ],
    live_formulas_and_charts: {
      formulas: [
        {
          label: 'Tốc độ tăng trưởng động lực theo đầu tư R&D và liên kết vùng',
          latex: 'g_{\\text{vùng}} = g_0 + 0{,}85\\,\\text{R\\&D} + 1{,}2\\,(k_{\\text{lan tỏa}} - 1)',
        },
        {
          label: 'Tổng đóng góp của 4 VKTTĐ trong GDP cả nước',
          latex: '\\sum_{i=1}^{4} S_i \\approx 72\\%\\text{–}76\\%\\,\\text{GDP quốc gia}',
        },
      ],
      readouts: [
        {
          label: 'Tỉ trọng đóng góp GDP cả nước của vùng chọn',
          expr: '26.5 * step(0.5 - abs(kttd_sel - 0)) + 5.8 * step(0.5 - abs(kttd_sel - 1)) + 36.2 * step(0.5 - abs(kttd_sel - 2)) + 6.5 * step(0.5 - abs(kttd_sel - 3))',
          unit: '% GDP VN',
          precision: 1,
        },
        {
          label: 'Tốc độ tăng trưởng GRDP dự kiến của vùng chọn',
          expr: '(8.1 * step(0.5 - abs(kttd_sel - 0)) + 7.4 * step(0.5 - abs(kttd_sel - 1)) + 7.6 * step(0.5 - abs(kttd_sel - 2)) + 6.8 * step(0.5 - abs(kttd_sel - 3))) + 0.85 * (rd_invest_pct - 1) + 1.2 * (spillover_coeff - 1)',
          unit: '%/năm',
          precision: 2,
        },
        {
          label: 'Tác động lan tỏa GDP tới vùng lân cận',
          expr: '(26.5 * step(0.5 - abs(kttd_sel - 0)) + 5.8 * step(0.5 - abs(kttd_sel - 1)) + 36.2 * step(0.5 - abs(kttd_sel - 2)) + 6.5 * step(0.5 - abs(kttd_sel - 3))) * 0.22 * spillover_coeff',
          unit: 'điểm lan tỏa',
          precision: 2,
        },
      ],
      chart: {
        kind: 'bar',
        title: 'So sánh tỉ trọng đóng góp GDP cả nước của 4 Vùng kinh tế trọng điểm (%)',
        x_label: 'Vùng kinh tế trọng điểm',
        y_label: 'Tỉ trọng GDP cả nước (%)',
        bars: [
          { label: 'Bắc Bộ', expr: '26.5 * (0.95 + 0.05 * spillover_coeff)', color: '#6366F1' },
          { label: 'Miền Trung', expr: '5.8 * (0.95 + 0.05 * spillover_coeff)', color: '#F59E0B' },
          { label: 'Phía Nam', expr: '36.2 * (0.95 + 0.05 * spillover_coeff)', color: '#10B981' },
          { label: 'Vùng ĐBSCL', expr: '6.5 * (0.95 + 0.05 * spillover_coeff)', color: '#0EA5E9' },
        ],
      },
    },
    interactive_micro_quiz: [
      {
        id: 'q-dia-li-54',
        question:
          'Nhận định nào sau đây phản ánh đúng vai trò của 4 Vùng kinh tế trọng điểm đối với nền kinh tế Việt Nam?',
        options: [
          'Chỉ chiếm chưa tới 10% GDP nhưng chiếm 90% diện tích cả nước',
          'Chỉ tập trung phát triển nông nghiệp thuần túy không phát triển công nghiệp và dịch vụ',
          'Có phạm vi lãnh thổ ranh giới cố định tuyệt đối, không bao giờ thay đổi theo quy hoạch',
          'Hội tụ đầy đủ lợi thế về vị trí, hạ tầng, nhân lực, đóng góp trên 70% GDP và ngân sách cả nước, tạo động lực thúc đẩy lan tỏa các vùng khác',
        ],
        answer_index: 3,
        explanation:
          'Bốn Vùng kinh tế trọng điểm tuy chiếm tỉ trọng diện tích không quá lớn nhưng hội tụ các đô thị cực tăng trưởng (Hà Nội, Hải Phòng, Đà Nẵng, TP.HCM, Cần Thơ), đóng góp trên 70% GDP và ngân sách quốc gia, đồng thời ranh giới có thể điều chỉnh theo chiến lược phát triển từng thời kì.',
      },
    ],
  },
];
