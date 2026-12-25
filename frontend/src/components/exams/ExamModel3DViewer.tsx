import React, { useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { Box, Eye, Lock, RotateCcw } from 'lucide-react';
import { attachWebGLContextLossGuard } from '@/hooks/useCanvasViewport';

export type ExamModel3DShape =
  | 'cube'
  | 'pyramid'
  | 'tetrahedron'
  | 'prism'
  | 'cylinder'
  | 'cone'
  | 'sphere'
  | 'molecule_h2o'
  | 'molecule_ch4';

export interface ExamModel3DConfig {
  shape?: ExamModel3DShape | string;
  radius?: number;
  height?: number;
  color?: string;
  wireframe?: boolean;
  showLabels?: boolean;
  labels?: Array<{ text: string; pos: [number, number, number] }>;
  /** Solution highlight — strictly stripped/hidden when `examSafe=true`. */
  answer_overlay?: string;
}

const SHAPE_LABELS: Record<string, string> = {
  cube: 'Hình lập phương ABCD.A\'B\'C\'D\'',
  pyramid: 'Hình chóp tứ giác S.ABCD',
  tetrahedron: 'Hình tứ diện S.ABC',
  prism: 'Hình lăng trụ tam giác ABC.A\'B\'C\'',
  cylinder: 'Hình trụ tròn xoay',
  cone: 'Hình nón tròn xoay',
  sphere: 'Hình cầu',
  molecule_h2o: 'Phân tử nước H₂O (góc 104,5°)',
  molecule_ch4: 'Phân tử metan CH₄ (tứ diện đều 109,5°)',
};

const DEFAULT_VERTEX_LABELS: Record<string, Array<{ text: string; pos: [number, number, number] }>> = {
  cube: [
    { text: 'A', pos: [-1, -1, 1] },
    { text: 'B', pos: [1, -1, 1] },
    { text: 'C', pos: [1, -1, -1] },
    { text: 'D', pos: [-1, -1, -1] },
    { text: "A'", pos: [-1, 1, 1] },
    { text: "B'", pos: [1, 1, 1] },
  ],
  pyramid: [
    { text: 'S', pos: [0, 1.35, 0] },
    { text: 'A', pos: [-1.1, -1.0, 1.1] },
    { text: 'B', pos: [1.1, -1.0, 1.1] },
    { text: 'C', pos: [1.1, -1.0, -1.1] },
    { text: 'D', pos: [-1.1, -1.0, -1.1] },
  ],
  tetrahedron: [
    { text: 'S', pos: [0, 1.3, 0] },
    { text: 'A', pos: [-1.1, -0.9, 0.7] },
    { text: 'B', pos: [1.1, -0.9, 0.7] },
    { text: 'C', pos: [0, -0.9, -1.2] },
  ],
  prism: [
    { text: 'A', pos: [-1.1, -1.0, 0.7] },
    { text: 'B', pos: [1.1, -1.0, 0.7] },
    { text: 'C', pos: [0, -1.0, -1.1] },
    { text: "A'", pos: [-1.1, 1.0, 0.7] },
    { text: "B'", pos: [1.1, 1.0, 0.7] },
    { text: "C'", pos: [0, 1.0, -1.1] },
  ],
};

function SolidMesh({
  shape,
  radius,
  height,
  color,
  wireframe,
  showLabels,
  customLabels,
}: {
  shape: string;
  radius: number;
  height: number;
  color: string;
  wireframe: boolean;
  showLabels: boolean;
  customLabels?: Array<{ text: string; pos: [number, number, number] }>;
}) {
  const labels = customLabels && customLabels.length > 0 ? customLabels : DEFAULT_VERTEX_LABELS[shape] || [];

  if (shape === 'molecule_h2o') {
    return (
      <group>
        <mesh position={[0, 0.2, 0]}>
          <sphereGeometry args={[0.55, 28, 28]} />
          <meshStandardMaterial color="#ef4444" roughness={0.3} />
        </mesh>
        <mesh position={[-0.82, -0.42, 0]}>
          <sphereGeometry args={[0.32, 24, 24]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.35} />
        </mesh>
        <mesh position={[0.82, -0.42, 0]}>
          <sphereGeometry args={[0.32, 24, 24]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.35} />
        </mesh>
        {showLabels && (
          <>
            <Html position={[0, 0.9, 0]} center>
              <span className="rounded bg-slate-900/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-300">O</span>
            </Html>
            <Html position={[-1.05, -0.7, 0]} center>
              <span className="rounded bg-slate-900/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">H</span>
            </Html>
            <Html position={[1.05, -0.7, 0]} center>
              <span className="rounded bg-slate-900/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">H</span>
            </Html>
          </>
        )}
      </group>
    );
  }

  if (shape === 'molecule_ch4') {
    const hPos: Array<[number, number, number]> = [
      [0, 1.05, 0],
      [0.98, -0.35, 0],
      [-0.49, -0.35, 0.85],
      [-0.49, -0.35, -0.85],
    ];
    return (
      <group>
        <mesh>
          <sphereGeometry args={[0.5, 28, 28]} />
          <meshStandardMaterial color="#334155" roughness={0.35} />
        </mesh>
        {hPos.map((p, idx) => (
          <mesh key={idx} position={p}>
            <sphereGeometry args={[0.3, 24, 24]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.3} />
          </mesh>
        ))}
      </group>
    );
  }

  const renderGeometry = () => {
    switch (shape) {
      case 'cube':
        return <boxGeometry args={[radius * 1.35, radius * 1.35, radius * 1.35]} />;
      case 'pyramid':
        return <coneGeometry args={[radius, height, 4]} />;
      case 'tetrahedron':
        return <coneGeometry args={[radius, height, 3]} />;
      case 'prism':
        return <cylinderGeometry args={[radius * 0.85, radius * 0.85, height, 3]} />;
      case 'cylinder':
        return <cylinderGeometry args={[radius * 0.85, radius * 0.85, height, 36]} />;
      case 'cone':
        return <coneGeometry args={[radius * 0.9, height, 36]} />;
      case 'sphere':
        return <sphereGeometry args={[radius * 0.95, 36, 36]} />;
      default:
        return <coneGeometry args={[radius, height, 4]} />;
    }
  };

  return (
    <group>
      <mesh>
        {renderGeometry()}
        <meshStandardMaterial
          color={color}
          transparent
          opacity={wireframe ? 0.14 : 0.72}
          roughness={0.32}
          metalness={0.08}
          wireframe={false}
        />
      </mesh>
      <mesh>
        {renderGeometry()}
        <meshBasicMaterial color={wireframe ? color : '#ffffff'} wireframe transparent opacity={wireframe ? 0.9 : 0.35} />
      </mesh>
      {showLabels &&
        labels.map((lb, idx) => (
          <Html key={idx} position={lb.pos} center distanceFactor={8}>
            <span className="pointer-events-none select-none rounded bg-slate-950/85 px-1.5 py-0.5 font-mono text-[11px] font-bold text-amber-300 shadow">
              {lb.text}
            </span>
          </Html>
        ))}
    </group>
  );
}

export const ExamModel3DViewer: React.FC<{
  config: ExamModel3DConfig;
  title?: string;
  examSafe?: boolean;
}> = ({ config, title, examSafe = true }) => {
  const shape = String(config.shape || 'pyramid').toLowerCase();
  const radius = Math.max(0.6, Math.min(2.4, Number(config.radius || 1.35) || 1.35));
  const height = Math.max(0.8, Math.min(3.2, Number(config.height || 2.1) || 2.1));
  const color = typeof config.color === 'string' && config.color ? config.color : '#6366f1';

  const [wireframe, setWireframe] = useState(Boolean(config.wireframe));
  const [showLabels, setShowLabels] = useState(config.showLabels !== false);
  const [camKey, setCamKey] = useState(0);
  const [contextLost, setContextLost] = useState(false);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-slate-950 text-slate-100 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2 text-xs">
        <div className="flex items-center gap-2">
          <Box className="h-4 w-4 text-indigo-400" />
          <span className="font-semibold text-white">
            {title || SHAPE_LABELS[shape] || 'Mô hình không gian 3D'}
          </span>
          {examSafe && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300"
              title="Đang thi: chỉ xoay và phóng to để quan sát, khóa lớp gợi ý đáp án"
            >
              <Lock className="h-2.5 w-2.5" /> Chế độ thi
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setWireframe((w) => !w)}
            className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
              wireframe ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {wireframe ? 'Khung dây' : 'Khối đặc'}
          </button>
          <button
            type="button"
            onClick={() => setShowLabels((l) => !l)}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold ${
              showLabels ? 'bg-slate-700 text-amber-300' : 'bg-slate-800 text-slate-400'
            }`}
          >
            <Eye className="h-3 w-3" /> Đỉnh
          </button>
          <button
            type="button"
            onClick={() => setCamKey((k) => k + 1)}
            className="rounded-md bg-slate-800 p-1 text-slate-300 hover:bg-slate-700"
            title="Đặt lại góc xoay"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="relative h-[260px] w-full sm:h-[300px]">
        {contextLost ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-slate-300">
            <p>Khung hình 3D đang tạm dừng.</p>
            <button
              type="button"
              onClick={() => {
                setContextLost(false);
                setCamKey((k) => k + 1);
              }}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white"
            >
              Khôi phục 3D
            </button>
          </div>
        ) : (
          <Canvas
            key={camKey}
            dpr={[1, 2]}
            camera={{ position: [3.4, 2.5, 3.8], fov: 42 }}
            onCreated={({ gl, scene }) => {
              cleanupRef.current?.();
              const detach = attachWebGLContextLossGuard(
                gl.domElement,
                () => setContextLost(true),
                () => setContextLost(false)
              );
              cleanupRef.current = () => {
                detach();
                scene.traverse((obj) => {
                  const mesh = obj as THREE.Mesh;
                  if (mesh.geometry) mesh.geometry.dispose();
                  if (mesh.material) {
                    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                    mats.forEach((m) => m.dispose());
                  }
                });
              };
            }}
          >
            <color attach="background" args={['#0b1120']} />
            <ambientLight intensity={0.75} />
            <directionalLight position={[5, 8, 6]} intensity={1.15} />
            <directionalLight position={[-5, -4, -5]} intensity={0.45} color="#818cf8" />
            <gridHelper args={[7, 10, '#334155', '#1e293b']} position={[0, -1.45, 0]} />
            <SolidMesh
              shape={shape}
              radius={radius}
              height={height}
              color={color}
              wireframe={wireframe}
              showLabels={showLabels}
              customLabels={config.labels}
            />
            <OrbitControls makeDefault enableDamping dampingFactor={0.08} minDistance={2.2} maxDistance={10} />
          </Canvas>
        )}
        <div className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-slate-900/80 px-2 py-0.5 text-[10px] text-slate-300">
          Kéo chuột/tay để xoay 360° · Cuộn để phóng to quan sát
        </div>
      </div>

      {/* Solution overlay only shown outside exam-safe mode (e.g. review/explanation) */}
      {!examSafe && config.answer_overlay && (
        <div className="border-t border-emerald-500/30 bg-emerald-950/50 px-3 py-2 text-xs text-emerald-200">
          <strong>Ghi chú hình học lời giải:</strong> {config.answer_overlay}
        </div>
      )}
    </div>
  );
};

export default ExamModel3DViewer;
