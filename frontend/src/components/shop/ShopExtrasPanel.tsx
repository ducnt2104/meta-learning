import React, { useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Flame,
  Gift,
  ListMusic,
  Loader2,
  PackageOpen,
  ShieldCheck,
  Sparkles,
  Swords,
  Ticket,
  Zap,
} from 'lucide-react';
import { ALL_CATALOG_ITEMS, RARITY_META, getAnyCatalogItemById } from '@/catalog';
import type { Rarity } from '@/catalog/types';
import { useAudioOptional } from '@/contexts/AudioContext';
import { useEconomy } from '@/contexts/EconomyContext';
import { useToast } from '@/contexts/ToastContext';
import { dispatchTaskEffect } from '@/effects/canvasEngine';
import { api } from '@/lib/api';

const PITY_STORAGE_KEY = 'metalearn_mystery_pity_v3';

export interface MysteryBoxTier {
  id: 'standard' | 'epic' | 'mythic';
  name: string;
  description: string;
  price: number;
  pityThreshold: number;
  guaranteedRarity: Rarity;
  accent: string;
  rates: string;
}

export const MYSTERY_BOX_TIERS: MysteryBoxTier[] = [
  {
    id: 'standard',
    name: 'Rương Tri Thức',
    description: 'Cơ hội nhận danh hiệu, huy hiệu, khung chat, nhãn dán và hiệu ứng tương tác.',
    price: 150,
    pityThreshold: 10,
    guaranteedRarity: 'epic',
    accent: '#0EA5E9',
    rates: 'Phổ thông 55% · Hiếm 30% · Sử thi 12% · Huyền thoại 3%',
  },
  {
    id: 'epic',
    name: 'Rương Tinh Vân',
    description: 'Tập trung vật phẩm Hiếm trở lên cùng cơ hội mở khóa thú cưng và nền động.',
    price: 380,
    pityThreshold: 8,
    guaranteedRarity: 'legendary',
    accent: '#A855F7',
    rates: 'Hiếm 48% · Sử thi 34% · Huyền thoại 14% · Thần thoại 4%',
  },
  {
    id: 'mythic',
    name: 'Rương Thần Thoại',
    description: 'Bộ sưu tập đỉnh cao với tỷ lệ Huyền thoại & Thần thoại vượt trội.',
    price: 780,
    pityThreshold: 5,
    guaranteedRarity: 'mythic',
    accent: '#EC4899',
    rates: 'Sử thi 45% · Huyền thoại 38% · Thần thoại 17%',
  },
];

export interface UtilityOffer {
  id: 'streak_freeze' | 'double_mlc_24h' | 'ai_pro_pack' | 'extra_playlist_slots' | 'arena_ticket';
  name: string;
  description: string;
  price: number;
  badge: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const UTILITY_OFFERS: UtilityOffer[] = [
  {
    id: 'streak_freeze',
    name: 'Khiên Bảo Vệ Chuỗi (Streak Freeze)',
    description: 'Tự động giữ nguyên chuỗi điểm danh khi bạn bận một ngày không thể đăng nhập.',
    price: 180,
    badge: '1 lượt bảo vệ',
    icon: ShieldCheck,
  },
  {
    id: 'arena_ticket',
    name: 'Vé Đấu Trường Học Thuật Tuần',
    description: 'Ghi danh giải đấu xếp hạng cuối tuần để tranh top nhận Ngọc Tri Thức (MLG) hiếm và danh hiệu mùa.',
    price: 150,
    badge: '1 vé giải đấu',
    icon: Swords,
  },
  {
    id: 'double_mlc_24h',
    name: 'Nhân đôi XP & MLC (24 giờ)',
    description: 'Tăng tốc nhận thưởng khi làm đề thi, ôn câu sai và hoàn thành Pomodoro trong 24h.',
    price: 320,
    badge: 'Hiệu lực 24h',
    icon: Zap,
  },
  {
    id: 'ai_pro_pack',
    name: 'Gói Lượt AI Phân tích Chuyên sâu',
    description: 'Thêm lượt hỏi đáp Socratic, giải thích câu sai và tạo phòng thí nghiệm AI ưu tiên.',
    price: 250,
    badge: '+20 lượt AI',
    icon: Sparkles,
  },
  {
    id: 'extra_playlist_slots',
    name: 'Mở rộng Danh sách phát Âm thanh',
    description: 'Tăng thêm 3 ô Playlist cá nhân để lưu các đường dẫn nhạc học tập yêu thích.',
    price: 200,
    badge: '+3 Playlist',
    icon: ListMusic,
  },
];

function loadPityMap(): Record<string, number> {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(PITY_STORAGE_KEY);
      if (raw) return JSON.parse(raw) as Record<string, number>;
    }
  } catch {
    // ignore
  }
  return { standard: 0, epic: 0, mythic: 0 };
}

