import React, { useEffect, useRef } from 'react';
import {
  CANONICAL_THEME_BACKDROP_PRESETS,
  getAnimatedThemeById,
  type AnimatedThemeConfig,
} from '@/catalog';
import {
  isPhase2ItemId,
  resolvePhase2VisualMeta,
  subscribePhase2Expansion,
} from '@/catalog/phase2ExpansionLoader';
import type { EffectIntensity } from '@/catalog/types';

export interface AnimatedThemeCanvasProps {
  /** Canonical theme id (e.g. 'cyberpunk', 'sakura', 'nebula', 'tet', 'xmas', 'glass-ice'). */
  themeId?: string | null;
  /** Optional explicit animated theme overlay item id from ANIMATED_THEMES_CATALOG. */
  animatedThemeId?: string | null;
  reduceMotion?: boolean;
  lowSpecMode?: boolean;
  intensity?: EffectIntensity;
  className?: string;
}

interface BackdropParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  rot: number;
  vrot: number;
  colorIdx: number;
}

function resolveBackdropConfig(
  themeId?: string | null,
  animatedThemeId?: string | null,
): AnimatedThemeConfig | null {
  if (animatedThemeId) {
    const explicit = getAnimatedThemeById(animatedThemeId);
    if (explicit) return explicit.config;
    if (isPhase2ItemId(animatedThemeId)) {
      const meta = resolvePhase2VisualMeta(animatedThemeId);
      const modeMap: Record<string, AnimatedThemeConfig['mode']> = {
        galaxy: 'nebula',
        cyberpunk: 'synthgrid',
        nature: 'sakura',
        ocean: 'bubbles',
        fire: 'embers',
        crystal: 'prism',
        retro: 'starfield',
        anime: 'fireflies',
        minimal: 'aurora',
        classic: 'aurora',
      };
      return {
        mode: modeMap[meta.style] ?? 'aurora',
        palette: meta.colors,
        density: 0.78,
        speed: 0.95,
        opacity: 0.42,
        reducedMotionFallback: `linear-gradient(135deg, ${meta.colors[0]}33, ${meta.colors[1]}22, ${meta.colors[2]}22)`,
      };
    }
  }
  if (themeId && CANONICAL_THEME_BACKDROP_PRESETS[themeId]) {
    return CANONICAL_THEME_BACKDROP_PRESETS[themeId];
  }
  return null;
}

/**
 * Lightweight 60FPS GPU-composited Canvas2D Animated Theme Backdrop.
 * - Automatically pauses on `document.hidden`
 * - Strictly disables rAF loop and renders zero-cost static gradient fallback under `reduceMotion` / `lowSpecMode`
 */
