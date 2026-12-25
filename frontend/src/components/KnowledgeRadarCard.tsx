import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpenCheck,
  CalendarDays,
  Compass,
  FlaskConical,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import { useAuth } from '@/contexts/AuthContext';
import { getKnowledgeRadar, getPublicProfile } from '@/lib/api';
import type { KnowledgeRadarResponse, PublicProfileActivityDay } from '@/types';

const NINE_SUBJECTS = [
  'Toán học',
  'Vật lí',
  'Hóa học',
  'Sinh học',
  'Tin học',
  'Ngữ văn',
  'Lịch sử',
  'Địa lí',
  'Tiếng Anh',
] as const;

function normalizeSubjectKey(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildLast84DaysGrid(activity: PublicProfileActivityDay[]): Array<{
  date: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}> {
  const byDate = new Map<string, { count: number; level?: number }>();
  for (const d of activity) {
    if (d?.date) byDate.set(d.date.slice(0, 10), { count: d.count || 0, level: d.level });
  }
  const out: Array<{ date: string; count: number; level: 0 | 1 | 2 | 3 | 4 }> = [];
  const today = new Date();
  for (let offset = 83; offset >= 0; offset -= 1) {
    const dt = new Date(today.getTime() - offset * 86_400_000);
    const iso = dt.toISOString().slice(0, 10);
    const hit = byDate.get(iso);
    const count = hit?.count ?? 0;
    const level: 0 | 1 | 2 | 3 | 4 =
      count <= 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : count <= 6 ? 3 : 4;
    out.push({ date: iso, count, level });
  }
  return out;
}

const HEATMAP_CELL_COLORS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-surface-muted border-line/60',
  1: 'bg-emerald-200 border-emerald-300 dark:bg-emerald-950 dark:border-emerald-800',
  2: 'bg-emerald-400 border-emerald-500 dark:bg-emerald-800 dark:border-emerald-700',
  3: 'bg-emerald-500 border-emerald-600 dark:bg-emerald-600 dark:border-emerald-500',
  4: 'bg-emerald-600 border-emerald-700 dark:bg-emerald-400 dark:border-emerald-300',
};

