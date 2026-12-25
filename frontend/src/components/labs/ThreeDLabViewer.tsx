import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { Atom, Box, Globe2, Pause, Play, RotateCcw, Sparkles, Tag } from 'lucide-react';
import { MathText } from '@/components/MathText';
import { useTheme } from '@/contexts/ThemeContext';
import { attachWebGLContextLossGuard, useCanvasViewport } from '@/hooks/useCanvasViewport';
import { clamp, safeDiv, safeSqrt, safeTanDeg } from './labMath';
import { LabQuickQuizCard, type QuickQuizQuestion } from './LabQuickQuizCard';

export type ThreeDDomain = 'geometry' | 'chemistry' | 'bio_astro';
export type GeometryModelId = 'pyramid' | 'prism' | 'sphere';
export type ChemistryModelId = 'h2o' | 'ch4' | 'co2' | 'nh3' | 'benzene';
export type BioAstroModelId = 'dna' | 'cell' | 'solar';

export interface ThreeDLabViewerProps {
  initialDomain?: ThreeDDomain;
  initialModel?: string;
  compact?: boolean;
  showQuiz?: boolean;
}

const THREED_QUIZ: QuickQuizQuestion[] = [
  {
    id: '3d-legacy-q1',
    question: 'Cắt hình cầu bán kính $R$ bằng mặt phẳng cách tâm khoảng $h < R$. Bán kính $r$ của đường tròn thiết diện được tính bằng công thức nào?',
    options: ['$r = R - h$', '$r = \\sqrt{R^2 - h^2}$', '$r = \\sqrt{R^2 + h^2}$', '$r = \\frac{R^2}{h}$'],
    answerIndex: 1,
    explanation: 'Theo định lí Pytago trong tam giác vuông tạo bởi tâm $O$, hình chiếu $H$ và điểm trên đường tròn cắt: $r = \\sqrt{R^2 - h^2}$.',
  },
  {
    id: '3d-legacy-q2',
    question: 'Phân tử metan $\\text{CH}_4$ có hình học không gian nào và góc liên kết $\\angle \\text{H–C–H}$ bằng bao nhiêu?',
    options: ['Đường thẳng, $180^\\circ$', 'Tam giác phẳng, $120^\\circ$', 'Tứ diện đều, $109.5^\\circ$', 'Chữ V, $104.5^\\circ$'],
    answerIndex: 2,
    explanation: 'Nguyên tử C trong $\\text{CH}_4$ lai hóa $sp^3$ với 4 cặp electron liên kết đẩy nhau đều tạo tứ diện đều góc $109.5^\\circ$.',
  },
  {
    id: '3d-legacy-q3',
    question: 'Trong cấu trúc xoắn kép ADN, các cặp bazơ nitơ liên kết bổ sung theo nguyên tắc nào?',
    options: [
      'A liên kết với G (2 liên kết H), T với C (3 liên kết H)',
      'A liên kết với T (2 liên kết H), G liên kết với C (3 liên kết H)',
      'A liên kết với C (3 liên kết H), T với G (2 liên kết H)',
      'Các bazơ bắt cặp ngẫu nhiên theo chiều xoắn',
    ],
    answerIndex: 1,
    explanation: 'Theo nguyên tắc bổ sung của Chargaff và Watson–Crick: A bắt cặp T bằng 2 liên kết hiđro, G bắt cặp C bằng 3 liên kết hiđro.',
  },
];

function SceneDisposeGuard() {
  const { scene } = useThree();
  useEffect(() => {
    return () => {
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (!mat) continue;
            const std = mat as THREE.MeshStandardMaterial;
            std.map?.dispose?.();
            std.normalMap?.dispose?.();
            std.roughnessMap?.dispose?.();
            mat.dispose();
          }
        }
      });
    };
  }, [scene]);
  return null;
}

const UP_VEC = new THREE.Vector3(0, 1, 0);

function BondCylinder({
  start,
  end,
  radius = 0.085,
  color = '#cbd5e1',
  doubleBond = false,
}: {
  start: [number, number, number];
  end: [number, number, number];
  radius?: number;
  color?: string;
  doubleBond?: boolean;
}) {
  const { pos, quat, len, offset } = useMemo(() => {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const dir = new THREE.Vector3().subVectors(b, a);
    const length = dir.length();
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(UP_VEC, dir.clone().normalize());
    const perp = new THREE.Vector3(0, 0, 1);
    if (Math.abs(dir.clone().normalize().dot(perp)) > 0.9) perp.set(0, 1, 0);
    perp.cross(dir).normalize().multiplyScalar(0.11);
    return { pos: mid, quat: q, len: length, offset: perp };
  }, [start, end]);

  if (!doubleBond) {
    return (
      <mesh position={pos} quaternion={quat}>
        <cylinderGeometry args={[radius, radius, len, 14]} />
        <meshStandardMaterial color={color} roughness={0.35} metalness={0.2} />
      </mesh>
    );
  }

  return (
    <group>
      <mesh position={[pos.x + offset.x, pos.y + offset.y, pos.z + offset.z]} quaternion={quat}>
        <cylinderGeometry args={[radius * 0.72, radius * 0.72, len, 12]} />
        <meshStandardMaterial color={color} roughness={0.35} metalness={0.2} />
      </mesh>
      <mesh position={[pos.x - offset.x, pos.y - offset.y, pos.z - offset.z]} quaternion={quat}>
        <cylinderGeometry args={[radius * 0.72, radius * 0.72, len, 12]} />
        <meshStandardMaterial color={color} roughness={0.35} metalness={0.2} />
      </mesh>
    </group>
  );
}

function PolygonFill({ points, color, opacity = 0.65 }: { points: Array<[number, number, number]>; color: string; opacity?: number }) {
  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    if (points.length < 3) return geo;
    const verts: number[] = [];
    for (let i = 1; i < points.length - 1; i++) {
      verts.push(...points[0], ...points[i], ...points[i + 1]);
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.computeVertexNormals();
    return geo;
  }, [points]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial color={color} transparent opacity={opacity} side={THREE.DoubleSide} roughness={0.25} />
    </mesh>
  );
}

