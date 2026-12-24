import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Feather, Network, Sparkles, TrendingUp } from 'lucide-react';
import type { LabCatalogItem, LabEngineProps } from '@/labs-catalog/types';

type LitMode = 'narrative_arc' | 'character_web' | 'poem_rhythm' | 'rhetoric_analyzer';

interface ArcNode {
  id: string;
  stage: string;
  title: string;
  tension: number; // 0..100
  detail: string;
  quote: string;
}

interface CharNode {
  id: string;
  name: string;
  role: string;
  traits: string;
  x: number;
  y: number;
  color: string;
}

interface CharEdge {
  from: string;
  to: string;
  relation: string;
}

interface PoemLine {
  words: Array<{ text: string; tone: 'B' | 'T'; rhyme?: boolean; caesuraAfter?: boolean }>;
}

interface RhetoricSpan {
  id: string;
  phrase: string;
  device: string;
  effect: string;
}

function buildLitProfile(item: LabCatalogItem) {
  const s = `${item.id} ${item.title}`.toLowerCase();

  const arcNodes: ArcNode[] = s.includes('chí phèo')
    ? [
        { id: '1', stage: 'Trình bày', title: 'Tiếng chửi & Xuất thân lương thiện', tension: 25, detail: 'Chí Phèo xuất hiện với tiếng chửi cả làng Vũ Đại; hồi ức về anh canh điền hiền lành bị Bá Kiến đẩy vào tù.', quote: '“Hắn vừa đi vừa chửi…”' },
        { id: '2', stage: 'Thắt nút', title: 'Tha hóa thành “con quỷ dữ”', tension: 55, detail: 'Ra tù, Chí Phèo rạch mặt ăn vạ, trở thành tay sai đâm thuê chém mướn cho Bá Kiến.', quote: '“Cả làng Vũ Đại không ai dây vào hắn.”' },
        { id: '3', stage: 'Phát triển', title: 'Gặp Thị Nở & Bát cháo hành', tension: 72, detail: 'Tình yêu mộc mạc và bát cháo hành đánh thức phần người, khát khao hoàn lương của Chí.', quote: '“Hắn thèm lương thiện, hắn muốn làm hòa với mọi người biết bao!”' },
        { id: '4', stage: 'Cao trào', title: 'Bị từ chối & Đâm chết Bá Kiến', tension: 96, detail: 'Bà cô Thị Nở ngăn cản; Chí nhận ra kẻ cướp đi nhân hình nhân tính mình chính là Bá Kiến và tự sát.', quote: '“Ai cho tao lương thiện?”' },
        { id: '5', stage: 'Mở nút', title: 'Cái lò gạch cũ', tension: 42, detail: 'Thị Nở nhìn xuống bụng thoáng nghĩ đến cái lò gạch cũ — vòng luẩn quẩn bi kịch chưa có lối thoát.', quote: '“Đột nhiên thị thấy thoáng hiện ra một cái lò gạch cũ bỏ không…”' },
      ]
    : s.includes('vợ nhặt')
      ? [
          { id: '1', stage: 'Trình bày', title: 'Bối cảnh nạn đói 1945', tension: 32, detail: 'Xóm ngụ cư xác xơ, cái chết bủa vây; Tràng làm nghề đẩy xe bò thuê nghèo khó.', quote: '“Người chết như ngả rạ.”' },
          { id: '2', stage: 'Thắt nút', title: '“Nhặt” vợ qua bốn bát bánh đúc', tension: 60, detail: 'Chỉ bằng vài câu hò đùa và bốn bát bánh đúc, người đàn bà theo không Tràng về làm vợ.', quote: '“Này nói đùa chứ có về với tớ thì ra khuân hàng lên xe rồi cùng về.”' },
          { id: '3', stage: 'Phát triển', title: 'Tâm trạng ngỡ ngàng & Bà cụ Tứ', tension: 75, detail: 'Bà cụ Tứ từ ngạc nhiên, xót xa đến thương cảm và dang tay đón nhận con dâu mới.', quote: '“Biết thế nào hở con, ai giàu ba họ, ai khó ba đời?”' },
          { id: '4', stage: 'Cao trào', title: 'Bữa cơm ngày đói & Nồi chè khoán', tension: 88, detail: 'Bữa cơm đón dâu chỉ có rau chuối, muối và nồi cháo cám đắng chát nhưng thấm đẫm tình người.', quote: '“Miệng bà lão nghẹn bứ, nước mắt rỉ ra…”' },
          { id: '5', stage: 'Mở nút', title: 'Đám người đói & Lá cờ đỏ', tension: 58, detail: 'Trong óc Tràng hiện lên hình ảnh người đi phá kho thóc Nhật và lá cờ đỏ bay phấp phới.', quote: '“Ánh sáng cách mạng mở ra niềm tin tương lai.”' },
        ]
      : [
          { id: '1', stage: 'Trình bày', title: 'Bối cảnh & Không gian nghệ thuật', tension: 24, detail: item.summary, quote: `Tác phẩm trọng tâm: ${item.title}` },
          { id: '2', stage: 'Thắt nút', title: 'Mâu thuẫn & Tình huống trung tâm', tension: 56, detail: item.guided_experiment_steps[0]?.instruction ?? 'Thiết lập xung đột nghệ thuật thúc đẩy mạch cảm xúc và cốt truyện.', quote: 'Tình huống bộc lộ chiều sâu số phận và tính cách.' },
          { id: '3', stage: 'Phát triển', title: 'Diễn biến tâm lí & Hình tượng', tension: 76, detail: item.guided_experiment_steps[1]?.instruction ?? 'Mở rộng hệ thống chi tiết nghệ thuật, bút pháp miêu tả và đối lập.', quote: 'Nghệ thuật khắc họa tinh tế chuyển biến nội tâm.' },
          { id: '4', stage: 'Cao trào', title: 'Điểm bùng nổ tư tưởng – cảm xúc', tension: 95, detail: 'Khoảnh khắc hội tụ giá trị hiện thực và giá trị nhân đạo sâu sắc nhất của tác phẩm.', quote: 'Đỉnh cao bi kịch hoặc thăng hoa trữ tình.' },
          { id: '5', stage: 'Mở nút', title: 'Dư âm & Thông điệp nhân văn', tension: 46, detail: item.guided_experiment_steps[2]?.instruction ?? 'Khép lại mạch truyện nhưng mở ra chiều sâu suy ngẫm cho người đọc.', quote: `Chương: ${item.chapter}` },
        ];

  const charNodes: CharNode[] = s.includes('truyện kiều')
    ? [
        { id: 'c1', name: 'Thúy Kiều', role: 'Nhân vật trung tâm', traits: 'Tài sắc vẹn toàn, giàu đức hi sinh, 15 năm lưu lạc nhưng giữ trọn tâm hồn nhân hậu.', x: 290, y: 120, color: '#a855f7' },
        { id: 'c2', name: 'Kim Trọng', role: 'Mối tình đầu lí tưởng', traits: 'Thư sinh tài hoa, thủy chung, biểu tượng tình yêu tự do trong sáng.', x: 115, y: 60, color: '#38bdf8' },
        { id: 'c3', name: 'Từ Hải', role: 'Anh hùng cứu khổ', traits: 'Đầu đội trời chân đạp đất, hiện thân ước mơ công lí và tự do.', x: 470, y: 65, color: '#f59e0b' },
        { id: 'c4', name: 'Thế lực hắc ám', role: 'Mã Giám Sinh · Tú Bà · Sở Khanh', traits: 'Đại diện đồng tiền tàn nhẫn chà đạp nhân phẩm con người.', x: 130, y: 205, color: '#ef4444' },
        { id: 'c5', name: 'Hoạn Thư', role: 'Tương phản phức tạp', traits: 'Sắc sảo, ghen tuông thâm độc nhưng biết phục tài Kiều.', x: 465, y: 205, color: '#ec4899' },
      ]
    : [
        { id: 'c1', name: 'Nhân vật trung tâm', role: 'Hình tượng chủ đạo', traits: `Kết tinh tư tưởng nhân đạo và hiện thực trong "${item.title}".`, x: 290, y: 125, color: '#a855f7' },
        { id: 'c2', name: 'Lực lượng đối lập', role: 'Mâu thuẫn xã hội', traits: 'Tạo nên áp lực, thử thách làm nổi bật vẻ đẹp và bi kịch của nhân vật chính.', x: 115, y: 70, color: '#ef4444' },
        { id: 'c3', name: 'Người đồng cảm', role: 'Điểm tựa tinh thần', traits: 'Đánh thức khát vọng yêu thương, ánh sáng nhân tính giữa hoàn cảnh khắc nghiệt.', x: 470, y: 70, color: '#10b981' },
        { id: 'c4', name: 'Không gian – Thời đại', role: 'Bối cảnh lịch sử', traits: `Bối cảnh chương "${item.chapter}" định hình số phận các nhân vật.`, x: 135, y: 205, color: '#38bdf8' },
        { id: 'c5', name: 'Người kể / Tác giả', role: 'Điểm nhìn nghệ thuật', traits: 'Giọng điệu đồng cảm, triết lí và nâng niu vẻ đẹp con người.', x: 460, y: 205, color: '#f59e0b' },
      ];

  const charEdges: CharEdge[] = [
    { from: 'c1', to: 'c2', relation: s.includes('truyện kiều') ? 'Tình yêu khắc cốt' : 'Xung đột trực diện' },
    { from: 'c1', to: 'c3', relation: s.includes('truyện kiều') ? 'Tri kỉ – Công lí' : 'Sẻ chia – Thức tỉnh' },
    { from: 'c1', to: 'c4', relation: s.includes('truyện kiều') ? 'Chà đạp & Đẩy đọa' : 'Chi phối hoàn cảnh' },
    { from: 'c1', to: 'c5', relation: s.includes('truyện kiều') ? 'Ghen tuông – Khoan dung' : 'Nâng niu – Khắc họa' },
  ];

  // Classic Luc Bat poetic meter example with B/T tones and rhyme
  const poemLines: PoemLine[] = [
    {
      words: [
        { text: 'Trăm', tone: 'B' },
        { text: 'năm', tone: 'B', caesuraAfter: true },
        { text: 'trong', tone: 'B' },
        { text: 'cõi', tone: 'T', caesuraAfter: true },
        { text: 'người', tone: 'B' },
        { text: 'ta', tone: 'B', rhyme: true },
      ],
    },
    {
      words: [
        { text: 'Chữ', tone: 'T' },
        { text: 'tài', tone: 'B', caesuraAfter: true },
        { text: 'chữ', tone: 'T' },
        { text: 'mệnh', tone: 'T', caesuraAfter: true },
        { text: 'khéo', tone: 'T' },
        { text: 'là', tone: 'B', rhyme: true, caesuraAfter: true },
        { text: 'ghét', tone: 'T' },
        { text: 'nhau', tone: 'B' },
      ],
    },
    {
      words: [
        { text: 'Trải', tone: 'T' },
        { text: 'qua', tone: 'B', caesuraAfter: true },
        { text: 'một', tone: 'T' },
        { text: 'cuộc', tone: 'T', caesuraAfter: true },
        { text: 'bể', tone: 'T' },
        { text: 'dâu', tone: 'B', rhyme: true },
      ],
    },
    {
      words: [
        { text: 'Những', tone: 'T' },
        { text: 'điều', tone: 'B', caesuraAfter: true },
        { text: 'trông', tone: 'B' },
        { text: 'thấy', tone: 'T', caesuraAfter: true },
        { text: 'mà', tone: 'B' },
        { text: 'đau', tone: 'B', rhyme: true, caesuraAfter: true },
        { text: 'đớn', tone: 'T' },
        { text: 'lòng', tone: 'B' },
      ],
    },
  ];

  const rhetorics: RhetoricSpan[] = [
    {
      id: 'r1',
      phrase: 'Dốc lên khúc khuỷu dốc thăm thẳm',
      device: 'Điệp từ + Từ láy giàu thanh trắc',
      effect: 'Tái hiện địa hình Tây Bắc hiểm trở, gập ghềnh, tôn lên ý chí kiên cường của người lính Tây Tiến.',
    },
    {
      id: 'r2',
      phrase: 'Heo hút cồn mây súng ngửi trời',
      device: 'Đảo ngữ + Nhân hóa tinh nghịch',
      effect: 'Gợi độ cao chót vót chạm mây, đồng thời toát lên chất lãng mạn hào hoa, lạc quan tuổi trẻ.',
    },
    {
      id: 'r3',
      phrase: 'Ngàn thước lên cao, ngàn thước xuống',
      device: 'Tiểu đối + Điệp cấu trúc',
      effect: 'Cắt câu thơ làm đôi sắc nét, khắc họa độ dốc dựng đứng đầy thách thức của núi rừng.',
    },
    {
      id: 'r4',
      phrase: 'Nhà ai Pha Luông mưa xa khơi',
      device: 'Toàn thanh bằng (B-B-B-B-B-B-B)',
      effect: 'Tạo độ mở mênh mông, êm dịu sau chuỗi thanh trắc gân guốc, mang lại cảm giác bình yên sâu lắng.',
    },
  ];

  return { arcNodes, charNodes, charEdges, poemLines, rhetorics };
}

