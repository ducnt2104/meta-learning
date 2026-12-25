import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { Atom, Eye, Pause, Play, RotateCcw, Sparkles } from 'lucide-react';
import type { LabEngineProps } from '@/labs-catalog/types';
import { simComputeSync } from '@/labs-catalog/wasmBridge';
import { attachWebGLContextLossGuard, useCanvasViewport } from '@/hooks/useCanvasViewport';
import { clamp, safeDiv, sanitizeFinite } from '../labMath';

type ChemViewMode = 'vsepr' | 'benzene' | 'orbital' | 'isomer';

interface VseprAtom {
  id: number;
  element: string;
  role: string;
  x: number;
  y: number;
  z: number;
}

interface VseprBond {
  from: number;
  to: number;
  order: number;
  length_a: number;
}

interface VseprComputed {
  formula: string;
  steric_number: number;
  bonding_pairs: number;
  lone_pairs: number;
  geometry: string;
  hybridization: string;
  ideal_angle_deg: number;
  actual_angle_deg: number;
  is_polar: boolean;
  dipole_debye: number;
  dipole_vector: [number, number, number];
  atoms: VseprAtom[];
  bonds: VseprBond[];
  lone_pair_positions: Array<[number, number, number]>;
}

interface ElementInfo {
  z: number;
  name: string;
  en: number;
  color: string;
  radius: number;
}

const ELEMENT_DATA: Record<string, ElementInfo> = {
  H: { z: 1, name: 'Hydrogen', en: 2.2, color: '#f8fafc', radius: 0.24 },
  Be: { z: 4, name: 'Beryllium', en: 1.57, color: '#84cc16', radius: 0.34 },
  B: { z: 5, name: 'Boron', en: 2.04, color: '#f472b6', radius: 0.35 },
  C: { z: 6, name: 'Carbon', en: 2.55, color: '#334155', radius: 0.39 },
  N: { z: 7, name: 'Nitrogen', en: 3.04, color: '#3b82f6', radius: 0.37 },
  O: { z: 8, name: 'Oxygen', en: 3.44, color: '#ef4444', radius: 0.36 },
  F: { z: 9, name: 'Fluorine', en: 3.98, color: '#22c55e', radius: 0.32 },
  P: { z: 15, name: 'Phosphorus', en: 2.19, color: '#f97316', radius: 0.44 },
  S: { z: 16, name: 'Sulfur', en: 2.58, color: '#eab308', radius: 0.43 },
  Cl: { z: 17, name: 'Chlorine', en: 3.16, color: '#10b981', radius: 0.4 },
  Xe: { z: 54, name: 'Xenon', en: 2.6, color: '#06b6d4', radius: 0.47 },
};

const GEOMETRY_LABELS_VI: Record<string, string> = {
  linear: 'Đường thẳng',
  linear_sp3d: 'Đường thẳng (sp³d)',
  trigonal_planar: 'Tam giác phẳng',
  bent_sp2: 'Góc (sp²)',
  tetrahedral: 'Tứ diện đều',
  trigonal_pyramidal: 'Chóp tam giác',
  bent_sp3: 'Chữ V / Góc (sp³)',
  trigonal_bipyramidal: 'Lưỡng tháp tam giác',
  seesaw: 'Bập bênh',
  t_shaped: 'Chữ T',
  octahedral: 'Bát diện đều',
  square_pyramidal: 'Chóp vuông',
  square_planar: 'Vuông phẳng',
};

const MOLECULE_PRESETS = [
  { id: 'H2O', label: 'H₂O', central: 'O', ligand: 'H', bp: 2, lp: 2, len: 1.05, order: 1 },
  { id: 'CH4', label: 'CH₄', central: 'C', ligand: 'H', bp: 4, lp: 0, len: 1.15, order: 1 },
  { id: 'NH3', label: 'NH₃', central: 'N', ligand: 'H', bp: 3, lp: 1, len: 1.1, order: 1 },
  { id: 'CO2', label: 'CO₂', central: 'C', ligand: 'O', bp: 2, lp: 0, len: 1.25, order: 2 },
  { id: 'BF3', label: 'BF₃', central: 'B', ligand: 'F', bp: 3, lp: 0, len: 1.3, order: 1 },
  { id: 'SO2', label: 'SO₂', central: 'S', ligand: 'O', bp: 2, lp: 1, len: 1.38, order: 2 },
  { id: 'PCl5', label: 'PCl₅', central: 'P', ligand: 'Cl', bp: 5, lp: 0, len: 1.55, order: 1 },
  { id: 'SF6', label: 'SF₆', central: 'S', ligand: 'F', bp: 6, lp: 0, len: 1.5, order: 1 },
  { id: 'XeF4', label: 'XeF₄', central: 'Xe', ligand: 'F', bp: 4, lp: 2, len: 1.55, order: 1 },
] as const;

const UP_VEC = new THREE.Vector3(0, 1, 0);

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