function intersectSegmentWithTiltedPlane(
  p0: [number, number, number],
  p1: [number, number, number],
  yPlane: number,
  slopeX: number
): [number, number, number] {
  const f = (p: [number, number, number]) => p[1] - (yPlane + slopeX * p[0]);
  const f0 = f(p0);
  const f1 = f(p1);
  const denom = f0 - f1;
  const t = Math.abs(denom) < 1e-5 ? 0.5 : clamp(safeDiv(f0, denom, 0.5), 0.02, 0.98);
  return [
    p0[0] + (p1[0] - p0[0]) * t,
    p0[1] + (p1[1] - p0[1]) * t,
    p0[2] + (p1[2] - p0[2]) * t,
  ];
}

function GeometryScene({
  model,
  cutHeight,
  cutTiltDeg,
  showLabels,
  autoSpin,
}: {
  model: GeometryModelId;
  cutHeight: number;
  cutTiltDeg: number;
  showLabels: boolean;
  autoSpin: boolean;
}) {
  const groupRef = useRef<THREE.Group | null>(null);
  useFrame((_, delta) => {
    if (autoSpin && groupRef.current) {
      groupRef.current.rotation.y += delta * 0.22;
    }
  });

  const slopeX = clamp(safeTanDeg(cutTiltDeg, 10), -10, 10);

  if (model === 'pyramid') {
    const S: [number, number, number] = [0, 1.55, 0];
    const A: [number, number, number] = [-1.45, -1.05, -1.45];
    const B: [number, number, number] = [1.45, -1.05, -1.45];
    const C: [number, number, number] = [1.45, -1.05, 1.45];
    const D: [number, number, number] = [-1.45, -1.05, 1.45];
    const yPlane = -1.05 + cutHeight * 2.4;

    const M = intersectSegmentWithTiltedPlane(A, S, yPlane, slopeX);
    const N = intersectSegmentWithTiltedPlane(B, S, yPlane, slopeX);
    const P = intersectSegmentWithTiltedPlane(C, S, yPlane, slopeX);
    const Q = intersectSegmentWithTiltedPlane(D, S, yPlane, slopeX);
    const cutPoly: Array<[number, number, number]> = [M, N, P, Q];

    return (
      <group ref={groupRef}>
        {/* Translucent pyramid faces */}
        <PolygonFill points={[A, B, C, D]} color="#6366f1" opacity={0.18} />
        <PolygonFill points={[S, A, B]} color="#6366f1" opacity={0.14} />
        <PolygonFill points={[S, B, C]} color="#6366f1" opacity={0.14} />
        <PolygonFill points={[S, C, D]} color="#6366f1" opacity={0.14} />
        <PolygonFill points={[S, D, A]} color="#6366f1" opacity={0.14} />

        {/* Wireframe edges */}
        <Line points={[A, B, C, D, A]} color="#818cf8" lineWidth={2} />
        <Line points={[S, A]} color="#818cf8" lineWidth={2} />
        <Line points={[S, B]} color="#818cf8" lineWidth={2} />
        <Line points={[S, C]} color="#818cf8" lineWidth={2} />
        <Line points={[S, D]} color="#818cf8" lineWidth={2} />
        <Line points={[S, [0, -1.05, 0]]} color="#94a3b8" lineWidth={1.2} dashed dashSize={0.12} gapSize={0.08} />

        {/* Translucent cutting plane */}
        <mesh position={[0, yPlane, 0]} rotation={[-Math.PI / 2, 0, Math.atan(slopeX)]}>
          <planeGeometry args={[3.9, 3.9]} />
          <meshStandardMaterial color="#f59e0b" transparent opacity={0.16} side={THREE.DoubleSide} />
        </mesh>

        {/* Cross-section polygon */}
        <PolygonFill points={cutPoly} color="#f59e0b" opacity={0.68} />
        <Line points={[M, N, P, Q, M]} color="#fbbf24" lineWidth={3.5} />

        {showLabels && (
          <>
            {[
              { p: S, lbl: 'S' },
              { p: A, lbl: 'A' },
              { p: B, lbl: 'B' },
              { p: C, lbl: 'C' },
              { p: D, lbl: 'D' },
            ].map((v) => (
              <Html key={v.lbl} position={[v.p[0], v.p[1] + 0.16, v.p[2]]} center>
                <span className="rounded bg-slate-900/85 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white shadow">
                  {v.lbl}
                </span>
              </Html>
            ))}
            <Html position={[M[0], M[1] + 0.18, M[2]]} center>
              <span className="rounded bg-amber-500 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-950 shadow">
                Thiết diện MNPQ
              </span>
            </Html>
          </>
        )}
      </group>
    );
  }

  if (model === 'prism') {
    const r = 1.45;
    const A: [number, number, number] = [r * Math.cos(Math.PI / 2), -1.15, r * Math.sin(Math.PI / 2)];
    const B: [number, number, number] = [r * Math.cos(Math.PI / 2 + (2 * Math.PI) / 3), -1.15, r * Math.sin(Math.PI / 2 + (2 * Math.PI) / 3)];
    const C: [number, number, number] = [r * Math.cos(Math.PI / 2 + (4 * Math.PI) / 3), -1.15, r * Math.sin(Math.PI / 2 + (4 * Math.PI) / 3)];
    const A1: [number, number, number] = [A[0], 1.25, A[2]];
    const B1: [number, number, number] = [B[0], 1.25, B[2]];
    const C1: [number, number, number] = [C[0], 1.25, C[2]];
    const yPlane = -1.15 + cutHeight * 2.4;

    const M = intersectSegmentWithTiltedPlane(A, A1, yPlane, slopeX);
    const N = intersectSegmentWithTiltedPlane(B, B1, yPlane, slopeX);
    const P = intersectSegmentWithTiltedPlane(C, C1, yPlane, slopeX);

    return (
      <group ref={groupRef}>
        <PolygonFill points={[A, B, C]} color="#0ea5e9" opacity={0.18} />
        <PolygonFill points={[A1, B1, C1]} color="#0ea5e9" opacity={0.18} />
        <PolygonFill points={[A, B, B1, A1]} color="#0ea5e9" opacity={0.12} />
        <PolygonFill points={[B, C, C1, B1]} color="#0ea5e9" opacity={0.12} />
        <PolygonFill points={[C, A, A1, C1]} color="#0ea5e9" opacity={0.12} />

        <Line points={[A, B, C, A]} color="#38bdf8" lineWidth={2} />
        <Line points={[A1, B1, C1, A1]} color="#38bdf8" lineWidth={2} />
        <Line points={[A, A1]} color="#38bdf8" lineWidth={2} />
        <Line points={[B, B1]} color="#38bdf8" lineWidth={2} />
        <Line points={[C, C1]} color="#38bdf8" lineWidth={2} />

        <mesh position={[0, yPlane, 0]} rotation={[-Math.PI / 2, 0, Math.atan(slopeX)]}>
          <planeGeometry args={[3.8, 3.8]} />
          <meshStandardMaterial color="#10b981" transparent opacity={0.16} side={THREE.DoubleSide} />
        </mesh>

        <PolygonFill points={[M, N, P]} color="#10b981" opacity={0.7} />
        <Line points={[M, N, P, M]} color="#34d399" lineWidth={3.5} />

        {showLabels && (
          <>
            {[
              { p: A, lbl: 'A' },
              { p: B, lbl: 'B' },
              { p: C, lbl: 'C' },
              { p: A1, lbl: "A'" },
              { p: B1, lbl: "B'" },
              { p: C1, lbl: "C'" },
            ].map((v) => (
              <Html key={v.lbl} position={[v.p[0], v.p[1] + 0.16, v.p[2]]} center>
                <span className="rounded bg-slate-900/85 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white">
                  {v.lbl}
                </span>
              </Html>
            ))}
          </>
        )}
      </group>
    );
  }

  // Sphere with circular cross-section
  const R = 1.6;
  const h = (cutHeight - 0.5) * 2 * (R * 0.92);
  const rCut = safeSqrt(Math.max(0.02, R * R - h * h));
  const ringPts = useMemo(() => {
    const pts: Array<[number, number, number]> = [];
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      pts.push([rCut * Math.cos(a), h, rCut * Math.sin(a)]);
    }
    return pts;
  }, [rCut, h]);

  return (
    <group ref={groupRef}>
      <mesh>
        <sphereGeometry args={[R, 36, 28]} />
        <meshStandardMaterial color="#6366f1" transparent opacity={0.22} roughness={0.2} />
      </mesh>
      <mesh>
        <sphereGeometry args={[R + 0.005, 18, 14]} />
        <meshBasicMaterial color="#818cf8" wireframe transparent opacity={0.25} />
      </mesh>
      {/* Center O */}
      <mesh position={[0, 0, 0]}>
        <sphereGeometry args={[0.07, 12, 12]} />
        <meshStandardMaterial color="#f8fafc" />
      </mesh>
      <Line points={[[0, 0, 0], [0, h, 0]]} color="#94a3b8" lineWidth={1.6} />
      <Line points={[[0, h, 0], [rCut, h, 0]]} color="#fbbf24" lineWidth={2.4} />
      <Line points={[[0, 0, 0], [rCut, h, 0]]} color="#38bdf8" lineWidth={2} />

      {/* Cutting plane */}
      <mesh position={[0, h, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[3.8, 3.8]} />
        <meshStandardMaterial color="#f59e0b" transparent opacity={0.14} side={THREE.DoubleSide} />
      </mesh>
      {/* Cross-section disk */}
      <mesh position={[0, h, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[rCut, 48]} />
        <meshStandardMaterial color="#f59e0b" transparent opacity={0.68} side={THREE.DoubleSide} />
      </mesh>
      <Line points={ringPts} color="#fde047" lineWidth={3.5} />

      {showLabels && (
        <>
          <Html position={[0.14, 0, 0]} center>
            <span className="rounded bg-slate-900/85 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white">O</span>
          </Html>
          <Html position={[rCut * 0.55, h + 0.22, 0]} center>
            <span className="rounded bg-amber-500 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-950">
              r = {rCut.toFixed(2)}
            </span>
          </Html>
        </>
      )}
    </group>
  );
}

interface MoleculeDef {
  title: string;
  formula: string;
  angleLabel: string;
  geometryNote: string;
  atoms: Array<{ el: string; pos: [number, number, number]; color: string; r: number }>;
  bonds: Array<{ a: number; b: number; double?: boolean }>;
  anglePos: [number, number, number];
}

const MOLECULES: Record<ChemistryModelId, MoleculeDef> = {
  h2o: {
    title: 'Phân tử Nước',
    formula: 'H₂O',
    angleLabel: '∠H–O–H = 104.5°',
    geometryNote: 'Dạng góc (gấp khúc) do 2 cặp electron chưa liên kết của O đẩy nhau.',
    atoms: [
      { el: 'O', pos: [0, 0.25, 0], color: '#ef4444', r: 0.44 },
      { el: 'H', pos: [-1.05, -0.58, 0], color: '#f8fafc', r: 0.28 },
      { el: 'H', pos: [1.05, -0.58, 0], color: '#f8fafc', r: 0.28 },
    ],
    bonds: [
      { a: 0, b: 1 },
      { a: 0, b: 2 },
    ],
    anglePos: [0, -0.52, 0.25],
  },
  ch4: {
    title: 'Phân tử Metan',
    formula: 'CH₄',
    angleLabel: '∠H–C–H = 109.5°',
    geometryNote: 'Hình tứ diện đều với nguyên tử Cacbon lai hóa sp³ ở tâm.',
    atoms: [
      { el: 'C', pos: [0, 0, 0], color: '#334155', r: 0.46 },
      { el: 'H', pos: [0, 1.38, 0], color: '#f8fafc', r: 0.28 },
      { el: 'H', pos: [1.3, -0.46, 0], color: '#f8fafc', r: 0.28 },
      { el: 'H', pos: [-0.65, -0.46, 1.13], color: '#f8fafc', r: 0.28 },
      { el: 'H', pos: [-0.65, -0.46, -1.13], color: '#f8fafc', r: 0.28 },
    ],
    bonds: [
      { a: 0, b: 1 },
      { a: 0, b: 2 },
      { a: 0, b: 3 },
      { a: 0, b: 4 },
    ],
    anglePos: [0.65, 0.55, 0.2],
  },
  co2: {
    title: 'Cacbon đioxit',
    formula: 'CO₂',
    angleLabel: '∠O=C=O = 180°',
    geometryNote: 'Cấu trúc thẳng hàng đối xứng với 2 liên kết đôi C=O (lai hóa sp).',
    atoms: [
      { el: 'C', pos: [0, 0, 0], color: '#334155', r: 0.45 },
      { el: 'O', pos: [-1.55, 0, 0], color: '#ef4444', r: 0.42 },
      { el: 'O', pos: [1.55, 0, 0], color: '#ef4444', r: 0.42 },
    ],
    bonds: [
      { a: 0, b: 1, double: true },
      { a: 0, b: 2, double: true },
    ],
    anglePos: [0, 0.72, 0],
  },
  nh3: {
    title: 'Phân tử Amoniac',
    formula: 'NH₃',
    angleLabel: '∠H–N–H = 107°',
    geometryNote: 'Hình chóp tam giác do 1 cặp electron tự do ở đỉnh nguyên tử Nitơ.',
    atoms: [
      { el: 'N', pos: [0, 0.35, 0], color: '#3b82f6', r: 0.44 },
      { el: 'H', pos: [1.15, -0.42, 0], color: '#f8fafc', r: 0.28 },
      { el: 'H', pos: [-0.58, -0.42, 1.0], color: '#f8fafc', r: 0.28 },
      { el: 'H', pos: [-0.58, -0.42, -1.0], color: '#f8fafc', r: 0.28 },
    ],
    bonds: [
      { a: 0, b: 1 },
      { a: 0, b: 2 },
      { a: 0, b: 3 },
    ],
    anglePos: [0, -0.68, 0.3],
  },
  benzene: (() => {
    const rC = 1.25;
    const rH = 2.18;
    const atoms: MoleculeDef['atoms'] = [];
    const bonds: MoleculeDef['bonds'] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      atoms.push({ el: 'C', pos: [rC * Math.cos(a), 0, rC * Math.sin(a)], color: '#334155', r: 0.36 });
    }
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      atoms.push({ el: 'H', pos: [rH * Math.cos(a), 0, rH * Math.sin(a)], color: '#f8fafc', r: 0.23 });
      bonds.push({ a: i, b: (i + 1) % 6, double: i % 2 === 0 });
      bonds.push({ a: i, b: 6 + i });
    }
    return {
      title: 'Vòng Benzen',
      formula: 'C₆H₆',
      angleLabel: '∠C–C–C = 120°',
      geometryNote: 'Vòng lục giác đều phẳng gồm 6 nguyên tử C liên hợp vòng thơm.',
      atoms,
      bonds,
      anglePos: [0, 0.55, 0],
    };
  })(),
};

