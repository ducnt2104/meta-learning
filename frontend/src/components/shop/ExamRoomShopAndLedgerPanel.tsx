import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Coins,
  History,
  Loader2,
  Palette,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  equipExamShopItem,
  getExamShop,
  getMlcLedger,
  purchaseExamShopItem,
} from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useEconomy } from '@/contexts/EconomyContext';
import { useToast } from '@/contexts/ToastContext';
import type { ExamEquippedLoadout, ExamShopItem, MlcLedgerItem } from '@/types';

const EXAM_SHOP_CATEGORIES = [
  { id: 'all', label: 'Tất cả' },
  { id: 'exam_theme', label: 'Chủ đề phòng thi' },
  { id: 'answer_effect', label: 'Chọn đáp án' },
  { id: 'transition_effect', label: 'Chuyển câu' },
  { id: 'timer_style', label: 'Đồng hồ đếm ngược' },
  { id: 'celebration_effect', label: 'Ăn mừng nộp bài' },
] as const;

const LEDGER_FILTERS = [
  { id: '', label: 'Tất cả giao dịch' },
  { id: 'EXAM_SCORE_REWARD', label: 'Thưởng điểm thi' },
  { id: 'BOUNTY_TOP1_MILESTONE', label: 'Thưởng chạm Top 1' },
  { id: 'BOUNTY_FINAL_JACKPOT', label: 'Thưởng chung cuộc' },
  { id: 'BOUNTY_FUND_ESCROW', label: 'Nạp Quỹ thưởng' },
  { id: 'EXAM_SHOP_PURCHASE', label: 'Mua Phòng thi' },
] as const;

