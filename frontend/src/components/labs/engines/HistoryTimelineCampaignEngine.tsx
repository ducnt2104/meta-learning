import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Compass, Flag, Map as MapIcon, Pause, Play, RotateCcw } from 'lucide-react';
import type { LabCatalogItem, LabEngineProps } from '@/labs-catalog/types';
import { useTheme } from '@/contexts/ThemeContext';

interface CampaignPhase {
  period: string;
  title: string;
  detail: string;
  keyFigures: string;
  outcome: string;
  x: number;
  y: number;
}

interface RouteArrow {
  from: [number, number];
  to: [number, number];
  ctrl: [number, number];
  label: string;
  side: 'ally' | 'enemy' | 'trade';
  activateAt: number; // phase index 0..3
}

interface CampaignScenario {
  heading: string;
  terrainKind: 'river' | 'basin' | 'vietnam' | 'world';
  phases: CampaignPhase[];
  routes: RouteArrow[];
}

function resolveScenario(item: LabCatalogItem): CampaignScenario {
  const s = `${item.id} ${item.title} ${item.scene}`.toLowerCase();

  if (s.includes('điện biên phủ') && !s.includes('trên không')) {
    return {
      heading: 'Chiến dịch Điện Biên Phủ (13/3 – 7/5/1954)',
      terrainKind: 'basin',
      phases: [
        {
          period: '1/1954',
          title: 'Chuyển phương châm tác chiến',
          detail: 'Đại tướng Võ Nguyên Giáp quyết định chuyển từ "Đánh nhanh, thắng nhanh" sang "Đánh chắc, tiến chắc", kéo pháo ra và xây dựng hệ thống giao thông hào.',
          keyFigures: 'Hồ Chí Minh, Võ Nguyên Giáp',
          outcome: 'Bao vây chặt tập đoàn cứ điểm Mường Thanh.',
          x: 110,
          y: 205,
        },
        {
          period: '13/3 – 17/3/1954',
          title: 'Đợt 1: Mở màn Him Lam – Độc Lập',
          detail: 'Pháo binh ta bất ngờ chế áp cụm cứ điểm phía Bắc (Him Lam, Độc Lập, Bản Kéo), mở toang cửa ngõ thung lũng Mường Thanh.',
          keyFigures: 'Đại đoàn 312, 308, 351',
          outcome: 'Tiêu diệt hoàn toàn phân khu Bắc.',
          x: 245,
          y: 95,
        },
        {
          period: '30/3 – 26/4/1954',
          title: 'Đợt 2: Tiến công khu Đông & Đồi A1',
          detail: 'Giao tranh ác liệt trên các cứ điểm phía Đông (C1, D1, E1, A1), đào hào cắt đôi sân bay Mường Thanh triệt nguồn tiếp viện đường không.',
          keyFigures: 'Đại đoàn 316, 312',
          outcome: 'Sân bay Mường Thanh bị tê liệt hoàn toàn.',
          x: 375,
          y: 145,
        },
        {
          period: '1/5 – 7/5/1954',
          title: 'Đợt 3: Tổng công kích hầm De Castries',
          detail: 'Cho nổ khối bộc phá 960 kg trên Đồi A1 đêm 6/5; 17h30 ngày 7/5/1954 bắt sống tướng De Castries và toàn bộ Bộ Tham mưu.',
          keyFigures: 'Tạ Quốc Luật, Hoàng Đăng Vinh',
          outcome: 'Thắng lợi "Lừng lẫy năm châu, chấn động địa cầu", dẫn tới Hiệp định Genève.',
          x: 470,
          y: 185,
        },
      ],
      routes: [
        { from: [95, 210], to: [240, 96], ctrl: [145, 115], label: 'Mũi tiến công Bắc', side: 'ally', activateAt: 1 },
        { from: [120, 215], to: [370, 145], ctrl: [240, 210], label: 'Đào hào siết vây Đông', side: 'ally', activateAt: 2 },
        { from: [375, 145], to: [466, 184], ctrl: [435, 130], label: 'Tổng công kích A1 → Mường Thanh', side: 'ally', activateAt: 3 },
        { from: [515, 70], to: [468, 178], ctrl: [520, 125], label: 'Cầu hàng không tiếp viện (bị cắt)', side: 'enemy', activateAt: 1 },
      ],
    };
  }

  if (s.includes('bạch đằng')) {
    return {
      heading: 'Trận quyết chiến trên sông Bạch Đằng',
      terrainKind: 'river',
      phases: [
        {
          period: 'Giai đoạn 1',
          title: 'Bố trí trận địa bãi cọc ngầm',
          detail: 'Lợi dụng quy luật thủy triều lên xuống mạnh ở cửa sông Bạch Đằng, đóng hàng nghìn cọc gỗ đầu bịt sắt nhọn ngập dưới nước triều lên.',
          keyFigures: s.includes('1288') ? 'Trần Hưng Đạo' : 'Ngô Quyền',
          outcome: 'Hình thành cái bẫy thủy chiến bất ngờ.',
          x: 130,
          y: 165,
        },
        {
          period: 'Giai đoạn 2',
          title: 'Nhử địch vào sâu trận địa khi triều lên',
          detail: 'Dùng thuyền nhẹ ra khiêu chiến rồi giả vờ rút lui, dẫn đoàn chiến thuyền hạng nặng của đối phương vượt qua bãi cọc ngầm.',
          keyFigures: 'Đội thuyền tiên phong Đại Việt',
          outcome: 'Đoàn thuyền địch tiến sâu vào khúc sông hẹp.',
          x: 270,
          y: 130,
        },
        {
          period: 'Giai đoạn 3',
          title: 'Phản công dồn dập khi thủy triều rút',
          detail: 'Nước triều rút nhanh, cọc nhọn nhô lên; đại quân từ hai bờ và thượng nguồn đồng loạt đổ ra đánh chặn đường rút.',
          keyFigures: 'Quân thủy bộ hai bờ sông',
          outcome: 'Chiến thuyền địch va cọc vỡ đắm, đội hình tan rã.',
          x: 390,
          y: 165,
        },
        {
          period: 'Kết thúc',
          title: 'Toàn thắng khẳng định nền độc lập',
          detail: 'Đập tan hoàn toàn ý đồ xâm lược, bảo vệ vững chắc chủ quyền và mở ra kỷ nguyên độc lập lâu dài của dân tộc.',
          keyFigures: 'Toàn quân và dân Đại Việt',
          outcome: 'Mốc son chói lọi trong lịch sử quân sự Việt Nam.',
          x: 490,
          y: 120,
        },
      ],
      routes: [
        { from: [520, 185], to: [275, 132], ctrl: [410, 210], label: 'Thuyền địch tiến vào lúc triều lên', side: 'enemy', activateAt: 1 },
        { from: [128, 165], to: [265, 132], ctrl: [185, 110], label: 'Thuyền nhẹ nhử địch', side: 'ally', activateAt: 1 },
        { from: [260, 72], to: [388, 160], ctrl: [330, 82], label: 'Phục binh bờ Bắc đổ ra', side: 'ally', activateAt: 2 },
        { from: [315, 232], to: [392, 170], ctrl: [365, 225], label: 'Chặn đánh khi triều rút', side: 'ally', activateAt: 3 },
      ],
    };
  }

  if (s.includes('hồ chí minh') || s.includes('1975')) {
    return {
      heading: 'Chiến dịch Hồ Chí Minh lịch sử (26/4 – 30/4/1975)',
      terrainKind: 'vietnam',
      phases: [
        {
          period: '4/3 – 24/3/1975',
          title: 'Chiến dịch Tây Nguyên (Buôn Ma Thuột)',
          detail: 'Đòn điểm huyệt bất ngờ giải phóng Buôn Ma Thuột, làm tan rã hệ thống phòng thủ Tây Nguyên, chuyển sang Tổng tiến công.',
          keyFigures: 'Bộ Tư lệnh Chiến dịch Tây Nguyên',
          outcome: 'Mở toang chiến trường miền Trung.',
          x: 170,
          y: 95,
        },
        {
          period: '21/3 – 29/3/1975',
          title: 'Chiến dịch Huế – Đà Nẵng',
          detail: 'Tiến công thần tốc giải phóng Huế (26/3) và căn cứ liên hợp quân sự Đà Nẵng (29/3).',
          keyFigures: 'Quân đoàn 2, Quân khu 5',
          outcome: 'Phá vỡ thế phòng thủ chiến lược miền Trung.',
          x: 295,
          y: 105,
        },
        {
          period: '26/4 – 29/4/1975',
          title: '5 cánh quân đột phá vòng ngoài Sài Gòn',
          detail: '5 cánh quân chủ lực đồng loạt chọc thủng tuyến phòng thủ Xuân Lộc – Phan Rang, tiến sát nội đô Sài Gòn.',
          keyFigures: 'Quân đoàn 1, 2, 3, 4 & Đoàn 232',
          outcome: 'Áp sát 5 mục tiêu chiến lược trọng yếu.',
          x: 395,
          y: 175,
        },
        {
          period: '11h30 · 30/4/1975',
          title: 'Cắm cờ trên nóc Dinh Độc Lập',
          detail: 'Xe tăng 390 và 843 tiến vào Dinh Độc Lập, hoàn toàn giải phóng miền Nam, thống nhất đất nước.',
          keyFigures: 'Lữ đoàn xe tăng 203, Đại đội 4',
          outcome: 'Kết thúc 21 năm kháng chiến chống Mỹ, thu non sông về một mối.',
          x: 475,
          y: 215,
        },
      ],
      routes: [
        { from: [170, 95], to: [292, 105], ctrl: [230, 75], label: 'Tây Nguyên → Huế - Đà Nẵng', side: 'ally', activateAt: 1 },
        { from: [295, 108], to: [392, 172], ctrl: [365, 120], label: 'Duyên hải thần tốc', side: 'ally', activateAt: 2 },
        { from: [230, 215], to: [470, 214], ctrl: [345, 240], label: 'Đoàn 232 (Tây Nam)', side: 'ally', activateAt: 2 },
        { from: [398, 178], to: [474, 212], ctrl: [445, 185], label: '5 cánh quân → Dinh Độc Lập', side: 'ally', activateAt: 3 },
      ],
    };
  }

  // Generic data-driven historical timeline & campaign/trade arc built directly from the catalog item
  const isTrade = s.includes('trade') || s.includes('tơ lụa') || s.includes('phát kiến') || s.includes('hàng hải');
  const isWorld = s.includes('thế giới') || s.includes('pháp') || s.includes('công nghiệp') || s.includes('lạnh') || s.includes('asean') || s.includes('lhq') || s.includes('ww');
  const steps = item.guided_experiment_steps ?? [];
  return {
    heading: item.title,
    terrainKind: isWorld ? 'world' : 'vietnam',
    phases: [
      {
        period: 'Bối cảnh khởi đầu',
        title: 'Nguyên nhân & Điều kiện lịch sử',
        detail: item.summary,
        keyFigures: item.chapter,
        outcome: 'Định hình tương quan lực lượng và mục tiêu chiến lược.',
        x: 105,
        y: 185,
      },
      {
        period: 'Giai đoạn phát triển',
        title: 'Bước ngoặt & Triển khai chiến lược',
        detail: steps[0]?.instruction ?? 'Phân tích chuyển biến then chốt của tiến trình lịch sử theo tham số thời gian.',
        keyFigures: item.tags.slice(0, 2).join(', ') || 'Các lực lượng lịch sử',
        outcome: 'Thay đổi cục diện khu vực và tương quan lực lượng.',
        x: 235,
        y: 112,
      },
      {
        period: 'Cao trào quyết định',
        title: 'Sự kiện trung tâm tạo bước ngoặt',
        detail: steps[1]?.instruction ?? 'Đỉnh điểm diễn biến quyết định thắng lợi và sự chuyển giao giai đoạn lịch sử.',
        keyFigures: item.tags.slice(1, 3).join(', ') || 'Lãnh đạo & nhân dân',
        outcome: 'Xác lập cục diện mới mang tính quyết định.',
        x: 375,
        y: 168,
      },
      {
        period: 'Kết quả & Ý nghĩa',
        title: 'Di sản và Bài học lịch sử',
        detail: steps[2]?.instruction ?? 'Tổng kết giá trị thời đại, ảnh hưởng lâu dài đến tiến trình dân tộc và thế giới.',
        keyFigures: `Lịch sử lớp ${item.grade}`,
        outcome: 'Mở ra kỷ nguyên phát triển mới.',
        x: 495,
        y: 108,
      },
    ],
    routes: [
      { from: [105, 185], to: [232, 114], ctrl: [155, 118], label: isTrade ? 'Tuyến giao thương 1' : 'Giai đoạn 1', side: isTrade ? 'trade' : 'ally', activateAt: 1 },
      { from: [238, 114], to: [372, 166], ctrl: [315, 110], label: isTrade ? 'Hải trình mở rộng' : 'Đột phá chiến lược', side: isTrade ? 'trade' : 'ally', activateAt: 2 },
      { from: [378, 166], to: [492, 110], ctrl: [445, 165], label: isTrade ? 'Kết nối toàn cầu' : 'Quyết định thắng lợi', side: isTrade ? 'trade' : 'ally', activateAt: 3 },
    ],
  };
}

export const HistoryTimelineCampaignEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  setParam,
  reduceMotion,
  isDark,
  onEngineEvent,
}) => {
  const { effectiveReducedMotion } = useTheme();
  const effectiveReduce = reduceMotion || effectiveReducedMotion;
  const scenario = useMemo(() => resolveScenario(item), [item]);
  const [localProgress, setLocalProgress] = useState(35);
  const [playing, setPlaying] = useState(false);

  const timeParamKey = useMemo(() => {
    const keys = ['phase', 'stage', 'year', 'progress', 'day', 'month', 't', 'timeline'];
    return keys.find((k) => k in params) ?? null;
  }, [params]);

  const timeSpec = useMemo(
    () => (timeParamKey ? item.preset_params.find((p) => p.key === timeParamKey) ?? null : null),
    [item.preset_params, timeParamKey],
  );

  // Normalize 0..100 progress either from matching catalog param or local scrubber
  const progressPct = useMemo(() => {
    if (timeParamKey && timeSpec && timeSpec.max > timeSpec.min) {
      const val = params[timeParamKey];
      return Math.max(0, Math.min(100, ((val - timeSpec.min) / (timeSpec.max - timeSpec.min)) * 100));
    }
    return localProgress;
  }, [timeParamKey, timeSpec, params, localProgress]);

  const setProgressPct = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, pct));
    if (timeParamKey && timeSpec && timeSpec.max > timeSpec.min) {
      const mapped = timeSpec.min + (clamped / 100) * (timeSpec.max - timeSpec.min);
      const snapped = Math.round(mapped / timeSpec.step) * timeSpec.step;
      setParam(timeParamKey, Number(snapped.toFixed(3)));
    } else {
      setLocalProgress(clamped);
    }
  };

  const progressRef = useRef(progressPct);
  progressRef.current = progressPct;

  useEffect(() => {
    setLocalProgress(35);
    setPlaying(false);
  }, [item.id]);

  useEffect(() => {
    if (effectiveReduce && playing) {
      setPlaying(false);
    }
  }, [effectiveReduce, playing]);

  useEffect(() => {
    if (!playing || effectiveReduce) return;
    const id = window.setInterval(() => {
      const cur = progressRef.current;
      if (cur >= 100) {
        setPlaying(false);
        onEngineEvent?.('sim_completed', { campaign: scenario.heading });
      } else {
        setProgressPct(cur + 2.5);
      }
    }, 120);
    return () => window.clearInterval(id);
  }, [playing, effectiveReduce, scenario.heading, onEngineEvent]);

  const handleLocalReset = () => {
    setPlaying(false);
    setLocalProgress(0);
    for (const p of item.preset_params) {
      setParam(p.key, p.default);
    }
    if (timeParamKey && timeSpec) {
      setParam(timeParamKey, timeSpec.min);
    }
  };

  const activePhaseIdx = Math.min(
    scenario.phases.length - 1,
    Math.floor((progressPct / 100) * scenario.phases.length * 0.999),
  );
  const activePhase = scenario.phases[activePhaseIdx];

  return (
    <div
      className={`w-full rounded-2xl border overflow-hidden ${
        isDark ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
      }`}
    >
      {/* Header Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b text-xs ${
          isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-amber-50/60 border-slate-200'
        }`}
      >
        <div className="flex items-center gap-1.5 font-bold text-rose-500">
          <MapIcon className="w-4 h-4" />
          <span className="truncate">{scenario.heading}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (progressPct >= 99) setProgressPct(0);
              setPlaying((p) => !p);
            }}
            disabled={effectiveReduce}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500 hover:bg-rose-600 text-white font-semibold disabled:opacity-40"
          >
            {playing && !effectiveReduce ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {playing && !effectiveReduce ? 'Tạm dừng' : 'Diễn biến'}
          </button>
          <button
            type="button"
            onClick={handleLocalReset}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border ${
              isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
            }`}
            title="Đặt lại chiến dịch từ đầu"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Đặt lại
          </button>
        </div>
      </div>

      {/* Tactical SVG Campaign Map */}
      <div className="relative p-3">
        <svg
          viewBox="0 0 600 265"
          className={`w-full h-[250px] sm:h-[275px] rounded-xl border ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-[#fdf8ec] border-amber-200/80'
          }`}
        >
          <defs>
            <marker id="histArrowAlly" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 z" fill="#e11d48" />
            </marker>
            <marker id="histArrowEnemy" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 z" fill="#3b82f6" />
            </marker>
            <marker id="histArrowTrade" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 z" fill="#d97706" />
            </marker>
          </defs>

          {/* Tactical grid */}
          {[100, 200, 300, 400, 500].map((x) => (
            <line key={`gx${x}`} x1={x} y1={0} x2={x} y2={265} stroke={isDark ? '#1e293b' : '#e7dcc2'} strokeWidth={1} />
          ))}
          {[65, 130, 195].map((y) => (
            <line key={`gy${y}`} x1={0} y1={y} x2={600} y2={y} stroke={isDark ? '#1e293b' : '#e7dcc2'} strokeWidth={1} />
          ))}

          {/* Stylized Terrain Backdrop */}
          {scenario.terrainKind === 'river' && (
            <path
              d="M 0 155 Q 160 110 310 155 T 600 140 L 600 185 Q 450 205 310 185 T 0 190 Z"
              fill={isDark ? 'rgba(14,165,233,0.22)' : 'rgba(56,189,248,0.28)'}
            />
          )}
          {scenario.terrainKind === 'basin' && (
            <>
              <ellipse cx={365} cy={150} rx={170} ry={88} fill={isDark ? 'rgba(34,197,94,0.1)' : 'rgba(134,239,172,0.28)'} stroke={isDark ? '#166534' : '#86efac'} strokeDasharray="6 4" />
              <ellipse cx={468} cy={182} rx={58} ry={34} fill="rgba(239,68,68,0.12)" stroke="#ef4444" strokeDasharray="3 3" />
            </>
          )}
          {(scenario.terrainKind === 'vietnam' || scenario.terrainKind === 'world') && (
            <path
              d="M 55 215 Q 170 65 320 92 T 535 215"
              fill="none"
              stroke={isDark ? 'rgba(148,163,184,0.22)' : 'rgba(180,83,9,0.2)'}
              strokeWidth={40}
              strokeLinecap="round"
            />
          )}

          {/* Animated Tactical Route Arrows */}
          {scenario.routes.map((rt, idx) => {
            const visible = activePhaseIdx >= rt.activateAt;
            const stroke = rt.side === 'ally' ? '#e11d48' : rt.side === 'enemy' ? '#3b82f6' : '#d97706';
            const marker =
              rt.side === 'ally'
                ? 'url(#histArrowAlly)'
                : rt.side === 'enemy'
                  ? 'url(#histArrowEnemy)'
                  : 'url(#histArrowTrade)';
            return (
              <g key={idx} opacity={visible ? 1 : 0.16} style={{ transition: 'opacity 300ms ease' }}>
                <path
                  d={`M ${rt.from[0]} ${rt.from[1]} Q ${rt.ctrl[0]} ${rt.ctrl[1]} ${rt.to[0]} ${rt.to[1]}`}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={visible ? 3.2 : 1.5}
                  strokeDasharray={rt.side === 'enemy' ? '6 4' : visible ? '10 4' : '4 4'}
                  markerEnd={marker}
                />
                {visible && (
                  <text
                    x={rt.ctrl[0]}
                    y={rt.ctrl[1] - 6}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="700"
                    fill={stroke}
                  >
                    {rt.label}
                  </text>
                )}
              </g>
            );
          })}

          {/* Phase Milestone Beacons */}
          {scenario.phases.map((ph, idx) => {
            const isCurrent = idx === activePhaseIdx;
            const isReached = idx <= activePhaseIdx;
            return (
              <g
                key={idx}
                className="cursor-pointer"
                onClick={() => {
                  setPlaying(false);
                  setProgressPct((idx / Math.max(1, scenario.phases.length - 1)) * 100);
                  onEngineEvent?.('phase_selected', { index: idx, title: ph.title });
                }}
              >
                {isCurrent && (
                  <circle cx={ph.x} cy={ph.y} r={22} fill="rgba(225,29,72,0.22)" stroke="#f43f5e" strokeWidth={1.5} />
                )}
                <circle
                  cx={ph.x}
                  cy={ph.y}
                  r={12}
                  fill={isCurrent ? '#e11d48' : isReached ? '#f59e0b' : isDark ? '#334155' : '#cbd5e1'}
                  stroke="#ffffff"
                  strokeWidth={2}
                />
                <text
                  x={ph.x}
                  y={ph.y + 4}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="800"
                  fill={isReached ? '#ffffff' : isDark ? '#cbd5e1' : '#334155'}
                >
                  {idx + 1}
                </text>
                <text
                  x={ph.x}
                  y={ph.y + 27}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="700"
                  fill={isDark ? '#e2e8f0' : '#1e293b'}
                >
                  {ph.period}
                </text>
              </g>
            );
          })}

          {/* Compass Rose */}
          <g transform="translate(562, 34)" opacity={0.65}>
            <circle cx={0} cy={0} r={16} fill="none" stroke={isDark ? '#64748b' : '#92400e'} strokeWidth={1.2} />
            <text x={0} y={-20} textAnchor="middle" fontSize="9" fontWeight="700" fill={isDark ? '#94a3b8' : '#78350f'}>
              B
            </text>
            <path d="M0,-12 L3,0 L0,12 L-3,0 Z" fill="#e11d48" />
          </g>
        </svg>

        {/* Legend Overlay */}
        <div className="flex flex-wrap items-center gap-3 mt-2 text-[11px] opacity-80">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-600" /> Mũi tiến công / Mốc chính
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500" /> Phòng tuyến / Lực lượng đối phương
          </span>
          <span className="inline-flex items-center gap-1">
            <Compass className="w-3.5 h-3.5 text-amber-500" /> Nhấp trực tiếp mốc số trên bản đồ để xem chi tiết
          </span>
        </div>
      </div>

      {/* Multi-layer Interactive Timeline Scrubber + Context Card */}
      <div
        className={`px-3.5 py-3 border-t space-y-3 ${
          isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className="flex items-center gap-3">
          <span className="text-xs font-bold text-rose-500 whitespace-nowrap">
            Mốc {activePhaseIdx + 1}/{scenario.phases.length}
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(progressPct)}
            onChange={(e) => {
              setPlaying(false);
              setProgressPct(Number(e.target.value));
            }}
            className="flex-1 accent-rose-500"
          />
          <span className="text-xs font-mono opacity-75">{Math.round(progressPct)}%</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {scenario.phases.map((ph, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setPlaying(false);
                setProgressPct((idx / Math.max(1, scenario.phases.length - 1)) * 100);
              }}
              className={`px-2 py-1.5 rounded-lg border text-left text-[11px] transition-colors ${
                idx === activePhaseIdx
                  ? 'border-rose-500 bg-rose-500/15 font-semibold'
                  : isDark
                    ? 'border-slate-800 bg-slate-950/60 hover:bg-slate-800'
                    : 'border-slate-200 bg-white hover:bg-slate-100'
              }`}
            >
              <div className="text-[10px] font-mono text-rose-500">{ph.period}</div>
              <div className="truncate">{ph.title}</div>
            </button>
          ))}
        </div>

        {/* Active Context Card */}
        <div
          className={`rounded-xl border p-3 text-xs space-y-1.5 ${
            isDark ? 'bg-slate-950/90 border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-sm text-rose-500 flex items-center gap-1.5">
              <Flag className="w-3.5 h-3.5" /> {activePhase.period}: {activePhase.title}
            </span>
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500">
              {activePhase.keyFigures}
            </span>
          </div>
          <p className="leading-relaxed opacity-90">{activePhase.detail}</p>
          <div className="text-[11px] text-emerald-500 font-medium">
            Kết quả / Ý nghĩa: {activePhase.outcome}
          </div>
        </div>
      </div>
    </div>
  );
};

export default HistoryTimelineCampaignEngine;
