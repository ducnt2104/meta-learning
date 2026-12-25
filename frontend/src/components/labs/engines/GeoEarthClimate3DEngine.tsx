import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { CloudRain, Globe2, Mountain, Pause, Play, RotateCcw, Waves } from 'lucide-react';
import type { LabEngineProps } from '@/labs-catalog/types';
import { simComputeSync } from '@/labs-catalog/wasmBridge';
import {
  attachWebGLContextLossGuard,
  useCanvasViewport,
  type CanvasFrameInfo,
} from '@/hooks/useCanvasViewport';
import { clamp, safeAcos, safeDiv, safeMod, safeTanDeg } from '../labMath';

type GeoViewMode = 'globe_solar' | 'globe_tectonics' | 'globe_tides' | 'terrain_monsoon';

function pickParam(params: Record<string, number>, keys: string[], fallback: number): number {
  for (const k of keys) {
    const v = params[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return fallback;
}

/** Procedural CanvasTexture for crisp zero-network-dependency Earth globe */
function createEarthTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Deep ocean gradient
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#0f3d6e');
    grad.addColorStop(0.5, '#0369a1');
    grad.addColorStop(1, '#0f3d6e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Latitude / Longitude graticule
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= 512; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    for (let y = 0; y <= 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }

    // Stylized Continents
    ctx.fillStyle = '#22c55e';
    const blobs: Array<[number, number, number, number]> = [
      [115, 78, 55, 34], // North America
      [148, 165, 28, 44], // South America
      [272, 74, 38, 22], // Europe
      [282, 134, 34, 42], // Africa
      [365, 86, 68, 36], // Asia (incl. Vietnam)
      [412, 174, 30, 20], // Australia
    ];
    blobs.forEach(([x, y, rx, ry]) => {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0.15, 0, Math.PI * 2);
      ctx.fill();
    });

    // Polar Ice Caps
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 0, 512, 16);
    ctx.fillRect(0, 240, 512, 16);

    // Equator highlight
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 128);
    ctx.lineTo(512, 128);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function EarthGlobeScene({
  mode,
  tiltDeg,
  latDeg,
  dayOfYear,
  moonPhaseDeg,
  autoSpin,
  reduceMotion,
}: {
  mode: GeoViewMode;
  tiltDeg: number;
  latDeg: number;
  dayOfYear: number;
  moonPhaseDeg: number;
  autoSpin: boolean;
  reduceMotion: boolean;
}) {
  const spinRef = useRef<THREE.Group>(null);
  const texture = useMemo(() => createEarthTexture(), []);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  useFrame((_, dt) => {
    if (spinRef.current && autoSpin && !reduceMotion) {
      spinRef.current.rotation.y += dt * 0.25;
    }
  });

  // Solar declination drives sunlight direction for authentic seasonal terminator
  const declRad = ((tiltDeg * Math.sin((2 * Math.PI * (dayOfYear - 81)) / 365)) * Math.PI) / 180;
  const sunPos: [number, number, number] = [Math.cos(declRad) * 8, Math.sin(declRad) * 8, 2.2];

  // Latitude parallel ring on Earth sphere (radius 1.62)
  const latRingPoints = useMemo(() => {
    const phi = (latDeg * Math.PI) / 180;
    const r = 1.63 * Math.cos(phi);
    const y = 1.63 * Math.sin(phi);
    const pts: Array<[number, number, number]> = [];
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      pts.push([Math.cos(a) * r, y, Math.sin(a) * r]);
    }
    return pts;
  }, [latDeg]);

  // Tectonic plate boundary arcs (Ring of Fire + Mid-Atlantic Ridge)
  const plateArcs = useMemo(() => {
    const arc = (lonStart: number, lonEnd: number, latAmp: number) => {
      const pts: Array<[number, number, number]> = [];
      for (let i = 0; i <= 32; i++) {
        const u = i / 32;
        const lon = ((lonStart + u * (lonEnd - lonStart)) * Math.PI) / 180;
        const lat = (Math.sin(u * Math.PI) * latAmp * Math.PI) / 180;
        const r = 1.65;
        pts.push([r * Math.cos(lat) * Math.cos(lon), r * Math.sin(lat), r * Math.cos(lat) * Math.sin(lon)]);
      }
      return pts;
    };
    return [
      arc(-35, -20, 62), // Mid-Atlantic divergent ridge
      arc(110, 240, 52), // Pacific Ring of Fire convergent arc
      arc(65, 115, 34), // Himalaya collision belt
    ];
  }, []);

  const moonRad = (moonPhaseDeg * Math.PI) / 180;
  const moonPos: [number, number, number] = [Math.cos(moonRad) * 3.3, 0.25, Math.sin(moonRad) * 3.3];

  return (
    <group>
      <ambientLight intensity={0.28} />
      <directionalLight position={sunPos} intensity={2.1} color="#fef3c7" />

      {/* Axial Tilt Group */}
      <group rotation={[0, 0, (-tiltDeg * Math.PI) / 180]}>
        {/* North-South Axis Rod */}
        <Line points={[[0, -2.3, 0], [0, 2.3, 0]]} color="#facc15" lineWidth={2} />

        <group ref={spinRef}>
          <mesh>
            <sphereGeometry args={[1.6, 40, 40]} />
            <meshStandardMaterial map={texture} roughness={0.65} metalness={0.05} />
          </mesh>

          {/* User Latitude Parallel Highlight */}
          <Line points={latRingPoints} color="#f43f5e" lineWidth={2.5} />

          {/* Tectonic Plate Boundary Arcs */}
          {mode === 'globe_tectonics' &&
            plateArcs.map((pts, i) => (
              <Line
                key={i}
                points={pts}
                color={i === 0 ? '#38bdf8' : '#ef4444'}
                lineWidth={3}
              />
            ))}
        </group>
      </group>

      {/* Tidal Bulge Shell & Orbiting Moon */}
      {mode === 'globe_tides' && (
        <group>
          <mesh rotation={[0, -moonRad, 0]} scale={[1.22, 0.96, 0.96]}>
            <sphereGeometry args={[1.64, 32, 32]} />
            <meshStandardMaterial
              color="#38bdf8"
              transparent
              opacity={0.28}
              roughness={0.15}
              depthWrite={false}
            />
          </mesh>
          <mesh position={moonPos}>
            <sphereGeometry args={[0.32, 24, 24]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.8} />
          </mesh>
        </group>
      )}
    </group>
  );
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