export function ExamRoomShopAndLedgerPanel() {
  const { isAuthenticated } = useAuth();
  const { syncNow } = useEconomy();
  const toast = useToast();

  const [view, setView] = useState<'shop' | 'ledger'>('shop');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [items, setItems] = useState<ExamShopItem[]>([]);
  const [ownedItems, setOwnedItems] = useState<string[]>([]);
  const [equipped, setEquipped] = useState<ExamEquippedLoadout>({});
  const [balance, setBalance] = useState<number>(0);
  const [loadingShop, setLoadingShop] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Ledger state
  const [ledgerKind, setLedgerKind] = useState<string>('');
  const [ledgerItems, setLedgerItems] = useState<MlcLedgerItem[]>([]);
  const [ledgerCursor, setLedgerCursor] = useState<string | null>(null);
  const [ledgerHasMore, setLedgerHasMore] = useState(false);
  const [loadingLedger, setLoadingLedger] = useState(false);

  const loadShop = useCallback(async () => {
    setLoadingShop(true);
    try {
      const res = await getExamShop();
      setItems(res.items || []);
      setOwnedItems(res.owned_items || []);
      setEquipped(res.exam_equipped || {});
      setBalance(res.balance || 0);
    } catch {
      // Non-fatal if offline
    } finally {
      setLoadingShop(false);
    }
  }, []);

  const loadLedger = useCallback(
    async (cursor?: string | null) => {
      if (!isAuthenticated) return;
      setLoadingLedger(true);
      try {
        const res = await getMlcLedger({
          cursor: cursor || undefined,
          limit: 15,
          kind: ledgerKind || undefined,
        });
        setLedgerItems((prev) => (cursor ? [...prev, ...(res.items || [])] : res.items || []));
        setLedgerCursor(res.next_cursor || null);
        setLedgerHasMore(Boolean(res.has_more));
      } catch {
        // ignore
      } finally {
        setLoadingLedger(false);
      }
    },
    [isAuthenticated, ledgerKind]
  );

  useEffect(() => {
    void loadShop();
  }, [loadShop]);

  useEffect(() => {
    if (view === 'ledger') {
      void loadLedger(null);
    }
  }, [view, loadLedger]);

  const filteredItems = useMemo(
    () => (catFilter === 'all' ? items : items.filter((it) => it.category === catFilter)),
    [items, catFilter]
  );

  const isSlotEquipped = (item: ExamShopItem): boolean => {
    const map: Record<string, string | null | undefined> = {
      exam_theme: equipped.exam_theme,
      answer_effect: equipped.answer_effect,
      transition_effect: equipped.transition_effect,
      timer_style: equipped.timer_style,
      celebration_effect: equipped.celebration_effect,
    };
    return map[item.category] === item.id;
  };

  const handleBuy = async (item: ExamShopItem) => {
    if (!isAuthenticated) {
      toast.info('Vui lòng đăng nhập để mua vật phẩm phòng thi bằng MLC.');
      return;
    }
    setBusyId(item.id);
    try {
      const res = await purchaseExamShopItem(item.id);
      setOwnedItems(res.owned_items || []);
      setEquipped(res.exam_equipped || {});
      setBalance(res.balance);
      void syncNow();
      toast.success(`Đã sở hữu "${item.name}"! Nhấn Trang bị để dùng ngay trong phòng thi.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể mua vật phẩm lúc này.');
    } finally {
      setBusyId(null);
    }
  };

  const handleEquip = async (item: ExamShopItem) => {
    if (!isAuthenticated) {
      toast.info('Vui lòng đăng nhập để trang bị giao diện phòng thi.');
      return;
    }
    setBusyId(item.id);
    try {
      const res = await equipExamShopItem(item.id, item.category);
      setEquipped(res.exam_equipped || {});
      void syncNow();
      toast.success(`Đã trang bị "${item.name}" cho phòng thi của bạn!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể trang bị vật phẩm lúc này.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="card space-y-4 border-accent-500/35 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-ink">
            <Palette className="h-4 w-4 text-accent-600" />
            Phòng thi Cao cấp & Sổ cái giao dịch MLC
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Chủ đề phòng thi chuẩn chống lạm phát (10 MLC / 1.0 điểm) và lịch sử thu chi MLC minh bạch.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-line bg-surface-muted/60 p-1 text-xs">
          <button
            type="button"
            onClick={() => setView('shop')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors ${
              view === 'shop' ? 'bg-accent-600 text-white' : 'text-ink-secondary hover:text-ink'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Giao diện Phòng thi ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setView('ledger')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors ${
              view === 'ledger' ? 'bg-accent-600 text-white' : 'text-ink-secondary hover:text-ink'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Sổ cái MLC
          </button>
        </div>
      </div>

      {view === 'shop' ? (
        <div className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {EXAM_SHOP_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCatFilter(cat.id)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    catFilter === cat.id
                      ? 'border-accent-600 bg-accent-600 text-white'
                      : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
            {isAuthenticated && (
              <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-amber-600 dark:text-amber-400">
                <Coins className="h-3.5 w-3.5" /> {balance.toLocaleString('vi-VN')} MLC
              </span>
            )}
          </div>

          {loadingShop ? (
            <div className="flex items-center justify-center py-8 text-xs text-ink-muted">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Đang tải cửa hàng phòng thi...
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredItems.map((item) => {
                const owned = item.price_mlc <= 0 || ownedItems.includes(item.id);
                const active = isSlotEquipped(item);
                const busy = busyId === item.id;
                return (
                  <div
                    key={item.id}
                    className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 ${
                      active
                        ? 'border-accent-600 bg-accent-50/60 dark:bg-accent-950/35'
                        : 'border-line bg-surface'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          {(item.preview_tokens || []).slice(0, 3).map((hex, i) => (
                            <span
                              key={i}
                              className="h-3.5 w-3.5 rounded-full border border-black/15"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-semibold uppercase text-ink-muted">
                          {item.rarity}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-ink">{item.name}</h3>
                      <p className="text-xs leading-relaxed text-ink-muted">{item.description}</p>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-2.5">
                      <span className="font-mono text-xs font-bold text-amber-600 dark:text-amber-400">
                        {item.price_mlc <= 0
                          ? 'Miễn phí'
                          : `${item.price_mlc.toLocaleString('vi-VN')} MLC`}
                      </span>

                      {active ? (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          <Check className="h-3.5 w-3.5" /> Đang dùng
                        </span>
                      ) : owned ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleEquip(item)}
                          className="btn-secondary px-3 py-1 text-xs"
                        >
                          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Trang bị'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleBuy(item)}
                          className="btn-accent px-3 py-1 text-xs"
                        >
                          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Mua ngay'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {!isAuthenticated ? (
            <p className="rounded-xl border border-dashed border-line py-6 text-center text-xs text-ink-muted">
              Đăng nhập để xem sổ cái thu chi MLC chi tiết của tài khoản bạn.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5">
                {LEDGER_FILTERS.map((f) => (
                  <button
                    key={f.id || 'all'}
                    type="button"
                    onClick={() => setLedgerKind(f.id)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      ledgerKind === f.id
                        ? 'border-accent-600 bg-accent-600 text-white'
                        : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {loadingLedger && ledgerItems.length === 0 ? (
                <div className="flex items-center justify-center py-8 text-xs text-ink-muted">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Đang tải sổ cái giao dịch...
                </div>
              ) : ledgerItems.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line py-6 text-center text-xs text-ink-muted">
                  Chưa có giao dịch MLC nào khớp bộ lọc.
                </p>
              ) : (
                <div className="divide-y divide-line rounded-xl border border-line bg-surface">
                  {ledgerItems.map((entry) => {
                    const positive = entry.delta_mlc >= 0;
                    return (
                      <div
                        key={entry.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                              positive
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {positive ? (
                              <TrendingUp className="h-3.5 w-3.5" />
                            ) : (
                              <TrendingDown className="h-3.5 w-3.5" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-ink">{entry.title_vi}</p>
                            <p className="flex items-center gap-1.5 text-[11px] text-ink-muted">
                              <Clock className="h-3 w-3" />
                              {new Date(entry.created_at_ms || entry.created_at).toLocaleString('vi-VN')}
                            </p>
                          </div>
                        </div>
                        <div className="text-right font-mono">
                          <p
                            className={`font-bold ${
                              positive
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {positive ? '+' : ''}
                            {entry.delta_mlc.toLocaleString('vi-VN')} MLC
                          </p>
                          <p className="text-[10px] text-ink-muted">
                            Số dư: {entry.balance_after.toLocaleString('vi-VN')} MLC
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {ledgerHasMore && ledgerCursor && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    disabled={loadingLedger}
                    onClick={() => void loadLedger(ledgerCursor)}
                    className="btn-secondary text-xs"
                  >
                    {loadingLedger ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                    Tải thêm giao dịch cũ hơn
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