function pickParam(params: Record<string, number>, keys: string[], fallback: number): number {
  for (const k of keys) {
    const v = params[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return fallback;
}

function fallbackVsepr(
  formula: string,
  central: string,
  ligand: string,
  bp: number,
  lp: number,
  bondLen: number,
  bondOrder = 1,
): VseprComputed {
  const key = `${bp}_${lp}`;
  const table: Record<
    string,
    {
      geometry: string;
      hybridization: string;
      ideal: number;
      actual: number;
      polar: boolean;
      ligands: Array<[number, number, number]>;
      lones: Array<[number, number, number]>;
    }
  > = {
    '2_0': {
      geometry: 'linear',
      hybridization: 'sp',
      ideal: 180,
      actual: 180,
      polar: false,
      ligands: [[-1, 0, 0], [1, 0, 0]],
      lones: [],
    },
    '3_0': {
      geometry: 'trigonal_planar',
      hybridization: 'sp2',
      ideal: 120,
      actual: 120,
      polar: false,
      ligands: [
        [1, 0, 0],
        [-0.5, 0.866, 0],
        [-0.5, -0.866, 0],
      ],
      lones: [],
    },
    '2_1': {
      geometry: 'bent_sp2',
      hybridization: 'sp2',
      ideal: 120,
      actual: 117,
      polar: true,
      ligands: [
        [0.8526, -0.5225, 0],
        [-0.8526, -0.5225, 0],
      ],
      lones: [[0, 1, 0]],
    },
    '4_0': {
      geometry: 'tetrahedral',
      hybridization: 'sp3',
      ideal: 109.5,
      actual: 109.5,
      polar: false,
      ligands: [
        [0.5774, 0.5774, 0.5774],
        [0.5774, -0.5774, -0.5774],
        [-0.5774, 0.5774, -0.5774],
        [-0.5774, -0.5774, 0.5774],
      ],
      lones: [],
    },
    '3_1': {
      geometry: 'trigonal_pyramidal',
      hybridization: 'sp3',
      ideal: 109.5,
      actual: 107,
      polar: true,
      ligands: [
        [0.933, -0.36, 0],
        [-0.4665, -0.36, 0.808],
        [-0.4665, -0.36, -0.808],
      ],
      lones: [[0, 1, 0]],
    },
    '2_2': {
      geometry: 'bent_sp3',
      hybridization: 'sp3',
      ideal: 109.5,
      actual: 104.5,
      polar: true,
      ligands: [
        [0.7907, -0.6122, 0],
        [-0.7907, -0.6122, 0],
      ],
      lones: [
        [0, 0.5774, 0.8165],
        [0, 0.5774, -0.8165],
      ],
    },
    '5_0': {
      geometry: 'trigonal_bipyramidal',
      hybridization: 'sp3d',
      ideal: 90,
      actual: 90,
      polar: false,
      ligands: [
        [0, 1, 0],
        [0, -1, 0],
        [1, 0, 0],
        [-0.5, 0, 0.866],
        [-0.5, 0, -0.866],
      ],
      lones: [],
    },
    '4_1': {
      geometry: 'seesaw',
      hybridization: 'sp3d',
      ideal: 90,
      actual: 87,
      polar: true,
      ligands: [
        [0, 0.996, -0.087],
        [0, -0.996, -0.087],
        [0.838, 0, -0.545],
        [-0.838, 0, -0.545],
      ],
      lones: [[0, 0, 1]],
    },
    '3_2': {
      geometry: 't_shaped',
      hybridization: 'sp3d',
      ideal: 90,
      actual: 86.2,
      polar: true,
      ligands: [
        [0, 1, 0],
        [0, -1, 0],
        [1, 0, 0],
      ],
      lones: [
        [-0.5, 0, 0.866],
        [-0.5, 0, -0.866],
      ],
    },
    '6_0': {
      geometry: 'octahedral',
      hybridization: 'sp3d2',
      ideal: 90,
      actual: 90,
      polar: false,
      ligands: [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1],
      ],
      lones: [],
    },
    '4_2': {
      geometry: 'square_planar',
      hybridization: 'sp3d2',
      ideal: 90,
      actual: 90,
      polar: false,
      ligands: [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 0, 1],
        [0, 0, -1],
      ],
      lones: [
        [0, 1, 0],
        [0, -1, 0],
      ],
    },
  };

  const entry = table[key] ?? table['4_0'];
  const cEn = (ELEMENT_DATA[central]?.en ?? 2.5);
  const lEn = (ELEMENT_DATA[ligand]?.en ?? 2.2);
  const deltaEn = lEn - cEn;

  const atoms: VseprAtom[] = [{ id: 0, element: central, role: 'central', x: 0, y: 0, z: 0 }];
  const bonds: VseprBond[] = [];
  const dip: [number, number, number] = [0, 0, 0];

  entry.ligands.forEach((d, idx) => {
    const len = Math.hypot(d[0], d[1], d[2]) || 1;
    const ux = d[0] / len;
    const uy = d[1] / len;
    const uz = d[2] / len;
    atoms.push({
      id: idx + 1,
      element: ligand,
      role: 'ligand',
      x: ux * bondLen,
      y: uy * bondLen,
      z: uz * bondLen,
    });
    bonds.push({ from: 0, to: idx + 1, order: bondOrder, length_a: bondLen });
    dip[0] += deltaEn * ux * bondLen;
    dip[1] += deltaEn * uy * bondLen;
    dip[2] += deltaEn * uz * bondLen;
  });

  const dipoleMag = Math.hypot(dip[0], dip[1], dip[2]) * 1.6;
  return {
    formula: formula || `${central}${ligand}${bp}`,
    steric_number: bp + lp,
    bonding_pairs: bp,
    lone_pairs: lp,
    geometry: entry.geometry,
    hybridization: entry.hybridization,
    ideal_angle_deg: entry.ideal,
    actual_angle_deg: entry.actual,
    is_polar: entry.polar && dipoleMag > 0.08,
    dipole_debye: Number(dipoleMag.toFixed(2)),
    dipole_vector: dip,
    atoms,
    bonds,
    lone_pair_positions: entry.lones.map((d) => [d[0] * 0.95, d[1] * 0.95, d[2] * 0.95]),
  };
}

