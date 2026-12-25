import React, { useEffect, useId, useState } from 'react';
import {
  PETS_CATALOG,
  getPetById,
  resolvePetEvolutionStage,
  type PetSpecies,
  type StudyPetItem,
} from '@/catalog';
import {
  isPhase2ItemId,
  resolvePhase2VisualMeta,
  subscribePhase2Expansion,
} from '@/catalog/phase2ExpansionLoader';

export type PetMood = 'happy' | 'focused' | 'celebrating' | 'sleepy' | 'encouraging';

export interface StudyPetRendererProps {
  petId?: string | null;
  xp?: number;
  mood?: PetMood;
  size?: number;
  reduceMotion?: boolean;
  className?: string;
}

function renderSpeciesSilhouette(
  species: PetSpecies,
  primary: string,
  secondary: string,
  accent: string,
  eyeColor: string,
  stage: number,
  mood: PetMood,
): React.ReactNode {
  // Stage 1: Knowledge Egg with species crest
  if (stage === 1) {
    return (
      <g>
        <ellipse cx="60" cy="68" rx="28" ry="34" fill={secondary} stroke={primary} strokeWidth="3.5" />
        <path d="M37 64 Q49 54 60 64 T83 64" fill="none" stroke={primary} strokeWidth="3" strokeLinecap="round" />
        <circle cx="52" cy="54" r="3.5" fill={accent} />
        <circle cx="68" cy="76" r="4" fill={primary} opacity="0.65" />
        <path d="M54 34 L60 22 L66 34 Z" fill={accent} />
      </g>
    );
  }

  const eyes =
    mood === 'celebrating' || mood === 'happy' ? (
      <g fill="none" stroke={eyeColor} strokeWidth="3.2" strokeLinecap="round">
        <path d="M44 57 Q49 51 54 57" />
        <path d="M66 57 Q71 51 76 57" />
      </g>
    ) : mood === 'sleepy' ? (
      <g fill="none" stroke={eyeColor} strokeWidth="2.8" strokeLinecap="round">
        <line x1="44" y1="58" x2="53" y2="58" />
        <line x1="67" y1="58" x2="76" y2="58" />
      </g>
    ) : (
      <g>
        <circle cx="49" cy="57" r="4.8" fill={eyeColor} />
        <circle cx="71" cy="57" r="4.8" fill={eyeColor} />
        <circle cx="50.6" cy="55.3" r="1.7" fill="#FFFFFF" />
        <circle cx="72.6" cy="55.3" r="1.7" fill="#FFFFFF" />
      </g>
    );

  // Evolved wing / crown / halo details for stages 3 & 4
  const evolvedDetails =
    stage >= 3 ? (
      <g>
        <path d="M24 62 Q10 48 22 38 Q30 46 31 58 Z" fill={accent} opacity="0.88" />
        <path d="M96 62 Q110 48 98 38 Q90 46 89 58 Z" fill={accent} opacity="0.88" />
        {stage >= 4 && (
          <g>
            <path d="M48 26 L53 15 L60 22 L67 15 L72 26 Z" fill="#FACC15" stroke="#B45309" strokeWidth="1.5" />
            <ellipse
              cx="60"
              cy="62"
              rx="46"
              ry="14"
              fill="none"
              stroke={accent}
              strokeWidth="2"
              strokeDasharray="6 5"
              opacity="0.72"
            />
          </g>
        )}
      </g>
    ) : null;

  if (species === 'mini_bot') {
    return (
      <g>
        {evolvedDetails}
        <line x1="60" y1="22" x2="60" y2="33" stroke={accent} strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="60" cy="19" r="4.5" fill={accent} />
        <rect x="31" y="34" width="58" height="48" rx="16" fill={primary} stroke={secondary} strokeWidth="3" />
        <rect x="38" y="43" width="44" height="26" rx="9" fill={secondary} />
        <circle cx="49" cy="56" r="4.5" fill={eyeColor} />
        <circle cx="71" cy="56" r="4.5" fill={eyeColor} />
        <path d="M52 65 Q60 70 68 65" fill="none" stroke={accent} strokeWidth="2.5" strokeLinecap="round" />
        <rect x="44" y="83" width="32" height="14" rx="7" fill={primary} opacity="0.9" />
      </g>
    );
  }

  if (species === 'owl' || species === 'phoenix') {
    return (
      <g>
        {evolvedDetails}
        <path d="M36 42 L44 26 L53 38 Z" fill={primary} />
        <path d="M84 42 L76 26 L67 38 Z" fill={primary} />
        <ellipse cx="60" cy="64" rx="30" ry="32" fill={primary} />
        <ellipse cx="60" cy="70" rx="20" ry="20" fill={secondary} />
        <circle cx="49" cy="57" r="9" fill="#FFFFFF" opacity="0.92" />
        <circle cx="71" cy="57" r="9" fill="#FFFFFF" opacity="0.92" />
        {eyes}
        <path d="M56 64 L60 71 L64 64 Z" fill={accent} />
      </g>
    );
  }

  if (species === 'jade_dragon' || species === 'star_unicorn' || species === 'cosmic_spirit') {
    return (
      <g>
        {evolvedDetails}
        <path d="M40 40 L33 20 L51 35 Z" fill={accent} />
        <path d="M80 40 L87 20 L69 35 Z" fill={accent} />
        {species === 'star_unicorn' && (
          <path d="M56 34 L60 12 L64 34 Z" fill="#FACC15" stroke="#F59E0B" strokeWidth="1.2" />
        )}
        <circle cx="60" cy="60" r="29" fill={primary} />
        <ellipse cx="60" cy="72" rx="18" ry="13" fill={secondary} />
        {eyes}
        <path d="M54 68 Q60 74 66 68" fill="none" stroke={eyeColor} strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="38" cy="64" r="4" fill={accent} opacity="0.45" />
        <circle cx="82" cy="64" r="4" fill={accent} opacity="0.45" />
      </g>
    );
  }

  // Default cute companion silhouette (cat / squirrel / arctic_fox / crystal_turtle)
  return (
    <g>
      {evolvedDetails}
      <path d="M35 45 L33 24 L52 38 Z" fill={primary} />
      <path d="M85 45 L87 24 L68 38 Z" fill={primary} />
      <path d="M38 41 L37 30 L47 38 Z" fill={accent} opacity="0.6" />
      <path d="M82 41 L83 30 L73 38 Z" fill={accent} opacity="0.6" />
      <ellipse cx="60" cy="63" rx="30" ry="27" fill={primary} />
      <ellipse cx="60" cy="70" rx="18" ry="14" fill={secondary} />
      {eyes}
      <ellipse cx="60" cy="64" rx="3.4" ry="2.4" fill={accent} />
      <path d="M53 69 Q60 74 67 69" fill="none" stroke={eyeColor} strokeWidth="2.3" strokeLinecap="round" />
    </g>
  );
}

