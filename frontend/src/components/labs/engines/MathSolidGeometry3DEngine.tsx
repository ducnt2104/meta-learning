import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Html, Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { Box, Layers, Pause, Play, RotateCcw, Tag } from 'lucide-react';
import type { LabEngineProps } from '@/labs-catalog/types';
import { formatLabNumber } from '@/labs-catalog/expr';
import { simComputeSync } from '@/labs-catalog/wasmBridge';
import { attachWebGLContextLossGuard, useCanvasViewport } from '@/hooks/useCanvasViewport';
import { safeSqrt } from '../labMath';

type SolidKind = 'cube' | 'pyramid' | 'prism' | 'cylinder' | 'cone' | 'sphere';

interface SolidSectionData {
  solid: SolidKind;
  shapeLabel: string;
  vertices: Array<[number, number, number]>;
  sectionArea: number;
  sectionPerimeter: number;
  volume: number;
  surfaceArea: number;
  normal: [number, number, number];
  planeD: number;
}

interface WasmSolidResult {
  solid?: string;
  section_shape?: string;
  vertices?: Array<[number, number, number]>;
  section_area?: number;
  section_perimeter?: number;
  solid_volume?: number;
  solid_surface_area?: number;
}

const SHAPE_LABELS_VI: Record<string, string> = {
  triangle: 'Tam giác',
  quadrilateral: 'Tứ giác',
  pentagon: 'Ngũ giác',
  hexagon: 'Lục giác',
  polygon: 'Đa giác',
  circle: 'Hình tròn',
  ellipse: 'Hình elip',
  truncated_ellipse: 'Elip cắt cụt',
  parabola: 'Parabol',
  hyperbola: 'Hypebol',
  none: 'Không cắt',
};

const SOLID_OPTIONS: Array<{ id: SolidKind; label: string }> = [
  { id: 'cube', label: 'Lập phương' },
  { id: 'pyramid', label: 'Hình chóp' },
  { id: 'prism', label: 'Lăng trụ' },
  { id: 'cylinder', label: 'Hình trụ' },
  { id: 'cone', label: 'Hình nón' },
  { id: 'sphere', label: 'Mặt cầu' },
];

function detectSolid(scene: string): SolidKind {
  const s = scene.toLowerCase();
  if (s.includes('sphere') || s.includes('cau')) return 'sphere';
  if (s.includes('cone') || s.includes('non') || s.includes('conic')) return 'cone';
  if (s.includes('cyl') || s.includes('tru_tron')) return 'cylinder';
  if (s.includes('prism') || s.includes('lang_tru')) return 'prism';
  if (s.includes('pyramid') || s.includes('chop') || s.includes('tetra')) return 'pyramid';
  return 'cube';
}

function pickParam(params: Record<string, number>, keys: string[], fallback: number): number {
  for (const k of keys) {
    if (k in params && Number.isFinite(params[k])) return params[k];
  }
  const lower = Object.entries(params).map(([k, v]) => [k.toLowerCase(), v] as const);
  for (const k of keys) {
    const f = lower.find(([lk]) => lk === k.toLowerCase());
    if (f && Number.isFinite(f[1])) return f[1];
  }
  return fallback;
}

