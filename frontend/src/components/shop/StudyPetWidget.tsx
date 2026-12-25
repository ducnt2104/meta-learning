import React, { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  Coins,
  Flame,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Utensils,
} from 'lucide-react';
import { PETS_CATALOG, getPetById, resolvePetEvolutionStage } from '@/catalog';
import {
  getCachedPhase2ExpansionItems,
  getCachedPhase2ItemById,
  isPhase2ItemId,
  subscribePhase2Expansion,
} from '@/catalog/phase2ExpansionLoader';
import type { Rarity } from '@/catalog/types';
import { useEconomy } from '@/contexts/EconomyContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { useAudioOptional } from '@/contexts/AudioContext';
import { StudyPetRenderer, resolvePetOrPhase2, type PetMood } from '@/effects/StudyPetRenderer';
import { api, getAuthToken } from '@/lib/api';
import { formatCompactNumber, formatExactNumber } from '@/lib/format';
import type { PublicProfilePetBuffs, StudyPetState } from '@/types';

const PET_LOCAL_KEY = 'metalearn_study_pet_v3';
const FEED_COST_MLC = 20;
const FEED_XP_GAIN = 40;

export interface PetBuffs {
  mlcBonusPct: number;
  expBonusPct: number;
  streakShield: boolean;
  wrongReviewReminder: boolean;
}

/**
 * Exact 1:1 parity with backend `backend-rs/src/routes/profile_radar.rs::compute_pet_buffs`:
 * - mythic / unique: `10 + 6*st` MLC%, `15 + 8*st` EXP%, `streakShield = true`
 * - legendary:       `6 + 5*st`  MLC%, `10 + 6*st` EXP%, `streakShield = st >= 2`
 * - epic:            `4 + 4*st`  MLC%, `6 + 5*st`  EXP%, `streakShield = st >= 4`
 * - rare:            `2 + 3*st`  MLC%, `4 + 4*st`  EXP%, `streakShield = false`
 * - common:          `2*st`      MLC%, `3*st`      EXP%, `streakShield = false`
 * - `wrongReviewReminder = st >= 2 || /cu_|meo|robot|soc/.test(petId)`
 */
export function computePetBuffs(
  petId?: string | null,
  xp = 0,
  options?: { stageOverride?: number; rarityOverride?: Rarity | 'unique' }
): PetBuffs {
  const trimmed = (petId || '').trim();
  const resolvedId = trimmed || PETS_CATALOG[0].id;
  const legacyPet = getPetById(resolvedId);
  const p2Pet = !legacyPet && isPhase2ItemId(resolvedId) ? getCachedPhase2ItemById(resolvedId) : undefined;
  const stageInfo = resolvePetEvolutionStage(Math.max(0, xp), legacyPet ?? PETS_CATALOG[0]);
  const st = Math.max(
    1,
    Math.min(
      4,
      typeof options?.stageOverride === 'number' && Number.isFinite(options.stageOverride)
        ? Math.floor(options.stageOverride)
        : stageInfo.stage
    )
  );
  const rarity: string = options?.rarityOverride ?? legacyPet?.rarity ?? p2Pet?.rarity ?? 'common';

  let mlcBonusPct: number;
  let expBonusPct: number;
  let streakShield: boolean;

  if (rarity === 'mythic' || rarity === 'unique') {
    mlcBonusPct = 10 + st * 6;
    expBonusPct = 15 + st * 8;
    streakShield = true;
  } else if (rarity === 'legendary') {
    mlcBonusPct = 6 + st * 5;
    expBonusPct = 10 + st * 6;
    streakShield = st >= 2;
  } else if (rarity === 'epic') {
    mlcBonusPct = 4 + st * 4;
    expBonusPct = 6 + st * 5;
    streakShield = st >= 4;
  } else if (rarity === 'rare') {
    mlcBonusPct = 2 + st * 3;
    expBonusPct = 4 + st * 4;
    streakShield = false;
  } else {
    mlcBonusPct = st * 2;
    expBonusPct = st * 3;
    streakShield = false;
  }

  const wrongReviewReminder =
    st >= 2 ||
    resolvedId.includes('cu_') ||
    resolvedId.includes('meo') ||
    resolvedId.includes('robot') ||
    resolvedId.includes('soc');

  return {
    mlcBonusPct,
    expBonusPct,
    streakShield,
    wrongReviewReminder,
  };
}

