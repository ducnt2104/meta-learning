import React, { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';
import { createId } from '@/lib/id';

type ToastVariant = 'success' | 'error' | 'warning' | 'info';

interface ToastItem {
  id: string;
  message: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  toast: {
    success: (message: string) => void;
    error: (message: string) => void;
    warning: (message: string) => void;
    info: (message: string) => void;
  };
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const remove = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (variant: ToastVariant, message: string) => {
      const id = createId('toast');
      setItems((prev) => [...prev.slice(-4), { id, message, variant }]);
      setTimeout(() => remove(id), 4200);
    },
    [remove]
  );

  const toast = {
    success: (m: string) => push('success', m),
    error: (m: string) => push('error', m),
    warning: (m: string) => push('warning', m),
    info: (m: string) => push('info', m),
  };

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 right-4 z-[90] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
      >
        {items.map((item) => {
          const Icon =
            item.variant === 'success'
              ? CheckCircle2
              : item.variant === 'error'
              ? XCircle
              : item.variant === 'warning'
              ? AlertTriangle
              : Info;
          const colorCls =
            item.variant === 'success'
              ? 'border-emerald-200 bg-white text-zinc-900 dark:border-emerald-900/70 dark:bg-zinc-900 dark:text-zinc-100'
              : item.variant === 'error'
              ? 'border-rose-200 bg-white text-zinc-900 dark:border-rose-900/70 dark:bg-zinc-900 dark:text-zinc-100'
              : item.variant === 'warning'
              ? 'border-amber-200 bg-white text-zinc-900 dark:border-amber-900/70 dark:bg-zinc-900 dark:text-zinc-100'
              : 'border-zinc-200 bg-white text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100';
          const iconCls =
            item.variant === 'success'
              ? 'text-emerald-600 dark:text-emerald-400'
              : item.variant === 'error'
              ? 'text-rose-600 dark:text-rose-400'
              : item.variant === 'warning'
              ? 'text-amber-600 dark:text-amber-400'
              : 'text-accent-600 dark:text-accent-400';

          return (
            <div
              key={item.id}
              className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border p-3.5 shadow-lg shadow-zinc-950/5 animate-fade-in ${colorCls}`}
            >
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconCls}`} />
              <p className="min-w-0 flex-1 text-sm leading-snug">{item.message}</p>
              <button
                type="button"
                onClick={() => remove(item.id)}
                className="rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                aria-label="Đóng thông báo"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue['toast'] {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx.toast;
}
