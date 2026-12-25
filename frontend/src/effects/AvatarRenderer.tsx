import React, { useEffect, useId, useState } from 'react';
import {
  AVATARS_CATALOG,
  AVATAR_FRAMES_CATALOG,
  BADGES_CATALOG,
  TITLES_CATALOG,
  getAvatarById,
  getAvatarFrameById,
  getBadgeById,
  getTitleById,
} from '../catalog';
import {
  isPhase2ItemId,
  resolvePhase2VisualMeta,
  subscribePhase2Expansion,
} from '../catalog/phase2ExpansionLoader';
import type {
  AvatarAccessory,
  AvatarArchetype,
  AvatarConfig,
  AvatarEyeStyle,
  AvatarFrameConfig,
  AvatarFrameStyle,
  BadgeConfig,
  BadgeGlyph,
  BadgeShape,
  TitleConfig,
  TitleStyle,
} from '../catalog/types';
import './effects.css';

function usePhase2CatalogSync(enabled: boolean): void {
  const [, setRev] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    return subscribePhase2Expansion(() => setRev((r) => r + 1));
  }, [enabled]);
}

function hashId(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const P2_AVATAR_ARCHETYPES: AvatarArchetype[] = [
  'cyberpunk',
  'astronaut',
  'mythic',
  'mecha',
  'neon_abstract',
  'scholar',
  'chibi',
  'geometric',
];
const P2_FRAME_STYLES: AvatarFrameStyle[] = [
  'energy_ring',
  'crystal_hex',
  'aurora_band',
  'nebula_halo',
  'hologram_glitch',
  'electric_arc',
  'fire_crown',
  'royal_gold',
];
const P2_BADGE_SHAPES: BadgeShape[] = [
  'shield',
  'crown',
  'crystal',
  'hex',
  'star',
  'laurel',
  'orb',
  'crest',
];
const P2_BADGE_GLYPHS: BadgeGlyph[] = [
  'spark',
  'diamond',
  'planet',
  'bolt',
  'flame',
  'atom',
  'prism',
  'trophy',
  'lotus',
  'phoenix',
];
const P2_TITLE_STYLES: Record<string, TitleStyle> = {
  galaxy: 'aurora',
  cyberpunk: 'glitch',
  fire: 'fire',
  crystal: 'ice',
  ocean: 'aurora',
  classic: 'royal',
  nature: 'gradient',
  anime: 'holographic',
  retro: 'neon',
  minimal: 'metallic',
};
const P2_TITLE_ICONS: Record<string, string> = {
  galaxy: '🌌',
  cyberpunk: '⚡',
  fire: '🔥',
  crystal: '💎',
  ocean: '🌊',
  classic: '👑',
  nature: '🌿',
  anime: '✨',
  retro: '🕹️',
  minimal: '✦',
};

function resolveAvatarConfig(avatarId?: string | null): AvatarConfig {
  const legacy = getAvatarById(avatarId);
  if (legacy) return legacy.config;
  if (avatarId && isPhase2ItemId(avatarId)) {
    const meta = resolvePhase2VisualMeta(avatarId);
    const h = hashId(avatarId);
    return {
      archetype: P2_AVATAR_ARCHETYPES[h % P2_AVATAR_ARCHETYPES.length],
      bgColors: [meta.colors[0], meta.colors[1]],
      skinOrCore: '#FDE6D2',
      accent: meta.colors[2],
      hairOrCrown: meta.colors[1],
      accessory: h % 3 === 0 ? 'halo' : h % 3 === 1 ? 'crown' : 'visor',
      eyeStyle: meta.style === 'cyberpunk' ? 'cyber' : meta.style === 'galaxy' ? 'star' : 'bright',
      seed: 600 + (h % 300),
    };
  }
  return AVATARS_CATALOG[0].config;
}

function resolveFrameConfig(frameId?: string | null): AvatarFrameConfig {
  const legacy = getAvatarFrameById(frameId);
  if (legacy) return legacy.config;
  if (frameId && isPhase2ItemId(frameId)) {
    const meta = resolvePhase2VisualMeta(frameId);
    const h = hashId(frameId);
    return {
      frameStyle: P2_FRAME_STYLES[h % P2_FRAME_STYLES.length],
      colors: [meta.colors[0], meta.colors[1], meta.colors[2]],
      speed: 1.15,
      glow: 0.72,
    };
  }
  return AVATAR_FRAMES_CATALOG[0].config;
}

function resolveBadgeView(badgeId?: string | null): { name: string; config: BadgeConfig } {
  const legacy = getBadgeById(badgeId);
  if (legacy) return { name: legacy.name, config: legacy.config };
  if (badgeId && isPhase2ItemId(badgeId)) {
    const meta = resolvePhase2VisualMeta(badgeId);
    const h = hashId(badgeId);
    return {
      name: meta.name,
      config: {
        shape: P2_BADGE_SHAPES[h % P2_BADGE_SHAPES.length],
        glyph: P2_BADGE_GLYPHS[h % P2_BADGE_GLYPHS.length],
        primary: meta.colors[0],
        secondary: meta.colors[1],
        accent: meta.colors[2],
        shimmer: meta.rarity === 'epic' || meta.rarity === 'legendary' || meta.rarity === 'mythic',
      },
    };
  }
  return { name: BADGES_CATALOG[0].name, config: BADGES_CATALOG[0].config };
}

function resolveTitleView(titleId?: string | null): { name: string; config: TitleConfig } {
  const legacy = getTitleById(titleId);
  if (legacy) return { name: legacy.name, config: legacy.config };
  if (titleId && isPhase2ItemId(titleId)) {
    const meta = resolvePhase2VisualMeta(titleId);
    return {
      name: meta.name,
      config: {
        style: P2_TITLE_STYLES[meta.style] ?? 'gradient',
        colors: [meta.colors[0], meta.colors[1], meta.colors[2]],
        glowColor: `${meta.colors[1]}77`,
        icon: P2_TITLE_ICONS[meta.style] ?? '✦',
        animSpeed: 1.2,
      },
    };
  }
  return { name: TITLES_CATALOG[0].name, config: TITLES_CATALOG[0].config };
}

/* ============================================================================
   1. AVATAR RENDERER (Crisp Multi-Layer Vector Art + Custom Image + Animated Frame)
   ============================================================================ */

export interface AvatarRendererProps {
  avatarId?: string | null;
  frameId?: string | null;
  customAvatarUrl?: string | null;
  size?: number;
  className?: string;
  showFrame?: boolean;
  alt?: string;
}

function renderAvatarEyes(eyeStyle: AvatarEyeStyle, accent: string): React.ReactNode {
  switch (eyeStyle) {
    case 'visor_glow':
    case 'cyber':
      return (
        <g>
          <rect x="29" y="42" width="42" height="11" rx="5.5" fill="#0F172A" opacity="0.92" />
          <rect x="33" y="45" width="34" height="5" rx="2.5" fill={accent} />
          <line x1="36" y1="47.5" x2="46" y2="47.5" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" opacity="0.85" />
        </g>
      );
    case 'star':
      return (
        <g fill="#0F172A">
          <circle cx="40" cy="47" r="4.2" />
          <circle cx="60" cy="47" r="4.2" />
          <path d="M40 44.5 L40.8 46.2 L42.5 47 L40.8 47.8 L40 49.5 L39.2 47.8 L37.5 47 L39.2 46.2 Z" fill="#FFFFFF" />
          <path d="M60 44.5 L60.8 46.2 L62.5 47 L60.8 47.8 L60 49.5 L59.2 47.8 L57.5 47 L59.2 46.2 Z" fill="#FFFFFF" />
        </g>
      );
    case 'happy':
      return (
        <g fill="none" stroke="#1E293B" strokeWidth="2.8" strokeLinecap="round">
          <path d="M35 48 Q40 42 45 48" />
          <path d="M55 48 Q60 42 65 48" />
        </g>
      );
    case 'wink':
      return (
        <g>
          <circle cx="40" cy="47" r="3.6" fill="#1E293B" />
          <circle cx="41.2" cy="45.8" r="1.2" fill="#FFFFFF" />
          <path d="M55 47 Q60 43 65 47" fill="none" stroke="#1E293B" strokeWidth="2.8" strokeLinecap="round" />
        </g>
      );
    case 'pixel':
      return (
        <g>
          <rect x="36" y="44" width="7" height="7" fill="#0F172A" />
          <rect x="37" y="45" width="2.5" height="2.5" fill="#FFFFFF" />
          <rect x="57" y="44" width="7" height="7" fill="#0F172A" />
          <rect x="58" y="45" width="2.5" height="2.5" fill="#FFFFFF" />
        </g>
      );
    case 'mystic':
      return (
        <g>
          <ellipse cx="40" cy="47" rx="4.6" ry="3.2" fill={accent} />
          <ellipse cx="60" cy="47" rx="4.6" ry="3.2" fill={accent} />
          <circle cx="40" cy="47" r="1.6" fill="#FFFFFF" />
          <circle cx="60" cy="47" r="1.6" fill="#FFFFFF" />
        </g>
      );
    case 'focused':
    case 'noble':
      return (
        <g>
          <ellipse cx="40" cy="47" rx="3.8" ry="3.1" fill="#0F172A" />
          <ellipse cx="60" cy="47" rx="3.8" ry="3.1" fill="#0F172A" />
          <circle cx="41.2" cy="46" r="1.2" fill="#FFFFFF" />
          <circle cx="61.2" cy="46" r="1.2" fill="#FFFFFF" />
          <path d="M35 41.5 L45 43" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" opacity="0.65" />
          <path d="M65 41.5 L55 43" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" opacity="0.65" />
        </g>
      );
    default:
      return (
        <g>
          <circle cx="40" cy="47" r="3.8" fill="#0F172A" />
          <circle cx="60" cy="47" r="3.8" fill="#0F172A" />
          <circle cx="41.3" cy="45.6" r="1.3" fill="#FFFFFF" />
          <circle cx="61.3" cy="45.6" r="1.3" fill="#FFFFFF" />
        </g>
      );
  }
}

function renderAvatarAccessory(accessory: AvatarAccessory, accent: string, hair: string): React.ReactNode {
  switch (accessory) {
    case 'glasses':
      return (
        <g fill="none" stroke="#1E293B" strokeWidth="2.1">
          <rect x="31" y="41.5" width="16" height="11" rx="4" fill="rgba(255,255,255,0.18)" />
          <rect x="53" y="41.5" width="16" height="11" rx="4" fill="rgba(255,255,255,0.18)" />
          <line x1="47" y1="47" x2="53" y2="47" />
        </g>
      );
    case 'monocle':
      return (
        <g fill="none" stroke={accent} strokeWidth="2.2">
          <circle cx="60" cy="47" r="7" fill="rgba(255,255,255,0.16)" />
          <path d="M67 49 Q71 58 67 68" strokeWidth="1.4" />
        </g>
      );
    case 'crown':
      return (
        <path
          d="M32 25 L36 13 L45 20 L50 10 L55 20 L64 13 L68 25 Z"
          fill={accent}
          stroke="#FFFFFF"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      );
    case 'halo':
      return (
        <ellipse
          cx="50"
          cy="15"
          rx="18"
          ry="4.5"
          fill="none"
          stroke={accent}
          strokeWidth="3"
          opacity="0.95"
        />
      );
    case 'headphones':
      return (
        <g>
          <path d="M23 48 A27 27 0 0 1 77 48" fill="none" stroke={accent} strokeWidth="4" strokeLinecap="round" />
          <rect x="19" y="42" width="7" height="15" rx="3.5" fill={hair} stroke={accent} strokeWidth="1.5" />
          <rect x="74" y="42" width="7" height="15" rx="3.5" fill={hair} stroke={accent} strokeWidth="1.5" />
        </g>
      );
    case 'scarf':
      return (
        <g>
          <path d="M30 68 Q50 75 70 68 L73 78 Q50 84 27 78 Z" fill={accent} />
          <rect x="57" y="72" width="8" height="16" rx="3" fill={accent} opacity="0.9" />
        </g>
      );
    case 'antenna':
      return (
        <g>
          <line x1="50" y1="24" x2="50" y2="11" stroke={accent} strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="50" cy="10" r="3.6" fill={accent} />
        </g>
      );
    case 'wings':
      return (
        <g fill={accent} opacity="0.88">
          <path d="M24 58 C10 48 8 34 17 28 C18 36 22 42 28 45 Z" />
          <path d="M76 58 C90 48 92 34 83 28 C82 36 78 42 72 45 Z" />
        </g>
      );
    case 'laurel':
      return (
        <g fill="none" stroke={accent} strokeWidth="2.4" strokeLinecap="round">
          <path d="M27 32 C22 22 30 14 42 16" />
          <path d="M73 32 C78 22 70 14 58 16" />
          <circle cx="32" cy="18" r="2.2" fill={accent} />
          <circle cx="68" cy="18" r="2.2" fill={accent} />
          <circle cx="40" cy="15" r="2" fill={accent} />
          <circle cx="60" cy="15" r="2" fill={accent} />
        </g>
      );
    case 'horns':
      return (
        <g fill={accent}>
          <path d="M33 27 Q25 14 35 12 Q35 20 39 25 Z" />
          <path d="M67 27 Q75 14 65 12 Q65 20 61 25 Z" />
        </g>
      );
    case 'bowtie':
      return (
        <g fill={accent}>
          <polygon points="41,72 50,76 41,80" />
          <polygon points="59,72 50,76 59,80" />
          <circle cx="50" cy="76" r="2.6" fill="#FFFFFF" />
        </g>
      );
    case 'earrings':
      return (
        <g fill={accent}>
          <circle cx="26" cy="54" r="3" />
          <circle cx="74" cy="54" r="3" />
        </g>
      );
    case 'mask':
      return (
        <path
          d="M32 54 L50 58 L68 54 L65 66 Q50 71 35 66 Z"
          fill="#0F172A"
          stroke={accent}
          strokeWidth="1.6"
        />
      );
    default:
      return null;
  }
}

function renderAvatarArtwork(cfg: AvatarConfig, gradId: string): React.ReactNode {
  const { archetype, bgColors, skinOrCore, accent, hairOrCrown, accessory, eyeStyle } = cfg;

  return (
    <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={bgColors[0]} />
          <stop offset="100%" stopColor={bgColors[1]} />
        </linearGradient>
      </defs>

      {/* Rich Background */}
      <rect width="100" height="100" fill={`url(#${gradId})`} />
      <circle cx="20" cy="20" r="26" fill={accent} opacity="0.14" />
      <circle cx="84" cy="82" r="28" fill="#FFFFFF" opacity="0.09" />

      {archetype === 'geometric' ? (
        <g>
          <polygon points="50,14 82,36 72,78 28,78 18,36" fill={hairOrCrown} opacity="0.35" />
          <polygon points="50,20 76,50 50,82 24,50" fill={skinOrCore} stroke={accent} strokeWidth="2.4" />
          <polygon points="50,20 76,50 50,50" fill={accent} opacity="0.35" />
          <circle cx="50" cy="50" r="10" fill={bgColors[0]} stroke={accent} strokeWidth="2.2" />
          <circle cx="50" cy="50" r="4.5" fill={accent} />
          {renderAvatarAccessory(accessory, accent, hairOrCrown)}
        </g>
      ) : archetype === 'neon_abstract' ? (
        <g>
          <circle cx="50" cy="50" r="30" fill="none" stroke={accent} strokeWidth="2.4" opacity="0.7" />
          <path d="M26 62 Q50 18 74 62 T50 82 Z" fill={skinOrCore} opacity="0.82" />
          <path d="M32 36 Q50 56 68 36" fill="none" stroke={hairOrCrown} strokeWidth="4" strokeLinecap="round" />
          {renderAvatarEyes(eyeStyle, accent)}
          {renderAvatarAccessory(accessory, accent, hairOrCrown)}
        </g>
      ) : archetype === 'mecha' ? (
        <g>
          {/* Mecha shoulders & armored helmet */}
          <path d="M18 94 L28 70 L72 70 L82 94 Z" fill={hairOrCrown} stroke={accent} strokeWidth="1.6" />
          <rect x="44" y="75" width="12" height="10" rx="3" fill={accent} />
          <path d="M27 36 L34 22 L66 22 L73 36 L70 65 L50 71 L30 65 Z" fill={skinOrCore} stroke="#0F172A" strokeWidth="1.6" />
          <polygon points="44,22 56,22 53,34 47,34" fill={accent} />
          {renderAvatarEyes(eyeStyle, accent)}
          <rect x="42" y="59" width="16" height="4" rx="2" fill="#334155" />
          {renderAvatarAccessory(accessory, accent, hairOrCrown)}
        </g>
      ) : archetype === 'astronaut' ? (
        <g>
          <path d="M18 95 C22 72 34 68 50 68 C66 68 78 72 82 95 Z" fill={skinOrCore} />
          <rect x="40" y="76" width="20" height="10" rx="3" fill={accent} opacity="0.85" />
          <circle cx="50" cy="46" r="24" fill={skinOrCore} stroke={hairOrCrown} strokeWidth="2.2" />
          <ellipse cx="50" cy="47" rx="17" ry="14" fill="#0F172A" stroke={accent} strokeWidth="2" />
          <path d="M39 40 Q46 35 55 37" fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" opacity="0.65" />
          <circle cx="43" cy="48" r="2.6" fill={accent} />
          <circle cx="57" cy="48" r="2.6" fill={accent} />
          {renderAvatarAccessory(accessory, accent, hairOrCrown)}
        </g>
      ) : archetype === 'mascot' ? (
        <g>
          {/* Cute animal ears + body */}
          <path d="M24 95 C26 73 36 69 50 69 C64 69 74 73 76 95 Z" fill={hairOrCrown} />
          <polygon points="28,36 24,14 44,26" fill={hairOrCrown} />
          <polygon points="72,36 76,14 56,26" fill={hairOrCrown} />
          <polygon points="30,33 28,20 40,27" fill={accent} opacity="0.7" />
          <polygon points="70,33 72,20 60,27" fill={accent} opacity="0.7" />
          <circle cx="50" cy="48" r="23" fill={skinOrCore} />
          <ellipse cx="50" cy="56" rx="11" ry="8" fill="#FFFFFF" opacity="0.7" />
          {renderAvatarEyes(eyeStyle, accent)}
          <polygon points="47,53 53,53 50,56.5" fill="#1E293B" />
          <path d="M46 59 Q50 62 54 59" fill="none" stroke="#1E293B" strokeWidth="1.8" strokeLinecap="round" />
          {renderAvatarAccessory(accessory, accent, hairOrCrown)}
        </g>
      ) : archetype === 'pixel' ? (
        <g>
          <rect x="24" y="72" width="52" height="28" fill={accent} />
          <rect x="30" y="24" width="40" height="44" fill={skinOrCore} />
          <rect x="28" y="20" width="44" height="14" fill={hairOrCrown} />
          <rect x="26" y="28" width="6" height="18" fill={hairOrCrown} />
          <rect x="68" y="28" width="6" height="18" fill={hairOrCrown} />
          {renderAvatarEyes('pixel', accent)}
          <rect x="44" y="57" width="12" height="4" fill="#9A3412" />
          {renderAvatarAccessory(accessory, accent, hairOrCrown)}
        </g>
      ) : (
        <g>
          {/* Humanoid portrait: scholar, chibi, cyberpunk, mythic */}
          {accessory === 'wings' && renderAvatarAccessory('wings', accent, hairOrCrown)}
          <path
            d="M20 96 C23 73 35 68 50 68 C65 68 77 73 80 96 Z"
            fill={archetype === 'cyberpunk' ? '#0F172A' : accent}
          />
          <path d="M42 68 L50 82 L58 68 Z" fill="#FFFFFF" opacity="0.88" />
          {/* Neck */}
          <rect x="44" y="61" width="12" height="11" rx="5" fill={skinOrCore} />
          {/* Back Hair */}
          <circle cx="50" cy="43" r="24" fill={hairOrCrown} />
          {/* Face */}
          <circle cx="50" cy="48" r="20.5" fill={skinOrCore} />
          {/* Front Bangs */}
          <path
            d="M29 44 C31 27 42 23 50 24 C60 23 70 28 71 44 C64 36 57 34 50 36 C43 34 36 36 29 44 Z"
            fill={hairOrCrown}
          />
          {/* Subtle blush */}
          <ellipse cx="35" cy="54" rx="3.4" ry="1.8" fill="#FB7185" opacity="0.32" />
          <ellipse cx="65" cy="54" rx="3.4" ry="1.8" fill="#FB7185" opacity="0.32" />
          {renderAvatarEyes(eyeStyle, accent)}
          {/* Smile */}
          <path
            d="M44.5 57.5 Q50 62 55.5 57.5"
            fill="none"
            stroke="#9A3412"
            strokeWidth="2"
            strokeLinecap="round"
          />
          {accessory !== 'wings' && renderAvatarAccessory(accessory, accent, hairOrCrown)}
        </g>
      )}
    </svg>
  );
}

function renderFrameOverlay(frame: AvatarFrameConfig, uid: string): React.ReactNode {
  const [c0, c1, c2] = [frame.colors[0], frame.colors[1], frame.colors[2] ?? frame.colors[0]];
  const gradId = `frame-grad-${uid}`;
  const dur = `${Math.max(2.2, 7.5 / Math.max(0.5, frame.speed)).toFixed(2)}s`;

  return (
    <svg
      viewBox="0 0 120 120"
      className={`ml-avatar-frame-svg ml-frame-${frame.frameStyle} pointer-events-none absolute inset-0 h-full w-full`}
      style={
        {
          '--ml-frame-c0': c0,
          '--ml-frame-c1': c1,
          '--ml-frame-c2': c2,
          '--ml-frame-speed': dur,
          '--ml-frame-glow': String(frame.glow),
        } as React.CSSProperties
      }
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={c0} />
          <stop offset="50%" stopColor={c1} />
          <stop offset="100%" stopColor={c2} />
        </linearGradient>
      </defs>

      {frame.frameStyle === 'crystal_hex' ? (
        <g className="ml-frame-spin-slow" style={{ transformOrigin: '60px 60px' }}>
          <polygon
            points="60,5 108,32.5 108,87.5 60,115 12,87.5 12,32.5"
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="4.2"
            strokeLinejoin="round"
          />
          <polygon
            points="60,11 102,35.5 102,84.5 60,109 18,84.5 18,35.5"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="1.2"
            opacity="0.65"
          />
        </g>
      ) : frame.frameStyle === 'wings' ? (
        <g>
          <circle cx="60" cy="60" r="47" fill="none" stroke={`url(#${gradId})`} strokeWidth="4" />
          <path
            d="M16 66 C2 52 2 28 18 20 C14 33 17 44 25 48 C15 48 13 57 16 66 Z"
            fill={`url(#${gradId})`}
            className="ml-frame-pulse"
          />
          <path
            d="M104 66 C118 52 118 28 102 20 C106 33 103 44 95 48 C105 48 107 57 104 66 Z"
            fill={`url(#${gradId})`}
            className="ml-frame-pulse"
          />
        </g>
      ) : frame.frameStyle === 'royal_gold' ? (
        <g>
          <circle cx="60" cy="60" r="48" fill="none" stroke={`url(#${gradId})`} strokeWidth="4.8" />
          <circle cx="60" cy="60" r="43.5" fill="none" stroke={c1} strokeWidth="1.2" strokeDasharray="4 4" className="ml-frame-spin-slow" style={{ transformOrigin: '60px 60px' }} />
          <path
            d="M44 13 L48 4 L55 10 L60 2 L65 10 L72 4 L76 13 Z"
            fill={`url(#${gradId})`}
            stroke="#FFFFFF"
            strokeWidth="0.9"
          />
        </g>
      ) : frame.frameStyle === 'planets' ? (
        <g>
          <circle cx="60" cy="60" r="47" fill="none" stroke={`url(#${gradId})`} strokeWidth="3.2" />
          <g className="ml-frame-spin" style={{ transformOrigin: '60px 60px' }}>
            <ellipse cx="60" cy="60" rx="54" ry="22" fill="none" stroke={c1} strokeWidth="1.6" opacity="0.75" transform="rotate(-24 60 60)" />
            <circle cx="107" cy="40" r="5" fill={c0} stroke="#FFFFFF" strokeWidth="1" />
            <circle cx="14" cy="80" r="3.6" fill={c2} />
          </g>
        </g>
      ) : frame.frameStyle === 'sakura_ring' ? (
        <g>
          <circle cx="60" cy="60" r="47" fill="none" stroke={`url(#${gradId})`} strokeWidth="3.6" />
          <g className="ml-frame-spin-slow" style={{ transformOrigin: '60px 60px' }}>
            {[0, 60, 120, 180, 240, 300].map((deg) => (
              <ellipse
                key={deg}
                cx="60"
                cy="11"
                rx="5.2"
                ry="3"
                fill={deg % 120 === 0 ? c0 : c1}
                transform={`rotate(${deg} 60 60)`}
              />
            ))}
          </g>
        </g>
      ) : frame.frameStyle === 'fire_crown' ? (
        <g>
          <circle cx="60" cy="60" r="47" fill="none" stroke={`url(#${gradId})`} strokeWidth="4.4" className="ml-frame-pulse" />
          <path
            d="M38 15 Q44 3 50 13 Q56 0 60 11 Q65 0 70 13 Q76 3 82 15 Q60 19 38 15 Z"
            fill={`url(#${gradId})`}
          />
        </g>
      ) : frame.frameStyle === 'electric_arc' ? (
        <g>
          <circle cx="60" cy="60" r="47" fill="none" stroke={`url(#${gradId})`} strokeWidth="3.4" />
          <g className="ml-frame-spin" style={{ transformOrigin: '60px 60px' }}>
            <polyline points="56,7 64,13 58,18" fill="none" stroke={c2} strokeWidth="2.4" strokeLinecap="round" />
            <polyline points="111,56 105,64 100,58" fill="none" stroke={c0} strokeWidth="2.4" strokeLinecap="round" />
            <polyline points="64,113 56,107 62,102" fill="none" stroke={c1} strokeWidth="2.4" strokeLinecap="round" />
          </g>
        </g>
      ) : frame.frameStyle === 'orbit_particles' ? (
        <g>
          <circle cx="60" cy="60" r="46" fill="none" stroke={`url(#${gradId})`} strokeWidth="2.8" opacity="0.85" />
          <g className="ml-frame-spin" style={{ transformOrigin: '60px 60px' }}>
            <circle cx="60" cy="9" r="4.2" fill={c0} />
            <circle cx="105" cy="83" r="3.4" fill={c1} />
            <circle cx="15" cy="83" r="3.2" fill={c2} />
            <circle cx="96" cy="24" r="2.2" fill="#FFFFFF" />
          </g>
        </g>
      ) : (
        /* energy_ring, nebula_halo, breathing, hologram_glitch, aurora_band */
        <g>
          <circle
            cx="60"
            cy="60"
            r="48"
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth={frame.frameStyle === 'nebula_halo' || frame.frameStyle === 'aurora_band' ? '5.2' : '4'}
            strokeDasharray={frame.frameStyle === 'hologram_glitch' ? '18 6 8 5' : undefined}
            className={
              frame.frameStyle === 'breathing' ? 'ml-frame-pulse' : 'ml-frame-spin'
            }
            style={{ transformOrigin: '60px 60px' }}
          />
          <circle
            cx="60"
            cy="60"
            r="43"
            fill="none"
            stroke={c1}
            strokeWidth="1.2"
            opacity="0.55"
          />
        </g>
      )}
    </svg>
  );
}

export const AvatarRenderer: React.FC<AvatarRendererProps> = ({
  avatarId,
  frameId,
  customAvatarUrl,
  size = 48,
  className = '',
  showFrame = true,
  alt = 'Ảnh đại diện người dùng',
}) => {
  const uid = useId().replace(/:/g, '');
  usePhase2CatalogSync(isPhase2ItemId(avatarId) || isPhase2ItemId(frameId));
  const avatarCfg = resolveAvatarConfig(avatarId);
  const frameCfg = showFrame ? resolveFrameConfig(frameId) : undefined;

  const innerInsetPct = showFrame && frameCfg ? 11 : 0;

  return (
    <div
      className={`ml-avatar-shell relative inline-flex shrink-0 items-center justify-center select-none ${className}`}
      style={{ width: size, height: size }}
    >
      <div
        className="relative h-full w-full overflow-hidden rounded-full bg-surface-muted shadow-sm"
        style={{
          width: `${100 - innerInsetPct * 2}%`,
          height: `${100 - innerInsetPct * 2}%`,
        }}
      >
        {customAvatarUrl ? (
          <img
            src={customAvatarUrl}
            alt={alt}
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          renderAvatarArtwork(avatarCfg, `avatar-bg-${uid}`)
        )}
      </div>

      {showFrame && frameCfg && renderFrameOverlay(frameCfg, uid)}
    </div>
  );
};

/* ============================================================================
   2. BADGE RENDERER (Multi-Layer Crisp Vector SVG + Rarity Shimmer)
   ============================================================================ */

export interface BadgeRendererProps {
  badgeId?: string | null;
  size?: number;
  className?: string;
  showLabel?: boolean;
}

function renderBadgeShell(shape: BadgeShape, gradId: string, secondary: string): React.ReactNode {
  switch (shape) {
    case 'shield':
      return (
        <path
          d="M50 8 L86 20 V48 C86 71 70 86 50 94 C30 86 14 71 14 48 V20 Z"
          fill={`url(#${gradId})`}
          stroke={secondary}
          strokeWidth="4"
          strokeLinejoin="round"
        />
      );
    case 'crown':
      return (
        <path
          d="M14 76 L10 30 L32 46 L50 16 L68 46 L90 30 L86 76 Z"
          fill={`url(#${gradId})`}
          stroke={secondary}
          strokeWidth="4"
          strokeLinejoin="round"
        />
      );
    case 'crystal':
      return (
        <polygon
          points="50,6 84,34 72,92 28,92 16,34"
          fill={`url(#${gradId})`}
          stroke={secondary}
          strokeWidth="4"
          strokeLinejoin="round"
        />
      );
    case 'hex':
      return (
        <polygon
          points="50,7 88,28.5 88,71.5 50,93 12,71.5 12,28.5"
          fill={`url(#${gradId})`}
          stroke={secondary}
          strokeWidth="4"
          strokeLinejoin="round"
        />
      );
    case 'star':
      return (
        <polygon
          points="50,6 63,34 94,38 71,60 77,91 50,76 23,91 29,60 6,38 37,34"
          fill={`url(#${gradId})`}
          stroke={secondary}
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
      );
    case 'laurel':
      return (
        <g>
          <circle cx="50" cy="50" r="36" fill={`url(#${gradId})`} stroke={secondary} strokeWidth="3.5" />
          <path d="M20 76 C8 60 10 32 26 20" fill="none" stroke={secondary} strokeWidth="5" strokeLinecap="round" />
          <path d="M80 76 C92 60 90 32 74 20" fill="none" stroke={secondary} strokeWidth="5" strokeLinecap="round" />
        </g>
      );
    case 'medal':
      return (
        <g>
          <path d="M32 6 L46 32 H34 L22 6 Z" fill={secondary} />
          <path d="M68 6 L54 32 H66 L78 6 Z" fill={secondary} />
          <circle cx="50" cy="58" r="33" fill={`url(#${gradId})`} stroke={secondary} strokeWidth="4" />
        </g>
      );
    case 'ribbon':
      return (
        <g>
          <polygon points="28,62 20,94 38,84 44,94 46,66" fill={secondary} />
          <polygon points="72,62 80,94 62,84 56,94 54,66" fill={secondary} />
          <circle cx="50" cy="44" r="34" fill={`url(#${gradId})`} stroke={secondary} strokeWidth="4" />
        </g>
      );
    case 'crest':
      return (
        <path
          d="M20 14 H80 L88 32 L80 70 L50 94 L20 70 L12 32 Z"
          fill={`url(#${gradId})`}
          stroke={secondary}
          strokeWidth="4"
          strokeLinejoin="round"
        />
      );
    default:
      return (
        <circle cx="50" cy="50" r="41" fill={`url(#${gradId})`} stroke={secondary} strokeWidth="4" />
      );
  }
}

function renderBadgeGlyph(glyph: BadgeGlyph, accent: string): React.ReactNode {
  switch (glyph) {
    case 'bolt':
      return <polygon points="54,24 34,54 48,54 44,78 68,46 52,46" fill={accent} />;
    case 'book':
      return (
        <g fill="none" stroke={accent} strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M28 34 Q39 30 50 36 Q61 30 72 34 V68 Q61 64 50 70 Q39 64 28 68 Z" />
          <line x1="50" y1="36" x2="50" y2="70" />
        </g>
      );
    case 'flame':
      return <path d="M50 24 C63 38 68 50 64 64 C61 73 40 75 36 63 C33 53 40 42 50 24 Z" fill={accent} />;
    case 'atom':
      return (
        <g fill="none" stroke={accent} strokeWidth="3.2">
          <ellipse cx="50" cy="50" rx="22" ry="9" transform="rotate(30 50 50)" />
          <ellipse cx="50" cy="50" rx="22" ry="9" transform="rotate(-30 50 50)" />
          <circle cx="50" cy="50" r="4.5" fill={accent} />
        </g>
      );
    case 'feather':
      return (
        <path d="M68 28 C52 30 38 42 32 68 C46 66 64 52 68 28 Z M30 72 L56 44" fill={accent} stroke="#FFFFFF" strokeWidth="1.5" />
      );
    case 'compass':
      return (
        <g>
          <circle cx="50" cy="50" r="20" fill="none" stroke={accent} strokeWidth="3.5" />
          <polygon points="50,33 56,50 50,67 44,50" fill={accent} />
        </g>
      );
    case 'diamond':
      return <polygon points="50,24 72,50 50,76 28,50" fill={accent} />;
    case 'leaf':
      return <path d="M30 68 C30 42 46 28 70 28 C70 54 56 68 30 68 Z" fill={accent} />;
    case 'moon':
      return <path d="M58 28 A22 22 0 1 0 70 64 A16 16 0 1 1 58 28 Z" fill={accent} />;
    case 'sun':
      return (
        <g fill={accent} stroke={accent} strokeWidth="3.5" strokeLinecap="round">
          <circle cx="50" cy="50" r="11" />
          <line x1="50" y1="26" x2="50" y2="33" />
          <line x1="50" y1="67" x2="50" y2="74" />
          <line x1="26" y1="50" x2="33" y2="50" />
          <line x1="67" y1="50" x2="74" y2="50" />
        </g>
      );
    case 'sword':
      return (
        <g fill={accent}>
          <polygon points="50,22 55,58 50,64 45,58" />
          <rect x="38" y="56" width="24" height="5" rx="2" />
          <rect x="47.5" y="61" width="5" height="14" rx="2" />
        </g>
      );
    case 'owl':
      return (
        <g fill={accent}>
          <circle cx="40" cy="46" r="8" fill="none" stroke={accent} strokeWidth="3.6" />
          <circle cx="60" cy="46" r="8" fill="none" stroke={accent} strokeWidth="3.6" />
          <circle cx="40" cy="46" r="3" />
          <circle cx="60" cy="46" r="3" />
          <polygon points="46,56 54,56 50,66" />
        </g>
      );
    case 'dragon':
      return (
        <path
          d="M32 66 C30 46 46 30 68 32 C58 40 58 48 68 54 C54 62 46 72 32 66 Z"
          fill={accent}
        />
      );
    case 'infinity':
      return (
        <path
          d="M34 50 C34 41 44 41 50 50 C56 59 66 59 66 50 C66 41 56 41 50 50 C44 59 34 59 34 50 Z"
          fill="none"
          stroke={accent}
          strokeWidth="4.5"
        />
      );
    case 'prism':
      return <polygon points="50,26 74,68 26,68" fill="none" stroke={accent} strokeWidth="4.4" strokeLinejoin="round" />;
    case 'wave':
      return (
        <path d="M26 54 Q38 38 50 54 T74 54" fill="none" stroke={accent} strokeWidth="5" strokeLinecap="round" />
      );
    case 'gear':
      return (
        <g fill="none" stroke={accent} strokeWidth="4.5">
          <circle cx="50" cy="50" r="14" strokeDasharray="7 5" />
          <circle cx="50" cy="50" r="6" fill={accent} />
        </g>
      );
    case 'trophy':
      return (
        <g fill={accent}>
          <path d="M34 32 H66 V46 C66 56 59 62 50 62 C41 62 34 56 34 46 Z" />
          <rect x="46" y="62" width="8" height="9" />
          <rect x="38" y="71" width="24" height="5" rx="2" />
        </g>
      );
    case 'phoenix':
      return (
        <path d="M26 56 Q38 30 50 42 Q62 30 74 56 Q60 52 50 72 Q40 52 26 56 Z" fill={accent} />
      );
    case 'lotus':
      return (
        <g fill={accent}>
          <ellipse cx="50" cy="48" rx="8" ry="18" />
          <ellipse cx="38" cy="54" rx="7" ry="14" transform="rotate(-28 38 54)" opacity="0.88" />
          <ellipse cx="62" cy="54" rx="7" ry="14" transform="rotate(28 62 54)" opacity="0.88" />
        </g>
      );
    case 'anchor':
      return (
        <g fill="none" stroke={accent} strokeWidth="4" strokeLinecap="round">
          <circle cx="50" cy="31" r="5" />
          <line x1="50" y1="36" x2="50" y2="70" />
          <path d="M32 58 C34 70 66 70 68 58" />
        </g>
      );
    case 'eye':
      return (
        <g>
          <path d="M24 50 Q50 30 76 50 Q50 70 24 50 Z" fill="none" stroke={accent} strokeWidth="4" />
          <circle cx="50" cy="50" r="8" fill={accent} />
        </g>
      );
    case 'music':
      return (
        <g fill={accent}>
          <rect x="44" y="30" width="4.5" height="32" />
          <rect x="60" y="26" width="4.5" height="30" />
          <polygon points="44,30 64.5,26 64.5,33 44,37" />
          <circle cx="40" cy="64" r="6" />
          <circle cx="56" cy="59" r="6" />
        </g>
      );
    case 'planet':
      return (
        <g>
          <circle cx="50" cy="50" r="13" fill={accent} />
          <ellipse cx="50" cy="50" rx="25" ry="7" fill="none" stroke={accent} strokeWidth="3.2" transform="rotate(-22 50 50)" />
        </g>
      );
    case 'flask':
      return (
        <path
          d="M44 28 H56 V42 L68 68 Q69 72 64 72 H36 Q31 72 32 68 L44 42 Z"
          fill={accent}
        />
      );
    default:
      return (
        <path
          d="M50 24 L56 44 L76 50 L56 56 L50 76 L44 56 L24 50 L44 44 Z"
          fill={accent}
        />
      );
  }
}

function renderBadgeSvg(cfg: BadgeConfig, uid: string): React.ReactNode {
  const gradId = `badge-grad-${uid}`;
  return (
    <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={cfg.primary} />
          <stop offset="100%" stopColor={cfg.secondary} />
        </linearGradient>
      </defs>
      {renderBadgeShell(cfg.shape, gradId, cfg.accent)}
      {renderBadgeGlyph(cfg.glyph, cfg.accent)}
    </svg>
  );
}

export const BadgeRenderer: React.FC<BadgeRendererProps> = ({
  badgeId,
  size = 24,
  className = '',
  showLabel = false,
}) => {
  const uid = useId().replace(/:/g, '');
  usePhase2CatalogSync(isPhase2ItemId(badgeId));
  const item = resolveBadgeView(badgeId);

  return (
    <span
      className={`ml-badge-wrap inline-flex items-center gap-1.5 align-middle ${className}`}
      title={item.name}
    >
      <span
        className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden ${
          item.config.shimmer ? 'ml-badge-shimmer' : ''
        }`}
        style={{ width: size, height: size }}
      >
        {renderBadgeSvg(item.config, uid)}
      </span>
      {showLabel && <span className="text-xs font-medium text-ink-secondary">{item.name}</span>}
    </span>
  );
};

/* ============================================================================
   3. TITLE RENDERER (Animated Styled User Title)
   ============================================================================ */

export interface TitleRendererProps {
  titleId?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showIcon?: boolean;
  className?: string;
}

const TITLE_SIZE_CLASSES: Record<NonNullable<TitleRendererProps['size']>, string> = {
  xs: 'text-[11px] px-1.5 py-0.5',
  sm: 'text-xs px-2 py-0.5',
  md: 'text-sm px-2.5 py-1',
  lg: 'text-base px-3 py-1',
};

function buildTitleCssVars(cfg: TitleConfig): React.CSSProperties {
  const c0 = cfg.colors[0];
  const c1 = cfg.colors[1];
  const c2 = cfg.colors[2] ?? cfg.colors[0];
  const durSec = Math.max(1.8, 4.8 / Math.max(0.5, cfg.animSpeed));
  return {
    '--ml-title-c0': c0,
    '--ml-title-c1': c1,
    '--ml-title-c2': c2,
    '--ml-title-glow': cfg.glowColor,
    '--ml-title-speed': `${durSec.toFixed(2)}s`,
  } as React.CSSProperties;
}

export const TitleRenderer: React.FC<TitleRendererProps> = ({
  titleId,
  size = 'sm',
  showIcon = true,
  className = '',
}) => {
  usePhase2CatalogSync(isPhase2ItemId(titleId));
  const item = resolveTitleView(titleId);
  const cfg = item.config;

  return (
    <span
      className={`ml-title-pill ml-title-${cfg.style} inline-flex items-center gap-1 rounded-full font-semibold leading-tight tracking-tight ${TITLE_SIZE_CLASSES[size]} ${className}`}
      style={buildTitleCssVars(cfg)}
      data-title-text={item.name}
    >
      {showIcon && (
        <span className="ml-title-icon shrink-0" aria-hidden="true">
          {cfg.icon}
        </span>
      )}
      <span className="ml-title-text">{item.name}</span>
    </span>
  );
};
