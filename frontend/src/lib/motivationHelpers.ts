import { resolvePetEvolutionStage, PETS_CATALOG, getPetById } from '@/catalog';
import { computePetBuffs } from '@/components/shop/StudyPetWidget';
import type { MotivationNextAction, MotivationSummaryResponse } from '@/lib/api';
import { computeRpgLevel, type RpgLevelInfo } from '@/lib/format';
import type { UserWallet } from '@/types';

export const TOTAL_CATALOG_FALLBACK = 1080;

export interface MotivationLoopMetrics {
  streakDays: number;
  levelInfo: RpgLevelInfo;
  mlcBalance: number;
  ownedItemsCount: number;
  totalCatalogCount: number;
  ownedCatalogPct: number;
  petId: string;
  petName: string;
  petStage: number;
  petMlcBonusPct: number;
  petExpBonusPct: number;
  petStreakShield: boolean;
  questsClaimableCount: number;
  questsCompletedToday: number;
  questsTotalToday: number;
  labsCompletedCount: number;
  examsCompletedCount: number;
  mistakesDueCount: number;
  joinedClassesCount: number;
  nextActions: MotivationNextAction[];
  source: 'server' | 'local';
}

function safeNonNegInt(val: unknown, fallback = 0): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0, Math.floor(val));
}

function safePct(num: number, den: number): number {
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((num / den) * 100)));
}

/**
 * Pure, NaN-proof metrics builder unifying `GET /api/quests/motivation-summary`
 * with live `useEconomy()` wallet state when offline or loading.
 */
export function buildMotivationMetrics(
  summary: MotivationSummaryResponse | null,
  wallet: UserWallet
): MotivationLoopMetrics {
  const localOwnedCount = wallet.owned_items?.length ?? 0;
  const exp = safeNonNegInt(summary?.exp, safeNonNegInt(wallet.exp, 0));
  const computedLevel = computeRpgLevel(exp);
  const levelInfo: RpgLevelInfo = summary?.level_info
    ? {
        level: Math.max(1, safeNonNegInt(summary.level_info.level, computedLevel.level)),
        exp,
        levelExpStart: safeNonNegInt(
          summary.level_info.level_exp_start,
          computedLevel.levelExpStart
        ),
        nextLevelExp: Math.max(
          1,
          safeNonNegInt(summary.level_info.next_level_exp, computedLevel.nextLevelExp)
        ),
        expInLevel: safeNonNegInt(
          summary.level_info.exp_in_level,
          computedLevel.expInLevel
        ),
        expNeededInLevel: Math.max(
          1,
          safeNonNegInt(
            summary.level_info.exp_needed_in_level,
            computedLevel.expNeededInLevel
          )
        ),
        progressPct:
          typeof summary.level_info.progress_pct === 'number' &&
          Number.isFinite(summary.level_info.progress_pct)
            ? Math.max(0, Math.min(100, summary.level_info.progress_pct))
            : computedLevel.progressPct,
      }
    : computedLevel;

  const petId = (summary?.pet_id || wallet.equipped?.pet_id || PETS_CATALOG[0].id).trim();
  const petMeta = getPetById(petId) ?? PETS_CATALOG[0];
  const localStage = resolvePetEvolutionStage(safeNonNegInt(wallet.exp, 0), petMeta).stage;
  const petStage = Math.max(1, Math.min(4, safeNonNegInt(summary?.pet_stage, localStage)));
  const localBuffs = computePetBuffs(petId, exp, { stageOverride: petStage });

  const petMlcBonusPct = safeNonNegInt(
    summary?.pet_buffs?.mlc_bonus_pct,
    localBuffs.mlcBonusPct
  );
  const petExpBonusPct = safeNonNegInt(
    summary?.pet_buffs?.exp_bonus_pct,
    localBuffs.expBonusPct
  );
  const petStreakShield =
    typeof summary?.pet_buffs?.streak_shield === 'boolean'
      ? summary.pet_buffs.streak_shield
      : localBuffs.streakShield;

  const ownedItemsCount = safeNonNegInt(summary?.owned_items_count, localOwnedCount);
  const totalCatalogCount = Math.max(
    1,
    safeNonNegInt(summary?.total_catalog_count, TOTAL_CATALOG_FALLBACK)
  );

  const labsCompletedCount = safeNonNegInt(summary?.labs_completed_count, 0);
  const examsCompletedCount = safeNonNegInt(summary?.exams_completed_count, 0);
  const mistakesDueCount = safeNonNegInt(summary?.mistakes_due_count, 0);
  const questsClaimableCount = safeNonNegInt(summary?.quests_claimable_count, 0);
  const questsCompletedToday = safeNonNegInt(summary?.quests_completed_today, 0);
  const questsTotalToday = safeNonNegInt(summary?.quests_total_today, 0);
  const joinedClassesCount = safeNonNegInt(summary?.joined_classes_count, 0);

  const fallbackActions: MotivationNextAction[] = [];
  if (questsClaimableCount > 0) {
    fallbackActions.push({
      id: 'claim-quests',
      label: `Nhận ${questsClaimableCount} thưởng nhiệm vụ đang chờ`,
      reward_hint: `+${petMlcBonusPct}% Pet Buff`,
      href: '/quests',
      category: 'quests',
    });
  }
  if (mistakesDueCount > 0) {
    fallbackActions.push({
      id: 'review-mistakes',
      label: `Ôn ${mistakesDueCount} câu sai đến hạn`,
      reward_hint: '+EXP & MLC',
      href: '/exams?tab=history&spaced=1',
      category: 'review',
    });
  }
  if (fallbackActions.length < 3) {
    fallbackActions.push({
      id: 'explore-labs',
      label: 'Thực hành 1 mô phỏng 2D/3D mới',
      reward_hint: '+30 MLC · +40 EXP',
      href: '/library',
      category: 'lab',
    });
  }

  return {
    streakDays: safeNonNegInt(summary?.streak_days, safeNonNegInt(wallet.daily_streak, 0)),
    levelInfo,
    mlcBalance: safeNonNegInt(summary?.mlc_balance, safeNonNegInt(wallet.balance, 0)),
    ownedItemsCount,
    totalCatalogCount,
    ownedCatalogPct: safePct(ownedItemsCount, totalCatalogCount),
    petId,
    petName: petMeta.name,
    petStage,
    petMlcBonusPct,
    petExpBonusPct,
    petStreakShield,
    questsClaimableCount,
    questsCompletedToday,
    questsTotalToday,
    labsCompletedCount,
    examsCompletedCount,
    mistakesDueCount,
    joinedClassesCount,
    nextActions:
      Array.isArray(summary?.next_actions) && summary.next_actions.length > 0
        ? summary.next_actions.slice(0, 4)
        : fallbackActions.slice(0, 4),
    source: summary ? 'server' : 'local',
  };
}
