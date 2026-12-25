import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, ShoppingBag, Sparkles, X } from 'lucide-react';
import { STICKERS_CATALOG } from '@/catalog/stickers';
import {
  getCachedPhase2ExpansionItems,
  loadPhase2ExpansionItems,
} from '@/catalog/phase2ExpansionLoader';
import type { Phase2ExpansionItem } from '@/catalog/shopTaxonomy';
import { useEconomy } from '@/contexts/EconomyContext';
import { buildPhase2PackStickers, type ResolvedSticker } from '@/lib/communityHelpers';

interface StickerPackGroup {
  packId: string;
  name: string;
  themeColor: string;
  stickers: ResolvedSticker[];
}

export function StickerPicker({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (sticker: ResolvedSticker) => void;
}) {
  const { wallet } = useEconomy();
  const [p2Items, setP2Items] = useState<Phase2ExpansionItem[]>(() =>
    getCachedPhase2ExpansionItems()
  );
  const [activePackId, setActivePackId] = useState<string>('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!open) return;
    let alive = true;
    if (p2Items.length === 0) {
      void loadPhase2ExpansionItems().then((items) => {
        if (alive) setP2Items(items);
      });
    }
    return () => {
      alive = false;
    };
  }, [open, p2Items.length]);

  const ownedSet = useMemo(() => new Set(wallet.owned_items || []), [wallet.owned_items]);

  const packs = useMemo<StickerPackGroup[]>(() => {
    const groups: StickerPackGroup[] = [];

    // 1. Starter free & owned legacy packs (10 packs)
    for (const pack of STICKERS_CATALOG) {
      const unlocked = pack.price === 0 || ownedSet.has(pack.id);
      if (!unlocked) continue;
      groups.push({
        packId: pack.id,
        name: pack.name,
        themeColor: pack.config.themeColor,
        stickers: pack.config.stickers.map((s) => ({
          id: `${pack.id}:${s.code}`,
          packId: pack.id,
          packName: pack.name,
          glyph: s.glyph,
          label: s.label,
          bg: s.bg,
          accent: s.accent,
        })),
      });
    }

    // 2. Owned Phase 2 sticker packs
    const p2Stickers = p2Items.filter(
      (it) => it.category === 'stickers' && (it.price === 0 || ownedSet.has(it.id))
    );
    for (const p2 of p2Stickers) {
      groups.push({
        packId: p2.id,
        name: p2.name,
        themeColor: p2.colors[1] || '#4F46E5',
        stickers: buildPhase2PackStickers(p2.id),
      });
    }

    return groups;
  }, [ownedSet, p2Items]);

  const selectedPack = useMemo(() => {
    if (packs.length === 0) return null;
    return packs.find((p) => p.packId === activePackId) || packs[0];
  }, [packs, activePackId]);

  const visibleStickers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return selectedPack?.stickers || [];
    const matches: ResolvedSticker[] = [];
    for (const p of packs) {
      for (const s of p.stickers) {
        if (
          s.label.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          s.glyph.includes(q)
        ) {
          matches.push(s);
        }
      }
    }
    return matches;
  }, [packs, selectedPack, search]);

  if (!open) return null;

  return (
    <div
      className="absolute bottom-full left-0 z-40 mb-2 w-[min(360px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
      role="dialog"
      aria-label="Chọn nhãn dán"
    >
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
          <Sparkles className="h-3.5 w-3.5 text-accent-600" />
          <span>Nhãn dán của bạn ({packs.length} bộ)</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
          aria-label="Đóng bảng nhãn dán"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Search */}
      <div className="border-b border-line px-3 py-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-ink-muted" />
          <input
            type="text"
            className="input py-1 pl-8 text-xs"
            placeholder="Tìm nhãn dán theo từ khóa..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Pack Tabs */}
      {!search.trim() && packs.length > 0 && (
        <div className="flex gap-1 overflow-x-auto border-b border-line px-2 py-1.5 scrollbar-none">
          {packs.map((pack) => {
            const active = selectedPack?.packId === pack.packId;
            return (
              <button
                key={pack.packId}
                type="button"
                onClick={() => setActivePackId(pack.packId)}
                className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-accent-600 text-white shadow-sm'
                    : 'bg-surface-muted/60 text-ink-secondary hover:bg-surface-muted hover:text-ink'
                }`}
                title={pack.name}
              >
                <span>{pack.stickers[0]?.glyph || '✨'}</span>
                <span className="max-w-[96px] truncate">{pack.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Sticker Grid */}
      <div className="grid max-h-56 grid-cols-3 gap-2 overflow-y-auto p-2.5">
        {visibleStickers.length === 0 ? (
          <p className="col-span-3 py-6 text-center text-xs text-ink-muted">
            Không tìm thấy nhãn dán phù hợp.
          </p>
        ) : (
          visibleStickers.map((stk) => (
            <button
              key={stk.id}
              type="button"
              onClick={() => {
                onSelect(stk);
                onClose();
              }}
              style={{ backgroundColor: stk.bg, borderColor: `${stk.accent}44` }}
              className="flex flex-col items-center justify-center gap-1 rounded-xl border p-2 text-center transition-transform hover:scale-[1.04] active:scale-95"
              title={`${stk.label} (${stk.packName})`}
            >
              <span className="text-2xl leading-none">{stk.glyph}</span>
              <span
                className="line-clamp-1 text-[10px] font-semibold"
                style={{ color: stk.accent }}
              >
                {stk.label}
              </span>
            </button>
          ))
        )}
      </div>

      {/* Footer Shop link */}
      <div className="flex items-center justify-between border-t border-line bg-surface-muted/40 px-3 py-2 text-[11px]">
        <span className="text-ink-muted">Mở khóa thêm bộ nhãn dán mới</span>
        <Link
          to="/shop?tab=social&sub=stickers"
          onClick={onClose}
          className="inline-flex items-center gap-1 font-semibold text-accent-600 hover:underline"
        >
          <ShoppingBag className="h-3 w-3" /> Cửa hàng
        </Link>
      </div>
    </div>
  );
}