export interface ShopExtrasPanelProps {
  mode: 'mystery' | 'utilities' | 'giftcode';
}

export const ShopExtrasPanel: React.FC<ShopExtrasPanelProps> = ({ mode }) => {
  const { wallet, isOwned, refreshWallet } = useEconomy();
  const audio = useAudioOptional();
  const toast = useToast();

  const [pityMap, setPityMap] = useState<Record<string, number>>(loadPityMap);
  const [openingTier, setOpeningTier] = useState<string | null>(null);
  const [lastDrop, setLastDrop] = useState<{
    itemId: string;
    itemName: string;
    rarity: Rarity;
    duplicateRefundMlc?: number;
  } | null>(null);

  const [buyingUtility, setBuyingUtility] = useState<string | null>(null);
  const [giftcode, setGiftcode] = useState('');
  const [redeemingCode, setRedeemingCode] = useState(false);
  const [redeemResult, setRedeemResult] = useState<string | null>(null);

  const savePity = (next: Record<string, number>) => {
    setPityMap(next);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(PITY_STORAGE_KEY, JSON.stringify(next));
      }
    } catch {
      // ignore
    }
  };

  const handleOpenMysteryBox = async (tier: MysteryBoxTier) => {
    if (openingTier) return;
    if (wallet.balance < tier.price) {
      toast.error(`Cần ${tier.price.toLocaleString('vi-VN')} MLC để mở ${tier.name}.`);
      return;
    }

    setOpeningTier(tier.id);
    setLastDrop(null);
    try {
      const res = await api.post<{
        item_id?: string;
        item_name?: string;
        rarity?: Rarity;
        pity_count?: number;
        duplicate_refund_mlc?: number;
        reward?: { item_id?: string; name?: string; rarity?: Rarity };
      }>('/api/economy/mystery-box', { tier: tier.id, box_id: tier.id });

      const itemId = res.item_id || res.reward?.item_id || '';
      const catalogItem = getAnyCatalogItemById(itemId);
      const rarity: Rarity = res.rarity || res.reward?.rarity || catalogItem?.rarity || 'rare';
      const itemName = res.item_name || res.reward?.name || catalogItem?.name || 'Phần thưởng đặc biệt';

      setLastDrop({
        itemId,
        itemName,
        rarity,
        duplicateRefundMlc: res.duplicate_refund_mlc,
      });

      const nextPity =
        typeof res.pity_count === 'number'
          ? res.pity_count
          : rarity === tier.guaranteedRarity || rarity === 'mythic'
          ? 0
          : (pityMap[tier.id] || 0) + 1;
      savePity({ ...pityMap, [tier.id]: nextPity });

      audio?.playSfx(rarity === 'mythic' || rarity === 'legendary' ? 'levelup' : 'gift');
      dispatchTaskEffect();
      await refreshWallet();
      toast.success(`Chúc mừng! Bạn mở được "${itemName}"!`);
    } catch (err) {
      // Surface real server error if balance/auth failed; otherwise inform cleanly
      const msg = err instanceof Error ? err.message : 'Chưa thể mở rương lúc này. Vui lòng đăng nhập và thử lại.';
      toast.error(msg);
    } finally {
      setOpeningTier(null);
    }
  };

  const handleBuyUtility = async (offer: UtilityOffer) => {
    if (buyingUtility) return;
    if (wallet.balance < offer.price) {
      toast.error(`Cần ${offer.price.toLocaleString('vi-VN')} MLC để mua "${offer.name}".`);
      return;
    }
    setBuyingUtility(offer.id);
    try {
      await api.post('/api/economy/utility', { utility_id: offer.id });
      if (offer.id === 'extra_playlist_slots') {
        audio?.expandPlaylistSlots(3);
      }
      audio?.playSfx('unlock');
      await refreshWallet();
      toast.success(`Đã kích hoạt "${offer.name}" thành công!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Chưa thể kích hoạt tiện ích lúc này.';
      toast.error(msg);
    } finally {
      setBuyingUtility(null);
    }
  };

  const handleRedeemGiftcode = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = giftcode.trim().toUpperCase();
    if (!code || redeemingCode) return;

    setRedeemingCode(true);
    setRedeemResult(null);
    try {
      const res = await api.post<{
        message?: string;
        coins_awarded?: number;
        items_awarded?: string[];
      }>('/api/giftcodes/redeem', { code });

      const parts: string[] = [];
      if (res.coins_awarded && res.coins_awarded > 0) {
        parts.push(`+${res.coins_awarded.toLocaleString('vi-VN')} MLC`);
      }
      if (Array.isArray(res.items_awarded) && res.items_awarded.length > 0) {
        parts.push(`${res.items_awarded.length} vật phẩm`);
      }
      const summary = res.message || `Đã nhận thưởng mã ${code}${parts.length ? `: ${parts.join(' · ')}` : ''}!`;
      setRedeemResult(summary);
      setGiftcode('');
      audio?.playSfx('gift');
      dispatchTaskEffect();
      await refreshWallet();
      toast.success(summary);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Mã quà tặng không hợp lệ hoặc đã hết lượt sử dụng.';
      toast.error(msg);
    } finally {
      setRedeemingCode(false);
    }
  };

  if (mode === 'mystery') {
    const ownedCatalogCount = ALL_CATALOG_ITEMS.filter((i) => i.price > 0 && isOwned(i.id)).length;
    return (
      <section className="space-y-4">
        <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500">
              <PackageOpen className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-ink">Rương Kho Báu & Bảo Hiểm Pity</h3>
              <p className="text-xs text-ink-muted">
                Tích lũy điểm bảo hiểm mỗi lần mở — đảm bảo nhận vật phẩm bậc cao khi đạt mốc. Vật phẩm trùng hoàn lại MLC.
              </p>
            </div>
          </div>
          <span className="badge-neutral text-xs">Đã sưu tầm: {ownedCatalogCount} vật phẩm trả phí</span>
        </div>

        {lastDrop && (
          <div
            key={`${lastDrop.itemId}_${Date.now()}`}
            className="ml-mystery-reveal-3d card relative overflow-hidden border-2 p-5"
            style={{
              borderColor: RARITY_META[lastDrop.rarity].borderColor,
              backgroundColor: RARITY_META[lastDrop.rarity].bgTint,
            }}
          >
            <div
              aria-hidden="true"
              className="ml-rarity-rays-bg pointer-events-none absolute -right-12 -top-12 h-48 w-48 opacity-25"
              style={{
                background: `conic-gradient(from 0deg, transparent, ${RARITY_META[lastDrop.rarity].color}, transparent 25%, ${RARITY_META[lastDrop.rarity].color} 50%, transparent 75%)`,
                borderRadius: '9999px',
              }}
            />
            <div className="relative flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <span
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 bg-surface shadow-md"
                  style={{ borderColor: RARITY_META[lastDrop.rarity].color }}
                >
                  <Sparkles className="h-6 w-6" style={{ color: RARITY_META[lastDrop.rarity].color }} />
                </span>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide" style={{ color: RARITY_META[lastDrop.rarity].color }}>
                    Vừa mở khóa · {RARITY_META[lastDrop.rarity].label}
                  </p>
                  <p className="text-base font-extrabold text-ink">{lastDrop.itemName}</p>
                  {lastDrop.duplicateRefundMlc && lastDrop.duplicateRefundMlc > 0 && (
                    <p className="text-xs text-ink-secondary">
                      Vật phẩm đã sở hữu — đã hoàn lại +{lastDrop.duplicateRefundMlc} MLC vào ví.
                    </p>
                  )}
                </div>
              </div>
              <CheckCircle2 className="h-6 w-6 text-status-success" />
            </div>
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-3">
          {MYSTERY_BOX_TIERS.map((tier) => {
            const pity = pityMap[tier.id] || 0;
            const pityPct = Math.min(100, Math.round((pity / tier.pityThreshold) * 100));
            const guaranteeMeta = RARITY_META[tier.guaranteedRarity];
            const isOpening = openingTier === tier.id;
            return (
              <article
                key={tier.id}
                className="card flex flex-col justify-between gap-4 p-4 border-2 transition-transform hover:-translate-y-0.5"
                style={{ borderColor: `${tier.accent}66` }}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span
                      className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-md"
                      style={{ backgroundColor: tier.accent }}
                    >
                      <Gift className="h-5 w-5" />
                    </span>
                    <span
                      className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                      style={{ backgroundColor: guaranteeMeta.bgTint, color: guaranteeMeta.color }}
                    >
                      Bảo hiểm: {guaranteeMeta.label}
                    </span>
                  </div>

                  <div>
                    <h4 className="text-base font-bold text-ink">{tier.name}</h4>
                    <p className="mt-1 text-xs text-ink-muted">{tier.description}</p>
                  </div>

                  <p className="rounded-lg bg-surface-muted/60 px-2.5 py-1.5 text-[11px] text-ink-secondary">
                    {tier.rates}
                  </p>

                  {/* Pity Counter Bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-ink-secondary">Bộ đếm Pity</span>
                      <span className="font-mono font-bold text-ink">
                        {pity} / {tier.pityThreshold}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pityPct}%`, backgroundColor: tier.accent }}
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={Boolean(openingTier)}
                  onClick={() => void handleOpenMysteryBox(tier)}
                  className="btn-accent w-full justify-center py-2.5 text-xs font-bold"
                >
                  {isOpening ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Đang mở rương...
                    </>
                  ) : (
                    <>
                      <Coins className="h-4 w-4" />
                      Mở Rương · {tier.price.toLocaleString('vi-VN')} MLC
                    </>
                  )}
                </button>
              </article>
            );
          })}
        </div>
      </section>
    );
  }

  if (mode === 'utilities') {
    return (
      <section className="space-y-4">
        <div className="card flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600">
            <Flame className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-ink">Tiện ích MetaLearn Coin</h3>
            <p className="text-xs text-ink-muted">
              Dùng MLC tích lũy để bảo vệ chuỗi ngày học, tăng tốc thưởng và mở rộng không gian cá nhân.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {UTILITY_OFFERS.map((offer) => {
            const Icon = offer.icon;
            const busy = buyingUtility === offer.id;
            return (
              <article key={offer.id} className="card flex flex-col justify-between gap-4 p-4">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-600/15 text-accent-600">
                      <Icon className="h-4.5 w-4.5" />
                    </span>
                    <span className="badge-neutral text-[11px]">{offer.badge}</span>
                  </div>
                  <h4 className="text-sm font-bold text-ink">{offer.name}</h4>
                  <p className="text-xs text-ink-muted">{offer.description}</p>
                </div>

                <button
                  type="button"
                  disabled={Boolean(buyingUtility)}
                  onClick={() => void handleBuyUtility(offer)}
                  className="btn-accent w-full justify-center py-2 text-xs font-bold"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      <Coins className="h-3.5 w-3.5" />
                      Kích hoạt · {offer.price.toLocaleString('vi-VN')} MLC
                    </>
                  )}
                </button>
              </article>
            );
          })}
        </div>
      </section>
    );
  }

  return (
    <section className="card max-w-xl space-y-4 p-5">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-600/15 text-accent-600">
          <Ticket className="h-5 w-5" />
        </span>
        <div>
          <h3 className="text-base font-bold text-ink">Nhập Mã Quà Tặng (Giftcode)</h3>
          <p className="text-xs text-ink-muted">
            Nhập mã sự kiện hoặc mã từ giáo viên để nhận MetaLearn Coin và vật phẩm độc quyền.
          </p>
        </div>
      </div>

      <form onSubmit={(e) => void handleRedeemGiftcode(e)} className="flex flex-col gap-2.5 sm:flex-row">
        <input
          value={giftcode}
          onChange={(e) => setGiftcode(e.target.value.toUpperCase())}
          placeholder="Nhập mã quà tặng (VD: METALEARN2026)..."
          maxLength={40}
          className="input flex-1 font-mono text-sm uppercase tracking-wider"
        />
        <button
          type="submit"
          disabled={redeemingCode || !giftcode.trim()}
          className="btn-accent shrink-0 px-5 text-xs font-bold"
        >
          {redeemingCode ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Đổi quà ngay'}
        </button>
      </form>

      {redeemResult && (
        <div className="flex items-center gap-2 rounded-xl border border-status-success/40 bg-status-success/10 px-3 py-2.5 text-xs font-semibold text-status-success">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{redeemResult}</span>
        </div>
      )}
    </section>
  );
};

export default ShopExtrasPanel;