function BondCylinder({
  start,
  end,
  order = 1,
  color = '#cbd5e1',
}: {
  start: [number, number, number];
  end: [number, number, number];
  order?: number;
  color?: string;
}) {
  const { pos, quat, len, offset } = useMemo(() => {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const dir = new THREE.Vector3().subVectors(b, a);
    const length = Math.max(0.05, dir.length());
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(UP_VEC, dir.clone().normalize());
    const perp = new THREE.Vector3(0, 0, 1);
    if (Math.abs(dir.clone().normalize().dot(perp)) > 0.9) perp.set(0, 1, 0);
    perp.cross(dir).normalize().multiplyScalar(0.095);
    return { pos: mid, quat: q, len: length, offset: perp };
  }, [start, end]);

  if (order >= 2) {
    return (
      <group>
        <mesh position={[pos.x + offset.x, pos.y + offset.y, pos.z + offset.z]} quaternion={quat}>
          <cylinderGeometry args={[0.055, 0.055, len, 12]} />
          <meshStandardMaterial color={color} roughness={0.3} metalness={0.25} />
        </mesh>
        <mesh position={[pos.x - offset.x, pos.y - offset.y, pos.z - offset.z]} quaternion={quat}>
          <cylinderGeometry args={[0.055, 0.055, len, 12]} />
          <meshStandardMaterial color={color} roughness={0.3} metalness={0.25} />
        </mesh>
      </group>
    );
  }
  return (
    <mesh position={pos} quaternion={quat}>
      <cylinderGeometry args={[0.075, 0.075, len, 14]} />
      <meshStandardMaterial color={color} roughness={0.3} metalness={0.25} />
    </mesh>
  );
}

function LonePairLobe({ direction }: { direction: [number, number, number] }) {
  const { quat, dotA, dotB } = useMemo(() => {
    const v = new THREE.Vector3(...direction).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(UP_VEC, v);
    const perp = new THREE.Vector3(1, 0, 0);
    if (Math.abs(v.dot(perp)) > 0.85) perp.set(0, 0, 1);
    perp.cross(v).normalize().multiplyScalar(0.14);
    const center = v.clone().multiplyScalar(0.92);
    return {
      quat: q,
      dotA: [center.x + perp.x, center.y + perp.y, center.z + perp.z] as [number, number, number],
      dotB: [center.x - perp.x, center.y - perp.y, center.z - perp.z] as [number, number, number],
    };
  }, [direction]);

  return (
    <group>
      <group quaternion={quat}>
        <mesh position={[0, 0.62, 0]} scale={[0.42, 0.72, 0.42]}>
          <sphereGeometry args={[0.68, 22, 22]} />
          <meshStandardMaterial
            color="#f59e0b"
            emissive="#d97706"
            emissiveIntensity={0.35}
            transparent
            opacity={0.34}
            roughness={0.2}
          />
        </mesh>
      </group>
      <mesh position={dotA}>
        <sphereGeometry args={[0.075, 12, 12]} />
        <meshStandardMaterial color="#fef08a" emissive="#facc15" emissiveIntensity={0.9} />
      </mesh>
      <mesh position={dotB}>
        <sphereGeometry args={[0.075, 12, 12]} />
        <meshStandardMaterial color="#fef08a" emissive="#facc15" emissiveIntensity={0.9} />
      </mesh>
    </group>
  );
}