function MoleculeScene({
  model,
  showLabels,
  autoSpin,
}: {
  model: ChemistryModelId;
  showLabels: boolean;
  autoSpin: boolean;
}) {
  const groupRef = useRef<THREE.Group | null>(null);
  const mol = MOLECULES[model];

  useFrame((_, delta) => {
    if (autoSpin && groupRef.current) {
      groupRef.current.rotation.y += delta * 0.38;
    }
  });

  return (
    <group ref={groupRef}>
      {mol.atoms.map((atom, idx) => (
        <mesh key={idx} position={atom.pos}>
          <sphereGeometry args={[atom.r, 28, 22]} />
          <meshStandardMaterial color={atom.color} roughness={0.22} metalness={0.12} />
          {showLabels && (
            <Html position={[0, atom.r + 0.16, 0]} center>
              <span className="rounded bg-slate-900/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                {atom.el}
              </span>
            </Html>
          )}
        </mesh>
      ))}
      {mol.bonds.map((b, idx) => (
        <BondCylinder
          key={idx}
          start={mol.atoms[b.a].pos}
          end={mol.atoms[b.b].pos}
          doubleBond={b.double}
        />
      ))}
      {showLabels && (
        <Html position={mol.anglePos} center>
          <span className="whitespace-nowrap rounded-full border border-amber-400/70 bg-amber-500/95 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-950 shadow">
            {mol.angleLabel}
          </span>
        </Html>
      )}
    </group>
  );
}

