import React, { useMemo, useState } from 'react';
import { BarChart3, Box, Check, GitBranch, LineChart, Plus, Trash2, X } from 'lucide-react';
import type { QuestionMediaBlock } from '@/types/v2';
import { createId } from '@/lib/id';
import { QuestionMediaBlocksRenderer } from './QuestionMediaBlocksRenderer';

type BlockKind = 'chart' | 'diagram' | 'graph' | 'model3d';

interface ChartRowDraft {
  name: string;
  value: string;
  value2?: string;
}

export interface MediaBlockInserterModalProps {
  open: boolean;
  onClose: () => void;
  onInsert: (block: QuestionMediaBlock) => void;
}

export const MediaBlockInserterModal: React.FC<MediaBlockInserterModalProps> = ({
  open,
  onClose,
  onInsert,
}) => {
  const [kind, setKind] = useState<BlockKind>('chart');
  const [title, setTitle] = useState('Biểu đồ sản lượng lúa theo năm');
  const [caption, setCaption] = useState('');

  // Chart state
  const [chartType, setChartType] = useState<'bar' | 'line' | 'area' | 'pie' | 'composed'>('bar');
  const [unit, setUnit] = useState('triệu tấn');
  const [series1Label, setSeries1Label] = useState('Sản lượng');
  const [rows, setRows] = useState<ChartRowDraft[]>([
    { name: '2020', value: '42.8' },
    { name: '2021', value: '43.9' },
    { name: '2022', value: '42.7' },
    { name: '2023', value: '43.5' },
  ]);

  // Diagram state
  const [diagramCode, setDiagramCode] = useState(
    'flowchart LR\n  A["Đọc số nguyên n"] --> B{"n % 2 == 0?"}\n  B -- Đúng --> C["In Số chẵn"]\n  B -- Sai --> D["In Số lẻ"]'
  );

  // Graph state
  const [graphExpr, setGraphExpr] = useState('x^2 - 4*x + 3');
  const [xMin, setXMin] = useState(-4);
  const [xMax, setXMax] = useState(6);
  const [yMin, setYMin] = useState(-3);
  const [yMax, setYMax] = useState(8);

  // Model 3D state
  const [shape3d, setShape3d] = useState<string>('pyramid');
  const [radius3d, setRadius3d] = useState(1.4);
  const [height3d, setHeight3d] = useState(2.2);
  const [wireframe3d, setWireframe3d] = useState(false);

  const previewBlock = useMemo<QuestionMediaBlock>(() => {
    if (kind === 'chart') {
      const parsedData = rows
        .filter((r) => r.name.trim())
        .map((r) => ({
          name: r.name.trim(),
          value: Number(r.value.replace(',', '.')) || 0,
        }));
      return {
        id: 'preview_block',
        type: 'chart',
        title: title.trim() || 'Biểu đồ số liệu',
        caption: caption.trim() || null,
        exam_safe: true,
        config: {
          chartType,
          unit,
          data: parsedData,
          series: [{ key: 'value', label: series1Label || 'Giá trị', color: '#4f46e5' }],
        },
      };
    }

    if (kind === 'diagram') {
      return {
        id: 'preview_block',
        type: 'diagram',
        title: title.trim() || 'Sơ đồ quy trình',
        caption: caption.trim() || null,
        exam_safe: true,
        config: { code: diagramCode },
      };
    }

    if (kind === 'graph') {
      return {
        id: 'preview_block',
        type: 'graph',
        title: title.trim() || `Đồ thị y = ${graphExpr}`,
        caption: caption.trim() || null,
        exam_safe: true,
        config: {
          expression: graphExpr,
          x_range: [xMin, xMax],
          y_range: [yMin, yMax],
        },
      };
    }

    return {
      id: 'preview_block',
      type: 'model3d',
      title: title.trim() || 'Mô hình hình học không gian 3D',
      caption: caption.trim() || null,
      exam_safe: true,
      config: {
        shape: shape3d,
        radius: radius3d,
        height: height3d,
        wireframe: wireframe3d,
        showLabels: true,
      },
    };
  }, [
    kind,
    title,
    caption,
    chartType,
    unit,
    series1Label,
    rows,
    diagramCode,
    graphExpr,
    xMin,
    xMax,
    yMin,
    yMax,
    shape3d,
    radius3d,
    height3d,
    wireframe3d,
  ]);

  if (!open) return null;

  const switchKind = (next: BlockKind) => {
    setKind(next);
    if (next === 'chart') setTitle('Biểu đồ số liệu');
    if (next === 'diagram') setTitle('Sơ đồ quy trình / chuyển hóa');
    if (next === 'graph') setTitle(`Đồ thị y = ${graphExpr}`);
    if (next === 'model3d') setTitle('Mô hình hình học 3D');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-sm sm:p-5"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="card flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div>
            <h3 className="text-base font-bold text-ink">
              Chèn Biểu đồ / Sơ đồ / Đồ thị / Mô hình 3D vào Câu hỏi
            </h3>
            <p className="text-xs text-ink-muted">
              Học sinh xem trực quan và xoay mô hình 3D ngay trong lúc thi (khóa lớp lộ đáp án).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 4 Type Tabs */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-line bg-surface-muted/40 px-5 py-2.5 text-xs font-semibold sm:grid-cols-4">
          {(
            [
              { id: 'chart', label: 'Biểu đồ số liệu', icon: BarChart3 },
              { id: 'diagram', label: 'Sơ đồ quy trình', icon: GitBranch },
              { id: 'graph', label: 'Đồ thị hàm số 2D', icon: LineChart },
              { id: 'model3d', label: 'Mô hình 3D', icon: Box },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => switchKind(t.id)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 transition-colors ${
                  kind === t.id
                    ? 'border-accent-600 bg-accent-600 text-white shadow-sm'
                    : 'border-line bg-surface text-ink-secondary hover:text-ink'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-5 lg:grid-cols-2">
          {/* Left: Form */}
          <div className="space-y-3 text-xs">
            <div>
              <label className="label">Tiêu đề khối trực quan</label>
              <input
                className="input text-xs"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Nhập tiêu đề..."
              />
            </div>

            {kind === 'chart' && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="label">Loại biểu đồ</label>
                    <select
                      className="input text-xs"
                      value={chartType}
                      onChange={(e) =>
                        setChartType(e.target.value as 'bar' | 'line' | 'area' | 'pie' | 'composed')
                      }
                    >
                      <option value="bar">Biểu đồ Cột</option>
                      <option value="line">Biểu đồ Đường</option>
                      <option value="area">Biểu đồ Miền</option>
                      <option value="pie">Biểu đồ Tròn</option>
                      <option value="composed">Kết hợp Cột & Đường</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">Tên chuỗi</label>
                    <input
                      className="input text-xs"
                      value={series1Label}
                      onChange={(e) => setSeries1Label(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="label">Đơn vị</label>
                    <input
                      className="input text-xs"
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      placeholder="triệu tấn, %, °C..."
                    />
                  </div>
                </div>

                <div className="space-y-1.5 rounded-xl border border-line bg-surface-muted/35 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-ink">Bảng số liệu</span>
                    <button
                      type="button"
                      onClick={() => setRows((r) => [...r, { name: `Mục ${r.length + 1}`, value: '10' }])}
                      className="inline-flex items-center gap-1 font-semibold text-accent-600 hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" /> Thêm dòng
                    </button>
                  </div>
                  {rows.map((r, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <input
                        className="input flex-1 py-1 text-xs"
                        placeholder="Nhãn (VD: 2024)"
                        value={r.name}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                          )
                        }
                      />
                      <input
                        className="input w-24 py-1 font-mono text-xs"
                        placeholder="Giá trị"
                        value={r.value}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, value: e.target.value } : row))
                          )
                        }
                      />
                      {rows.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded p-1 text-rose-500 hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}

            {kind === 'diagram' && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setDiagramCode(
                        'flowchart LR\n  A["Đọc n"] --> B{"n % 2 == 0?"}\n  B -- Đúng --> C["Chẵn"]\n  B -- Sai --> D["Lẻ"]'
                      )
                    }
                    className="rounded-lg border border-line bg-surface-muted px-2 py-1 text-[11px] hover:border-accent-500"
                  >
                    Mẫu Tin học
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDiagramCode(
                        'flowchart LR\n  A["Cỏ (Sinh vật SX)"] --> B["Châu chấu"] --> C["Ếch"] --> D["Rắn"]'
                      )
                    }
                    className="rounded-lg border border-line bg-surface-muted px-2 py-1 text-[11px] hover:border-accent-500"
                  >
                    Mẫu Chuỗi thức ăn
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDiagramCode(
                        'flowchart LR\n  A["Fe"] -- "+Cl2" --> B["FeCl3"] -- "+NaOH" --> C["Fe(OH)3"] -- "t°" --> D["Fe2O3"]'
                      )
                    }
                    className="rounded-lg border border-line bg-surface-muted px-2 py-1 text-[11px] hover:border-accent-500"
                  >
                    Mẫu Hóa học
                  </button>
                </div>
                <div>
                  <label className="label">Nội dung sơ đồ</label>
                  <textarea
                    rows={6}
                    className="input font-mono text-xs"
                    value={diagramCode}
                    onChange={(e) => setDiagramCode(e.target.value)}
                  />
                </div>
              </>
            )}

            {kind === 'graph' && (
              <>
                <div>
                  <label className="label">Biểu thức hàm số y = f(x)</label>
                  <input
                    className="input font-mono text-xs"
                    value={graphExpr}
                    onChange={(e) => setGraphExpr(e.target.value)}
                    placeholder="VD: x^2 - 4*x + 3 hoặc sin(x)"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="label">Miền x [min, max]</label>
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        className="input font-mono text-xs"
                        value={xMin}
                        onChange={(e) => setXMin(Number(e.target.value) || -5)}
                      />
                      <input
                        type="number"
                        className="input font-mono text-xs"
                        value={xMax}
                        onChange={(e) => setXMax(Number(e.target.value) || 5)}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="label">Miền y [min, max]</label>
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        className="input font-mono text-xs"
                        value={yMin}
                        onChange={(e) => setYMin(Number(e.target.value) || -5)}
                      />
                      <input
                        type="number"
                        className="input font-mono text-xs"
                        value={yMax}
                        onChange={(e) => setYMax(Number(e.target.value) || 5)}
                      />
                    </div>
                  </div>
                </div>
              </>
            )}

            {kind === 'model3d' && (
              <>
                <div>
                  <label className="label">Khối hình học / Phân tử 3D</label>
                  <select
                    className="input text-xs"
                    value={shape3d}
                    onChange={(e) => setShape3d(e.target.value)}
                  >
                    <option value="pyramid">Hình chóp tứ giác S.ABCD</option>
                    <option value="tetrahedron">Hình tứ diện S.ABC</option>
                    <option value="cube">Hình lập phương</option>
                    <option value="prism">Hình lăng trụ tam giác</option>
                    <option value="cylinder">Hình trụ tròn xoay</option>
                    <option value="cone">Hình nón tròn xoay</option>
                    <option value="sphere">Hình cầu</option>
                    <option value="molecule_h2o">Phân tử H₂O</option>
                    <option value="molecule_ch4">Phân tử CH₄ (Tứ diện)</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="label">Cạnh đáy / Bán kính</label>
                    <input
                      type="number"
                      step={0.1}
                      min={0.6}
                      max={2.4}
                      className="input font-mono text-xs"
                      value={radius3d}
                      onChange={(e) => setRadius3d(Number(e.target.value) || 1.4)}
                    />
                  </div>
                  <div>
                    <label className="label">Chiều cao</label>
                    <input
                      type="number"
                      step={0.1}
                      min={0.8}
                      max={3.2}
                      className="input font-mono text-xs"
                      value={height3d}
                      onChange={(e) => setHeight3d(Number(e.target.value) || 2.2)}
                    />
                  </div>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={wireframe3d}
                    onChange={(e) => setWireframe3d(e.target.checked)}
                  />
                  Mặc định chế độ Khung dây (nhìn xuyên cạnh khuất)
                </label>
              </>
            )}

            <div>
              <label className="label">Chú thích nguồn / ghi chú (tùy chọn)</label>
              <input
                className="input text-xs"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="VD: Nguồn: Niên giám thống kê"
              />
            </div>
          </div>

          {/* Right: Instant Live Preview */}
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
              Xem trước trực tiếp như khi học sinh làm bài
            </p>
            <QuestionMediaBlocksRenderer blocks={[previewBlock]} examSafe />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
          <button type="button" onClick={onClose} className="btn-secondary text-xs">
            Hủy
          </button>
          <button
            type="button"
            onClick={() => {
              onInsert({ ...previewBlock, id: createId('mb') });
              onClose();
            }}
            className="btn-accent text-xs font-bold"
          >
            <Check className="h-4 w-4" /> Chèn vào câu hỏi
          </button>
        </div>
      </div>
    </div>
  );
};