function Vsepr3DScene({
  mode,
  data,
  scaleFactor,
  orbitalKind,
  isTransIsomer,
  showLabels,
  autoSpin,
  reduceMotion,
  isDark,
}: {
  mode: ChemViewMode;
  data: VseprComputed;
  scaleFactor: number;
  orbitalKind: number;
  isTransIsomer: boolean;
  showLabels: boolean;
  autoSpin: boolean;
  reduceMotion: boolean;
  isDark: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (groupRef.current && autoSpin && !reduceMotion) {
      groupRef.current.rotation.y += delta * 0.42;
    }
  });

  const angleArcPoints = useMemo(() => {
    if (mode !== 'vsepr' || data.atoms.length < 3) return null;
    const v1 = new THREE.Vector3(data.atoms[1].x, data.atoms[1].y, data.atoms[1].z).normalize();
    const v2 = new THREE.Vector3(data.atoms[2].x, data.atoms[2].y, data.atoms[2].z).normalize();
    const r = 0.78 * scaleFactor;
    const pts: Array<[number, number, number]> = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const p = new THREE.Vector3().lerpVectors(v1, v2, t);
      if (p.lengthSq() < 1e-4) p.set(0, 1, 0);
      p.normalize().multiplyScalar(r);
      pts.push([p.x, p.y, p.z]);
    }
    const mid = pts[Math.floor(pts.length / 2)];
    return { pts, mid };
  }, [mode, data.atoms, scaleFactor]);

  const benzeneData = useMemo(() => {
    const rC = 1.38;
    const rH = 2.28;
    const carbons: Array<[number, number, number]> = [];
    const hydrogens: Array<[number, number, number]> = [];
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      carbons.push([Math.cos(a) * rC, 0, Math.sin(a) * rC]);
      hydrogens.push([Math.cos(a) * rH, 0, Math.sin(a) * rH]);
    }
    return { carbons, hydrogens };
  }, []);

  const isomerAtoms = useMemo(() => {
    // 2-Butene cis vs trans around C=C double bond
    const c1: [number, number, number] = [-0.66, 0, 0];
    const c2: [number, number, number] = [0.66, 0, 0];
    const ch3A: [number, number, number] = [-1.45, 1.05, 0];
    const hA: [number, number, number] = [-1.25, -0.82, 0];
    const ch3B: [number, number, number] = isTransIsomer ? [1.45, -1.05, 0] : [1.45, 1.05, 0];
    const hB: [number, number, number] = isTransIsomer ? [1.25, 0.82, 0] : [1.25, -0.82, 0];
    return { c1, c2, ch3A, hA, ch3B, hB };
  }, [isTransIsomer]);

  const bondColor = isDark ? '#94a3b8' : '#64748b';

  return (
    <group ref={groupRef}>
      {mode === 'vsepr' && (
        <>
          {data.atoms.map((a) => {
            const info = ELEMENT_DATA[a.element] ?? ELEMENT_DATA.C;
            const pos: [number, number, number] = [a.x * scaleFactor, a.y * scaleFactor, a.z * scaleFactor];
            return (
              <group key={a.id} position={pos}>
                <mesh>
                  <sphereGeometry args={[info.radius, 28, 28]} />
                  <meshStandardMaterial color={info.color} roughness={0.25} metalness={0.22} />
                </mesh>
                {showLabels && (
                  <Html position={[0, info.radius + 0.16, 0]} center distanceFactor={8}>
                    <span className="px-1.5 py-0.5 rounded bg-slate-900/80 text-white text-[10px] font-bold shadow border border-white/15 whitespace-nowrap">
                      {a.element}
                    </span>
                  </Html>
                )}
              </group>
            );
          })}

          {data.bonds.map((b, idx) => {
            const a = data.atoms[b.from];
            const c = data.atoms[b.to];
            if (!a || !c) return null;
            return (
              <BondCylinder
                key={idx}
                start={[a.x * scaleFactor, a.y * scaleFactor, a.z * scaleFactor]}
                end={[c.x * scaleFactor, c.y * scaleFactor, c.z * scaleFactor]}
                order={b.order}
                color={bondColor}
              />
            );
          })}

          {data.lone_pair_positions.map((dir, i) => (
            <LonePairLobe key={i} direction={dir} />
          ))}

          {angleArcPoints && (
            <>
              <Line points={angleArcPoints.pts} color="#38bdf8" lineWidth={2} />
              {showLabels && (
                <Html position={angleArcPoints.mid} center distanceFactor={8}>
                  <span className="px-1.5 py-0.5 rounded-full bg-sky-500/90 text-white text-[10px] font-bold shadow whitespace-nowrap">
                    {data.actual_angle_deg}°
                  </span>
                </Html>
              )}
            </>
          )}

          {data.is_polar && (
            <Line
              points={[
                [0, 0, 0],
                [
                  data.dipole_vector[0] * 0.7,
                  data.dipole_vector[1] * 0.7,
                  data.dipole_vector[2] * 0.7,
                ],
              ]}
              color="#f43f5e"
              lineWidth={3}
            />
          )}
        </>
      )}

      {mode === 'benzene' && (
        <group>
          {benzeneData.carbons.map((c, i) => {
            const next = benzeneData.carbons[(i + 1) % 6];
            const h = benzeneData.hydrogens[i];
            return (
              <React.Fragment key={i}>
                <mesh position={c}>
                  <sphereGeometry args={[0.34, 24, 24]} />
                  <meshStandardMaterial color="#334155" roughness={0.25} metalness={0.25} />
                </mesh>
                <mesh position={h}>
                  <sphereGeometry args={[0.21, 20, 20]} />
                  <meshStandardMaterial color="#f8fafc" roughness={0.3} />
                </mesh>
                <BondCylinder start={c} end={next} order={i % 2 === 0 ? 2 : 1} color={bondColor} />
                <BondCylinder start={c} end={h} order={1} color={bondColor} />
              </React.Fragment>
            );
          })}
          {/* Delocalized π-electron cloud rings above and below plane */}
          <mesh position={[0, 0.44, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[1.32, 0.14, 16, 48]} />
            <meshStandardMaterial color="#8b5cf6" emissive="#7c3aed" emissiveIntensity={0.4} transparent opacity={0.5} />
          </mesh>
          <mesh position={[0, -0.44, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[1.32, 0.14, 16, 48]} />
            <meshStandardMaterial color="#8b5cf6" emissive="#7c3aed" emissiveIntensity={0.4} transparent opacity={0.5} />
          </mesh>
          {showLabels && (
            <Html position={[0, 0.95, 0]} center distanceFactor={9}>
              <span className="px-2 py-0.5 rounded-full bg-violet-600/90 text-white text-[10px] font-bold whitespace-nowrap">
                Hệ liên hợp π (120° · sp²)
              </span>
            </Html>
          )}
        </group>
      )}

      {mode === 'orbital' && (
        <group>
          <mesh>
            <sphereGeometry args={[0.16, 20, 20]} />
            <meshStandardMaterial color="#f8fafc" emissive="#f59e0b" emissiveIntensity={0.7} />
          </mesh>
          {orbitalKind === 0 && (
            <mesh>
              <sphereGeometry args={[1.35 * scaleFactor * 0.85, 32, 32]} />
              <meshStandardMaterial color="#38bdf8" transparent opacity={0.52} roughness={0.2} />
            </mesh>
          )}
          {orbitalKind === 1 && (
            <>
              <mesh position={[0, 0.95, 0]} scale={[0.72, 1.05, 0.72]}>
                <sphereGeometry args={[0.85, 28, 28]} />
                <meshStandardMaterial color="#3b82f6" transparent opacity={0.62} roughness={0.2} />
              </mesh>
              <mesh position={[0, -0.95, 0]} scale={[0.72, 1.05, 0.72]}>
                <sphereGeometry args={[0.85, 28, 28]} />
                <meshStandardMaterial color="#ef4444" transparent opacity={0.62} roughness={0.2} />
              </mesh>
            </>
          )}
          {orbitalKind === 2 && (
            <>
              <mesh position={[0, 1.05, 0]} scale={[0.62, 1.0, 0.62]}>
                <sphereGeometry args={[0.82, 24, 24]} />
                <meshStandardMaterial color="#3b82f6" transparent opacity={0.62} />
              </mesh>
              <mesh position={[0, -1.05, 0]} scale={[0.62, 1.0, 0.62]}>
                <sphereGeometry args={[0.82, 24, 24]} />
                <meshStandardMaterial color="#3b82f6" transparent opacity={0.62} />
              </mesh>
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.92, 0.25, 16, 40]} />
                <meshStandardMaterial color="#ef4444" transparent opacity={0.62} />
              </mesh>
            </>
          )}
          {orbitalKind >= 3 && (
            <>
              {[
                [0.85, 0.85, 0, '#3b82f6'],
                [-0.85, -0.85, 0, '#3b82f6'],
                [0.85, -0.85, 0, '#ef4444'],
                [-0.85, 0.85, 0, '#ef4444'],
              ].map(([x, y, z, col], i) => (
                <mesh key={i} position={[x as number, y as number, z as number]}>
                  <sphereGeometry args={[0.56, 24, 24]} />
                  <meshStandardMaterial color={col as string} transparent opacity={0.64} />
                </mesh>
              ))}
            </>
          )}
          <Line points={[[-2.1, 0, 0], [2.1, 0, 0]]} color="#94a3b8" lineWidth={1} />
          <Line points={[[0, -2.1, 0], [0, 2.1, 0]]} color="#94a3b8" lineWidth={1} />
          <Line points={[[0, 0, -2.1], [0, 0, 2.1]]} color="#94a3b8" lineWidth={1} />
        </group>
      )}

      {mode === 'isomer' && (
        <group>
          <mesh position={isomerAtoms.c1}>
            <sphereGeometry args={[0.38, 24, 24]} />
            <meshStandardMaterial color="#334155" roughness={0.25} />
          </mesh>
          <mesh position={isomerAtoms.c2}>
            <sphereGeometry args={[0.38, 24, 24]} />
            <meshStandardMaterial color="#334155" roughness={0.25} />
          </mesh>
          <mesh position={isomerAtoms.ch3A}>
            <sphereGeometry args={[0.45, 24, 24]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.25} />
          </mesh>
          <mesh position={isomerAtoms.ch3B}>
            <sphereGeometry args={[0.45, 24, 24]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.25} />
          </mesh>
          <mesh position={isomerAtoms.hA}>
            <sphereGeometry args={[0.24, 18, 18]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.3} />
          </mesh>
          <mesh position={isomerAtoms.hB}>
            <sphereGeometry args={[0.24, 18, 18]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.3} />
          </mesh>
          <BondCylinder start={isomerAtoms.c1} end={isomerAtoms.c2} order={2} color="#38bdf8" />
          <BondCylinder start={isomerAtoms.c1} end={isomerAtoms.ch3A} color={bondColor} />
          <BondCylinder start={isomerAtoms.c2} end={isomerAtoms.ch3B} color={bondColor} />
          <BondCylinder start={isomerAtoms.c1} end={isomerAtoms.hA} color={bondColor} />
          <BondCylinder start={isomerAtoms.c2} end={isomerAtoms.hB} color={bondColor} />
          {showLabels && (
            <>
              <Html position={isomerAtoms.ch3A} center distanceFactor={8}>
                <span className="px-1.5 py-0.5 rounded bg-amber-600/90 text-white text-[10px] font-bold">CH₃</span>
              </Html>
              <Html position={isomerAtoms.ch3B} center distanceFactor={8}>
                <span className="px-1.5 py-0.5 rounded bg-amber-600/90 text-white text-[10px] font-bold">CH₃</span>
              </Html>
            </>
          )}
        </group>
      )}
    </group>
  );
}