export const LitMindmapStudioEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  isDark,
  onEngineEvent,
}) => {
  const initialMode: LitMode = useMemo(() => {
    const s = `${item.scene} ${item.title}`.toLowerCase();
    if (s.includes('character') || s.includes('nhân vật')) return 'character_web';
    if (s.includes('poem') || s.includes('rhythm') || s.includes('thơ') || s.includes('lục bát') || s.includes('vần') || s.includes('nhịp')) {
      return 'poem_rhythm';
    }
    if (s.includes('rhetoric') || s.includes('tu từ') || s.includes('biện pháp') || s.includes('ẩn dụ') || s.includes('nhân hóa')) {
      return 'rhetoric_analyzer';
    }
    return 'narrative_arc';
  }, [item.scene, item.title]);

  const profile = useMemo(() => buildLitProfile(item), [item]);
  const [mode, setMode] = useState<LitMode>(initialMode);
  const [selectedArcId, setSelectedArcId] = useState('1');
  const [selectedCharId, setSelectedCharId] = useState('c1');
  const [selectedRhetId, setSelectedRhetId] = useState('r1');
  const [showCaesura, setShowCaesura] = useState(true);

  useEffect(() => {
    setMode(initialMode);
    setSelectedArcId('1');
    setSelectedCharId('c1');
  }, [initialMode, item.id]);

  // React to numeric stage slider if provided in catalog params
  useEffect(() => {
    const firstKey = Object.keys(params)[0];
    if (!firstKey) return;
    const spec = item.preset_params.find((p) => p.key === firstKey);
    if (!spec || spec.max <= spec.min) return;
    const norm = (params[firstKey] - spec.min) / (spec.max - spec.min);
    const idx = Math.max(0, Math.min(profile.arcNodes.length - 1, Math.round(norm * (profile.arcNodes.length - 1))));
    setSelectedArcId(profile.arcNodes[idx].id);
  }, [params, item.preset_params, profile.arcNodes]);

  const activeArc = profile.arcNodes.find((n) => n.id === selectedArcId) ?? profile.arcNodes[0];
  const activeChar = profile.charNodes.find((c) => c.id === selectedCharId) ?? profile.charNodes[0];
  const activeRhet = profile.rhetorics.find((r) => r.id === selectedRhetId) ?? profile.rhetorics[0];

  const arcSvgPts = profile.arcNodes.map((n, i) => ({
    ...n,
    x: 64 + i * 116,
    y: 205 - n.tension * 1.65,
  }));

  return (
    <div
      className={`w-full rounded-2xl border overflow-hidden ${
        isDark ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
      }`}
    >
      {/* Top Studio Tabs */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b text-xs ${
          isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-purple-50/60 border-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['narrative_arc', 'Biểu đồ cốt truyện', TrendingUp],
              ['character_web', 'Sơ đồ nhân vật', Network],
              ['poem_rhythm', 'Thanh điệu & Vần', Feather],
              ['rhetoric_analyzer', 'Biện pháp tu từ', Sparkles],
            ] as const
          ).map(([m, label, Icon]) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium ${
                mode === m
                  ? 'bg-purple-500 text-white font-semibold'
                  : isDark
                    ? 'bg-slate-800 text-slate-300'
                    : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>
        <span className="text-[11px] font-medium opacity-75 inline-flex items-center gap-1">
          <BookOpen className="w-3.5 h-3.5 text-purple-400" /> {item.title}
        </span>
      </div>

      {/* Main Interactive Literary Canvas */}
      <div className="p-4">
        {mode === 'narrative_arc' && (
          <div className="space-y-3">
            <svg
              viewBox="0 0 600 230"
              className={`w-full h-[225px] rounded-xl border ${
                isDark ? 'bg-slate-900 border-slate-800' : 'bg-purple-50/30 border-purple-200/70'
              }`}
            >
              {/* Tension horizontal bands */}
              {[50, 110, 170].map((y) => (
                <line key={y} x1={24} y1={y} x2={576} y2={y} stroke={isDark ? '#1e293b' : '#e9d5ff'} strokeDasharray="4 4" />
              ))}

              {/* Smooth Freytag polyline */}
              <path
                d={arcSvgPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')}
                fill="none"
                stroke="#a855f7"
                strokeWidth={3.2}
              />

              {arcSvgPts.map((pt) => {
                const isSel = pt.id === selectedArcId;
                return (
                  <g
                    key={pt.id}
                    className="cursor-pointer"
                    onClick={() => {
                      setSelectedArcId(pt.id);
                      onEngineEvent?.('node_selected', { id: pt.id, title: pt.title });
                    }}
                  >
                    {isSel && <circle cx={pt.x} cy={pt.y} r={20} fill="rgba(168,85,247,0.22)" />}
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={11}
                      fill={isSel ? '#a855f7' : isDark ? '#1e293b' : '#ffffff'}
                      stroke="#a855f7"
                      strokeWidth={2.5}
                    />
                    <text
                      x={pt.x}
                      y={pt.y + 4}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="800"
                      fill={isSel ? '#ffffff' : '#a855f7'}
                    >
                      {pt.id}
                    </text>
                    <text
                      x={pt.x}
                      y={220}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="700"
                      fill={isSel ? '#a855f7' : isDark ? '#94a3b8' : '#475569'}
                    >
                      {pt.stage}
                    </text>
                  </g>
                );
              })}
            </svg>

            <div
              className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
                isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-purple-50/40 border-purple-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-sm text-purple-400">
                  {activeArc.stage}: {activeArc.title}
                </span>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-400">
                  Cao trào: {activeArc.tension}%
                </span>
              </div>
              <p className="leading-relaxed opacity-90">{activeArc.detail}</p>
              <p className="italic text-[11px] opacity-80 border-l-2 border-purple-500 pl-2.5">
                {activeArc.quote}
              </p>
            </div>
          </div>
        )}

        {mode === 'character_web' && (
          <div className="space-y-3">
            <svg
              viewBox="0 0 580 250"
              className={`w-full h-[235px] rounded-xl border ${
                isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'
              }`}
            >
              {profile.charEdges.map((edge, idx) => {
                const a = profile.charNodes.find((c) => c.id === edge.from);
                const b = profile.charNodes.find((c) => c.id === edge.to);
                if (!a || !b) return null;
                const hi = selectedCharId === a.id || selectedCharId === b.id;
                return (
                  <g key={idx}>
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke={hi ? '#a855f7' : isDark ? '#334155' : '#cbd5e1'}
                      strokeWidth={hi ? 2.6 : 1.6}
                      strokeDasharray={hi ? undefined : '4 3'}
                    />
                    <text
                      x={(a.x + b.x) / 2}
                      y={(a.y + b.y) / 2 - 5}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontWeight="600"
                      fill={hi ? '#c084fc' : isDark ? '#94a3b8' : '#475569'}
                    >
                      {edge.relation}
                    </text>
                  </g>
                );
              })}

              {profile.charNodes.map((c) => {
                const isSel = c.id === selectedCharId;
                return (
                  <g
                    key={c.id}
                    className="cursor-pointer"
                    onClick={() => {
                      setSelectedCharId(c.id);
                      onEngineEvent?.('node_selected', { id: c.id, name: c.name });
                    }}
                  >
                    <rect
                      x={c.x - 66}
                      y={c.y - 22}
                      width={132}
                      height={44}
                      rx={12}
                      fill={isSel ? c.color : isDark ? '#0f172a' : '#ffffff'}
                      stroke={c.color}
                      strokeWidth={isSel ? 3 : 2}
                    />
                    <text
                      x={c.x}
                      y={c.y - 2}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="700"
                      fill={isSel ? '#ffffff' : isDark ? '#f8fafc' : '#0f172a'}
                    >
                      {c.name}
                    </text>
                    <text
                      x={c.x}
                      y={c.y + 12}
                      textAnchor="middle"
                      fontSize="9"
                      fill={isSel ? '#f8fafc' : isDark ? '#94a3b8' : '#64748b'}
                    >
                      {c.role.slice(0, 22)}
                    </text>
                  </g>
                );
              })}
            </svg>

            <div
              className={`rounded-xl border p-3 text-xs space-y-1 ${
                isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="font-bold text-sm" style={{ color: activeChar.color }}>
                {activeChar.name} — {activeChar.role}
              </div>
              <p className="opacity-90">{activeChar.traits}</p>
            </div>
          </div>
        )}

        {mode === 'poem_rhythm' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-400 font-bold">B</span> Thanh Bằng (ngang, huyền)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-400 font-bold">T</span> Thanh Trắc (sắc, hỏi, ngã, nặng)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-400 font-bold">Vần</span> Hiệp vần chân/lưng
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowCaesura((v) => !v)}
                className={`px-2 py-1 rounded-lg border text-[11px] ${
                  isDark ? 'border-slate-700' : 'border-slate-300'
                }`}
              >
                {showCaesura ? 'Ẩn ngắt nhịp (/)' : 'Hiện ngắt nhịp (/)'}
              </button>
            </div>

            <div
              className={`rounded-xl border p-4 space-y-3 ${
                isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-purple-50/30 border-purple-200/70'
              }`}
            >
              {profile.poemLines.map((line, lIdx) => (
                <div key={lIdx} className={`flex flex-wrap items-center gap-1.5 ${lIdx % 2 === 0 ? 'pl-4' : ''}`}>
                  {line.words.map((w, wIdx) => (
                    <React.Fragment key={wIdx}>
                      <span
                        className={`inline-flex flex-col items-center px-2 py-1 rounded-lg border ${
                          w.rhyme
                            ? 'border-amber-500 bg-amber-500/20'
                            : w.tone === 'B'
                              ? 'border-sky-500/35 bg-sky-500/10'
                              : 'border-rose-500/35 bg-rose-500/10'
                        }`}
                      >
                        <span className="text-sm font-semibold">{w.text}</span>
                        <span
                          className={`text-[9px] font-mono font-bold ${
                            w.rhyme ? 'text-amber-400' : w.tone === 'B' ? 'text-sky-400' : 'text-rose-400'
                          }`}
                        >
                          {w.tone}
                          {w.rhyme ? '·Vần' : ''}
                        </span>
                      </span>
                      {showCaesura && w.caesuraAfter && (
                        <span className="text-purple-400 font-bold px-0.5">/</span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}

        {mode === 'rhetoric_analyzer' && (
          <div className="space-y-3">
            <div
              className={`rounded-xl border p-4 space-y-2 ${
                isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="text-[11px] opacity-70 mb-1">Nhấp từng câu thơ để soi chiếu biện pháp tu từ & hiệu quả nghệ thuật:</div>
              {profile.rhetorics.map((r) => {
                const isSel = r.id === selectedRhetId;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedRhetId(r.id)}
                    className={`w-full text-left px-3 py-2 rounded-lg border transition-all text-sm font-medium ${
                      isSel
                        ? 'border-purple-500 bg-purple-500/20 text-purple-300'
                        : isDark
                          ? 'border-slate-800 bg-slate-950/60 hover:bg-slate-800'
                          : 'border-slate-200 bg-white hover:bg-purple-50/40'
                    }`}
                  >
                    “{r.phrase}”
                  </button>
                );
              })}
            </div>

            <div
              className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
                isDark ? 'bg-slate-900/80 border-purple-500/40' : 'bg-purple-50/60 border-purple-200'
              }`}
            >
              <div className="font-bold text-purple-400">Biện pháp tu từ: {activeRhet.device}</div>
              <p className="leading-relaxed opacity-90">{activeRhet.effect}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default LitMindmapStudioEngine;
