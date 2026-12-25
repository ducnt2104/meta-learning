import { useEffect, useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, MapPin, Pause, Play, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { InteractiveMindmap } from '@/components/InteractiveMindmap';
import { useTheme } from '@/contexts/ThemeContext';
import type { MindmapNode } from '@/types';
import { safeDiv } from './labMath';
import { LabQuickQuizCard, type QuickQuizQuestion } from './LabQuickQuizCard';

const HISTORY_QUIZ: QuickQuizQuestion[] = [
  {
    id: 'hist-legacy-q1',
    question: 'Chiến thắng Điện Biên Phủ (07/05/1954) đã tạo điều kiện quyết định cho sự kiện ngoại giao quan trọng nào sau đây?',
    options: [
      'Ký kết Hiệp định Sơ bộ 1946',
      'Ký kết Hiệp định Giơnevơ 1954 về chấm dứt chiến tranh ở Đông Dương',
      'Ký kết Hiệp định Pari 1973',
      'Thành lập Mặt trận Việt Minh 1941',
    ],
    answerIndex: 1,
    explanation: 'Chiến thắng Điện Biên Phủ đập tan kế hoạch Nava, buộc thực dân Pháp ký Hiệp định Giơnevơ (7/1954) công nhận độc lập, chủ quyền ba nước Đông Dương.',
  },
  {
    id: 'hist-legacy-q2',
    question: 'Trong lịch sử khoa học thế giới, công trình Principia (1687) của Isaac Newton đặt nền tảng cho lĩnh vực nào?',
    options: [
      'Cơ học cổ điển và định luật vạn vật hấp dẫn',
      'Bảng tuần hoàn các nguyên tố hóa học',
      'Cấu trúc xoắn kép ADN',
      'Hệ thống World Wide Web',
    ],
    answerIndex: 0,
    explanation: 'Principia (1687) trình bày ba định luật chuyển động Newton và định luật vạn vật hấp dẫn — nền móng vật lí cổ điển.',
  },
  {
    id: 'hist-legacy-q3',
    question: 'Sự kiện ngày 30/04/1975 đánh dấu mốc lịch sử trọng đại nào của dân tộc Việt Nam?',
    options: [
      'Khai sinh nước Việt Nam Dân chủ Cộng hòa',
      'Chiến dịch Hồ Chí Minh toàn thắng, giải phóng hoàn toàn miền Nam, thống nhất đất nước',
      'Bắt đầu công cuộc Đổi mới toàn diện',
      'Gia nhập Hiệp hội các quốc gia Đông Nam Á (ASEAN)',
    ],
    answerIndex: 1,
    explanation: 'Đại thắng Mùa Xuân 30/04/1975 kết thúc thắng lợi 21 năm kháng chiến chống Mỹ, thu non sông về một mối.',
  },
];

interface TimelineMilestone {
  id: string;
  year: string;
  title: string;
  era: string;
  location: string;
  summary: string;
  significance: string;
}

interface TimelineDeck {
  id: string;
  label: string;
  items: TimelineMilestone[];
}

const PRESET_DECKS: TimelineDeck[] = [
  {
    id: 'vn_modern',
    label: 'Lịch sử Việt Nam hiện đại (1930–1975)',
    items: [
      {
        id: 'm1',
        year: '03/02/1930',
        title: 'Thành lập Đảng Cộng sản Việt Nam',
        era: 'Đấu tranh giành độc lập',
        location: 'Cửu Long (Hương Cảng)',
        summary: 'Hội nghị hợp nhất các tổ chức cộng sản dưới sự chủ trì của Nguyễn Ái Quốc, thông qua Cương lĩnh chính trị đầu tiên.',
        significance: 'Chấm dứt khủng hoảng về đường lối cứu nước và giai cấp lãnh đạo cách mạng Việt Nam.',
      },
      {
        id: 'm2',
        year: '02/09/1945',
        title: 'Cách mạng tháng Tám & Tuyên ngôn Độc lập',
        era: 'Khai sinh nước Việt Nam mới',
        location: 'Quảng trường Ba Đình, Hà Nội',
        summary: 'Chủ tịch Hồ Chí Minh đọc bản Tuyên ngôn Độc lập, khai sinh nước Việt Nam Dân chủ Cộng hòa.',
        significance: 'Mở ra kỷ nguyên độc lập, tự do; nhân dân từ thân phận nô lệ trở thành người làm chủ đất nước.',
      },
      {
        id: 'm3',
        year: '07/05/1954',
        title: 'Chiến thắng lịch sử Điện Biên Phủ',
        era: 'Kháng chiến chống Pháp',
        location: 'Điện Biên Phủ',
        summary: '56 ngày đêm chiến đấu anh dũng, tiêu diệt hoàn toàn tập đoàn cứ điểm mạnh nhất Đông Dương của thực dân Pháp.',
        significance: 'Quyết định thắng lợi tại Hội nghị Giơnevơ 1954, chấm dứt ách thống trị thực dân cũ ở Đông Dương.',
      },
      {
        id: 'm4',
        year: '27/01/1973',
        title: 'Ký kết Hiệp định Pari về Việt Nam',
        era: 'Kháng chiến chống Mỹ',
        location: 'Pari, Pháp',
        summary: 'Hoa Kỳ cam kết tôn trọng độc lập, chủ quyền, thống nhất và toàn vẹn lãnh thổ Việt Nam; rút hết quân viễn chinh.',
        significance: 'Tạo bước ngoặt so sánh lực lượng có lợi để tiến tới giải phóng hoàn toàn miền Nam.',
      },
      {
        id: 'm5',
        year: '30/04/1975',
        title: 'Đại thắng Mùa Xuân 1975',
        era: 'Thống nhất đất nước',
        location: 'Sài Gòn – Gia Định',
        summary: 'Chiến dịch Hồ Chí Minh toàn thắng, giải phóng hoàn toàn miền Nam, thống nhất non sông.',
        significance: 'Mở ra kỷ nguyên độc lập, thống nhất, cả nước đi lên xây dựng và phát triển.',
      },
    ],
  },
  {
    id: 'world_science',
    label: 'Lịch sử Khoa học & Công nghệ Thế giới',
    items: [
      {
        id: 's1',
        year: '1687',
        title: 'Isaac Newton công bố Principia',
        era: 'Cách mạng Khoa học',
        location: 'Anh',
        summary: 'Thiết lập 3 định luật chuyển động cơ học cổ điển và định luật vạn vật hấp dẫn.',
        significance: 'Đặt nền tảng toán học cho vật lý học hiện đại và thiên văn học trong hơn hai thế kỷ.',
      },
      {
        id: 's2',
        year: '1869',
        title: 'Mendeleev lập Bảng tuần hoàn nguyên tố',
        era: 'Hóa học hiện đại',
        location: 'Nga',
        summary: 'Sắp xếp các nguyên tố theo quy luật tuần hoàn và dự đoán chính xác tính chất nhiều nguyên tố chưa tìm thấy.',
        significance: 'Hệ thống hóa toàn bộ hóa học vô cơ thành một cấu trúc logic chặt chẽ.',
      },
      {
        id: 's3',
        year: '1905',
        title: 'Thuyết Tương đối hẹp & Hiệu ứng quang điện',
        era: 'Vật lý hiện đại',
        location: 'Thụy Sĩ',
        summary: 'Albert Einstein công bố phương trình E = mc² và lượng tử ánh sáng.',
        significance: 'Thay đổi căn bản nhận thức về không gian, thời gian, năng lượng và mở đường cho cơ học lượng tử.',
      },
      {
        id: 's4',
        year: '1953',
        title: 'Khám phá cấu trúc xoắn kép ADN',
        era: 'Sinh học phân tử',
        location: 'Cambridge, Anh',
        summary: 'Công bố mô hình chuỗi xoắn kép dựa trên dữ liệu nhiễu xạ tia X của Rosalind Franklin.',
        significance: 'Giải mã cơ chế lưu trữ và nhân đôi thông tin di truyền của mọi sinh vật.',
      },
      {
        id: 's5',
        year: '1989',
        title: 'Ra đời World Wide Web (WWW)',
        era: 'Kỷ nguyên số',
        location: 'CERN, Thụy Sĩ',
        summary: 'Tim Berners-Lee đề xuất hệ thống siêu văn bản toàn cầu kết nối tri thức qua Internet.',
        significance: 'Kết nối hàng tỷ người học và tạo nên cuộc cách mạng thông tin & trí tuệ nhân tạo ngày nay.',
      },
    ],
  },
];

export default function HistoryTimelineLab() {
  const { effectiveReducedMotion } = useTheme();
  const [deckId, setDeckId] = useState<string>('vn_modern');
  const [customItems, setCustomItems] = useState<TimelineMilestone[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [viewMode, setViewMode] = useState<'timeline' | 'mindmap'>('timeline');
  const [showAdd, setShowAdd] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [draft, setDraft] = useState({ year: '', title: '', era: '', location: '', summary: '', significance: '' });

  const items = useMemo(() => {
    if (deckId === 'custom') return customItems;
    const deck = PRESET_DECKS.find((d) => d.id === deckId) || PRESET_DECKS[0];
    return deck.items;
  }, [deckId, customItems]);

  const safeIdx = items.length > 0 ? Math.min(selectedIdx, items.length - 1) : 0;
  const active = items[safeIdx] || null;
  const timelinePct = items.length <= 1 ? 100 : Math.round(safeDiv(safeIdx, items.length - 1, 0) * 100);

  useEffect(() => {
    if (effectiveReducedMotion && playing) {
      setPlaying(false);
    }
  }, [effectiveReducedMotion, playing]);

  useEffect(() => {
    if (!playing || effectiveReducedMotion || items.length <= 1) return;
    const id = window.setInterval(() => {
      setSelectedIdx((prev) => {
        if (prev >= items.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 1800);
    return () => window.clearInterval(id);
  }, [playing, effectiveReducedMotion, items.length]);

  const handleReset = () => {
    setPlaying(false);
    setDeckId('vn_modern');
    setSelectedIdx(0);
    setViewMode('timeline');
    setShowAdd(false);
  };

  const mindmapTree: MindmapNode = useMemo(() => {
    const label =
      deckId === 'custom'
        ? 'Dòng thời gian tùy chỉnh'
        : PRESET_DECKS.find((d) => d.id === deckId)?.label || 'Dòng thời gian Lịch sử';
    return {
      id: 'timeline_root',
      label,
      summary: `Tổng hợp ${items.length} cột mốc lịch sử trọng tâm theo trình tự thời gian.`,
      color_group: 'root',
      children: items.map((m, i) => ({
        id: m.id,
        label: `${m.year} — ${m.title}`,
        summary: `${m.summary}\n\nÝ nghĩa: ${m.significance}`,
        color_group: ['emerald', 'sky', 'amber', 'violet', 'rose'][i % 5],
        children: m.location
          ? [{ id: `${m.id}_loc`, label: `Địa điểm: ${m.location}`, summary: `Giai đoạn: ${m.era}`, children: [] }]
          : [],
      })),
    };
  }, [deckId, items]);

  const handleAddMilestone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.year.trim() || !draft.title.trim()) return;
    const item: TimelineMilestone = {
      id: `cm_${Date.now()}`,
      year: draft.year.trim(),
      title: draft.title.trim(),
      era: draft.era.trim() || 'Mốc tùy chỉnh',
      location: draft.location.trim() || '—',
      summary: draft.summary.trim() || 'Chưa có tóm tắt chi tiết.',
      significance: draft.significance.trim() || 'Ghi chú ôn tập cá nhân.',
    };
    if (deckId !== 'custom') {
      setCustomItems([...items, item]);
      setDeckId('custom');
      setSelectedIdx(items.length);
    } else {
      setCustomItems((prev) => [...prev, item]);
      setSelectedIdx(customItems.length);
    }
    setDraft({ year: '', title: '', era: '', location: '', summary: '', significance: '' });
    setShowAdd(false);
  };

  const handleDeleteCustom = (id: string) => {
    setCustomItems((prev) => prev.filter((x) => x.id !== id));
    setSelectedIdx(0);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {PRESET_DECKS.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => {
                setDeckId(d.id);
                setSelectedIdx(0);
              }}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                deckId === d.id
                  ? 'border-accent-500 bg-accent-50 text-accent-700 dark:border-accent-600 dark:bg-accent-950/60 dark:text-accent-300'
                  : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
              }`}
            >
              {d.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setDeckId('custom');
              setSelectedIdx(0);
            }}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              deckId === 'custom'
                ? 'border-accent-500 bg-accent-50 text-accent-700 dark:border-accent-600 dark:bg-accent-950/60 dark:text-accent-300'
                : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
            }`}
          >
            Dòng thời gian tự tạo ({customItems.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex rounded-lg bg-surface-muted p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('timeline')}
              className={`rounded-md px-2.5 py-1 font-medium ${viewMode === 'timeline' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'}`}
            >
              Trục thời gian
            </button>
            <button
              type="button"
              onClick={() => setViewMode('mindmap')}
              className={`rounded-md px-2.5 py-1 font-medium ${viewMode === 'mindmap' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'}`}
            >
              Bản đồ kiến thức
            </button>
          </div>
          {viewMode === 'timeline' && items.length > 1 && (
            <button
              type="button"
              disabled={effectiveReducedMotion}
              onClick={() => {
                if (safeIdx >= items.length - 1) setSelectedIdx(0);
                setPlaying((p) => !p);
              }}
              className="btn-secondary min-h-[32px] px-2.5 py-1 text-xs disabled:opacity-45"
            >
              {playing && !effectiveReducedMotion ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing && !effectiveReducedMotion ? 'Dừng' : 'Tự chạy'}
            </button>
          )}
          <button
            type="button"
            onClick={handleReset}
            className="btn-secondary min-h-[32px] px-2.5 py-1 text-xs"
            title="Đặt lại dòng thời gian"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Đặt lại
          </button>
          <button type="button" onClick={() => setShowAdd((v) => !v)} className="btn-accent min-h-[32px] px-2.5 py-1 text-xs">
            <Plus className="h-3.5 w-3.5" /> Thêm mốc sự kiện
          </button>
        </div>
      </div>

      {showAdd && (
        <form onSubmit={handleAddMilestone} className="grid gap-2.5 rounded-xl border border-line bg-surface-muted/60 p-4 text-xs sm:grid-cols-3">
          <input className="input text-xs" placeholder="Thời gian (vd: 19/05/1941)" value={draft.year} onChange={(e) => setDraft({ ...draft, year: e.target.value })} required />
          <input className="input text-xs sm:col-span-2" placeholder="Tên sự kiện lịch sử..." value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} required />
          <input className="input text-xs" placeholder="Giai đoạn / Chủ đề" value={draft.era} onChange={(e) => setDraft({ ...draft, era: e.target.value })} />
          <input className="input text-xs sm:col-span-2" placeholder="Địa điểm diễn ra" value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })} />
          <textarea className="input min-h-[60px] text-xs sm:col-span-3" placeholder="Diễn biến chính..." value={draft.summary} onChange={(e) => setDraft({ ...draft, summary: e.target.value })} />
          <input className="input text-xs sm:col-span-2" placeholder="Ý nghĩa lịch sử..." value={draft.significance} onChange={(e) => setDraft({ ...draft, significance: e.target.value })} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="btn-secondary min-h-[34px] text-xs">Hủy</button>
            <button type="submit" className="btn-primary min-h-[34px] text-xs">Lưu mốc</button>
          </div>
        </form>
      )}

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface-muted/40 p-8 text-center text-sm text-ink-muted">
          Chưa có mốc sự kiện tùy chỉnh nào. Nhấn <strong>&ldquo;Thêm mốc sự kiện&rdquo;</strong> để tự xây dòng thời gian ôn tập.
        </div>
      ) : viewMode === 'mindmap' ? (
        <InteractiveMindmap data={mindmapTree} title={mindmapTree.label} height={420} />
      ) : (
        <div className="space-y-4">
          {/* Interactive Horizontal Scrubber */}
          <div className="rounded-xl border border-line bg-surface p-4">
            <div className="relative overflow-x-auto pb-2">
              <div className="relative flex min-w-max items-center gap-6 px-4 py-4">
                <div className="absolute left-6 right-6 top-1/2 h-0.5 -translate-y-1/2 bg-line-strong" />
                {items.map((m, idx) => {
                  const isSel = idx === safeIdx;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedIdx(idx)}
                      className="relative z-10 flex flex-col items-center gap-2 text-center focus:outline-none"
                    >
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold transition-colors ${
                          isSel ? 'bg-accent-600 text-white' : 'bg-surface-muted text-ink-secondary hover:text-ink'
                        }`}
                      >
                        {m.year}
                      </span>
                      <span
                        className={`h-4 w-4 rounded-full border-2 transition-transform ${
                          isSel
                            ? 'scale-125 border-accent-600 bg-accent-500 ring-4 ring-accent-500/20'
                            : 'border-line-strong bg-surface hover:border-accent-500'
                        }`}
                      />
                      <span className={`max-w-[130px] truncate text-xs ${isSel ? 'font-semibold text-ink' : 'text-ink-muted'}`}>
                        {m.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {items.length > 1 && (
              <div className="mt-2 flex items-center gap-3">
                <button
                  type="button"
                  disabled={safeIdx === 0}
                  onClick={() => setSelectedIdx((i) => Math.max(0, i - 1))}
                  className="btn-secondary min-h-[32px] px-2 py-1 text-xs"
                  aria-label="Mốc trước"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <input
                  type="range"
                  min={0}
                  max={items.length - 1}
                  value={safeIdx}
                  onChange={(e) => setSelectedIdx(Number(e.target.value))}
                  className="flex-1 accent-accent-600"
                />
                <button
                  type="button"
                  disabled={safeIdx >= items.length - 1}
                  onClick={() => setSelectedIdx((i) => Math.min(items.length - 1, i + 1))}
                  className="btn-secondary min-h-[32px] px-2 py-1 text-xs"
                  aria-label="Mốc tiếp theo"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {/* Selected Milestone Detail Card */}
          {active && (
            <div className="card space-y-3 p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="badge-accent font-mono">
                      <Calendar className="h-3 w-3" /> {active.year}
                    </span>
                    <span className="badge-neutral">{active.era}</span>
                    {active.location && (
                      <span className="badge-neutral">
                        <MapPin className="h-3 w-3" /> {active.location}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 text-lg font-bold text-ink">{active.title}</h3>
                </div>
                {deckId === 'custom' && (
                  <button
                    type="button"
                    onClick={() => handleDeleteCustom(active.id)}
                    className="btn-ghost text-status-danger"
                    title="Xóa mốc này"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="reading-prose space-y-2 text-ink-secondary">
                <p>{active.summary}</p>
                <div className="rounded-xl border border-accent-200 bg-accent-50/50 p-3.5 text-ink dark:border-accent-900/60 dark:bg-accent-950/30">
                  <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-accent-700 dark:text-accent-300">
                    <Sparkles className="h-3.5 w-3.5" /> Ý nghĩa & Ghi nhớ trọng tâm
                  </p>
                  <p className="mt-1">{active.significance}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Historical Metrics Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-xs">
        <span className="font-medium text-ink-secondary">
          Mốc hiện tại: <strong className="font-mono text-ink">{items.length > 0 ? `${safeIdx + 1}/${items.length}` : '0/0'}</strong>
          {active ? ` · ${active.year}` : ''}
        </span>
        <span className="font-mono text-ink-muted">
          Tiến độ trục lịch sử: <strong className="text-accent-600">{timelinePct}%</strong>
        </span>
      </div>

      <LabQuickQuizCard
        labId="legacy-history-timeline"
        subject="lich_su"
        title="Kiểm tra nhanh Dòng thời gian Lịch sử (+30 MLC · +40 EXP)"
        questions={HISTORY_QUIZ}
      />
    </div>
  );
}
