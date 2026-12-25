import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { Activity, Dna, Microscope, Pause, Play, RefreshCw, RotateCcw } from 'lucide-react';
import type { LabEngineProps } from '@/labs-catalog/types';
import { simComputeSync } from '@/labs-catalog/wasmBridge';
import {
  attachWebGLContextLossGuard,
  useCanvasViewport,
  type CanvasFrameInfo,
} from '@/hooks/useCanvasViewport';
import { clamp, safeDiv, safeMod } from '../labMath';

type BioAnatomyMode = 'cell' | 'dna' | 'mitosis' | 'circulation';

interface OrganelleSpec {
  id: string;
  name: string;
  desc: string;
  pos: [number, number, number];
  color: string;
  radius: number;
  prokaryote?: boolean;
}

const EUKARYOTE_ORGANELLES: OrganelleSpec[] = [
  { id: 'nucleus', name: 'Nhân tế bào', desc: 'Chứa DNA nhiễm sắc thể, điều khiển mọi hoạt động sống của tế bào.', pos: [0, 0.15, 0], color: '#8b5cf6', radius: 0.72 },
  { id: 'mito1', name: 'Ti thể (ATP)', desc: 'Nhà máy năng lượng hô hấp tế bào, tổng hợp ATP qua chu trình Krebs & chuỗi chuyền e⁻.', pos: [1.15, -0.35, 0.45], color: '#f97316', radius: 0.36 },
  { id: 'mito2', name: 'Ti thể 2', desc: 'Màng trong gấp nếp tạo mào (cristae) làm tăng diện tích tổng hợp ATP.', pos: [-1.05, 0.52, -0.4], color: '#f97316', radius: 0.32 },
  { id: 'golgi', name: 'Bộ máy Golgi', desc: 'Đóng gói, biến đổi và phân phối protein, lipid qua các túi tiết.', pos: [0.85, 0.72, -0.52], color: '#10b981', radius: 0.34 },
  { id: 'er', name: 'Lưới nội chất hạt', desc: 'Đính ribosome tổng hợp protein tiết và protein màng.', pos: [-0.82, -0.62, 0.55], color: '#06b6d4', radius: 0.35 },
  { id: 'lysosome', name: 'Lizôxôm', desc: 'Chứa enzyme thủy phân tiêu hóa nội bào và phân hủy bào quan già.', pos: [0.35, -1.05, -0.45], color: '#ec4899', radius: 0.26 },
  { id: 'chloroplast', name: 'Lục lạp (Thực vật)', desc: 'Chứa sắc tố diệp lục thực hiện quang hợp chuyển quang năng thành hóa năng.', pos: [-1.18, -0.1, -0.6], color: '#22c55e', radius: 0.35 },
];

const PROKARYOTE_ORGANELLES: OrganelleSpec[] = [
  { id: 'nucleoid', name: 'Vùng nhân (DNA vòng)', desc: 'DNA kép dạng vòng trần không có màng nhân bao bọc.', pos: [0, 0, 0], color: '#a855f7', radius: 0.62, prokaryote: true },
  { id: 'plasmid', name: 'Plasmid', desc: 'Phân tử DNA vòng nhỏ nằm ngoài vùng nhân, mang gen kháng kháng sinh.', pos: [0.95, 0.42, 0.3], color: '#38bdf8', radius: 0.25, prokaryote: true },
  { id: 'ribosome', name: 'Ribosome 70S', desc: 'Nơi diễn ra dịch mã tổng hợp chuỗi polypeptide.', pos: [-0.88, -0.35, 0.4], color: '#f59e0b', radius: 0.22, prokaryote: true },
  { id: 'pili', name: 'Lông nhung & Roi', desc: 'Giúp vi khuẩn bám dính bề mặt và di chuyển trong môi trường lỏng.', pos: [1.55, -0.1, 0], color: '#10b981', radius: 0.24, prokaryote: true },
];