export const AnimatedThemeCanvas: React.FC<AnimatedThemeCanvasProps> = ({
  themeId,
  animatedThemeId,
  reduceMotion = false,
  lowSpecMode = false,
  intensity = 'normal',
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [, setExpansionRev] = React.useState(0);
  useEffect(() => subscribePhase2Expansion(() => setExpansionRev((r) => r + 1)), []);
  const config = resolveBackdropConfig(themeId, animatedThemeId);

  const staticOnly = reduceMotion || lowSpecMode || intensity === 'off';

  useEffect(() => {
    if (!config || staticOnly) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const scaleMult = intensity === 'low' ? 0.45 : intensity === 'max' ? 1.15 : 0.8;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    let width = window.innerWidth;
    let height = window.innerHeight;
    let rafId = 0;
    let time = 0;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const baseCount = Math.max(14, Math.round(42 * config.density * scaleMult));
    const particles: BackdropParticle[] = Array.from({ length: baseCount }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.65 * config.speed,
      vy: (0.25 + Math.random() * 0.75) * config.speed,
      size: 1.8 + Math.random() * 4.2,
      phase: Math.random() * Math.PI * 2,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.028,
      colorIdx: idx % 3,
    }));

    let meteor = {
      active: false,
      x: 0,
      y: 0,
      vx: -9,
      vy: 4.5,
      life: 0,
      cooldown: 110,
    };

    const draw = () => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      time += 0.014 * config.speed;
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.globalAlpha = Math.min(0.6, config.opacity * (intensity === 'low' ? 0.65 : 1));

      const [c0, c1, c2] = config.palette;

      if (config.mode === 'aurora' || config.mode === 'prism') {
        for (let band = 0; band < 3; band += 1) {
          const grad = ctx.createLinearGradient(0, height * 0.1, width, height * 0.65);
          grad.addColorStop(0, band === 0 ? c0 : band === 1 ? c1 : c2);
          grad.addColorStop(0.5, band === 1 ? c2 : c1);
          grad.addColorStop(1, 'transparent');
          ctx.fillStyle = grad;
          ctx.beginPath();
          const baseY = height * (0.18 + band * 0.14);
          ctx.moveTo(0, baseY);
          for (let x = 0; x <= width; x += 64) {
            const wave =
              Math.sin(x * 0.0035 + time * (1 + band * 0.25) + band) * 38 +
              Math.cos(x * 0.007 - time * 0.7) * 18;
            ctx.lineTo(x, baseY + wave);
          }
          ctx.lineTo(width, baseY + 130);
          ctx.lineTo(0, baseY + 130);
          ctx.closePath();
          ctx.fill();
        }
      } else if (config.mode === 'synthgrid') {
        const horizon = height * 0.58;
        const glow = ctx.createRadialGradient(width * 0.5, horizon, 10, width * 0.5, horizon, width * 0.45);
        glow.addColorStop(0, c1);
        glow.addColorStop(0.5, c0);
        glow.addColorStop(1, 'transparent');
        ctx.fillStyle = glow;
        ctx.fillRect(0, horizon - 180, width, 240);

        ctx.strokeStyle = c0;
        ctx.lineWidth = 1;
        const spacing = 48;
        const offset = (time * 32) % spacing;
        for (let i = 0; i < 12; i += 1) {
          const y = horizon + Math.pow((i * spacing + offset) / (12 * spacing), 1.6) * (height - horizon);
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
        }
        for (let k = -8; k <= 8; k += 1) {
          ctx.beginPath();
          ctx.moveTo(width * 0.5 + k * 24, horizon);
          ctx.lineTo(width * 0.5 + k * 145, height);
          ctx.stroke();
        }
      } else if (config.mode === 'nebula' || config.mode === 'starfield' || config.mode === 'meteors') {
        if (config.mode === 'nebula') {
          const g1 = ctx.createRadialGradient(
            width * (0.28 + Math.sin(time * 0.25) * 0.05),
            height * 0.3,
            20,
            width * 0.3,
            height * 0.35,
            Math.max(width, height) * 0.42,
          );
          g1.addColorStop(0, c0);
          g1.addColorStop(0.55, c1);
          g1.addColorStop(1, 'transparent');
          ctx.fillStyle = g1;
          ctx.fillRect(0, 0, width, height);
        }

        for (const p of particles) {
          p.phase += 0.03;
          const alpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(p.phase));
          ctx.fillStyle = config.palette[p.colorIdx];
          ctx.globalAlpha = config.opacity * alpha;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.55, 0, Math.PI * 2);
          ctx.fill();
        }

        // Occasional diagonal shooting meteor
        if (!meteor.active) {
          meteor.cooldown -= 1;
          if (meteor.cooldown <= 0) {
            meteor = {
              active: true,
              x: width * (0.45 + Math.random() * 0.5),
              y: height * (0.05 + Math.random() * 0.25),
              vx: -(8 + Math.random() * 4),
              vy: 3.5 + Math.random() * 2.5,
              life: 32,
              cooldown: 160 + Math.floor(Math.random() * 140),
            };
          }
        } else {
          ctx.strokeStyle = c2;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(meteor.x, meteor.y);
          ctx.lineTo(meteor.x - meteor.vx * 5, meteor.y - meteor.vy * 5);
          ctx.stroke();
          meteor.x += meteor.vx;
          meteor.y += meteor.vy;
          meteor.life -= 1;
          if (meteor.life <= 0) meteor.active = false;
        }
      } else if (config.mode === 'bubbles') {
        // Liquid Glass soft refractive caustic orbs
        for (const p of particles) {
          p.y -= p.vy * 0.55;
          p.x += Math.sin(time + p.phase) * 0.4;
          if (p.y < -30) {
            p.y = height + 30;
            p.x = Math.random() * width;
          }
          const r = p.size * 4.2;
          const orb = ctx.createRadialGradient(p.x - r * 0.3, p.y - r * 0.3, 1, p.x, p.y, r);
          orb.addColorStop(0, '#FFFFFF');
          orb.addColorStop(0.45, config.palette[p.colorIdx]);
          orb.addColorStop(1, 'transparent');
          ctx.fillStyle = orb;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (config.mode === 'sakura') {
        for (const p of particles) {
          p.phase += 0.02;
          p.x += p.vx + Math.sin(p.phase) * 0.55;
          p.y += p.vy;
          p.rot += p.vrot;
          if (p.y > height + 16) {
            p.y = -16;
            p.x = Math.random() * width;
          }
          if (p.x < -16) p.x = width + 16;
          if (p.x > width + 16) p.x = -16;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = config.palette[p.colorIdx];
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size * 1.35, p.size * 0.72, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else {
        // Snow / Embers / Fireflies / Ink Wash ambient drift
        const rise = config.mode === 'embers' || config.mode === 'fireflies';
        for (const p of particles) {
          p.phase += 0.025;
          p.x += Math.sin(p.phase) * 0.45 + p.vx;
          p.y += rise ? -p.vy * 0.65 : p.vy * 0.85;
          if (rise && p.y < -14) {
            p.y = height + 14;
            p.x = Math.random() * width;
          } else if (!rise && p.y > height + 14) {
            p.y = -14;
            p.x = Math.random() * width;
          }
          ctx.fillStyle = config.palette[p.colorIdx];
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (config.mode === 'fireflies' ? 0.9 : 0.75), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(draw);
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    if (!document.hidden) {
      rafId = window.requestAnimationFrame(draw);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [config, staticOnly, intensity]);

  if (!config) return null;

  if (staticOnly) {
    return (
      <div
        aria-hidden="true"
        data-no-print="true"
        className={`pointer-events-none fixed inset-0 z-0 select-none ${className}`}
        style={{ backgroundImage: config.reducedMotionFallback }}
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-no-print="true"
      className={`pointer-events-none fixed inset-0 z-0 h-full w-full select-none will-change-transform ${className}`}
    />
  );
};

export default AnimatedThemeCanvas;
