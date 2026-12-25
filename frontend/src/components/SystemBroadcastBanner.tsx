import React, { useEffect, useState } from 'react';
import { AlertTriangle, Megaphone, Sparkles, X } from 'lucide-react';
import { getPublicSystemStatus } from '@/lib/api';
import { realtimeWs } from '@/lib/ws';
import type { SystemBroadcastItem } from '@/types';

export const SystemBroadcastBanner: React.FC = () => {
  const [broadcasts, setBroadcasts] = useState<SystemBroadcastItem[]>([]);
  const [maintenance, setMaintenance] = useState<{ enabled: boolean; message: string }>({
    enabled: false,
    message: '',
  });
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    let alive = true;
    void getPublicSystemStatus()
      .then((res) => {
        if (!alive) return;
        setMaintenance({
          enabled: Boolean(res.maintenance_mode),
          message: res.maintenance_message || '',
        });
        setBroadcasts(Array.isArray(res.broadcasts) ? res.broadcasts : []);
      })
      .catch(() => {});

    const unsubBc = realtimeWs.on<{ broadcast?: SystemBroadcastItem }>('system:broadcast', (p) => {
      if (p?.broadcast) {
        setBroadcasts((prev) => [p.broadcast!, ...prev.filter((b) => b.id !== p.broadcast!.id)]);
      }
    });
    const unsubMaint = realtimeWs.on<{ maintenance_mode?: boolean; message?: string }>(
      'system:maintenance',
      (p) => {
        setMaintenance({
          enabled: Boolean(p?.maintenance_mode),
          message: p?.message || '',
        });
      }
    );
    return () => {
      alive = false;
      unsubBc();
      unsubMaint();
    };
  }, []);

  const visibleBroadcasts = broadcasts.filter((b) => b.is_active && !dismissedIds.has(b.id));
  if (!maintenance.enabled && visibleBroadcasts.length === 0) return null;

  return (
    <div className="space-y-1.5 px-3 pt-2 sm:px-6">
      {maintenance.enabled && (
        <div className="flex items-center gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/45 dark:text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span className="font-bold">Chế độ Bảo trì:</span>
          <span className="min-w-0 flex-1">
            {maintenance.message || 'Hệ thống đang bảo trì nâng cấp trong ít phút.'}
          </span>
        </div>
      )}
      {visibleBroadcasts.slice(0, 2).map((b) => {
        const tone =
          b.level === 'maintenance'
            ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200'
            : b.level === 'event'
            ? 'border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-800/60 dark:bg-violet-950/40 dark:text-violet-200'
            : 'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-200';
        const Icon =
          b.level === 'maintenance'
            ? AlertTriangle
            : b.level === 'event'
            ? Sparkles
            : Megaphone;
        return (
          <div
            key={b.id}
            className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2 text-xs ${tone}`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <span className="font-bold">{b.title}: </span>
              <span>{b.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setDismissedIds((prev) => new Set(prev).add(b.id))}
              className="rounded p-1 opacity-70 hover:opacity-100"
              aria-label="Ẩn thông báo"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