const PLANETS = [
  { name: 'Thủy', dist: 1.05, r: 0.1, speed: 2.3, color: '#94a3b8' },
  { name: 'Kim', dist: 1.45, r: 0.14, speed: 1.75, color: '#fbbf24' },
  { name: 'Trái Đất', dist: 1.9, r: 0.16, speed: 1.35, color: '#38bdf8' },
  { name: 'Hỏa', dist: 2.32, r: 0.13, speed: 1.05, color: '#ef4444' },
  { name: 'Mộc', dist: 2.9, r: 0.28, speed: 0.68, color: '#d97706' },
  { name: 'Thổ', dist: 3.55, r: 0.23, speed: 0.5, color: '#eab308', ring: true },
  { name: 'Thiên Vương', dist: 4.1, r: 0.17, speed: 0.36, color: '#22d3ee' },
  { name: 'Hải Vương', dist: 4.6, r: 0.17, speed: 0.28, color: '#6366f1' },
];

function BioAstroScene({
  model,
  speed,
  showLabels,
  autoSpin,
}: {
  model: BioAstroModelId;
  speed: number;
  showLabels: boolean;
  autoSpin: boolean;
}) {
  const dnaRef = useRef<THREE.Group | null>(null);
  const cellRef = useRef<THREE.Group | null>(null);
  const planetRefs = useRef<Array<THREE.Group | null>>([]);
  const timeRef = useRef(0);

  useFrame((_, delta) => {
    if (!autoSpin) return;
    const dt = delta * speed;
    timeRef.current += dt;
    if (model === 'dna' && dnaRef.current) {
      dnaRef.current.rotation.y += dt * 0.65;
    } else if (model === 'cell' && cellRef.current) {
      cellRef.current.rotation.y += dt * 0.28;
    } else if (model === 'solar') {
      PLANETS.forEach((p, idx) => {
        const g = planetRefs.current[idx];
        if (!g) return;
        const angle = timeRef.current * p.speed + idx * 1.1;
        g.position.set(Math.cos(angle) * p.dist, 0, Math.sin(angle) * p.dist);
      });
    }
  });

  const dnaData = useMemo(() => {
    const rungs = 18;
    const strandA: Array<[number, number, number]> = [];
    const strandB: Array<[number, number, number]> = [];
    const pairs: Array<{
      p1: [number, number, number];
      p2: [number, number, number];
      mid: [number, number, number];
      type: 'AT' | 'GC';
    }> = [];
    for (let i = 0; i < rungs; i++) {
      const y = (i - (rungs - 1) / 2) * 0.26;
      const theta = i * 0.56;
      const r = 0.85;
      const p1: [number, number, number] = [r * Math.cos(theta), y, r * Math.sin(theta)];
      const p2: [number, number, number] = [r * Math.cos(theta + Math.PI), y, r * Math.sin(theta + Math.PI)];
      strandA.push(p1);
      strandB.push(p2);
      pairs.push({ p1, p2, mid: [0, y, 0], type: i % 2 === 0 ? 'AT' : 'GC' });
    }
    return { strandA, strandB, pairs };
  }, []);

  const orbits = useMemo(
    () =>
      PLANETS.map((p) => {
        const pts: Array<[number, number, number]> = [];
        for (let i = 0; i <= 64; i++) {
          const a = (i / 64) * Math.PI * 2;
          pts.push([Math.cos(a) * p.dist, 0, Math.sin(a) * p.dist]);
        }
        return pts;
      }),
    []
  );

  if (model === 'dna') {
    return (
      <group ref={dnaRef}>
        <Line points={dnaData.strandA} color="#6366f1" lineWidth={4} />
        <Line points={dnaData.strandB} color="#0ea5e9" lineWidth={4} />
        {dnaData.pairs.map((pair, idx) => (
          <group key={idx}>
            <mesh position={pair.p1}>
              <sphereGeometry args={[0.1, 14, 12]} />
              <meshStandardMaterial color="#818cf8" />
            </mesh>
            <mesh position={pair.p2}>
              <sphereGeometry args={[0.1, 14, 12]} />
              <meshStandardMaterial color="#38bdf8" />
            </mesh>
            <BondCylinder
              start={pair.p1}
              end={pair.mid}
              radius={0.055}
              color={pair.type === 'AT' ? '#10b981' : '#f43f5e'}
            />
            <BondCylinder
              start={pair.mid}
              end={pair.p2}
              radius={0.055}
              color={pair.type === 'AT' ? '#f59e0b' : '#0ea5e9'}
            />
            {showLabels && idx === 6 && (
              <Html position={[pair.p1[0] + 0.25, pair.p1[1], pair.p1[2]]} center>
                <span className="rounded bg-emerald-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                  A — T
                </span>
              </Html>
            )}
            {showLabels && idx === 11 && (
              <Html position={[pair.p2[0] - 0.25, pair.p2[1], pair.p2[2]]} center>
                <span className="rounded bg-rose-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                  G ≡ C
                </span>
              </Html>
            )}
          </group>
        ))}
      </group>
    );
  }

  if (model === 'cell') {
    const mitos: Array<{ pos: [number, number, number]; rot: [number, number, number] }> = [
      { pos: [0.95, 0.35, 0.55], rot: [0.5, 0.4, 0.8] },
      { pos: [-0.9, -0.45, 0.6], rot: [-0.4, 0.7, 0.2] },
      { pos: [0.65, -0.75, -0.65], rot: [0.8, -0.3, 0.4] },
      { pos: [-0.75, 0.75, -0.55], rot: [0.2, 0.6, -0.6] },
    ];
    return (
      <group ref={cellRef}>
        {/* Plasma membrane */}
        <mesh>
          <sphereGeometry args={[1.85, 36, 28]} />
          <meshStandardMaterial color="#10b981" transparent opacity={0.18} roughness={0.2} />
        </mesh>
        <mesh>
          <sphereGeometry args={[1.86, 20, 14]} />
          <meshBasicMaterial color="#34d399" wireframe transparent opacity={0.16} />
        </mesh>

        {/* Nucleus + Nucleolus */}
        <mesh position={[-0.1, 0.1, 0]}>
          <sphereGeometry args={[0.68, 28, 22]} />
          <meshStandardMaterial color="#7c3aed" transparent opacity={0.75} roughness={0.3} />
        </mesh>
        <mesh position={[-0.1, 0.1, 0]}>
          <sphereGeometry args={[0.26, 20, 16]} />
          <meshStandardMaterial color="#4c1d95" roughness={0.35} />
        </mesh>

        {/* Mitochondria */}
        {mitos.map((m, idx) => (
          <mesh key={idx} position={m.pos} rotation={m.rot}>
            <capsuleGeometry args={[0.16, 0.36, 8, 16]} />
            <meshStandardMaterial color="#f97316" roughness={0.35} />
          </mesh>
        ))}

        {/* Vacuole */}
        <mesh position={[0.7, 0.65, -0.45]}>
          <sphereGeometry args={[0.38, 20, 16]} />
          <meshStandardMaterial color="#38bdf8" transparent opacity={0.55} />
        </mesh>

        {/* Golgi rings */}
        <mesh position={[-0.25, -0.95, 0.55]} rotation={[0.4, 0.3, 0]}>
          <torusGeometry args={[0.34, 0.06, 10, 24, Math.PI * 1.4]} />
          <meshStandardMaterial color="#14b8a6" />
        </mesh>

        {showLabels && (
          <>
            <Html position={[-0.1, 0.92, 0]} center>
              <span className="rounded bg-violet-700 px-1.5 py-0.5 text-[10px] font-semibold text-white">Nhân tế bào</span>
            </Html>
            <Html position={[1.15, 0.5, 0.6]} center>
              <span className="rounded bg-orange-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">Ti thể</span>
            </Html>
            <Html position={[0.75, 1.15, -0.45]} center>
              <span className="rounded bg-sky-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">Không bào</span>
            </Html>
            <Html position={[1.75, -0.8, 0.6]} center>
              <span className="rounded bg-emerald-700 px-1.5 py-0.5 text-[10px] font-semibold text-white">Màng sinh chất</span>
            </Html>
          </>
        )}
      </group>
    );
  }

  // Solar System 3D
  return (
    <group>
      {/* Sun */}
      <mesh>
        <sphereGeometry args={[0.55, 28, 22]} />
        <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={1.2} />
      </mesh>
      {showLabels && (
        <Html position={[0, 0.72, 0]} center>
          <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">Mặt Trời</span>
        </Html>
      )}
      {PLANETS.map((p, idx) => (
        <React.Fragment key={p.name}>
          <Line points={orbits[idx]} color="#475569" lineWidth={1} transparent opacity={0.45} />
          <group
            ref={(el) => {
              planetRefs.current[idx] = el;
            }}
            position={[Math.cos(idx * 1.1) * p.dist, 0, Math.sin(idx * 1.1) * p.dist]}
          >
            <mesh>
              <sphereGeometry args={[p.r, 18, 14]} />
              <meshStandardMaterial color={p.color} roughness={0.45} />
            </mesh>
            {p.ring && (
              <mesh rotation={[Math.PI / 2.4, 0, 0]}>
                <ringGeometry args={[p.r * 1.4, p.r * 2.15, 32]} />
                <meshStandardMaterial color="#fcd34d" transparent opacity={0.75} side={THREE.DoubleSide} />
              </mesh>
            )}
            {showLabels && (
              <Html position={[0, p.r + 0.16, 0]} center>
                <span className="whitespace-nowrap rounded bg-slate-900/80 px-1.5 py-0.5 text-[10px] font-medium text-white">
                  {p.name}
                </span>
              </Html>
            )}
          </group>
        </React.Fragment>
      ))}
    </group>
  );
}