const MITOSIS_PHASES = [
  { key: 'interphase', name: 'Kì trung gian (G1–S–G2)', desc: 'DNA nhân đôi tạo nhiễm sắc thể kép; trung tử nhân đôi chuẩn bị phân bào.' },
  { key: 'prophase', name: 'Kì đầu (Prophase)', desc: 'NST kép đóng xoắn co ngắn; màng nhân tiêu biến; thoi phân bào hình thành.' },
  { key: 'metaphase', name: 'Kì giữa (Metaphase)', desc: 'NST kép co xoắn cực đại và xếp thành 1 hàng ngang trên mặt phẳng xích đạo.' },
  { key: 'anaphase', name: 'Kì sau (Anaphase)', desc: 'Mỗi NST kép tách tâm động thành 2 NST đơn phân li đồng đều về 2 cực tế bào.' },
  { key: 'telophase', name: 'Kì cuối & Phân chia TB chất', desc: 'Màng nhân tái lập, NST giãn xoắn; tạo 2 tế bào con giống hệt nhau (2n).' },
];

function pickParam(params: Record<string, number>, keys: string[], fallback: number): number {
  for (const k of keys) {
    const v = params[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return fallback;
}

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
            mat.dispose();
          }
        }
      });
    };
  }, [scene]);
  return null;
}

