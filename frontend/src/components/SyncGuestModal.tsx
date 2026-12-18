import { useState } from 'react';
import { CloudUpload, X, CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';

interface SyncGuestModalProps {
  open: boolean;
  localCounts: { paths: number; submissions: number };
  onClose: () => void;
  onSynced?: () => void;
}

export function SyncGuestModal({ open, localCounts, onClose, onSynced }: SyncGuestModalProps) {
  const { login, register, syncGuestData } = useAuth();
  const toast = useToast();
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'register') {
        await register({ username, email, full_name: fullName, password });
      } else {
        await login(username, password);
      }
      const result = await syncGuestData();
      toast.success(
        `Đã đồng bộ ${result.synced_paths} lộ trình và ${result.synced_submissions} bài làm vào tài khoản!`
      );
      onSynced?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đồng bộ thất bại');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl animate-scale-in dark:border-zinc-800 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-950/60 dark:text-accent-400">
              <CloudUpload className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">Lưu tài khoản & Đồng bộ</h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Chuyển toàn bộ dữ liệu khách lên đám mây</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            Sẵn sàng đồng bộ: <strong>{localCounts.paths}</strong> lộ trình học &{' '}
            <strong>{localCounts.submissions}</strong> bài làm đã lưu trên thiết bị.
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 rounded-lg bg-zinc-100 p-1 text-xs font-medium dark:bg-zinc-800">
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`rounded-md py-1.5 transition-colors ${
              mode === 'register'
                ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100'
                : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400'
            }`}
          >
            Tạo tài khoản mới
          </button>
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`rounded-md py-1.5 transition-colors ${
              mode === 'login'
                ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100'
                : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400'
            }`}
          >
            Đã có tài khoản
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {mode === 'register' && (
            <>
              <div>
                <label className="label">Họ và tên</label>
                <input
                  className="input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nguyễn Văn An"
                  required
                />
              </div>
              <div>
                <label className="label">Email</label>
                <input
                  type="email"
                  className="input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="an@truong.edu.vn"
                  required
                />
              </div>
            </>
          )}
          <div>
            <label className="label">{mode === 'register' ? 'Tên đăng nhập' : 'Tên đăng nhập hoặc Email'}</label>
            <input
              className="input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="nguyenvanan"
              required
            />
          </div>
          <div>
            <label className="label">Mật khẩu</label>
            <input
              type="password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              minLength={6}
              required
            />
          </div>

          {error && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary" disabled={loading}>
              Để sau
            </button>
            <button type="submit" className="btn-accent" disabled={loading}>
              {loading ? 'Đang đồng bộ...' : mode === 'register' ? 'Đăng ký & Đồng bộ' : 'Đăng nhập & Đồng bộ'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