const STYLE_TO_SPECIES: Record<string, PetSpecies> = {
  galaxy: 'cosmic_spirit',
  cyberpunk: 'mini_bot',
  fire: 'phoenix',
  nature: 'jade_dragon',
  ocean: 'crystal_turtle',
  crystal: 'arctic_fox',
  anime: 'star_unicorn',
  retro: 'cat',
  minimal: 'owl',
  classic: 'squirrel',
};

export function resolvePetOrPhase2(petId?: string | null): StudyPetItem {
  const legacy = getPetById(petId);
  if (legacy) return legacy;
  if (petId && isPhase2ItemId(petId)) {
    const meta = resolvePhase2VisualMeta(petId);
    const base = PETS_CATALOG[0];
    return {
      id: petId,
      name: meta.name,
      description: `Linh thú đồng hành phong cách ${meta.style}.`,
      category: 'pets',
      rarity: meta.rarity,
      price: 0,
      config: {
        species: STYLE_TO_SPECIES[meta.style] ?? 'cosmic_spirit',
        primaryColor: meta.colors[0],
        secondaryColor: meta.colors[2],
        accentColor: meta.colors[1],
        eyeColor: '#0F172A',
        studyQuirk: `Đồng hành cùng bạn chinh phục mục tiêu mỗi ngày.`,
        stages: base.config.stages,
      },
    };
  }
  return PETS_CATALOG[0];
}

/**
 * Vector Study Pet Renderer supporting 10 legacy species + all Phase 2 pets, 4 evolution stages, and live mood animations.
 */
export const StudyPetRenderer: React.FC<StudyPetRendererProps> = ({
  petId,
  xp = 0,
  mood = 'happy',
  size = 84,
  reduceMotion = false,
  className = '',
}) => {
  const gradId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [, setRev] = useState(0);
  useEffect(() => {
    if (!isPhase2ItemId(petId)) return;
    return subscribePhase2Expansion(() => setRev((r) => r + 1));
  }, [petId]);

  const pet = resolvePetOrPhase2(petId);
  const stageInfo = resolvePetEvolutionStage(xp, pet);
  const { species, primaryColor, secondaryColor, accentColor, eyeColor } = pet.config;

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center select-none ${
        !reduceMotion ? 'transition-transform duration-300' : ''
      } ${className}`}
      style={{ width: size, height: size }}
      title={`${pet.name} · ${stageInfo.label} (Cấp ${stageInfo.stage})`}
    >
      {stageInfo.auraGlow && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-1 rounded-full blur-md opacity-45 ${
            !reduceMotion ? 'animate-pulse' : ''
          }`}
          style={{
            background: `radial-gradient(circle, ${accentColor}, ${primaryColor} 65%, transparent)`,
          }}
        />
      )}
      <svg
        viewBox="0 0 120 120"
        width={size}
        height={size}
        className={`relative z-10 overflow-visible ${
          !reduceMotion && mood === 'celebrating' ? 'animate-bounce' : ''
        }`}
      >
        <defs>
          <radialGradient id={`pet_bg_${gradId}`} cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor={secondaryColor} stopOpacity="0.45" />
            <stop offset="100%" stopColor={primaryColor} stopOpacity="0.08" />
          </radialGradient>
        </defs>
        <circle cx="60" cy="60" r="52" fill={`url(#pet_bg_${gradId})`} />
        <g transform={`translate(60 60) scale(${stageInfo.scale}) translate(-60 -60)`}>
          {renderSpeciesSilhouette(
            species,
            primaryColor,
            secondaryColor,
            accentColor,
            eyeColor,
            stageInfo.stage,
            mood,
          )}
        </g>
      </svg>
    </div>
  );
};

export default StudyPetRenderer;