export function ThreeDLabViewer({
  initialDomain = 'geometry',
  initialModel,
  compact = false,
  showQuiz = !compact,
}: ThreeDLabViewerProps) {
  const { settings } = useTheme();
  const [domain, setDomain] = useState<ThreeDDomain>(initialDomain);
  const [geoModel, setGeoModel] = useState<GeometryModelId>(
    initialModel === 'prism' || initialModel === 'sphere' ? initialModel : 'pyramid'
  );
  const [chemModel, setChemModel] = useState<ChemistryModelId>(
    initialModel === 'ch4' || initialModel === 'co2' || initialModel === 'nh3' || initialModel === 'benzene'
      ? initialModel
      : 'h2o'
  );
  const [bioModel, setBioModel] = useState<BioAstroModelId>(
    initialModel === 'cell' || initialModel === 'solar' ? initialModel : 'dna'
  );

  const [cutHeight, setCutHeight] = useState(0.5);
  const [cutTiltDeg, setCutTiltDeg] = useState(0);
  const [orbitSpeed, setOrbitSpeed] = useState(1);
  const [showLabels, setShowLabels] = useState(true);
  const [autoSpin, setAutoSpin] = useState(!settings.lowSpecMode && !settings.reduceMotion);
  const [camResetKey, setCamResetKey] = useState(0);
  const [contextLost, setContextLost] = useState(false);
  const contextCleanupRef = useRef<(() => void) | null>(null);

  const viewport = useCanvasViewport({
    playing: autoSpin && !settings.lowSpecMode && !settings.reduceMotion && !contextLost,
    defaultWidth: 640,
    defaultHeight: compact ? 340 : 430,
  });
  const effectiveReduce = settings.lowSpecMode || settings.reduceMotion || viewport.effectiveReducedMotion;

  useEffect(() => {
    return () => {
      contextCleanupRef.current?.();
      contextCleanupRef.current = null;
    };
  }, []);

  const handleReset = () => {
    setCutHeight(0.5);
    setCutTiltDeg(0);
    setOrbitSpeed(1);
    setShowLabels(true);
    setAutoSpin(!effectiveReduce);
    setContextLost(false);
    setCamResetKey((k) => k + 1);
  };

  const sphereRadius = 1.6;
  const sphereH = (cutHeight - 0.5) * 2 * (sphereRadius * 0.92);
  const sphereCutR = safeSqrt(Math.max(0.02, sphereRadius * sphereRadius - sphereH * sphereH));
  const pyramidScale = clamp(1 - cutHeight, 0, 1);

  const cameraPos: [number, number, number] =
    domain === 'bio_astro' && bioModel === 'solar' ? [0, 4.6, 6.8] : [3.8, 2.7, 4.4];

  return (
    <div className="space-y-4">
      {/* Domain Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5 rounded-xl bg-surface-muted p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setDomain('geometry')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
              domain === 'geometry' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Box className="h-3.5 w-3.5 text-indigo-500" /> Hình học không gian 3D
          </button>
          <button
            type="button"
            onClick={() => setDomain('chemistry')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
              domain === 'chemistry' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Atom className="h-3.5 w-3.5 text-emerald-500" /> Phân tử Hóa học 3D
          </button>
          <button
            type="button"
            onClick={() => setDomain('bio_astro')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
              domain === 'bio_astro' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Globe2 className="h-3.5 w-3.5 text-amber-500" /> Sinh học & Thiên văn 3D
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={effectiveReduce}
            onClick={() => setAutoSpin((v) => !v)}
            className="btn-secondary min-h-[32px] px-2.5 py-1 text-xs disabled:opacity-45"
          >
            {autoSpin && !effectiveReduce ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {autoSpin && !effectiveReduce ? 'Dừng xoay' : 'Tự xoay'}
          </button>
          <button
            type="button"
            onClick={() => setShowLabels((v) => !v)}
            className={`btn-secondary min-h-[32px] px-2.5 py-1 text-xs ${showLabels ? 'border-accent-500 text-accent-600' : ''}`}
          >
            <Tag className="h-3.5 w-3.5" /> Nhãn
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="btn-secondary min-h-[32px] px-2.5 py-1 text-xs"
            title="Đặt lại tham số & góc nhìn 3D"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Đặt lại
          </button>
        </div>
      </div>

      {/* Model Selector Chips */}
      <div className="flex flex-wrap gap-1.5">
        {domain === 'geometry' &&
          ([
            ['pyramid', 'Hình chóp S.ABCD'],
            ['prism', 'Lăng trụ tam giác'],
            ['sphere', 'Hình cầu (O, R)'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setGeoModel(id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                geoModel === id
                  ? 'border-accent-500 bg-accent-50 text-accent-700 dark:border-accent-600 dark:bg-accent-950/60 dark:text-accent-300'
                  : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
              }`}
            >
              {label}
            </button>
          ))}

        {domain === 'chemistry' &&
          ([
            ['h2o', 'H₂O (104.5°)'],
            ['ch4', 'CH₄ (109.5°)'],
            ['co2', 'CO₂ (180°)'],
            ['nh3', 'NH₃ (107°)'],
            ['benzene', 'Benzen C₆H₆ (120°)'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setChemModel(id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                chemModel === id
                  ? 'border-accent-500 bg-accent-50 text-accent-700 dark:border-accent-600 dark:bg-accent-950/60 dark:text-accent-300'
                  : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
              }`}
            >
              {label}
            </button>
          ))}

        {domain === 'bio_astro' &&
          ([
            ['dna', 'Chuỗi xoắn kép ADN'],
            ['cell', 'Tế bào nhân thực 3D'],
            ['solar', 'Hệ Mặt Trời 3D'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setBioModel(id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                bioModel === id
                  ? 'border-accent-500 bg-accent-50 text-accent-700 dark:border-accent-600 dark:bg-accent-950/60 dark:text-accent-300'
                  : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
              }`}
            >
              {label}
            </button>
          ))}
      </div>

      {/* 3D Canvas Viewport */}
      <div
        ref={viewport.containerRef}
        className={`relative w-full overflow-hidden rounded-2xl border border-line bg-slate-950 ${
          compact ? 'h-[340px]' : 'h-[430px]'
        }`}
      >
        {contextLost ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center text-xs text-slate-200">
            <p className="font-semibold text-amber-400">
              Ngữ cảnh WebGL 3D tạm thời bị mất (context lost).
            </p>
            <button
              type="button"
              onClick={() => {
                setContextLost(false);
                setCamResetKey((k) => k + 1);
              }}
              className="btn-accent min-h-[34px] px-3 py-1.5 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Khởi động lại khung hình 3D
            </button>
          </div>
        ) : (
          <Canvas
            key={`${domain}-${geoModel}-${chemModel}-${bioModel}-${camResetKey}`}
            frameloop={viewport.frameloop}
            camera={{ position: cameraPos, fov: 45 }}
            dpr={[1, viewport.dpr]}
            onCreated={({ gl }) => {
              contextCleanupRef.current?.();
              contextCleanupRef.current = attachWebGLContextLossGuard(
                gl.domElement,
                () => setContextLost(true),
                () => setContextLost(false),
              );
            }}
          >
            <SceneDisposeGuard />
            <color attach="background" args={['#090d16']} />
            <ambientLight intensity={0.75} />
            <directionalLight position={[6, 8, 6]} intensity={1.2} />
            <pointLight position={[-5, -4, -5]} intensity={0.5} color="#818cf8" />

            {domain === 'geometry' && (
              <GeometryScene
                model={geoModel}
                cutHeight={cutHeight}
                cutTiltDeg={cutTiltDeg}
                showLabels={showLabels}
                autoSpin={autoSpin && !effectiveReduce}
              />
            )}
            {domain === 'chemistry' && (
              <MoleculeScene
                model={chemModel}
                showLabels={showLabels}
                autoSpin={autoSpin && !effectiveReduce}
              />
            )}
            {domain === 'bio_astro' && (
              <BioAstroScene
                model={bioModel}
                speed={orbitSpeed}
                showLabels={showLabels}
                autoSpin={autoSpin && !effectiveReduce}
              />
            )}

            <OrbitControls enableDamping={!effectiveReduce} dampingFactor={0.08} minDistance={2.2} maxDistance={14} />
          </Canvas>
        )}

        <div className="pointer-events-none absolute bottom-2.5 left-3 rounded-lg bg-slate-900/80 px-2.5 py-1 text-[11px] text-slate-200">
          Kéo chuột để xoay 360° • Cuộn để phóng to / thu nhỏ
        </div>
      </div>

      {/* Interactive Parameter Controls */}
      {domain === 'geometry' && (
        <div className="grid gap-3 rounded-xl border border-line bg-surface-muted/60 p-4 text-xs sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className="flex items-center justify-between font-medium text-ink">
              <span>Vị trí mặt phẳng cắt thiết diện</span>
              <strong className="font-mono text-accent-600">{Math.round(cutHeight * 100)}%</strong>
            </span>
            <input
              type="range"
              min={0.08}
              max={0.92}
              step={0.01}
              value={cutHeight}
              onChange={(e) => setCutHeight(Number(e.target.value))}
              className="w-full accent-accent-600"
            />
          </label>

          {geoModel !== 'sphere' ? (
            <label className="space-y-1.5">
              <span className="flex items-center justify-between font-medium text-ink">
                <span>Độ nghiêng mặt phẳng cắt</span>
                <strong className="font-mono text-accent-600">{cutTiltDeg}°</strong>
              </span>
              <input
                type="range"
                min={-16}
                max={16}
                step={1}
                value={cutTiltDeg}
                onChange={(e) => setCutTiltDeg(Number(e.target.value))}
                className="w-full accent-accent-600"
              />
            </label>
          ) : (
            <div className="flex flex-wrap items-center gap-3 font-mono text-ink-secondary">
              <span>R = <strong>{sphereRadius.toFixed(2)}</strong></span>
              <span>h = <strong>{Math.abs(sphereH).toFixed(2)}</strong></span>
              <span>r = <strong>{sphereCutR.toFixed(2)}</strong></span>
              <span>S = <strong>{(Math.PI * sphereCutR * sphereCutR).toFixed(2)}</strong></span>
            </div>
          )}

          {geoModel === 'pyramid' && (
            <p className="font-mono text-ink-secondary sm:col-span-2">
              Tỉ số đồng dạng thiết diện song song đáy: k = {pyramidScale.toFixed(2)} • Tỉ số diện tích S_td / S_đáy = k² ={' '}
              <strong>{(pyramidScale * pyramidScale).toFixed(2)}</strong>
            </p>
          )}
        </div>
      )}

      {domain === 'chemistry' && (
        <div className="rounded-xl border border-line bg-surface-muted/60 p-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="badge-accent font-mono">{MOLECULES[chemModel].formula}</span>
            <strong className="text-ink">{MOLECULES[chemModel].title}</strong>
            <span className="badge-warning font-mono">{MOLECULES[chemModel].angleLabel}</span>
          </div>
          <p className="reading-prose mt-1.5 text-ink-secondary">{MOLECULES[chemModel].geometryNote}</p>
        </div>
      )}

      {domain === 'bio_astro' && (
        <div className="grid gap-3 rounded-xl border border-line bg-surface-muted/60 p-4 text-xs sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className="flex items-center justify-between font-medium text-ink">
              <span>{bioModel === 'solar' ? 'Tốc độ chuyển động quỹ đạo' : 'Tốc độ xoay mô hình'}</span>
              <strong className="font-mono text-accent-600">{orbitSpeed.toFixed(1)}x</strong>
            </span>
            <input
              type="range"
              min={0.2}
              max={3}
              step={0.1}
              value={orbitSpeed}
              onChange={(e) => setOrbitSpeed(Number(e.target.value))}
              className="w-full accent-accent-600"
            />
          </label>
          <div className="flex items-center text-ink-secondary">
            {bioModel === 'dna' && (
              <span>Cặp bazơ nitơ bổ sung: <strong className="text-emerald-600">A–T</strong> (2 liên kết H) & <strong className="text-rose-600">G≡C</strong> (3 liên kết H).</span>
            )}
            {bioModel === 'cell' && (
              <span>Quan sát màng sinh chất, nhân tế bào (tím), ti thể tạo năng lượng ATP (cam) và không bào (xanh).</span>
            )}
            {bioModel === 'solar' && (
              <span>8 hành tinh chuyển động quanh Mặt Trời theo thứ tự: Thủy, Kim, Trái Đất, Hỏa, Mộc, Thổ, Thiên Vương, Hải Vương.</span>
            )}
          </div>
        </div>
      )}

      {/* Formula & Live Readout Panel */}
      <div className="rounded-xl border border-line bg-surface p-3.5 text-xs">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 font-semibold text-ink-muted">
            <Sparkles className="h-3.5 w-3.5 text-accent-500" /> Công thức & Thông số hình học 3D
          </span>
          {domain === 'geometry' && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setCutHeight(0.5);
                  setCutTiltDeg(0);
                }}
                className="rounded-md border border-line bg-surface-muted px-2 py-0.5 text-[11px] hover:border-accent-500"
              >
                Mặt cắt giữa (50%)
              </button>
              <button
                type="button"
                onClick={() => {
                  setCutHeight(0.35);
                  setCutTiltDeg(12);
                }}
                className="rounded-md border border-line bg-surface-muted px-2 py-0.5 text-[11px] hover:border-accent-500"
              >
                Mặt cắt nghiêng 12°
              </button>
            </div>
          )}
        </div>
        <div className="overflow-x-auto text-sm text-ink">
          <MathText
            text={
              domain === 'geometry'
                ? geoModel === 'sphere'
                  ? `$$r = \\sqrt{R^2 - h^2} = ${sphereCutR.toFixed(2)}, \\quad S = \\pi r^2 = ${(Math.PI * sphereCutR * sphereCutR).toFixed(2)}$$`
                  : `$$k = 1 - t = ${pyramidScale.toFixed(2)}, \\quad \\frac{S_{\\text{td}}}{S_{\\text{đáy}}} = k^2 = ${(pyramidScale * pyramidScale).toFixed(2)}$$`
                : domain === 'chemistry'
                  ? `$$\\text{${MOLECULES[chemModel].formula}} : \\quad ${MOLECULES[chemModel].angleLabel}$$`
                  : bioModel === 'dna'
                    ? '$$\\text{A} = \\text{T}\\;(2\\text{ lk H}), \\quad \\text{G} \\equiv \\text{C}\\;(3\\text{ lk H})$$'
                    : bioModel === 'solar'
                      ? '$$T^2 \\propto a^3 \\quad (\\text{Định luật Kepler III})$$'
                      : '$$\\text{Tế bào nhân thực: Màng sinh chất + Nhân + Ti thể (ATP) + Bộ máy Golgi}$$'
            }
          />
        </div>
      </div>

      {showQuiz && (
        <LabQuickQuizCard
          labId="legacy-3d"
          subject={domain === 'chemistry' ? 'hoa_hoc' : domain === 'bio_astro' ? 'sinh_hoc' : 'toan'}
          title="Kiểm tra nhanh Mô hình 3D (+30 MLC · +40 EXP)"
          questions={THREED_QUIZ}
        />
      )}
    </div>
  );
}

export default ThreeDLabViewer;
