import React, { useEffect, useMemo, useState } from 'react';
import { Flame, Heart, Sparkles, Utensils } from 'lucide-react';
import { PETS_CATALOG, getPetById, resolvePetEvolutionStage } from '@/catalog';
import { useEconomy } from '@/contexts/EconomyContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { useAudioOptional } from '@/contexts/AudioContext';
import { StudyPetRenderer, type PetMood } from '@/effects/StudyPetRenderer';
import { api, getAuthToken } from '@/lib/api';

const PET_LOCAL_KEY = 'metalearn_study_pet_v3';
const FEED_COST_MLC = 20;
const FEED_XP_GAIN = 40;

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
          petId: p.petId && getPetById(p.petId) ? p.petId : defaultPetId,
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
}

/**
 * Embeddable Study Pet Companion (zero floating overlap).
 * Reacts to user study streak, feeds via backend `POST /api/economy/pet/feed` (with local fallback),
 * and evolves smoothly across 4 stages.
 */
export const StudyPetWidget: React.FC<StudyPetWidgetProps> = ({
  variant = 'card',
  onOpenPetShop,
  className = '',
}) => {
  const { wallet, isOwned, equipV3Slot, refreshWallet } = useEconomy();
  const { settings } = useTheme();
  const toast = useToast();
  const audio = useAudioOptional();

  const equippedPetId =
    (wallet.equipped.pet_id && getPetById(wallet.equipped.pet_id) ? wallet.equipped.pet_id : null) ??
    PETS_CATALOG[0].id;

  const [localPet, setLocalPet] = useState<LocalPetRecord>(() => loadLocalPet(equippedPetId));
  const [mood, setMood] = useState<PetMood>('happy');
  const [feeding, setFeeding] = useState(false);

  const activePet = getPetById(equippedPetId) ?? PETS_CATALOG[0];
  const streakXpBonus = Math.max(0, (wallet.daily_streak || 0) * 15);
  const totalXp = Math.max(localPet.xp, streakXpBonus);
  const stageInfo = useMemo(() => resolvePetEvolutionStage(totalXp, activePet), [totalXp, activePet]);
  const nextStage = activePet.config.stages.find((s) => s.stage === stageInfo.stage + 1);
  const progressPct = nextStage
    ? Math.min(
        100,
        Math.round(((totalXp - stageInfo.minXp) / Math.max(1, nextStage.minXp - stageInfo.minXp)) * 100),
      )
    : 100;

  useEffect(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(PET_LOCAL_KEY, JSON.stringify({ ...localPet, petId: equippedPetId }));
      }
    } catch {
      // ignore
    }
  }, [localPet, equippedPetId]);

  useEffect(() => {
    if ((wallet.daily_streak || 0) >= 5) {
      setMood('celebrating');
    } else if ((wallet.daily_streak || 0) >= 2) {
      setMood('focused');
    } else {
      setMood('happy');
    }
  }, [wallet.daily_streak]);

  const ownedPets = useMemo(
    () => PETS_CATALOG.filter((p) => p.price === 0 || isOwned(p.id)),
    [isOwned],
  );

  const handleFeed = async () => {
    if (feeding) return;
    if (wallet.balance < FEED_COST_MLC) {
      toast.error(`Cần ${FEED_COST_MLC} MLC để chăm sóc thú cưng.`);
      return;
    }
    setFeeding(true);
    try {
      if (getAuthToken()) {
        const res = await api.post<{ pet_state?: { xp?: number }; xp?: number }>(
          '/api/economy/pet/feed',
          { pet_id: activePet.id },
        );
        const serverXp = res?.pet_state?.xp ?? res?.xp;
        setLocalPet((prev) => ({
          ...prev,
          xp: typeof serverXp === 'number' ? Math.max(prev.xp, serverXp) : prev.xp + FEED_XP_GAIN,
          lastFedMs: Date.now(),
        }));
        await refreshWallet();
      } else {
        setLocalPet((prev) => ({
          ...prev,
          xp: prev.xp + FEED_XP_GAIN,
          lastFedMs: Date.now(),
        }));
      }
      setMood('celebrating');
      audio?.playSfx('levelup');
      toast.success(`${activePet.name} rất vui! (+${FEED_XP_GAIN} XP đồng hành)`);
      window.setTimeout(() => setMood('happy'), 2200);
    } catch {
      // Graceful local update when offline or endpoint pending
      setLocalPet((prev) => ({
        ...prev,
        xp: prev.xp + FEED_XP_GAIN,
        lastFedMs: Date.now(),
      }));
      setMood('celebrating');
      audio?.playSfx('quest');
      toast.success(`Đã chăm sóc ${activePet.name} (+${FEED_XP_GAIN} XP).`);
      window.setTimeout(() => setMood('happy'), 2000);
    } finally {
      setFeeding(false);
    }
  };

  const handleSelectPet = async (nextPetId: string) => {
    if (!equipV3Slot('pet_id', nextPetId)) return;
    audio?.playSfx('click');
    if (getAuthToken()) {
      api.put('/api/economy/pet', { pet_id: nextPetId }).catch(() => {});
    }
    toast.success(`Đã chọn ${getPetById(nextPetId)?.name ?? 'Thú cưng'} đồng hành!`);
  };

  if (variant === 'compact') {
    return (
      <div className={`flex items-center gap-3 rounded-xl border border-line bg-surface-muted/50 p-2.5 ${className}`}>
        <StudyPetRenderer
          petId={activePet.id}
          xp={totalXp}
          mood={mood}
          size={52}
          reduceMotion={settings.reduceMotion || settings.lowSpecMode}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="truncate text-xs font-bold text-ink">{activePet.name}</p>
            <span className="rounded-full bg-accent-600/15 px-1.5 py-0.5 text-[10px] font-bold text-accent-600">
              Cấp {stageInfo.stage}
            </span>
          </div>
          <p className="truncate text-[10px] text-ink-muted">{stageInfo.label}</p>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface">
            <div
              className="h-full rounded-full bg-accent-600 transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
        <button
          type="button"
          disabled={feeding}
          onClick={() => void handleFeed()}
          className="btn-secondary shrink-0 px-2 py-1 text-[11px] font-semibold"
          title={`Cho ăn (+${FEED_XP_GAIN} XP · ${FEED_COST_MLC} MLC)`}
        >
          <Utensils className="h-3.5 w-3.5 text-amber-500" />
        </button>
      </div>
    );
  }

  return (
    <div className={`card space-y-4 p-4 sm:p-5 ${className}`}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center justify-center rounded-2xl border border-line bg-surface-muted/40 p-3">
          <StudyPetRenderer
            petId={activePet.id}
            xp={totalXp}
            mood={mood}
            size={variant === 'full' ? 110 : 88}
            reduceMotion={settings.reduceMotion || settings.lowSpecMode}
          />
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-ink">{activePet.name}</h3>
            <span className="badge-accent text-[11px]">
              Giai đoạn {stageInfo.stage}/4 · {stageInfo.label}
            </span>
            {(wallet.daily_streak || 0) > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                <Flame className="h-3 w-3" />
                Chuỗi {wallet.daily_streak} ngày
              </span>
            )}
          </div>

          <p className="text-xs text-ink-muted">{activePet.config.studyQuirk}</p>

          {/* Evolution XP Bar */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-ink-secondary">
                Kinh nghiệm tiến hóa: <strong className="font-mono text-ink">{totalXp} XP</strong>
              </span>
              <span className="text-ink-muted">
                {nextStage ? `Cấp ${nextStage.stage}: ${nextStage.minXp} XP` : 'Đạt đỉnh tiến hóa'}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
              <div
                className="h-full rounded-full bg-gradient-to-r from-accent-500 to-violet-500 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={feeding}
              onClick={() => void handleFeed()}
              className="btn-accent px-3 py-1.5 text-xs font-semibold"
            >
              <Utensils className="h-3.5 w-3.5" />
              Chăm sóc (+{FEED_XP_GAIN} XP · {FEED_COST_MLC} MLC)
            </button>
            <button
              type="button"
              onClick={() => {
                setMood('celebrating');
                audio?.playSfx('click');
                window.setTimeout(() => setMood('happy'), 1400);
              }}
              className="btn-secondary px-3 py-1.5 text-xs font-semibold"
            >
              <Heart className="h-3.5 w-3.5 text-rose-500" />
              Cổ vũ
            </button>
            {onOpenPetShop && (
              <button type="button" onClick={onOpenPetShop} className="btn-ghost text-xs font-semibold">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                Xem thêm thú cưng
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Quick switch among owned pets */}
      {variant === 'full' && ownedPets.length > 1 && (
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
