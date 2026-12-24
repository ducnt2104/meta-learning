import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpenCheck,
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
import { getKnowledgeRadar } from '@/lib/api';
import type { KnowledgeRadarResponse } from '@/types';

const FALLBACK_AXES = [
  { subject: 'Toán học', mastery_percent: 0 },
  { subject: 'Vật lí', mastery_percent: 0 },
  { subject: 'Hóa học', mastery_percent: 0 },
  { subject: 'Sinh học', mastery_percent: 0 },
  { subject: 'Tin học', mastery_percent: 0 },
  { subject: 'Tiếng Anh', mastery_percent: 0 },
];

export function KnowledgeRadarCard({
  fallbackMastery,
}: {
  fallbackMastery?: Array<{ subject: string; avg_score: number; attempts: number }>;
}) {
  const [data, setData] = useState<KnowledgeRadarResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    void getKnowledgeRadar()
      .then((res) => setData(res))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const axes =
    data?.axes && data.axes.length >= 3
      ? data.axes
      : fallbackMastery && fallbackMastery.length >= 3
      ? fallbackMastery.map((m) => ({
          subject: m.subject,
          mastery_percent: Math.min(100, Math.round((m.avg_score || 0) * 10)),
          attempts: m.attempts,
        }))
      : FALLBACK_AXES;

  const recommendations = data?.recommendations || [];

  return (
    <section className="card space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
            <Compass className="h-4 w-4 text-accent-600" />
            Bản đồ năng lực & Hôm nay nên ôn gì
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Phân tích độ thành thạo theo môn học và đề xuất mô phỏng 2D/3D đúng lỗ hổng kiến thức.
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
        {/* Recharts RadarChart */}
        <div className="h-64 w-full rounded-xl border border-line bg-surface-muted/30 p-2">
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart data={axes} outerRadius="72%">
              <PolarGrid stroke="rgba(148,163,184,0.3)" />
              <PolarAngleAxis dataKey="subject" tick={{ fontSize: 11, fill: 'currentColor' }} />
              <PolarRadiusAxis
                angle={30}
                domain={[0, 100]}
                tick={{ fontSize: 10, fill: 'currentColor' }}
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
                fillOpacity={0.28}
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
    </section>
  );
}