function dot3(a: [number, number, number], b: [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function sub3(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function cross3(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function norm3(a: [number, number, number]): [number, number, number] {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l < 1e-9 ? [0, 1, 0] : [a[0] / l, a[1] / l, a[2] / l];
}
function planeBasis(n: [number, number, number]): [[number, number, number], [number, number, number]] {
  const helper: [number, number, number] = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm3(cross3(helper, n));
  const v = norm3(cross3(n, u));
  return [u, v];
}

function sliceEdgesTS(
  verts: Array<[number, number, number]>,
  edges: Array<[number, number]>,
  normal: [number, number, number],
  planeD: number
): { pts: Array<[number, number, number]>; area: number; perim: number } {
  const pts: Array<[number, number, number]> = [];
  const eps = 1e-6;
  for (const [i0, i1] of edges) {
    const p0 = verts[i0];
    const p1 = verts[i1];
    const d0 = dot3(normal, p0) - planeD;
    const d1 = dot3(normal, p1) - planeD;
    let cand: [number, number, number] | null = null;
    if (Math.abs(d0) <= eps) cand = p0;
    else if (Math.abs(d1) <= eps) cand = p1;
    else if (d0 * d1 < 0) {
      const t = d0 / (d0 - d1);
      cand = [p0[0] + t * (p1[0] - p0[0]), p0[1] + t * (p1[1] - p0[1]), p0[2] + t * (p1[2] - p0[2])];
    }
    if (cand) {
      const dup = pts.some((q) => {
        const d = sub3(q, cand!);
        return dot3(d, d) < 1e-6;
      });
      if (!dup) pts.push(cand);
    }
  }
  if (pts.length < 3) return { pts, area: 0, perim: 0 };

  const c: [number, number, number] = [0, 0, 0];
  for (const p of pts) {
    c[0] += p[0];
    c[1] += p[1];
    c[2] += p[2];
  }
  c[0] /= pts.length;
  c[1] /= pts.length;
  c[2] /= pts.length;
  const [u, v] = planeBasis(normal);
  const sorted = pts
    .map((p) => {
      const r = sub3(p, c);
      const pu = dot3(r, u);
      const pv = dot3(r, v);
      return { p, pu, pv, ang: Math.atan2(pv, pu) };
    })
    .sort((a, b) => a.ang - b.ang);

  let area2 = 0;
  let perim = 0;
  for (let i = 0; i < sorted.length; i++) {
    const j = (i + 1) % sorted.length;
    area2 += sorted[i].pu * sorted[j].pv - sorted[j].pu * sorted[i].pv;
    const d = sub3(sorted[j].p, sorted[i].p);
    perim += Math.hypot(d[0], d[1], d[2]);
  }
  return { pts: sorted.map((s) => s.p), area: 0.5 * Math.abs(area2), perim };
}

function computeSectionFallback(
  solid: SolidKind,
  radius: number,
  height: number,
  size: number,
  sides: number,
  tiltDeg: number,
  azDeg: number,
  planeD: number
): SolidSectionData {
  const tiltRad = (tiltDeg * Math.PI) / 180;
  const azRad = (azDeg * Math.PI) / 180;
  const normal = norm3([Math.sin(tiltRad) * Math.cos(azRad), Math.cos(tiltRad), Math.sin(tiltRad) * Math.sin(azRad)]);

  // Try WASM first for identical analytical precision
  const wasm = simComputeSync<WasmSolidResult>('math_solid_section', {
    solid,
    radius,
    height,
    size,
    sides,
    tilt_deg: tiltDeg,
    azimuth_deg: azDeg,
    plane_d: planeD,
  });

  if (wasm && Array.isArray(wasm.vertices)) {
    return {
      solid,
      shapeLabel: SHAPE_LABELS_VI[wasm.section_shape ?? 'none'] ?? wasm.section_shape ?? 'Thiết diện',
      vertices: wasm.vertices,
      sectionArea: wasm.section_area ?? 0,
      sectionPerimeter: wasm.section_perimeter ?? 0,
      volume: wasm.solid_volume ?? 0,
      surfaceArea: wasm.solid_surface_area ?? 0,
      normal,
      planeD,
    };
  }

  // Exact TS fallback
  if (solid === 'sphere') {
    const vol = (4 / 3) * Math.PI * radius ** 3;
    const sa = 4 * Math.PI * radius ** 2;
    const dist = Math.abs(planeD);
    if (dist >= radius) {
      return { solid, shapeLabel: 'Không cắt', vertices: [], sectionArea: 0, sectionPerimeter: 0, volume: vol, surfaceArea: sa, normal, planeD };
    }
    const rSec = safeSqrt(radius * radius - dist * dist);
    const center: [number, number, number] = [normal[0] * planeD, normal[1] * planeD, normal[2] * planeD];
    const [u, v] = planeBasis(normal);
    const pts: Array<[number, number, number]> = [];
    for (let i = 0; i < 48; i++) {
      const a = (2 * Math.PI * i) / 48;
      pts.push([
        center[0] + rSec * (Math.cos(a) * u[0] + Math.sin(a) * v[0]),
        center[1] + rSec * (Math.cos(a) * u[1] + Math.sin(a) * v[1]),
        center[2] + rSec * (Math.cos(a) * u[2] + Math.sin(a) * v[2]),
      ]);
    }
    return {
      solid,
      shapeLabel: 'Hình tròn',
      vertices: pts,
      sectionArea: Math.PI * rSec * rSec,
      sectionPerimeter: 2 * Math.PI * rSec,
      volume: vol,
      surfaceArea: sa,
      normal,
      planeD,
    };
  }

  if (solid === 'cylinder') {
    const vol = Math.PI * radius * radius * height;
    const sa = 2 * Math.PI * radius * (radius + height);
    const halfH = height * 0.5;
    const pts: Array<[number, number, number]> = [];
    if (Math.abs(normal[1]) > 1e-4) {
      for (let i = 0; i < 48; i++) {
        const a = (2 * Math.PI * i) / 48;
        const x = radius * Math.cos(a);
        const z = radius * Math.sin(a);
        const y = (planeD - normal[0] * x - normal[2] * z) / normal[1];
        if (y >= -halfH - 1e-5 && y <= halfH + 1e-5) pts.push([x, Math.max(-halfH, Math.min(halfH, y)), z]);
      }
    }
    const isFull = pts.length === 48;
    const shapeLabel = isFull ? (Math.abs(tiltDeg) < 0.5 ? 'Hình tròn' : 'Hình elip') : pts.length >= 3 ? 'Elip cắt cụt' : 'Không cắt';
    const area = isFull ? (Math.PI * radius * radius) / Math.max(0.05, Math.abs(normal[1])) : 0;
    let perim = 0;
    for (let i = 0; i < pts.length; i++) {
      const d = sub3(pts[(i + 1) % pts.length], pts[i]);
      perim += Math.hypot(d[0], d[1], d[2]);
    }
    return { solid, shapeLabel, vertices: pts, sectionArea: area, sectionPerimeter: perim, volume: vol, surfaceArea: sa, normal, planeD };
  }

  if (solid === 'cone') {
    const vol = (1 / 3) * Math.PI * radius * radius * height;
    const sa = Math.PI * radius * (radius + Math.hypot(radius, height));
    const segs = 36;
    const halfH = height * 0.5;
    const verts: Array<[number, number, number]> = [];
    const edges: Array<[number, number]> = [];
    for (let i = 0; i < segs; i++) {
      const a = (2 * Math.PI * i) / segs;
      verts.push([radius * Math.cos(a), -halfH, radius * Math.sin(a)]);
    }
    verts.push([0, halfH, 0]);
    for (let i = 0; i < segs; i++) {
      edges.push([i, (i + 1) % segs], [i, segs]);
    }
    const sliced = sliceEdgesTS(verts, edges, normal, planeD);
    const coneAngle = Math.atan2(radius, height);
    const absTilt = Math.abs(tiltRad);
    const shapeLabel =
      sliced.pts.length < 3
        ? 'Không cắt'
        : absTilt < 0.02
          ? 'Hình tròn'
          : absTilt < Math.PI / 2 - coneAngle - 0.03
            ? 'Hình elip'
            : Math.abs(absTilt - (Math.PI / 2 - coneAngle)) <= 0.05
              ? 'Parabol'
              : 'Hypebol';
    return { solid, shapeLabel, vertices: sliced.pts, sectionArea: sliced.area, sectionPerimeter: sliced.perim, volume: vol, surfaceArea: sa, normal, planeD };
  }

  if (solid === 'pyramid') {
    const halfH = height * 0.5;
    const verts: Array<[number, number, number]> = [];
    const edges: Array<[number, number]> = [];
    for (let i = 0; i < sides; i++) {
      const a = (2 * Math.PI * i) / sides + Math.PI / sides;
      verts.push([radius * Math.cos(a), -halfH, radius * Math.sin(a)]);
    }
    verts.push([0, halfH, 0]);
    for (let i = 0; i < sides; i++) edges.push([i, (i + 1) % sides], [i, sides]);
    const baseArea = 0.5 * sides * radius * radius * Math.sin((2 * Math.PI) / sides);
    const apothem = radius * Math.cos(Math.PI / sides);
    const sideLen = 2 * radius * Math.sin(Math.PI / sides);
    const vol = (baseArea * height) / 3;
    const sa = baseArea + 0.5 * sides * sideLen * Math.hypot(apothem, height);
    const sliced = sliceEdgesTS(verts, edges, normal, planeD);
    const polyMap: Record<number, string> = { 3: 'Tam giác', 4: 'Tứ giác', 5: 'Ngũ giác', 6: 'Lục giác' };
    return {
      solid,
      shapeLabel: sliced.pts.length < 3 ? 'Không cắt' : polyMap[sliced.pts.length] ?? `Đa giác ${sliced.pts.length} cạnh`,
      vertices: sliced.pts,
      sectionArea: sliced.area,
      sectionPerimeter: sliced.perim,
      volume: vol,
      surfaceArea: sa,
      normal,
      planeD,
    };
  }

  if (solid === 'prism') {
    const halfH = height * 0.5;
    const verts: Array<[number, number, number]> = [];
    const edges: Array<[number, number]> = [];
    for (let i = 0; i < sides; i++) {
      const a = (2 * Math.PI * i) / sides;
      verts.push([radius * Math.cos(a), -halfH, radius * Math.sin(a)]);
    }
    for (let i = 0; i < sides; i++) {
      const a = (2 * Math.PI * i) / sides;
      verts.push([radius * Math.cos(a), halfH, radius * Math.sin(a)]);
    }
    for (let i = 0; i < sides; i++) {
      const nxt = (i + 1) % sides;
      edges.push([i, nxt], [sides + i, sides + nxt], [i, sides + i]);
    }
    const baseArea = 0.5 * sides * radius * radius * Math.sin((2 * Math.PI) / sides);
    const sideLen = 2 * radius * Math.sin(Math.PI / sides);
    const vol = baseArea * height;
    const sa = 2 * baseArea + sides * sideLen * height;
    const sliced = sliceEdgesTS(verts, edges, normal, planeD);
    const polyMap: Record<number, string> = { 3: 'Tam giác', 4: 'Tứ giác', 5: 'Ngũ giác', 6: 'Lục giác' };
    return {
      solid,
      shapeLabel: sliced.pts.length < 3 ? 'Không cắt' : polyMap[sliced.pts.length] ?? `Đa giác ${sliced.pts.length} cạnh`,
      vertices: sliced.pts,
      sectionArea: sliced.area,
      sectionPerimeter: sliced.perim,
      volume: vol,
      surfaceArea: sa,
      normal,
      planeD,
    };
  }

  // Cube
  const h = size * 0.5;
  const verts: Array<[number, number, number]> = [
    [-h, -h, -h],
    [h, -h, -h],
    [h, -h, h],
    [-h, -h, h],
    [-h, h, -h],
    [h, h, -h],
    [h, h, h],
    [-h, h, h],
  ];
  const edges: Array<[number, number]> = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const sliced = sliceEdgesTS(verts, edges, normal, planeD);
  const polyMap: Record<number, string> = { 3: 'Tam giác', 4: 'Tứ giác', 5: 'Ngũ giác', 6: 'Lục giác' };
  return {
    solid: 'cube',
    shapeLabel: sliced.pts.length < 3 ? 'Không cắt' : polyMap[sliced.pts.length] ?? `Đa giác ${sliced.pts.length} cạnh`,
    vertices: sliced.pts,
    sectionArea: sliced.area,
    sectionPerimeter: sliced.perim,
    volume: size ** 3,
    surfaceArea: 6 * size * size,
    normal,
    planeD,
  };
}

function SectionMesh({ points, color }: { points: Array<[number, number, number]>; color: string }) {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    if (points.length < 3) return g;
    const verts: number[] = [];
    for (let i = 1; i < points.length - 1; i++) {
      verts.push(...points[0], ...points[i], ...points[i + 1]);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.computeVertexNormals();
    return g;
  }, [points]);

  useEffect(() => () => geo.dispose(), [geo]);

  if (points.length < 3) return null;
  const loop = [...points, points[0]];
  return (
    <group>
      <mesh geometry={geo}>
        <meshStandardMaterial color={color} transparent opacity={0.68} side={THREE.DoubleSide} roughness={0.25} />
      </mesh>
      <Line points={loop} color="#fde047" lineWidth={3.2} />
    </group>
  );
}

function SolidScene3D({
  data,
  radius,
  height,
  size,
  sides,
  wireframe,
  showLabels,
  autoSpin,
}: {
  data: SolidSectionData;
  radius: number;
  height: number;
  size: number;
  sides: number;
  wireframe: boolean;
  showLabels: boolean;
  autoSpin: boolean;
}) {
  const groupRef = useRef<THREE.Group | null>(null);
  useFrame((_, delta) => {
    if (autoSpin && groupRef.current) {
      groupRef.current.rotation.y += delta * 0.25;
    }
  });

  const planeQuat = useMemo(() => {
    const q = new THREE.Quaternion();
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...data.normal).normalize());
    return q;
  }, [data.normal]);

  const planePos = useMemo<[number, number, number]>(
    () => [data.normal[0] * data.planeD, data.normal[1] * data.planeD, data.normal[2] * data.planeD],
    [data.normal, data.planeD]
  );

  // Normalize display scale so any radius/size fits nicely inside viewport
  const maxDim = Math.max(2.4, data.solid === 'cube' ? size : Math.max(radius * 2, height));
  const displayScale = 3.2 / maxDim;

  const { solidEdges, labelPts } = useMemo(() => {
    const edgesList: Array<[[number, number, number], [number, number, number]]> = [];
    const labels: Array<{ p: [number, number, number]; text: string }> = [];
    if (data.solid === 'cube') {
      const h = size * 0.5;
      const v: Array<[number, number, number]> = [
        [-h, -h, -h], [h, -h, -h], [h, -h, h], [-h, -h, h],
        [-h, h, -h], [h, h, -h], [h, h, h], [-h, h, h],
      ];
      const idx: Array<[number, number]> = [
        [0, 1], [1, 2], [2, 3], [3, 0],
        [4, 5], [5, 6], [6, 7], [7, 4],
        [0, 4], [1, 5], [2, 6], [3, 7],
      ];
      idx.forEach(([a, b]) => edgesList.push([v[a], v[b]]));
      ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'"].forEach((lbl, i) => labels.push({ p: v[i], text: lbl }));
    } else if (data.solid === 'pyramid') {
      const hh = height * 0.5;
      const base: Array<[number, number, number]> = [];
      for (let i = 0; i < sides; i++) {
        const a = (2 * Math.PI * i) / sides + Math.PI / sides;
        base.push([radius * Math.cos(a), -hh, radius * Math.sin(a)]);
      }
      const apex: [number, number, number] = [0, hh, 0];
      for (let i = 0; i < sides; i++) {
        edgesList.push([base[i], base[(i + 1) % sides]], [base[i], apex]);
      }
      labels.push({ p: apex, text: 'S' });
      base.slice(0, 6).forEach((p, i) => labels.push({ p, text: String.fromCharCode(65 + i) }));
    } else if (data.solid === 'prism') {
      const hh = height * 0.5;
      const bot: Array<[number, number, number]> = [];
      const top: Array<[number, number, number]> = [];
      for (let i = 0; i < sides; i++) {
        const a = (2 * Math.PI * i) / sides;
        bot.push([radius * Math.cos(a), -hh, radius * Math.sin(a)]);
        top.push([radius * Math.cos(a), hh, radius * Math.sin(a)]);
      }
      for (let i = 0; i < sides; i++) {
        const nxt = (i + 1) % sides;
        edgesList.push([bot[i], bot[nxt]], [top[i], top[nxt]], [bot[i], top[i]]);
      }
      bot.slice(0, 4).forEach((p, i) => labels.push({ p, text: String.fromCharCode(65 + i) }));
      top.slice(0, 4).forEach((p, i) => labels.push({ p, text: `${String.fromCharCode(65 + i)}'` }));
    } else if (data.solid === 'cone') {
      labels.push({ p: [0, height * 0.5, 0], text: 'S' }, { p: [0, -height * 0.5, 0], text: 'O' });
    } else if (data.solid === 'cylinder') {
      labels.push({ p: [0, height * 0.5, 0], text: "O'" }, { p: [0, -height * 0.5, 0], text: 'O' });
    } else {
      labels.push({ p: [0, 0, 0], text: 'O' });
    }
    return { solidEdges: edgesList, labelPts: labels };
  }, [data.solid, size, radius, height, sides]);

  const planeExtent = maxDim * 1.45;

  return (
    <group ref={groupRef} scale={displayScale}>
      {/* Solid Geometry */}
      {data.solid === 'cube' && (
        <mesh>
          <boxGeometry args={[size, size, size]} />
          <meshStandardMaterial color="#6366f1" transparent opacity={wireframe ? 0.06 : 0.22} wireframe={wireframe} roughness={0.25} />
        </mesh>
      )}
      {data.solid === 'sphere' && (
        <>
          <mesh>
            <sphereGeometry args={[radius, 36, 28]} />
            <meshStandardMaterial color="#6366f1" transparent opacity={wireframe ? 0.1 : 0.22} roughness={0.2} />
          </mesh>
          <mesh>
            <sphereGeometry args={[radius + 0.008, 18, 14]} />
            <meshBasicMaterial color="#818cf8" wireframe transparent opacity={wireframe ? 0.55 : 0.22} />
          </mesh>
        </>
      )}
      {data.solid === 'cylinder' && (
        <mesh>
          <cylinderGeometry args={[radius, radius, height, 36]} />
          <meshStandardMaterial color="#0ea5e9" transparent opacity={wireframe ? 0.14 : 0.24} wireframe={wireframe} roughness={0.25} />
        </mesh>
      )}
      {data.solid === 'cone' && (
        <mesh>
          <coneGeometry args={[radius, height, 36]} />
          <meshStandardMaterial color="#8b5cf6" transparent opacity={wireframe ? 0.14 : 0.24} wireframe={wireframe} roughness={0.25} />
        </mesh>
      )}
      {data.solid === 'pyramid' && (
        <mesh rotation={[0, Math.PI / sides, 0]}>
          <coneGeometry args={[radius, height, sides]} />
          <meshStandardMaterial color="#6366f1" transparent opacity={wireframe ? 0.06 : 0.2} wireframe={wireframe} roughness={0.25} />
        </mesh>
      )}
      {data.solid === 'prism' && (
        <mesh rotation={[0, Math.PI / 2 - Math.PI / sides, 0]}>
          <cylinderGeometry args={[radius, radius, height, sides]} />
          <meshStandardMaterial color="#0ea5e9" transparent opacity={wireframe ? 0.06 : 0.2} wireframe={wireframe} roughness={0.25} />
        </mesh>
      )}

      {/* Crisp Wireframe Edges */}
      {solidEdges.map((seg, idx) => (
        <Line key={idx} points={seg} color="#818cf8" lineWidth={1.8} />
      ))}

      {/* Axis / Height dashed line */}
      {data.solid !== 'cube' && data.solid !== 'sphere' && (
        <Line
          points={[
            [0, -height * 0.5, 0],
            [0, height * 0.5, 0],
          ]}
          color="#94a3b8"
          lineWidth={1.2}
          dashed
          dashSize={0.14}
          gapSize={0.09}
        />
      )}

      {/* Cutting Plane */}
      <mesh position={planePos} quaternion={planeQuat}>
        <planeGeometry args={[planeExtent, planeExtent]} />
        <meshStandardMaterial color="#f59e0b" transparent opacity={0.16} side={THREE.DoubleSide} />
      </mesh>

      {/* Highlighted Cross-Section Polygon */}
      <SectionMesh points={data.vertices} color="#f59e0b" />

      {/* Vertex Labels */}
      {showLabels &&
        labelPts.map((l) => (
          <Html key={l.text} position={[l.p[0], l.p[1] + 0.18 / displayScale, l.p[2]]} center>
            <span className="rounded bg-slate-900/85 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white shadow">
              {l.text}
            </span>
          </Html>
        ))}
    </group>
  );
}

export const MathSolidGeometry3DEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  setParam,
  reduceMotion,
  isDark,
}) => {
  const initialSolid = useMemo(() => detectSolid(item.scene), [item.scene]);
  const [solid, setSolid] = useState<SolidKind>(initialSolid);
  const [wireframe, setWireframe] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [autoSpin, setAutoSpin] = useState(!reduceMotion);
  const [camKey, setCamKey] = useState(0);

  // Local fallbacks if catalog item omits cut/tilt sliders
  const [localCut, setLocalCut] = useState(0.15);
  const [localTilt, setLocalTilt] = useState(22);
  const [contextLost, setContextLost] = useState(false);
  const cleanupGlRef = useRef<(() => void) | null>(null);

  const viewport = useCanvasViewport({
    playing: autoSpin && !reduceMotion,
    defaultWidth: 680,
    defaultHeight: 400,
  });

  useEffect(() => {
    return () => {
      cleanupGlRef.current?.();
      cleanupGlRef.current = null;
    };
  }, []);

  useEffect(() => {
    setSolid(initialSolid);
  }, [item.id, initialSolid]);

  useEffect(() => {
    if (reduceMotion) setAutoSpin(false);
  }, [reduceMotion]);

  const cutParamSpec = useMemo(
    () =>
      item.preset_params.find((p) =>
        ['plane_d', 'cut_height', 'cutheight', 'd', 'y_cut', 'z_cut', 'h_cut', 'slice'].includes(p.key.toLowerCase())
      ),
    [item.preset_params]
  );
  const tiltParamSpec = useMemo(
    () =>
      item.preset_params.find((p) =>
        ['tilt_deg', 'tilt', 'cut_tilt', 'cuttilt', 'angle', 'alpha', 'goc'].includes(p.key.toLowerCase())
      ),
    [item.preset_params]
  );

  const size = Math.max(0.5, pickParam(params, ['size', 'a', 'edge', 'side', 'canh'], 2.6));
  const radius = Math.max(0.4, pickParam(params, ['radius', 'r', 'R', 'ban_kinh'], 1.55));
  const height = Math.max(0.6, pickParam(params, ['height', 'h', 'H', 'chieu_cao'], 3.0));
  const sides = Math.round(
    Math.max(
      3,
      Math.min(
        10,
        pickParam(
          params,
          ['sides', 'n', 'so_canh'],
          item.scene.toLowerCase().includes('tetra') ? 3 : solid === 'prism' ? 6 : 4
        )
      )
    )
  );
  const azDeg = pickParam(params, ['azimuth_deg', 'azimuth', 'beta'], 18);

  const tiltDeg = tiltParamSpec && Number.isFinite(params[tiltParamSpec.key]) ? params[tiltParamSpec.key] : localTilt;

  // Map cut param smoothly: if spec is [0,1] treat as normalized fraction across solid height
  const maxHalf = solid === 'cube' ? size * 0.5 : solid === 'sphere' ? radius : height * 0.5;
  const planeD = useMemo(() => {
    if (cutParamSpec && Number.isFinite(params[cutParamSpec.key])) {
      const val = params[cutParamSpec.key];
      if (cutParamSpec.min >= 0 && cutParamSpec.max <= 1.01) {
        return (val - 0.5) * 2 * maxHalf * 0.92;
      }
      return Math.max(-maxHalf * 1.05, Math.min(maxHalf * 1.05, val));
    }
    return localCut * maxHalf * 0.9;
  }, [cutParamSpec, params, localCut, maxHalf]);

  const sectionData = useMemo(
    () => computeSectionFallback(solid, radius, height, size, sides, tiltDeg, azDeg, planeD),
    [solid, radius, height, size, sides, tiltDeg, azDeg, planeD]
  );

  return (
    <div className={`flex flex-col gap-3 rounded-2xl border p-3 ${isDark ? 'border-slate-800 bg-slate-950/70 text-slate-100' : 'border-slate-200 bg-white text-slate-900'}`}>
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {SOLID_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSolid(opt.id)}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                solid === opt.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : isDark
                    ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Box className="h-3 w-3" /> {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setWireframe((w) => !w)}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium ${
              wireframe
                ? 'bg-indigo-500/20 text-indigo-400 ring-1 ring-indigo-500/40'
                : isDark
                  ? 'bg-slate-800 text-slate-300'
                  : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Layers className="h-3.5 w-3.5" /> Khung
          </button>
          <button
            type="button"
            onClick={() => setShowLabels((s) => !s)}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium ${
              showLabels
                ? 'bg-amber-500/20 text-amber-500 ring-1 ring-amber-500/40'
                : isDark
                  ? 'bg-slate-800 text-slate-300'
                  : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Tag className="h-3.5 w-3.5" /> Đỉnh
          </button>
          <button
            type="button"
            onClick={() => setAutoSpin((s) => !s)}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium ${isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'}`}
          >
            {autoSpin ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setSolid(initialSolid);
              setWireframe(false);
              setShowLabels(true);
              setAutoSpin(!reduceMotion);
              setLocalCut(0.15);
              setLocalTilt(22);
              setContextLost(false);
              setCamKey((k) => k + 1);
            }}
            className={`inline-flex items-center rounded-lg p-1.5 text-xs ${isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'}`}
            title="Đặt lại hình khối & camera 3D"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive 3D Viewport */}
      <div
        ref={viewport.containerRef}
        className="relative h-[360px] sm:h-[420px] w-full overflow-hidden rounded-xl border border-indigo-500/20"
      >
        {contextLost ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-slate-950/90 p-4 text-center text-xs text-slate-300">
            <p className="font-semibold">Ngữ cảnh đồ họa 3D tạm gián đoạn</p>
            <button
              type="button"
              onClick={() => {
                setContextLost(false);
                setCamKey((k) => k + 1);
              }}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-500"
            >
              Khôi phục khung hình 3D
            </button>
          </div>
        ) : (
          <Canvas
            key={camKey}
            frameloop={viewport.frameloop}
            dpr={[1, viewport.dpr]}
            camera={{ position: [4.2, 3.1, 4.6], fov: 42 }}
            onCreated={({ gl, scene }) => {
              cleanupGlRef.current?.();
              const detachLoss = attachWebGLContextLossGuard(
                gl.domElement,
                () => setContextLost(true),
                () => setContextLost(false)
              );
              cleanupGlRef.current = () => {
                detachLoss();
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
            <color attach="background" args={[isDark ? '#0b1120' : '#f1f5f9']} />
            <ambientLight intensity={isDark ? 0.65 : 0.85} />
            <directionalLight position={[6, 8, 6]} intensity={1.1} />
            <directionalLight position={[-5, -4, -6]} intensity={0.45} color="#818cf8" />
            <gridHelper
              args={[9, 12, isDark ? '#334155' : '#cbd5e1', isDark ? '#1e293b' : '#e2e8f0']}
              position={[0, -2.1, 0]}
            />
            <SolidScene3D
              data={sectionData}
              radius={radius}
              height={height}
              size={size}
              sides={sides}
              wireframe={wireframe}
              showLabels={showLabels}
              autoSpin={viewport.isAnimating}
            />
            <OrbitControls makeDefault enableDamping dampingFactor={0.08} minDistance={2.4} maxDistance={12} />
          </Canvas>
        )}
        <div className="pointer-events-none absolute bottom-2 left-2 rounded-lg bg-slate-900/75 px-2.5 py-1 text-[11px] text-slate-200 backdrop-blur">
          Kéo xoay 3D · Cuộn để phóng to/thu nhỏ
        </div>
      </div>

      {/* Inline Plane Controls (sync to catalog params if present, else local) */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-xs ${isDark ? 'bg-slate-900' : 'bg-slate-50'}`}>
          <span className="whitespace-nowrap font-medium">Cao độ mặt cắt</span>
          <input
            type="range"
            min={cutParamSpec ? cutParamSpec.min : -0.95}
            max={cutParamSpec ? cutParamSpec.max : 0.95}
            step={cutParamSpec ? cutParamSpec.step : 0.02}
            value={cutParamSpec && Number.isFinite(params[cutParamSpec.key]) ? params[cutParamSpec.key] : localCut}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (cutParamSpec) setParam(cutParamSpec.key, v);
              else setLocalCut(v);
            }}
            className="w-full accent-amber-500"
          />
          <span className="w-12 text-right font-mono text-amber-500">{formatLabNumber(planeD, 2)}</span>
        </label>

        <label className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-xs ${isDark ? 'bg-slate-900' : 'bg-slate-50'}`}>
          <span className="whitespace-nowrap font-medium">Góc nghiêng cắt</span>
          <input
            type="range"
            min={tiltParamSpec ? tiltParamSpec.min : -75}
            max={tiltParamSpec ? tiltParamSpec.max : 75}
            step={tiltParamSpec ? tiltParamSpec.step : 1}
            value={tiltDeg}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (tiltParamSpec) setParam(tiltParamSpec.key, v);
              else setLocalTilt(v);
            }}
            className="w-full accent-indigo-500"
          />
          <span className="w-12 text-right font-mono text-indigo-400">{Math.round(tiltDeg)}°</span>
        </label>
      </div>

      {/* Live Geometry Telemetry */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
        <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-amber-500/10 text-amber-300' : 'bg-amber-50 text-amber-800'}`}>
          <div className="text-[10px] opacity-75">Thiết diện</div>
          <div className="font-bold">{sectionData.shapeLabel}</div>
        </div>
        <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-emerald-500/10 text-emerald-300' : 'bg-emerald-50 text-emerald-800'}`}>
          <div className="text-[10px] opacity-75">Diện tích thiết diện</div>
          <div className="font-mono font-bold">{formatLabNumber(sectionData.sectionArea, 3)}</div>
        </div>
        <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-indigo-500/10 text-indigo-300' : 'bg-indigo-50 text-indigo-800'}`}>
          <div className="text-[10px] opacity-75">Thể tích khối V</div>
          <div className="font-mono font-bold">{formatLabNumber(sectionData.volume, 3)}</div>
        </div>
        <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-sky-500/10 text-sky-300' : 'bg-sky-50 text-sky-800'}`}>
          <div className="text-[10px] opacity-75">Diện tích toàn phần</div>
          <div className="font-mono font-bold">{formatLabNumber(sectionData.surfaceArea, 3)}</div>
        </div>
      </div>
    </div>
  );
};

export default MathSolidGeometry3DEngine;
