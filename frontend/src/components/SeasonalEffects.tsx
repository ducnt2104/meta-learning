import { useEffect, useRef } from 'react';
import { useTheme } from '@/contexts/ThemeContext';

interface Particle {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  phase: number;
  rot: number;
  vrot: number;
  color: string;
}

export function SeasonalEffects() {
  const { settings, isDark } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { themePack, reduceMotion } = settings;

  const active = (themePack === 'xmas' || themePack === 'tet') && !reduceMotion;

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);
    let rafId = 0;

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };

    const count = themePack === 'xmas' ? 34 : 26;
    const tetColors = ['#f59e0b', '#fbbf24', '#f472b6', '#fda4af'];
    const snowColor = isDark ? 'rgba(241, 245, 249, 0.55)' : 'rgba(148, 163, 184, 0.45)';

    const particles: Particle[] = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: themePack === 'xmas' ? 1.8 + Math.random() * 2.6 : 3 + Math.random() * 3.5,
      vx: -0.35 + Math.random() * 0.7,
      vy: themePack === 'xmas' ? 0.55 + Math.random() * 0.9 : 0.45 + Math.random() * 0.75,
      phase: Math.random() * Math.PI * 2,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.03,
      color: themePack === 'xmas' ? snowColor : tetColors[Math.floor(Math.random() * tetColors.length)],
    }));

    const render = () => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      ctx.clearRect(0, 0, width, height);

      for (const p of particles) {
        p.phase += 0.015;
        p.x += p.vx + Math.sin(p.phase) * 0.35;
        p.y += p.vy;
        p.rot += p.vrot;

        if (p.y > height + 12) {
          p.y = -12;
          p.x = Math.random() * width;
        }
        if (p.x < -12) p.x = width + 12;
        if (p.x > width + 12) p.x = -12;

        if (themePack === 'xmas') {
          ctx.beginPath();
          ctx.fillStyle = p.color;
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Soft mai/dao petal ellipse
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.globalAlpha = isDark ? 0.55 : 0.45;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r, p.r * 0.58, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
      rafId = requestAnimationFrame(render);
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId) {
        rafId = requestAnimationFrame(render);
      }
    };

    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibility);
    if (!document.hidden) {
      rafId = requestAnimationFrame(render);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [active, themePack, isDark]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-no-print="true"
      className="seasonal-canvas pointer-events-none fixed inset-0 z-10 h-full w-full"
    />
  );
}