export const GeoEarthClimate3DEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  setParam,
  reduceMotion,
  isDark,
}) => {
  const initialMode: GeoViewMode = useMemo(() => {
    const s = `${item.scene} ${item.title}`.toLowerCase();
    if (s.includes('tectonic') || s.includes('mảng') || s.includes('động đất') || s.includes('núi lửa')) {
      return 'globe_tectonics';
    }
    if (s.includes('tide') || s.includes('thủy triều')) {
      return 'globe_tides';
    }
    if (
      s.includes('terrain') ||
      s.includes('climate') ||
      s.includes('koppen') ||
      s.includes('phơn') ||
      s.includes('gió mùa') ||
      s.includes('khí hậu') ||
      s.includes('vn_regions') ||
      s.includes('địa hình')
    ) {
      return 'terrain_monsoon';
    }
    return 'globe_solar';
  }, [item.scene, item.title]);

  const [mode, setMode] = useState<GeoViewMode>(initialMode);
  const [autoSpin, setAutoSpin] = useState(!reduceMotion);
  const [terrainPlaying, setTerrainPlaying] = useState(!reduceMotion);
  const [contextLost, setContextLost] = useState(false);
  const [canvasKey, setCanvasKey] = useState(0);
  const contextCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      contextCleanupRef.current?.();
      contextCleanupRef.current = null;
    };
  }, []);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const latDeg = clamp(pickParam(params, ['latitude_deg', 'lat', 'latitude', 'phi'], 21), -85, 85);
  const dayOfYear = clamp(pickParam(params, ['day_of_year', 'day', 'doy', 'ngay'], 172), 1, 365);
  const tiltDeg = clamp(pickParam(params, ['axial_tilt_deg', 'tilt', 'obliquity'], 23.44), 0, 45);
  const moonPhaseDeg = safeMod(pickParam(params, ['moon_phase_deg', 'moon_phase', 'phase_deg', 'angle'], 0), 360);
  const elevM = clamp(pickParam(params, ['elevation_m', 'elev', 'height', 'altitude', 'h'], 2200), 200, 4500);
  const monsoonStrength = clamp(pickParam(params, ['monsoon_strength', 'monsoon', 'wind', 'humidity'], 0.9), 0.1, 1.8);

  const solarMetrics = useMemo(() => {
    const wasm = simComputeSync<{
      declination_deg: number;
      noon_altitude_deg: number;
      day_length_hours: number;
    }>('geo_earth_models', {
      mode: 'solar',
      latitude_deg: latDeg,
      day_of_year: dayOfYear,
      axial_tilt_deg: tiltDeg,
    });
    if (wasm && Number.isFinite(wasm.day_length_hours)) return wasm;
    const decl = tiltDeg * Math.sin((2 * Math.PI * (dayOfYear - 81)) / 365);
    const cosH = clamp(-safeTanDeg(latDeg) * safeTanDeg(decl), -1, 1);
    const dayH = safeDiv(2 * ((safeAcos(cosH) * 180) / Math.PI), 15, 12);
    const noonAlt = clamp(90 - Math.abs(latDeg - decl), 0, 90);
    return {
      declination_deg: Number(decl.toFixed(2)),
      noon_altitude_deg: Number(noonAlt.toFixed(1)),
      day_length_hours: Number(dayH.toFixed(2)),
    };
  }, [latDeg, dayOfYear, tiltDeg]);

  const climateMetrics = useMemo(() => {
    const wasm = simComputeSync<{
      mean_temp_c: number;
      annual_precip_mm: number;
      koppen_zone: string;
    }>('geo_earth_models', {
      mode: 'climate',
      latitude_deg: latDeg,
      elevation_m: elevM * 0.25,
      monsoon_strength: monsoonStrength,
    });
    if (wasm && wasm.koppen_zone) return wasm;
    return {
      mean_temp_c: Number((27.5 - 0.56 * Math.abs(latDeg) - ((elevM * 0.25) / 1000) * 6.5).toFixed(1)),
      annual_precip_mm: Math.round(1450 * monsoonStrength),
      koppen_zone: 'Aw/Am (Nhiệt đới gió mùa)',
    };
  }, [latDeg, elevM, monsoonStrength]);

  // 2D Terrain Cross-Section & Foehn / Monsoon Airflow managed by useCanvasViewport
  const drawTerrainFrame = useCallback(
    (ctx: CanvasRenderingContext2D, frame: CanvasFrameInfo) => {
      if (mode !== 'terrain_monsoon') return;
      const W = Math.max(320, frame.width);
      const H = Math.max(300, frame.height);
      const t = frame.time;

      const sky = ctx.createLinearGradient(0, 0, W, 0);
      sky.addColorStop(0, isDark ? '#082f49' : '#bae6fd');
      sky.addColorStop(0.55, isDark ? '#0f172a' : '#e0f2fe');
      sky.addColorStop(1, isDark ? '#451a03' : '#fef3c7');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      const groundY = H - 46;
      const peakX = W * 0.52;
      const peakH = Math.min(H * 0.58, 70 + safeDiv(elevM, 4500, 0.5) * 140);
      const peakY = groundY - peakH;

      ctx.fillStyle = '#0284c7';
      ctx.fillRect(0, groundY - 8, W * 0.16, 54);

      ctx.fillStyle = isDark ? '#334155' : '#78716c';
      ctx.beginPath();
      ctx.moveTo(W * 0.14, groundY + 46);
      ctx.lineTo(W * 0.14, groundY);
      ctx.quadraticCurveTo(W * 0.34, groundY - peakH * 0.35, peakX, peakY);
      ctx.quadraticCurveTo(W * 0.7, groundY - peakH * 0.35, W * 0.88, groundY);
      ctx.lineTo(W, groundY);
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();

      for (let i = 0; i < 6; i++) {
        const u = safeMod(i / 6 + t * 0.25 * monsoonStrength, 1);
        const ax = W * 0.08 + u * (W * 0.84);
        let ay = groundY - 26;
        if (ax < peakX) {
          const frac = clamp(safeDiv(ax - W * 0.14, peakX - W * 0.14, 0), 0, 1);
          ay = groundY - 26 - frac * (peakH + 14);
        } else {
          const frac = clamp(safeDiv(ax - peakX, W * 0.88 - peakX, 0), 0, 1);
          ay = peakY - 22 + frac * (peakH + 8);
        }

        const isWindward = ax < peakX;
        ctx.fillStyle = isWindward ? '#38bdf8' : '#f97316';
        ctx.beginPath();
        ctx.arc(ax, ay, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }

      const cloudCx = peakX - 66;
      const cloudCy = peakY - 12;
      ctx.fillStyle = isDark ? 'rgba(148,163,184,0.85)' : 'rgba(241,245,249,0.92)';
      [
        [-28, 8, 22],
        [0, 0, 28],
        [28, 10, 22],
      ].forEach(([dx, dy, r]) => {
        ctx.beginPath();
        ctx.arc(cloudCx + dx, cloudCy + dy, r, 0, Math.PI * 2);
        ctx.fill();
      });

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.6;
      for (let r = 0; r < 9; r++) {
        const rx = cloudCx - 36 + r * 9;
        const dropOff = safeMod(t * 70 + r * 17, 44);
        ctx.beginPath();
        ctx.moveTo(rx, cloudCy + 26 + dropOff);
        ctx.lineTo(rx - 3, cloudCy + 35 + dropOff);
        ctx.stroke();
      }

      const tSea = 28;
      const tPeak = tSea - (elevM / 100) * 0.6;
      const tLee = tPeak + (elevM / 100) * 1.0;

      ctx.fillStyle = isDark ? '#f8fafc' : '#0f172a';
      ctx.font = '700 11px ui-sans-serif, system-ui';
      ctx.fillText(`Đón gió ẩm: ${tSea.toFixed(1)}°C`, 16, groundY - 24);
      ctx.fillText(`Đỉnh ${Math.round(elevM)}m: ${tPeak.toFixed(1)}°C`, peakX - 52, Math.max(20, peakY - 34));
      ctx.fillStyle = '#f97316';
      ctx.fillText(`Khuất gió (Phơn): ${tLee.toFixed(1)}°C`, W - 155, groundY - 24);

      ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
      ctx.font = '10px ui-monospace, monospace';
      ctx.fillText('−0.6°C / 100m (ẩm)', W * 0.2, H - 14);
      ctx.fillText('+1.0°C / 100m (khô nóng)', W * 0.66, H - 14);
    },
    [mode, isDark, elevM, monsoonStrength],
  );

  const isTerrain = mode === 'terrain_monsoon';
  const viewport = useCanvasViewport({
    playing: !reduceMotion && (isTerrain ? terrainPlaying : autoSpin && !contextLost),
    defaultWidth: 640,
    defaultHeight: 370,
    onFrame: isTerrain ? drawTerrainFrame : undefined,
  });
  const effectiveReduce = reduceMotion || viewport.effectiveReducedMotion;

  useEffect(() => {
    if (isTerrain) {
      viewport.redraw();
    }
  }, [isTerrain, drawTerrainFrame, viewport.redraw]);

  const handleLocalReset = () => {
    setMode(initialMode);
    setAutoSpin(!effectiveReduce);
    setTerrainPlaying(!effectiveReduce);
    setContextLost(false);
    setCanvasKey((k) => k + 1);
    for (const p of item.preset_params) {
      setParam(p.key, p.default);
    }
    viewport.resetClock();
  };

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
              ['globe_solar', 'Địa cầu & Mùa', Globe2],
              ['globe_tectonics', 'Kiến tạo mảng', Mountain],
              ['globe_tides', 'Thủy triều', Waves],
              ['terrain_monsoon', 'Mặt cắt & Gió Phơn', CloudRain],
            ] as const
          ).map(([m, label, Icon]) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium ${
                mode === m
                  ? 'bg-lime-500 text-slate-950 font-semibold'
                  : isDark
                    ? 'bg-slate-800 text-slate-300'
                    : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {isTerrain ? (
            <button
              type="button"
              onClick={() => setTerrainPlaying((p) => !p)}
              disabled={effectiveReduce}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border ${
                isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
              } disabled:opacity-40`}
            >
              {terrainPlaying && !effectiveReduce ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {terrainPlaying ? 'Tạm dừng' : 'Chạy gió'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAutoSpin((s) => !s)}
              disabled={effectiveReduce}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border ${
                isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
              } disabled:opacity-40`}
            >
              {autoSpin && !effectiveReduce ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {autoSpin ? 'Dừng quay' : 'Tự quay'}
            </button>
          )}
          <button
            type="button"
            onClick={handleLocalReset}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border ${
              isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
            }`}
            title="Đặt lại mô phỏng Địa lí"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Đặt lại
          </button>
        </div>
      </div>

      {/* Main 3D Globe or 2D Terrain Stage */}
      <div ref={viewport.containerRef} className="relative h-[350px] sm:h-[385px] w-full">
        {isTerrain ? (
          <canvas ref={viewport.canvasRef} className="w-full h-full block" />
        ) : contextLost ? (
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-lime-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-lime-600"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Khởi động lại Địa cầu 3D
            </button>
          </div>
        ) : (
          <Canvas
            key={canvasKey}
            frameloop={viewport.frameloop}
            camera={{ position: [0, 1.4, 5.2], fov: 44 }}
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
            <color attach="background" args={[isDark ? '#020617' : '#0f172a']} />
            <EarthGlobeScene
              mode={mode}
              tiltDeg={tiltDeg}
              latDeg={latDeg}
              dayOfYear={dayOfYear}
              moonPhaseDeg={moonPhaseDeg}
              autoSpin={autoSpin}
              reduceMotion={effectiveReduce}
            />
            <OrbitControls enableDamping={!effectiveReduce} minDistance={2.8} maxDistance={9} />
          </Canvas>
        )}
      </div>

      {/* Geo Telemetry Footer */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-t text-xs font-mono ${
          isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
        }`}
      >
        {mode === 'terrain_monsoon' ? (
          <>
            <span>Đới khí hậu: <strong className="text-lime-500">{climateMetrics.koppen_zone}</strong></span>
            <span>T_tb: {climateMetrics.mean_temp_c}°C · Mưa năm: {climateMetrics.annual_precip_mm} mm</span>
          </>
        ) : (
          <>
            <span>Vĩ độ: {latDeg.toFixed(1)}° · Nghiêng trục: {tiltDeg.toFixed(1)}°</span>
            <span className="text-amber-400">
              Góc nhập xạ trưa: {solarMetrics.noon_altitude_deg}° · Độ dài ngày: {solarMetrics.day_length_hours}h
            </span>
          </>
        )}
      </div>
    </div>
  );
};

export default GeoEarthClimate3DEngine;