export function KnowledgeRadarCard({
  fallbackMastery,
}: {
  fallbackMastery?: Array<{ subject: string; avg_score: number; attempts: number }>;
}) {
  const { user } = useAuth();
  const [data, setData] = useState<KnowledgeRadarResponse | null>(null);
  const [heatmap, setHeatmap] = useState<PublicProfileActivityDay[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    void Promise.allSettled([
      getKnowledgeRadar(),
      user?.id ? getPublicProfile(user.id) : Promise.resolve(null),
    ])
      .then(([radarRes, profRes]) => {
        if (radarRes.status === 'fulfilled') setData(radarRes.value);
        else setData(null);
        if (profRes.status === 'fulfilled' && profRes.value?.activity_heatmap) {
          setHeatmap(profRes.value.activity_heatmap);
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Merge real mastery into all 9 core curriculum subjects so the Radar always covers 9 axes cleanly
  const axes = useMemo(() => {
    const scoreMap = new Map<string, { mastery_percent: number; attempts: number }>();
    for (const ax of data?.axes || []) {
      scoreMap.set(normalizeSubjectKey(ax.subject), {
        mastery_percent: Math.max(0, Math.min(100, Math.round(ax.mastery_percent || 0))),
        attempts: ax.attempts || 0,
      });
    }
    for (const fb of fallbackMastery || []) {
      const k = normalizeSubjectKey(fb.subject);
      if (!scoreMap.has(k) || (scoreMap.get(k)?.mastery_percent || 0) === 0) {
        scoreMap.set(k, {
          mastery_percent: Math.max(0, Math.min(100, Math.round((fb.avg_score || 0) * 10))),
          attempts: fb.attempts || 0,
        });
      }
    }
    return NINE_SUBJECTS.map((subj) => {
      const hit = scoreMap.get(normalizeSubjectKey(subj));
      return {
        subject: subj,
        mastery_percent: hit?.mastery_percent ?? 0,
        attempts: hit?.attempts ?? 0,
      };
    });
  }, [data?.axes, fallbackMastery]);

  const heatmapGrid = useMemo(() => buildLast84DaysGrid(heatmap), [heatmap]);
  const activeDaysLast12Weeks = useMemo(
    () => heatmapGrid.filter((d) => d.count > 0).length,
    [heatmapGrid]
  );

  const recommendations = data?.recommendations || [];

  return (
    <section className="card space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
            <Compass className="h-4 w-4 text-accent-600" />
            Bản đồ Năng lực 9 Môn & Chuyên cần Học tập
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Theo dõi độ thành thạo đủ 9 môn học và nhận diện ngay lỗ hổng kiến thức cần ôn.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="btn-ghost px-2 py-1 text-xs"
          aria-label="Làm mới bản đồ năng lực"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_1.15fr]">
        {/* Recharts 9-Subject Mastery RadarChart */}
        <div className="h-64 w-full rounded-xl border border-line bg-surface-muted/30 p-2">
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart data={axes} outerRadius="70%">
              <PolarGrid stroke="rgba(148,163,184,0.3)" />
              <PolarAngleAxis dataKey="subject" tick={{ fontSize: 10, fill: 'currentColor' }} />
              <PolarRadiusAxis
                angle={30}
                domain={[0, 100]}
                tick={{ fontSize: 9, fill: 'currentColor' }}
              />
              <Tooltip
                formatter={(value) => [`${value}%`, 'Thành thạo']}
                contentStyle={{
                  borderRadius: '12px',
                  fontSize: '12px',
                  border: '1px solid var(--color-line, #e4e4e7)',
                }}
              />
              <Radar
                name="Độ thành thạo"
                dataKey="mastery_percent"
                stroke="#4F46E5"
                fill="#4F46E5"
                fillOpacity={0.3}
              />
            </RadarChart>
          </ResponsiveContainer>
        </div>

        {/* Actionable "Hôm nay nên ôn gì" Recommendations */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
              Hôm nay nên ôn gì
            </p>
            {typeof data?.due_mistakes_count === 'number' && data.due_mistakes_count > 0 && (
              <Link
                to="/mistakes"
                className="inline-flex items-center gap-1 text-xs font-semibold text-accent-600 hover:underline"
              >
                <BookOpenCheck className="h-3.5 w-3.5" />
                {data.due_mistakes_count} câu sai đến hạn
              </Link>
            )}
          </div>

          {recommendations.length === 0 ? (
            <div className="flex flex-col items-start gap-2.5 rounded-xl border border-dashed border-line bg-surface-muted/35 p-4 text-xs text-ink-muted">
              <p>
                Hoàn thành thêm một bài kiểm tra hoặc bài chẩn đoán để hệ thống xác định chủ đề ưu tiên cho bạn hôm nay.
              </p>
              <div className="flex flex-wrap gap-2">
                <Link to="/learn" className="btn-accent text-xs">
                  <Sparkles className="h-3.5 w-3.5" /> Chẩn đoán nhanh
                </Link>
                <Link to="/library" className="btn-secondary text-xs">
                  <FlaskConical className="h-3.5 w-3.5" /> Mở mô phỏng 2D/3D
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {recommendations.slice(0, 4).map((rec, idx) => {
                const labHref =
                  rec.lab_url ||
                  `/library?subject=${encodeURIComponent(rec.subject)}&q=${encodeURIComponent(
                    rec.lab_query || rec.topic
                  )}`;
                return (
                  <div
                    key={rec.id || `${rec.subject}-${idx}`}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-line bg-surface p-3 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="badge-accent text-[10px]">{rec.subject}</span>
                        <p className="truncate text-xs font-bold text-ink">{rec.topic}</p>
                      </div>
                      <p className="mt-0.5 text-[11px] text-ink-muted">{rec.reason}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Link
                        to={labHref}
                        className="btn-secondary min-h-[32px] px-2.5 py-1 text-[11px]"
                      >
                        <FlaskConical className="h-3 w-3 text-accent-600" />
                        Mô phỏng
                      </Link>
                      <Link
                        to="/mistakes"
                        className="btn-accent min-h-[32px] px-2.5 py-1 text-[11px]"
                      >
                        Ôn ngay
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Real Daily Learning Activity Heatmap (Last 12 Weeks — Zero Mock Data) */}
      <div className="space-y-2 border-t border-line pt-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
            <CalendarDays className="h-3.5 w-3.5 text-emerald-600" />
            Biểu đồ nhiệt chuyên cần 12 tuần gần nhất
          </span>
          <div className="flex items-center gap-2 text-[11px] text-ink-muted">
            <span>
              <strong className="text-ink">{activeDaysLast12Weeks}</strong> ngày có hoạt động học
            </span>
            <span className="hidden items-center gap-1 sm:inline-flex">
              Ít
              {([0, 1, 2, 3, 4] as const).map((lv) => (
                <span
                  key={lv}
                  className={`inline-block h-2.5 w-2.5 rounded-[3px] border ${HEATMAP_CELL_COLORS[lv]}`}
                />
              ))}
              Nhiều
            </span>
          </div>
        </div>
        <div className="overflow-x-auto pb-1">
          <div className="grid w-max grid-flow-col grid-rows-7 gap-1">
            {heatmapGrid.map((cell) => (
              <div
                key={cell.date}
                title={`${cell.date}: ${cell.count} hoạt động học tập`}
                className={`h-3 w-3 rounded-[3px] border transition-transform hover:scale-125 ${HEATMAP_CELL_COLORS[cell.level]}`}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
