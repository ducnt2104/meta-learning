import { useEffect, useState } from 'react';
import { Cpu } from 'lucide-react';
import { getEngineMode, initWasm, subscribeEngineMode } from '@/lib/wasm';

export function EngineBadge({ className = '' }: { className?: string }) {
  const [mode, setMode] = useState<'wasm' | 'js'>(getEngineMode());

  useEffect(() => {
    initWasm().then(setMode);
    return subscribeEngineMode(setMode);
  }, []);

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium whitespace-nowrap ${
        mode === 'wasm'
          ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300'
          : 'border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
      } ${className}`}
      title={
        mode === 'wasm'
          ? 'Đang chạy bộ xử lý Rust WebAssembly trực tiếp trên trình duyệt'
          : 'Đang chạy chế độ TypeScript Fallback (tự kích hoạt WASM khi gói wasm_core sẵn sàng)'
      }
    >
      <Cpu className="h-3 w-3" />
      {mode === 'wasm' ? 'WASM Engine' : 'JS Fallback'}
    </span>
  );
}