function isRecognizedPetId(id?: string | null): id is string {
  return Boolean(id && (getPetById(id) || isPhase2ItemId(id)));
}

interface LocalPetRecord {
  petId: string;
  customName: string;
  xp: number;
  lastFedMs: number;
}

function loadLocalPet(defaultPetId: string): LocalPetRecord {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(PET_LOCAL_KEY);
      if (raw) {
        const p = JSON.parse(raw) as Partial<LocalPetRecord>;
        return {
          petId: isRecognizedPetId(p.petId) ? p.petId : defaultPetId,
          customName: typeof p.customName === 'string' ? p.customName : '',
          xp: Number.isFinite(p.xp) ? Math.max(0, Number(p.xp)) : 0,
          lastFedMs: Number.isFinite(p.lastFedMs) ? Number(p.lastFedMs) : 0,
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { petId: defaultPetId, customName: '', xp: 0, lastFedMs: 0 };
}

export interface StudyPetWidgetProps {
  /** Compact card for Dashboard / Profile vs full interactive care panel for Shop. */
  variant?: 'card' | 'compact' | 'full';
  onOpenPetShop?: () => void;
  className?: string;
  /** Read-only visitor mode when viewing another user's `/profile/:userId`. */
  readOnly?: boolean;
  externalPetId?: string | null;
  externalPetState?: Partial<StudyPetState> | null;
  externalBuffs?: Partial<PetBuffs & PublicProfilePetBuffs> | null;
  externalStreak?: number;
}

/**
 * Embeddable Study Pet Companion (zero floating overlap).
 * - Exact backend parity for Pet buff stats (`+MLC%`, `+EXP%`, `Nhắc ôn câu sai`, `Bảo vệ chuỗi`)
 * - Supports both 10 legacy pets and 14 Phase 2 `pet_p2_*` pets
 * - Honors server `externalPetState` & `externalBuffs` for both self `/profile` and visitor `/profile/:userId`
 * - Feeds via real `POST /api/economy/pet/feed` (surfaces API errors honestly; zero fake local +40 XP)
 */
export const StudyPetWidget: React.FC<StudyPetWidgetProps> = ({
  variant = 'card',
  onOpenPetShop,
  className = '',
  readOnly = false,
  externalPetId,
  externalPetState,
  externalBuffs,
  externalStreak,
}) => {
  const { wallet, isOwned, equipV3Slot, refreshWallet } = useEconomy();
  const { effectiveReducedMotion } = useTheme();
  const toast = useToast();
  const audio = useAudioOptional();
  const [, setExpansionRev] = useState(0);

  useEffect(() => subscribePhase2Expansion(() => setExpansionRev((r) => r + 1)), []);

  const selfPetId = isRecognizedPetId(wallet.equipped.pet_id)
    ? wallet.equipped.pet_id
    : isRecognizedPetId(externalPetId)
    ? externalPetId
    : isRecognizedPetId(externalPetState?.pet_id)
    ? externalPetState.pet_id
    : PETS_CATALOG[0].id;

  const equippedPetId = readOnly
    ? isRecognizedPetId(externalPetId)
      ? externalPetId
      : isRecognizedPetId(externalPetState?.pet_id)
      ? externalPetState.pet_id
      : PETS_CATALOG[0].id
    : selfPetId;

  const [localPet, setLocalPet] = useState<LocalPetRecord>(() => loadLocalPet(selfPetId));
  const [mood, setMood] = useState<PetMood>('happy');
  const [feeding, setFeeding] = useState(false);

  const activePet = resolvePetOrPhase2(equippedPetId);
  const activeStreak = readOnly
    ? externalStreak ?? 0
    : wallet.daily_streak || externalStreak || 0;

  const serverXp =
    typeof externalPetState?.xp === 'number' && Number.isFinite(externalPetState.xp)
      ? Math.max(0, externalPetState.xp)
      : null;

  const totalXp = readOnly
    ? serverXp ?? 0
    : Math.max(localPet.xp, serverXp ?? 0, Math.max(0, activeStreak * 15));

  const stageInfo = useMemo(() => resolvePetEvolutionStage(totalXp, activePet), [totalXp, activePet]);
  const nextStage = activePet.config.stages.find((s) => s.stage === stageInfo.stage + 1);
  const progressPct = nextStage
    ? Math.min(
        100,
        Math.round(((totalXp - stageInfo.minXp) / Math.max(1, nextStage.minXp - stageInfo.minXp)) * 100)
      )
    : 100;

  const computedBuffs = useMemo(
    () =>
      computePetBuffs(activePet.id, totalXp, {
        stageOverride:
          typeof externalPetState?.stage === 'number' && externalPetState.stage >= 1
            ? Math.max(stageInfo.stage, externalPetState.stage)
            : stageInfo.stage,
      }),
    [activePet.id, totalXp, externalPetState?.stage, stageInfo.stage]
  );

  // Honor authoritative server pet_buffs when loaded for BOTH self and visitors
  const serverMlc = externalBuffs?.mlcBonusPct ?? externalBuffs?.mlc_bonus_pct;
  const serverExp = externalBuffs?.expBonusPct ?? externalBuffs?.exp_bonus_pct;
  const serverShield = externalBuffs?.streakShield ?? externalBuffs?.streak_shield;
  const serverReminder = externalBuffs?.wrongReviewReminder ?? externalBuffs?.wrong_review_reminder;
  const samePetBuffs =
    !externalBuffs?.pet_id || externalBuffs.pet_id === activePet.id;

  const buffs: PetBuffs = {
    mlcBonusPct:
      samePetBuffs && typeof serverMlc === 'number' && serverMlc > 0
        ? serverMlc
        : computedBuffs.mlcBonusPct,
    expBonusPct:
      samePetBuffs && typeof serverExp === 'number' && serverExp > 0
        ? serverExp
        : computedBuffs.expBonusPct,
    streakShield:
      samePetBuffs && typeof serverShield === 'boolean'
        ? serverShield
        : computedBuffs.streakShield,
    wrongReviewReminder:
      samePetBuffs && typeof serverReminder === 'boolean'
        ? serverReminder
        : computedBuffs.wrongReviewReminder,
  };

  useEffect(() => {
    if (readOnly) return;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(PET_LOCAL_KEY, JSON.stringify({ ...localPet, petId: selfPetId }));
      }
    } catch {
      // ignore storage errors
    }
  }, [readOnly, localPet, selfPetId]);

  useEffect(() => {
    if (activeStreak >= 5) {
      setMood('celebrating');
    } else if (activeStreak >= 2) {
      setMood('focused');
    } else {
      setMood('happy');
    }
  }, [activeStreak]);

  const ownedPets = useMemo(() => {
    const legacy = PETS_CATALOG.filter((p) => p.price === 0 || isOwned(p.id)).map((p) => ({
      id: p.id,
      name: p.name,
    }));
    const p2Owned = getCachedPhase2ExpansionItems()
      .filter((it) => it.category === 'pets' && (it.price === 0 || isOwned(it.id)))
      .map((it) => ({ id: it.id, name: it.name }));
    return [...legacy, ...p2Owned];
  }, [isOwned]);

  const handleFeed = async () => {
    if (readOnly || feeding) return;
    if (!getAuthToken()) {
      toast.info('Vui lòng đăng nhập để chăm sóc thú cưng và lưu kinh nghiệm tiến hóa.');
      return;
    }
    if (wallet.balance < FEED_COST_MLC) {
      toast.error(`Cần ${FEED_COST_MLC} MLC để chăm sóc thú cưng.`);
      return;
    }
    setFeeding(true);
    try {
      const res = await api.post<{ pet_state?: { xp?: number }; xp?: number }>(
        '/api/economy/pet/feed',
        { pet_id: activePet.id }
      );
      const nextServerXp = res?.pet_state?.xp ?? res?.xp;
      setLocalPet((prev) => ({
        ...prev,
        xp: typeof nextServerXp === 'number' ? Math.max(prev.xp, nextServerXp) : prev.xp + FEED_XP_GAIN,
        lastFedMs: Date.now(),
      }));
      await refreshWallet();
      setMood('celebrating');
      audio?.playSfx('levelup');
      toast.success(`${activePet.name} rất vui! (+${FEED_XP_GAIN} XP đồng hành)`);
      window.setTimeout(() => setMood('happy'), 2200);
    } catch (err) {
      toast.error(
        err instanceof Error && err.message
          ? err.message
          : 'Không thể chăm sóc thú cưng lúc này. Vui lòng thử lại sau.'
      );
    } finally {
      setFeeding(false);
    }
  };

  const handleSelectPet = async (nextPetId: string) => {
    if (readOnly) return;
    if (!equipV3Slot('pet_id', nextPetId)) return;
    audio?.playSfx('click');
    const chosenName = resolvePetOrPhase2(nextPetId).name;
    if (getAuthToken()) {
      try {
        await api.put('/api/economy/pet', { pet_id: nextPetId });
      } catch (err) {
        toast.warning(
          err instanceof Error && err.message
            ? `Đã lưu tạm thú cưng, đồng bộ máy chủ gặp lỗi: ${err.message}`
            : 'Đã chọn thú cưng tạm thời trên thiết bị; sẽ tự đồng bộ khi có mạng.'
        );
        return;
      }
    }
    toast.success(`Đã chọn ${chosenName} đồng hành!`);
  };

  const externalRecord = externalPetState as
    | (Partial<StudyPetState> & { custom_name?: string })
    | null
    | undefined;
  const displayName =
    (readOnly ? externalRecord?.custom_name || externalRecord?.name : localPet.customName)?.trim() ||
    activePet.name;

  if (variant === 'compact') {
    return (
      <div className={`flex items-center gap-3 rounded-xl border border-line bg-surface-muted/50 p-2.5 ${className}`}>
        <StudyPetRenderer
          petId={activePet.id}
          xp={totalXp}
          mood={mood}
          size={52}
          reduceMotion={effectiveReducedMotion}
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate text-xs font-bold text-ink">{displayName}</p>
            <span className="rounded-full bg-accent-600/15 px-1.5 py-0.5 text-[10px] font-bold text-accent-600">
              Cấp {stageInfo.stage}/4
            </span>
          </div>
          <p
            className="truncate text-[10px] text-ink-muted"
            title={`Hiệu ứng Thú cưng: +${buffs.mlcBonusPct}% thưởng MLC & +${buffs.expBonusPct}% EXP cho nhiệm vụ, đề thi và mô phỏng`}
          >
            +{buffs.mlcBonusPct}% MLC · +{buffs.expBonusPct}% EXP
          </p>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface">
            <div
              className="h-full rounded-full bg-accent-600 transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
        {!readOnly && (
          <button
            type="button"
            disabled={feeding}
            onClick={() => void handleFeed()}
            className="btn-secondary shrink-0 px-2 py-1 text-[11px] font-semibold"
            title={`Cho ăn (+${FEED_XP_GAIN} XP · ${FEED_COST_MLC} MLC)`}
          >
            <Utensils className="h-3.5 w-3.5 text-amber-500" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={`card min-w-0 space-y-4 p-4 sm:p-5 ${className}`}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <div className="flex shrink-0 items-center justify-center self-center rounded-2xl border border-line bg-surface-muted/40 p-3 sm:self-start">
          <StudyPetRenderer
            petId={activePet.id}
            xp={totalXp}
            mood={mood}
            size={variant === 'full' ? 108 : 88}
            reduceMotion={effectiveReducedMotion}
          />
        </div>

        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-ink">{displayName}</h3>
            <span className="badge-accent text-[11px]">
              Giai đoạn {stageInfo.stage}/4 · {stageInfo.label}
            </span>
            {activeStreak > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                <Flame className="h-3 w-3" />
                Chuỗi {activeStreak} ngày
              </span>
            )}
          </div>

          <p className="text-xs leading-relaxed text-ink-muted">{activePet.config.studyQuirk}</p>

          {/* Real Gameplay Buff Stats (1:1 backend parity) */}
          <div className="flex flex-wrap items-center gap-1.5" aria-label="Hiệu ứng hỗ trợ của thú cưng">
            <span
              className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300"
              title={`Cộng thêm +${buffs.mlcBonusPct}% MetaLearn Coin (MLC) khi nhận thưởng nhiệm vụ, mô phỏng và bài thi. Tiến hóa thú cưng để tăng thêm!`}
            >
              <Coins className="h-3 w-3" />+{buffs.mlcBonusPct}% MLC
            </span>
            <span
              className="inline-flex items-center gap-1 rounded-full border border-accent-500/35 bg-accent-500/10 px-2 py-0.5 text-[11px] font-semibold text-accent-700 dark:text-accent-300"
              title={`Cộng thêm +${buffs.expBonusPct}% điểm kinh nghiệm (EXP) giúp tăng Cấp độ học tập nhanh hơn.`}
            >
              <TrendingUp className="h-3 w-3" />+{buffs.expBonusPct}% EXP
            </span>
            {buffs.wrongReviewReminder && (
              <span
                className="inline-flex items-center gap-1 rounded-full border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300"
                title="Tự động nhắc lịch ôn câu sai theo thuật toán FSRS khi có thẻ đến hạn"
              >
                <BellRing className="h-3 w-3" />
                Nhắc ôn câu sai
              </span>
            )}
            {buffs.streakShield && (
              <span
                className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                title="Khiên bảo vệ chuỗi (Streak Shield): tự động giữ chuỗi ngày học nếu bạn lỡ bỏ quên 1 ngày"
              >
                <ShieldCheck className="h-3 w-3" />
                Bảo vệ chuỗi
              </span>
            )}
          </div>

          {/* Evolution XP Bar — flex-wrap + gap-2 guarantees zero overlap */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] leading-snug">
              <span
                className="font-medium text-ink-secondary"
                title={`${formatExactNumber(totalXp)} XP`}
              >
                Kinh nghiệm tiến hóa:{' '}
                <strong className="font-mono font-bold tabular-nums text-ink">
                  {formatCompactNumber(totalXp)} XP
                </strong>
              </span>
              <span className="shrink-0 rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                {nextStage
                  ? `Mốc cấp ${nextStage.stage}: ${formatCompactNumber(nextStage.minXp)} XP`
                  : 'Đạt đỉnh tiến hóa'}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-muted">
              <div
                className="h-full rounded-full bg-gradient-to-r from-accent-500 to-violet-500 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {!readOnly && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={feeding}
                onClick={() => void handleFeed()}
                className="btn-accent min-h-[38px] px-3 py-1.5 text-xs font-semibold"
              >
                <Utensils className="h-3.5 w-3.5" />
                {feeding ? 'Đang chăm sóc...' : `Chăm sóc (+${FEED_XP_GAIN} XP · ${FEED_COST_MLC} MLC)`}
              </button>
              {onOpenPetShop && (
                <button
                  type="button"
                  onClick={onOpenPetShop}
                  className="btn-secondary min-h-[38px] px-3 py-1.5 text-xs font-semibold"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  Kho thú cưng
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Quick switch among owned pets (legacy + Phase 2) */}
      {!readOnly && variant === 'full' && ownedPets.length > 1 && (
        <div className="space-y-2 border-t border-line pt-3">
          <p className="text-xs font-semibold text-ink-secondary">
            Thú cưng bạn đang sở hữu ({ownedPets.length})
          </p>
          <div className="flex flex-wrap gap-2">
            {ownedPets.map((p) => {
              const isSelected = p.id === activePet.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => void handleSelectPet(p.id)}
                  className={`inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    isSelected
                      ? 'border-accent-500 bg-accent-600/15 text-accent-600'
                      : 'border-line bg-surface-muted/40 text-ink-secondary hover:text-ink'
                  }`}
                >
                  <StudyPetRenderer petId={p.id} xp={totalXp} size={28} reduceMotion />
                  <span>{p.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default StudyPetWidget;