export const ChemVsepr3DEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  setParam,
  reduceMotion,
  isDark,
  onEngineEvent,
}) => {
  const initialSelection = useMemo(() => {
    const s = (item.scene || '').toLowerCase();
    const title = (item.title || '').toLowerCase();
    if (s.includes('benzene') || title.includes('benzen')) return { mode: 'benzene' as ChemViewMode, preset: 'CH4' };
    if (s.includes('orbital') || title.includes('obitan') || title.includes('orbital'))
      return { mode: 'orbital' as ChemViewMode, preset: 'CH4' };
    if (s.includes('isomer') || title.includes('đồng phân')) return { mode: 'isomer' as ChemViewMode, preset: 'CH4' };
    if (s.includes('h2o') || title.includes('nước')) return { mode: 'vsepr' as ChemViewMode, preset: 'H2O' };
    if (s.includes('nh3') || title.includes('amoniac')) return { mode: 'vsepr' as ChemViewMode, preset: 'NH3' };
    if (s.includes('co2') || title.includes('cacbon dioxit')) return { mode: 'vsepr' as ChemViewMode, preset: 'CO2' };
    if (s.includes('bf3')) return { mode: 'vsepr' as ChemViewMode, preset: 'BF3' };
    if (s.includes('so2')) return { mode: 'vsepr' as ChemViewMode, preset: 'SO2' };
    if (s.includes('pcl5')) return { mode: 'vsepr' as ChemViewMode, preset: 'PCl5' };
    if (s.includes('sf6')) return { mode: 'vsepr' as ChemViewMode, preset: 'SF6' };
    if (s.includes('xef4')) return { mode: 'vsepr' as ChemViewMode, preset: 'XeF4' };
    return { mode: 'vsepr' as ChemViewMode, preset: 'CH4' };
  }, [item.scene, item.title]);

  const [viewMode, setViewMode] = useState<ChemViewMode>(initialSelection.mode);
  const [presetId, setPresetId] = useState<string>(initialSelection.preset);
  const [showLabels, setShowLabels] = useState(true);
  const [autoSpin, setAutoSpin] = useState(!reduceMotion);
  const [isTrans, setIsTrans] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [canvasKey, setCanvasKey] = useState(0);
  const contextCleanupRef = useRef<(() => void) | null>(null);

  const viewport = useCanvasViewport({
    playing: autoSpin && !reduceMotion && !contextLost,
    defaultWidth: 640,
    defaultHeight: 390,
  });
  const effectiveReduce = reduceMotion || viewport.effectiveReducedMotion;

  useEffect(() => {
    return () => {
      contextCleanupRef.current?.();
      contextCleanupRef.current = null;
    };
  }, []);

  useEffect(() => {
    setViewMode(initialSelection.mode);
    setPresetId(initialSelection.preset);
  }, [initialSelection]);

  const presetObj = useMemo(
    () => MOLECULE_PRESETS.find((m) => m.id === presetId) ?? MOLECULE_PRESETS[0],
    [presetId],
  );

  // Sync smoothly with numeric catalog sliders if present
  const bpParam = pickParam(params, ['bonding_pairs', 'bp', 'n_bonds', 'ligands'], presetObj.bp);
  const lpParam = pickParam(params, ['lone_pairs', 'lp', 'e_pairs'], presetObj.lp);
  const bondLenParam = pickParam(params, ['bond_length', 'bond_len', 'r_bond', 'd'], presetObj.len);
  const orbitalKind = ((Math.round(sanitizeFinite(pickParam(params, ['orbital_l', 'l', 'orbital_type', 'n'], 1), 1)) % 4) + 4) % 4;
  const isomerToggle = pickParam(params, ['is_trans', 'trans', 'isomer'], isTrans ? 1 : 0) >= 0.5;

  const hasCustomVseprParams =
    'bonding_pairs' in params || 'bp' in params || 'lone_pairs' in params || 'lp' in params;

  const computed = useMemo<VseprComputed>(() => {
    const bp = Math.round(clamp(bpParam, 2, 6));
    const lp = Math.round(clamp(lpParam, 0, 3));
    const len = clamp(bondLenParam, 0.8, 2.4);

    const wasmPayload = hasCustomVseprParams
      ? { central: presetObj.central, ligand: presetObj.ligand, bonding_pairs: bp, lone_pairs: lp, bond_length_a: len }
      : { formula: presetObj.id };

    const wasmRes = simComputeSync<VseprComputed>('chem_vsepr_3d', wasmPayload);
    if (wasmRes && Array.isArray(wasmRes.atoms) && wasmRes.atoms.length > 0) {
      return {
        ...wasmRes,
        bonds: wasmRes.bonds.map((b) => ({ ...b, order: hasCustomVseprParams ? 1 : presetObj.order })),
      };
    }
    return fallbackVsepr(
      hasCustomVseprParams ? `${presetObj.central}${presetObj.ligand}${bp}` : presetObj.id,
      presetObj.central,
      presetObj.ligand,
      bp,
      lp,
      len,
      hasCustomVseprParams ? 1 : presetObj.order,
    );
  }, [bpParam, lpParam, bondLenParam, hasCustomVseprParams, presetObj]);

  const centralEl = computed.atoms[0]?.element ?? presetObj.central;
  const centralInfo = ELEMENT_DATA[centralEl] ?? ELEMENT_DATA.C;
  const scaleFactor = clamp(safeDiv(bondLenParam, presetObj.len || 1.15, 1), 0.85, 1.5);
  const orbitalNames = ['Obitan s (l = 0)', 'Obitan p (l = 1)', 'Obitan d_z² (l = 2)', 'Obitan d_xy (l = 2)'];

  const handleLocalReset = () => {
    setPresetId(initialSelection.preset);
    setViewMode(initialSelection.mode);
    setIsTrans(false);
    setShowLabels(true);
    setAutoSpin(!effectiveReduce);
    setContextLost(false);
    setCanvasKey((k) => k + 1);
    for (const p of item.preset_params) {
      setParam(p.key, p.default);
    }
  };

  return (
    <div
      className={`relative w-full rounded-2xl border overflow-hidden ${
        isDark ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-slate-50 border-slate-200 text-slate-900'
      }`}
    >
      {/* Top Interactive Selector Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b text-xs ${
          isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-white/90 border-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1">
          {(['vsepr', 'benzene', 'orbital', 'isomer'] as ChemViewMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setViewMode(m);
                onEngineEvent?.('mode_changed', { mode: m });
              }}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                viewMode === m
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : isDark
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              {m === 'vsepr'
                ? 'VSEPR 3D'
                : m === 'benzene'
                  ? 'Vòng Benzen'
                  : m === 'orbital'
                    ? 'Obitan AO'
                    : 'Đồng phân Cis/Trans'}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowLabels((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border ${
              showLabels
                ? 'border-sky-500/50 bg-sky-500/15 text-sky-400'
                : isDark
                  ? 'border-slate-700 text-slate-400'
                  : 'border-slate-300 text-slate-600'
            }`}
            title="Hiện/Ẩn nhãn nguyên tử & góc liên kết"
          >
            <Eye className="w-3.5 h-3.5" /> Nhãn
          </button>
          <button
            type="button"
            onClick={() => setAutoSpin((v) => !v)}
            disabled={effectiveReduce}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border ${
              isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
            } disabled:opacity-40`}
          >
            {autoSpin && !effectiveReduce ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            Xoay
          </button>
          <button
            type="button"
            onClick={handleLocalReset}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border ${
              isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
            }`}
            title="Đặt lại mô phỏng 3D"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Đặt lại</span>
          </button>
        </div>
      </div>

      {/* Molecule / Mode Preset Strip */}
      {viewMode === 'vsepr' && (
        <div
          className={`flex flex-wrap items-center gap-1.5 px-3 py-1.5 border-b text-[11px] ${
            isDark ? 'bg-slate-900/40 border-slate-800/80' : 'bg-slate-100/70 border-slate-200'
          }`}
        >
          <Atom className="w-3.5 h-3.5 text-amber-500 mr-0.5" />
          {MOLECULE_PRESETS.map((mol) => (
            <button
              key={mol.id}
              type="button"
              onClick={() => {
                setPresetId(mol.id);
                if ('bonding_pairs' in params) setParam('bonding_pairs', mol.bp);
                if ('lone_pairs' in params) setParam('lone_pairs', mol.lp);
                onEngineEvent?.('molecule_selected', { formula: mol.id });
              }}
              className={`px-2 py-0.5 rounded-md font-mono font-semibold transition-colors ${
                presetId === mol.id
                  ? 'bg-sky-500 text-white'
                  : isDark
                    ? 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
                    : 'bg-white text-slate-700 hover:bg-slate-200 border border-slate-200'
              }`}
            >
              {mol.label}
            </button>
          ))}
        </div>
      )}

      {viewMode === 'isomer' && (
        <div
          className={`flex items-center gap-2 px-3 py-1.5 border-b text-xs ${
            isDark ? 'bg-slate-900/40 border-slate-800' : 'bg-slate-100/70 border-slate-200'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-500" />
          <button
            type="button"
            onClick={() => {
              setIsTrans(false);
              if ('is_trans' in params) setParam('is_trans', 0);
            }}
            className={`px-2.5 py-0.5 rounded-md font-semibold ${
              !isomerToggle ? 'bg-amber-500 text-slate-950' : isDark ? 'bg-slate-800' : 'bg-white border'
            }`}
          >
            Đồng phân Cis-but-2-en (Phân cực)
          </button>
          <button
            type="button"
            onClick={() => {
              setIsTrans(true);
              if ('is_trans' in params) setParam('is_trans', 1);
            }}
            className={`px-2.5 py-0.5 rounded-md font-semibold ${
              isomerToggle ? 'bg-amber-500 text-slate-950' : isDark ? 'bg-slate-800' : 'bg-white border'
            }`}
          >
            Đồng phân Trans-but-2-en (Đối xứng)
          </button>
        </div>
      )}

      {/* 3D Interactive Stage */}
      <div ref={viewport.containerRef} className="relative h-[370px] sm:h-[410px] w-full">
        {contextLost ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center text-xs">
            <p className="font-semibold text-amber-400">
              Ngữ cảnh đồ họa WebGL tạm thời bị gián đoạn.
            </p>
            <button
              type="button"
              onClick={() => {
                setContextLost(false);
                setCanvasKey((k) => k + 1);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 font-semibold text-white hover:bg-sky-600"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Khởi động lại khung hình 3D
            </button>
          </div>
        ) : (
          <Canvas
            key={canvasKey}
            frameloop={viewport.frameloop}
            camera={{ position: [0, 1.5, 4.8], fov: 44 }}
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
            <color attach="background" args={[isDark ? '#020617' : '#f1f5f9']} />
            <ambientLight intensity={isDark ? 0.65 : 0.85} />
            <directionalLight position={[5, 6, 5]} intensity={1.25} />
            <pointLight position={[-5, -4, -5]} intensity={0.6} color="#38bdf8" />
            <Vsepr3DScene
              mode={viewMode}
              data={computed}
              scaleFactor={scaleFactor}
              orbitalKind={orbitalKind}
              isTransIsomer={isomerToggle}
              showLabels={showLabels}
              autoSpin={autoSpin}
              reduceMotion={effectiveReduce}
              isDark={isDark}
            />
            <OrbitControls enableDamping={!effectiveReduce} minDistance={2.4} maxDistance={10} />
          </Canvas>
        )}

        {/* Periodic Element Badge (Top-Left) */}
        <div
          className={`pointer-events-none absolute top-3 left-3 rounded-xl border p-2.5 backdrop-blur-md shadow-lg min-w-[112px] ${
            isDark
              ? 'bg-slate-900/80 border-slate-700/80 text-slate-100'
              : 'bg-white/85 border-slate-300/80 text-slate-900'
          }`}
        >
          <div className="flex items-start justify-between text-[10px] opacity-75 font-mono">
            <span>Z = {centralInfo.z}</span>
            <span>χ = {centralInfo.en}</span>
          </div>
          <div className="text-2xl font-black leading-tight tracking-tight" style={{ color: centralInfo.color === '#334155' && isDark ? '#94a3b8' : centralInfo.color === '#f8fafc' ? '#38bdf8' : centralInfo.color }}>
            {centralEl}
          </div>
          <div className="text-[10px] font-medium opacity-80">{centralInfo.name}</div>
          <div className="mt-1 pt-1 border-t border-current/10 text-[10px] font-mono">
            Lai hóa: <span className="font-bold text-amber-500">{viewMode === 'benzene' ? 'sp²' : computed.hybridization}</span>
          </div>
        </div>

        {/* Live Telemetry Overlay (Bottom-Right) */}
        <div
          className={`pointer-events-none absolute bottom-3 right-3 rounded-xl border px-3 py-2 backdrop-blur-md text-[11px] space-y-0.5 ${
            isDark
              ? 'bg-slate-900/80 border-slate-700/80 text-slate-200'
              : 'bg-white/85 border-slate-300/80 text-slate-800'
          }`}
        >
          {viewMode === 'vsepr' && (
            <>
              <div className="font-bold text-sky-500">
                {computed.formula} · {GEOMETRY_LABELS_VI[computed.geometry] ?? computed.geometry}
              </div>
              <div>
                Góc liên kết: <span className="font-mono font-bold">{computed.actual_angle_deg}°</span> (Cặp e tự do: {computed.lone_pairs})
              </div>
              <div>
                Tính phân cực:{' '}
                <span className={`font-semibold ${computed.is_polar ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {computed.is_polar ? `Phân cực (${computed.dipole_debye} D)` : 'Không phân cực'}
                </span>
              </div>
            </>
          )}
          {viewMode === 'benzene' && (
            <>
              <div className="font-bold text-violet-400">C₆H₆ · Lục giác đều phẳng</div>
              <div>6 nguyên tử C lai hóa sp², hệ π liên hợp giải tỏa</div>
            </>
          )}
          {viewMode === 'orbital' && (
            <>
              <div className="font-bold text-sky-400">{orbitalNames[orbitalKind]}</div>
              <div>Mật độ xác suất tìm thấy electron |ψ|² (90%)</div>
            </>
          )}
          {viewMode === 'isomer' && (
            <>
              <div className="font-bold text-amber-400">
                {isomerToggle ? 'Trans-but-2-en' : 'Cis-but-2-en'} (C₄H₈)
              </div>
              <div>Liên kết đôi C=C cản trở quay tự do quanh trục</div>
            </>
          )}
        </div>

        <div className="pointer-events-none absolute bottom-3 left-3 text-[10px] opacity-65">
          Kéo chuột để xoay 360° · Cuộn để thu phóng
        </div>
      </div>
    </div>
  );
};

export default ChemVsepr3DEngine;