function Cell3DScene({
  isProkaryote,
  selectedId,
  onSelect,
  autoSpin,
  reduceMotion,
}: {
  isProkaryote: boolean;
  selectedId: string;
  onSelect: (id: string) => void;
  autoSpin: boolean;
  reduceMotion: boolean;
}) {
  const grpRef = useRef<THREE.Group>(null);
  const items = isProkaryote ? PROKARYOTE_ORGANELLES : EUKARYOTE_ORGANELLES;

  useFrame((_, dt) => {
    if (grpRef.current && autoSpin && !reduceMotion) {
      grpRef.current.rotation.y += dt * 0.26;
    }
  });

  return (
    <group ref={grpRef}>
      {/* Plasma Membrane */}
      <mesh scale={isProkaryote ? [1.45, 0.85, 0.85] : [1, 1, 1]}>
        <sphereGeometry args={[2.0, 36, 36]} />
        <meshStandardMaterial
          color={isProkaryote ? '#06b6d4' : '#10b981'}
          transparent
          opacity={0.18}
          roughness={0.2}
          depthWrite={false}
        />
      </mesh>
      <mesh scale={isProkaryote ? [1.48, 0.88, 0.88] : [1.03, 1.03, 1.03]}>
        <sphereGeometry args={[2.0, 28, 28]} />
        <meshStandardMaterial color="#34d399" wireframe transparent opacity={0.14} />
      </mesh>

      {items.map((org) => {
        const isSel = selectedId === org.id;
        return (
          <group key={org.id} position={org.pos}>
            <mesh
              onClick={(e) => {
                e.stopPropagation();
                onSelect(org.id);
              }}
              scale={isSel ? [1.18, 1.18, 1.18] : [1, 1, 1]}
            >
              <sphereGeometry args={[org.radius, 24, 24]} />
              <meshStandardMaterial
                color={org.color}
                emissive={org.color}
                emissiveIntensity={isSel ? 0.55 : 0.16}
                roughness={0.3}
              />
            </mesh>
            {isSel && (
              <Html position={[0, org.radius + 0.22, 0]} center distanceFactor={9}>
                <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold shadow whitespace-nowrap">
                  {org.name}
                </span>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
}

function Dna3DScene({
  unzipProgress,
  autoSpin,
  reduceMotion,
}: {
  unzipProgress: number;
  autoSpin: boolean;
  reduceMotion: boolean;
}) {
  const grpRef = useRef<THREE.Group>(null);
  const pairs = useMemo(() => {
    const seq = 'ATGCGATACGTCAGTA';
    const comp: Record<string, string> = { A: 'T', T: 'A', G: 'C', C: 'G' };
    const col: Record<string, string> = { A: '#22c55e', T: '#ef4444', G: '#3b82f6', C: '#f59e0b' };
    return seq.split('').map((b, i) => ({
      i,
      b1: b,
      b2: comp[b] ?? 'A',
      c1: col[b] ?? '#22c55e',
      c2: col[comp[b] ?? 'A'] ?? '#ef4444',
    }));
  }, []);

  useFrame((_, dt) => {
    if (grpRef.current && autoSpin && !reduceMotion) {
      grpRef.current.rotation.y += dt * 0.45;
    }
  });

  const forkIndex = Math.round(unzipProgress * pairs.length);

  return (
    <group ref={grpRef}>
      {pairs.map((p) => {
        const y = (p.i - pairs.length / 2) * 0.34;
        const theta = p.i * 0.52;
        const unzipSpread = p.i < forkIndex ? (forkIndex - p.i) * 0.12 : 0;
        const r = 1.05 + unzipSpread;
        const x1 = Math.cos(theta) * r;
        const z1 = Math.sin(theta) * r;
        const x2 = -x1;
        const z2 = -z1;
        const midLen = Math.hypot(x2 - x1, z2 - z1);
        const angleY = Math.atan2(x2 - x1, z2 - z1);

        return (
          <group key={p.i} position={[0, y, 0]}>
            {/* Backbone phosphates */}
            <mesh position={[x1, 0, z1]}>
              <sphereGeometry args={[0.13, 14, 14]} />
              <meshStandardMaterial color="#38bdf8" roughness={0.3} />
            </mesh>
            <mesh position={[x2, 0, z2]}>
              <sphereGeometry args={[0.13, 14, 14]} />
              <meshStandardMaterial color="#a855f7" roughness={0.3} />
            </mesh>
            {/* Base rungs */}
            {p.i >= forkIndex ? (
              <group rotation={[0, angleY, 0]}>
                <mesh position={[0, 0, midLen * 0.24]} rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.05, 0.05, midLen * 0.46, 10]} />
                  <meshStandardMaterial color={p.c1} />
                </mesh>
                <mesh position={[0, 0, -midLen * 0.24]} rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.05, 0.05, midLen * 0.46, 10]} />
                  <meshStandardMaterial color={p.c2} />
                </mesh>
              </group>
            ) : (
              /* Newly transcribed mRNA glowing ribonucleotide along unzipped strand */
              <mesh position={[x1 * 0.62, 0, z1 * 0.62]}>
                <sphereGeometry args={[0.095, 12, 12]} />
                <meshStandardMaterial color="#facc15" emissive="#eab308" emissiveIntensity={0.6} />
              </mesh>
            )}
          </group>
        );
      })}

      {/* Helicase / RNA Polymerase Enzyme Ring at Fork */}
      {forkIndex > 0 && forkIndex < pairs.length && (
        <mesh position={[0, (forkIndex - pairs.length / 2) * 0.34, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.18, 0.12, 14, 32]} />
          <meshStandardMaterial color="#f43f5e" emissive="#e11d48" emissiveIntensity={0.5} transparent opacity={0.78} />
        </mesh>
      )}
    </group>
  );
}

export const BioCellAnatomy3DEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  setParam,
  reduceMotion,
  isDark,
  onEngineEvent,
}) => {
  const initialMode = useMemo<{ mode: BioAnatomyMode; prokaryote: boolean }>(() => {
    const s = `${item.scene} ${item.title}`.toLowerCase();
    if (s.includes('dna') || s.includes('adn') || s.includes('transcrip') || s.includes('phiên mã') || s.includes('dịch mã') || s.includes('nhân đôi')) {
      return { mode: 'dna', prokaryote: false };
    }
    if (s.includes('mitosis') || s.includes('meiosis') || s.includes('nguyên phân') || s.includes('giảm phân') || s.includes('chu kì tế bào')) {
      return { mode: 'mitosis', prokaryote: false };
    }
    if (s.includes('heart') || s.includes('circul') || s.includes('tuần hoàn') || s.includes('tim') || s.includes('hô hấp') || s.includes('thần kinh') || s.includes('organ')) {
      return { mode: 'circulation', prokaryote: false };
    }
    return { mode: 'cell', prokaryote: s.includes('prokaryot') || s.includes('nhân sơ') || s.includes('vi khuẩn') };
  }, [item.scene, item.title]);

  const [mode, setMode] = useState<BioAnatomyMode>(initialMode.mode);
  const [isProkaryote, setIsProkaryote] = useState(initialMode.prokaryote);
  const [selectedOrgId, setSelectedOrgId] = useState<string>(initialMode.prokaryote ? 'nucleoid' : 'nucleus');
  const [playing, setPlaying] = useState(!reduceMotion);
  const [autoSpin, setAutoSpin] = useState(!reduceMotion);
  const [mitosisProgress, setMitosisProgress] = useState(0.45);
  const [unzipProgress, setUnzipProgress] = useState(0.42);
  const [contextLost, setContextLost] = useState(false);
  const [canvasKey, setCanvasKey] = useState(0);
  const mitosisProgRef = useRef(0.45);
  const frameCountRef = useRef(0);
  const contextCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      contextCleanupRef.current?.();
      contextCleanupRef.current = null;
    };
  }, []);

  useEffect(() => {
    setMode(initialMode.mode);
    setIsProkaryote(initialMode.prokaryote);
    setSelectedOrgId(initialMode.prokaryote ? 'nucleoid' : 'nucleus');
  }, [initialMode]);

  const bpm = clamp(pickParam(params, ['heart_rate', 'bpm', 'pulse', 'f'], 72), 40, 180);
  const paramProgress = pickParam(params, ['progress', 'stage', 'phase', 'unzip', 't'], -1);

  const effectiveUnzip = paramProgress >= 0 ? clamp(paramProgress > 1 ? paramProgress / 100 : paramProgress, 0, 1) : unzipProgress;
  const effectiveMitosis = paramProgress >= 0 ? clamp(paramProgress > 4 ? paramProgress / 100 : paramProgress / 4, 0, 1) : mitosisProgress;

  useEffect(() => {
    mitosisProgRef.current = effectiveMitosis;
  }, [effectiveMitosis]);

  // WASM codon transcription summary for DNA mode
  const codonInfo = useMemo(() => {
    const res = simComputeSync<{
      dna_template_3_5: string;
      mrna_5_3: string;
      polypeptide: string[];
      gc_percent: number;
      hydrogen_bonds: number;
    }>('bio_dynamics', { mode: 'codon', dna_template: 'TACGGAACTTCGATC' });
    if (res && res.mrna_5_3) return res;
    return {
      dna_template_3_5: 'TACGGAACTTCGATC',
      mrna_5_3: 'AUGCCUUGAAGCUAG',
      polypeptide: ['Met (Start)', 'Pro'],
      gc_percent: 46.7,
      hydrogen_bonds: 37,
    };
  }, []);

  // 2D Canvas draw callback managed by useCanvasViewport (zero getBoundingClientRect in rAF)
  const draw2DFrame = useCallback(
    (ctx: CanvasRenderingContext2D, frame: CanvasFrameInfo) => {
      if (mode !== 'mitosis' && mode !== 'circulation') return;
      const W = Math.max(320, frame.width);
      const H = Math.max(300, frame.height);
      const timeSec = frame.time;
      const animateStep = frame.isAnimating && !reduceMotion;

      ctx.fillStyle = isDark ? '#020617' : '#f8fafc';
      ctx.fillRect(0, 0, W, H);

      if (mode === 'mitosis') {
        if (animateStep && playing && paramProgress < 0) {
          mitosisProgRef.current = safeMod(mitosisProgRef.current + frame.dt * 0.135, 1);
          frameCountRef.current += 1;
          if (frameCountRef.current % 8 === 0) {
            setMitosisProgress(mitosisProgRef.current);
          }
        }
        const localProg = mitosisProgRef.current;

        const cx = W * 0.5;
        const cy = H * 0.5;
        const stretch = localProg > 0.6 ? (localProg - 0.6) * 2.5 : 0;
        const pinch = localProg > 0.72 ? safeDiv(localProg - 0.72, 0.28, 0) : 0;
        const sep = Math.min(95, stretch * 95);

        // Cell membrane (pinching into two daughter cells)
        ctx.fillStyle = isDark ? 'rgba(16, 185, 129, 0.14)' : 'rgba(16, 185, 129, 0.18)';
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 3;

        if (pinch > 0.55) {
          [-sep * 0.85, sep * 0.85].forEach((dx) => {
            ctx.beginPath();
            ctx.arc(cx + dx, cy, 86, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          });
        } else {
          ctx.beginPath();
          ctx.ellipse(cx, cy, 110 + sep * 0.7, Math.max(20, 92 - pinch * 18), 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        // Centrosomes & Spindle fibers
        const poleOffset = 88 + sep * 0.65;
        const leftPoleX = cx - poleOffset;
        const rightPoleX = cx + poleOffset;

        if (localProg >= 0.18 && localProg <= 0.88) {
          ctx.strokeStyle = isDark ? 'rgba(250, 204, 21, 0.35)' : 'rgba(217, 119, 6, 0.35)';
          ctx.lineWidth = 1.3;
          for (let k = -3; k <= 3; k++) {
            ctx.beginPath();
            ctx.moveTo(leftPoleX, cy);
            ctx.quadraticCurveTo(cx, cy + k * 24, rightPoleX, cy);
            ctx.stroke();
          }
          [leftPoleX, rightPoleX].forEach((px) => {
            ctx.fillStyle = '#facc15';
            ctx.beginPath();
            ctx.arc(px, cy, 6, 0, Math.PI * 2);
            ctx.fill();
          });
        }

        // Chromosomes (4 pairs)
        const colors = ['#f43f5e', '#38bdf8', '#a855f7', '#f59e0b'];
        for (let i = 0; i < 4; i++) {
          const yOff = (i - 1.5) * 32;
          ctx.strokeStyle = colors[i];
          ctx.lineWidth = 4.2;
          ctx.lineCap = 'round';

          if (localProg < 0.55) {
            const align = clamp(safeDiv(localProg - 0.15, 0.3, 0), 0, 1);
            const randX = Math.sin(i * 2.1) * 42 * (1 - align);
            const px = cx + randX;
            const py = cy + yOff * (0.6 + 0.4 * align);
            ctx.beginPath();
            ctx.moveTo(px - 9, py - 10);
            ctx.lineTo(px + 9, py + 10);
            ctx.moveTo(px + 9, py - 10);
            ctx.lineTo(px - 9, py + 10);
            ctx.stroke();
          } else {
            const pull = clamp(safeDiv(localProg - 0.55, 0.32, 0), 0, 1);
            const dx = 12 + pull * (poleOffset - 30);
            ctx.beginPath();
            ctx.moveTo(cx - dx + 8, cy + yOff - 8);
            ctx.lineTo(cx - dx, cy + yOff);
            ctx.lineTo(cx - dx + 8, cy + yOff + 8);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(cx + dx - 8, cy + yOff - 8);
            ctx.lineTo(cx + dx, cy + yOff);
            ctx.lineTo(cx + dx - 8, cy + yOff + 8);
            ctx.stroke();
          }
        }
        ctx.lineCap = 'butt';
      } else {
        // HUMAN HEART & DOUBLE CIRCULATION + LIVE ECG
        const freq = safeDiv(bpm, 60, 1.2);
        const beatPhase = safeMod(timeSec * freq, 1);
        const pulse = Math.exp(-Math.pow((beatPhase - 0.18) / 0.07, 2)) * 0.12;
        const cx = W * 0.33;
        const cy = H * 0.46;

        ctx.lineWidth = 6;
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
        ctx.beginPath();
        ctx.ellipse(cx + 8, cy + 48, 108, 62, 0, 0, Math.PI);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(59, 130, 246, 0.55)';
        ctx.beginPath();
        ctx.ellipse(cx, cy - 52, 86, 46, 0, Math.PI, Math.PI * 2);
        ctx.stroke();

        for (let i = 0; i < 12; i++) {
          const u = safeMod(i / 12 + timeSec * freq * 0.32, 1);
          const ang = u * Math.PI * 2;
          const bx = cx + Math.cos(ang) * 102;
          const by = cy + Math.sin(ang) * 84;
          ctx.fillStyle = Math.cos(ang) > 0 ? '#ef4444' : '#3b82f6';
          ctx.beginPath();
          ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }

        const sc = 1 + (!animateStep ? 0 : pulse);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(sc, sc);
        ctx.fillStyle = '#2563eb';
        ctx.beginPath();
        ctx.roundRect(-34, -30, 32, 62, 12);
        ctx.fill();
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.roundRect(2, -30, 34, 66, 12);
        ctx.fill();
        ctx.strokeStyle = isDark ? '#f8fafc' : '#0f172a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -30);
        ctx.lineTo(0, 34);
        ctx.moveTo(-34, 0);
        ctx.lineTo(36, 0);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 10px ui-sans-serif, system-ui';
        ctx.fillText('NP', -25, -10);
        ctx.fillText('TP', -25, 20);
        ctx.fillText('NT', 12, -10);
        ctx.fillText('TT', 12, 20);
        ctx.restore();

        const ex0 = W * 0.56;
        const ew = Math.max(80, W - ex0 - 18);
        const ey = H * 0.48;

        ctx.fillStyle = isDark ? '#0f172a' : '#ffffff';
        ctx.strokeStyle = isDark ? '#1e293b' : '#cbd5e1';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(ex0, 26, ew, H - 56, 12);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#10b981';
        ctx.font = '700 12px ui-monospace, monospace';
        ctx.fillText(`ECG · ${Math.round(bpm)} BPM`, ex0 + 12, 48);

        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        const samples = 120;
        for (let i = 0; i < samples; i++) {
          const u = safeDiv(i, samples - 1, 0);
          const cyc = safeMod(u * 2.2 - timeSec * freq * 0.45, 1);
          const pWave = 0.14 * Math.exp(-Math.pow((cyc - 0.18) / 0.035, 2));
          const qWave = -0.16 * Math.exp(-Math.pow((cyc - 0.30) / 0.014, 2));
          const rWave = 1.0 * Math.exp(-Math.pow((cyc - 0.33) / 0.015, 2));
          const sWave = -0.28 * Math.exp(-Math.pow((cyc - 0.36) / 0.015, 2));
          const tWave = 0.28 * Math.exp(-Math.pow((cyc - 0.54) / 0.055, 2));
          const amp = pWave + qWave + rWave + sWave + tWave;
          const x = ex0 + 10 + u * (ew - 20);
          const y = ey + 28 - amp * 86;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
        ctx.font = '10px ui-sans-serif, system-ui';
        ctx.fillText('Vòng tuần hoàn phổi (Phổi ↔ Tim) & Vòng tuần hoàn lớn', ex0 + 12, H - 40);
      }
    },
    [mode, isDark, reduceMotion, playing, paramProgress, bpm],
  );

  const is3D = mode === 'cell' || mode === 'dna';
  const viewport = useCanvasViewport({
    playing: !reduceMotion && (is3D ? autoSpin && !contextLost : playing),
    defaultWidth: 640,
    defaultHeight: 370,
    onFrame: is3D ? undefined : draw2DFrame,
  });
  const effectiveReduce = reduceMotion || viewport.effectiveReducedMotion;

  useEffect(() => {
    if (!is3D) {
      viewport.redraw();
    }
  }, [is3D, draw2DFrame, effectiveMitosis, viewport.redraw]);

  const handleLocalReset = () => {
    setMode(initialMode.mode);
    setIsProkaryote(initialMode.prokaryote);
    setSelectedOrgId(initialMode.prokaryote ? 'nucleoid' : 'nucleus');
    setPlaying(!effectiveReduce);
    setAutoSpin(!effectiveReduce);
    setMitosisProgress(0.45);
    setUnzipProgress(0.42);
    mitosisProgRef.current = 0.45;
    setContextLost(false);
    setCanvasKey((k) => k + 1);
    for (const p of item.preset_params) {
      setParam(p.key, p.default);
    }
    viewport.resetClock();
  };

  const activeOrganelles = isProkaryote ? PROKARYOTE_ORGANELLES : EUKARYOTE_ORGANELLES;
  const selectedOrg = activeOrganelles.find((o) => o.id === selectedOrgId) ?? activeOrganelles[0];
  const mitosisIdx = Math.min(MITOSIS_PHASES.length - 1, Math.floor(effectiveMitosis * MITOSIS_PHASES.length));

  return (
    <div
      className={`w-full rounded-2xl border overflow-hidden ${
        isDark ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
      }`}
    >
      {/* Top Mode Switcher */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b text-xs ${
          isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['cell', 'Tế bào 3D', Microscope],
              ['dna', 'Xoắn kép DNA 3D', Dna],
              ['mitosis', 'Phân bào', RefreshCw],
              ['circulation', 'Tuần hoàn & ECG', Activity],
            ] as const
          ).map(([m, label, Icon]) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                onEngineEvent?.('mode_changed', { mode: m });
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium transition-colors ${
                mode === m
                  ? 'bg-emerald-500 text-slate-950 font-semibold'
                  : isDark
                    ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {mode === 'cell' && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setIsProkaryote(false);
                  setSelectedOrgId('nucleus');
                }}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold ${
                  !isProkaryote ? 'bg-sky-500 text-white' : isDark ? 'bg-slate-800' : 'bg-slate-200'
                }`}
              >
                Nhân thực
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsProkaryote(true);
                  setSelectedOrgId('nucleoid');
                }}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold ${
                  isProkaryote ? 'bg-sky-500 text-white' : isDark ? 'bg-slate-800' : 'bg-slate-200'
                }`}
              >
                Nhân sơ
              </button>
            </div>
          )}

          {is3D ? (
            <button
              type="button"
              onClick={() => setAutoSpin((s) => !s)}
              disabled={effectiveReduce}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border ${
                isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
              } disabled:opacity-40`}
            >
              {autoSpin && !effectiveReduce ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {autoSpin ? 'Dừng xoay' : 'Tự xoay'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              disabled={effectiveReduce}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border ${
                isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
              } disabled:opacity-40`}
            >
              {playing && !effectiveReduce ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {playing ? 'Tạm dừng' : 'Chạy'}
            </button>
          )}

          <button
            type="button"
            onClick={handleLocalReset}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border ${
              isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
            }`}
            title="Đặt lại mô phỏng sinh học"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Đặt lại
          </button>
        </div>
      </div>

      {/* Main Stage */}
      <div ref={viewport.containerRef} className="relative h-[350px] sm:h-[390px] w-full">
        {is3D ? (
          contextLost ? (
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
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-emerald-600"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Khởi động lại khung hình 3D
              </button>
            </div>
          ) : (
            <Canvas
              key={canvasKey}
              frameloop={viewport.frameloop}
              camera={{ position: [0, 0.8, 5.2], fov: 46 }}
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
              <ambientLight intensity={0.75} />
              <directionalLight position={[5, 6, 6]} intensity={1.2} />
              <pointLight position={[-5, -4, -3]} intensity={0.55} color="#10b981" />
              {mode === 'cell' ? (
                <Cell3DScene
                  isProkaryote={isProkaryote}
                  selectedId={selectedOrgId}
                  onSelect={(id) => {
                    setSelectedOrgId(id);
                    onEngineEvent?.('organelle_selected', { id });
                  }}
                  autoSpin={autoSpin}
                  reduceMotion={effectiveReduce}
                />
              ) : (
                <Dna3DScene
                  unzipProgress={effectiveUnzip}
                  autoSpin={autoSpin}
                  reduceMotion={effectiveReduce}
                />
              )}
              <OrbitControls enableDamping={!effectiveReduce} minDistance={2.8} maxDistance={10} />
            </Canvas>
          )
        ) : (
          <canvas ref={viewport.canvasRef} className="w-full h-full block" />
        )}
      </div>

      {/* Bottom Interactive Inspector Strip */}
      <div
        className={`px-3 py-2.5 border-t text-xs ${
          isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
        }`}
      >
        {mode === 'cell' && selectedOrg && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap gap-1">
              {activeOrganelles.map((org) => (
                <button
                  key={org.id}
                  type="button"
                  onClick={() => setSelectedOrgId(org.id)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                    selectedOrgId === org.id
                      ? 'border-emerald-500 bg-emerald-500/20 text-emerald-400 font-semibold'
                      : isDark
                        ? 'border-slate-700 text-slate-300'
                        : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  {org.name}
                </button>
              ))}
            </div>
            <p className="text-[11px] opacity-85">
              <strong className="text-emerald-500">{selectedOrg.name}:</strong> {selectedOrg.desc}
            </p>
          </div>
        )}

        {mode === 'dna' && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-3">
              <span className="font-semibold whitespace-nowrap">
                Tiến trình tháo xoắn / phiên mã: {Math.round(effectiveUnzip * 100)}%
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={effectiveUnzip}
                onChange={(e) => setUnzipProgress(Number(e.target.value))}
                className="flex-1 accent-emerald-500"
              />
            </div>
            <div className="flex flex-wrap gap-3 font-mono text-[11px]">
              <span>mRNA (5&apos;→3&apos;): <strong className="text-amber-400">{codonInfo.mrna_5_3}</strong></span>
              <span>GC%: <strong className="text-sky-400">{codonInfo.gc_percent}%</strong></span>
              <span>Liên kết H: <strong className="text-emerald-400">{codonInfo.hydrogen_bonds}</strong></span>
            </div>
          </div>
        )}

        {mode === 'mitosis' && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-emerald-500 whitespace-nowrap">
                {MITOSIS_PHASES[mitosisIdx].name}
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={effectiveMitosis}
                onChange={(e) => {
                  setPlaying(false);
                  setMitosisProgress(Number(e.target.value));
                }}
                className="flex-1 accent-emerald-500"
              />
            </div>
            <p className="text-[11px] opacity-85">{MITOSIS_PHASES[mitosisIdx].desc}</p>
          </div>
        )}

        {mode === 'circulation' && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span>
              <strong className="text-rose-400">Đỏ:</strong> Máu giàu O₂ (Động mạch chủ) ·{' '}
              <strong className="text-blue-400">Xanh:</strong> Máu giàu CO₂ (Động mạch phổi)
            </span>
            <span className="font-mono font-semibold text-emerald-400">
              Cung lượng tim ≈ {((bpm * 70) / 1000).toFixed(1)} L/phút
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

export default BioCellAnatomy3DEngine;
