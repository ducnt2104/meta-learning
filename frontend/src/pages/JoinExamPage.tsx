import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, KeyRound, ShieldCheck, Timer, WifiOff } from 'lucide-react';
import { Layout } from '@/components/Layout';

export function JoinExamPage() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length < 4) {
      setError('Vui lòng nhập mã đề thi hợp lệ (thường gồm 6 ký tự).');
      return;
    }
    setError('');
    navigate(`/exam/${cleaned}`);
  };

  return (
    <Layout>
      <div className="mx-auto max-w-xl py-8">
        <div className="card p-6 sm:p-8">
          <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100">
            <KeyRound className="h-6 w-6" />
          </div>

          <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">Vào phòng thi trực tuyến</h1>
          <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
            Nhập mã chia sẻ 6 ký tự do giáo viên cung cấp hoặc quét mã QR để bắt đầu làm bài ngay.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="label" htmlFor="share-code-input">
                Mã đề thi
              </label>
              <input
                id="share-code-input"
                className="input py-3 text-center font-mono text-2xl font-semibold uppercase tracking-[0.28em]"
                placeholder="AB12CD"
                maxLength={10}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                autoFocus
              />
            </div>

            {error && (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                {error}
              </p>
            )}

            <button type="submit" className="btn-accent w-full py-2.5">
              Vào phòng thi
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-8 grid gap-3 border-t border-zinc-200 pt-6 text-xs text-zinc-500 sm:grid-cols-3 dark:border-zinc-800 dark:text-zinc-400">
            <div className="flex items-start gap-2">
              <Timer className="mt-0.5 h-4 w-4 shrink-0 text-accent-600 dark:text-accent-400" />
              <span>Đồng hồ đồng bộ trực tiếp từ máy chủ</span>
            </div>
            <div className="flex items-start gap-2">
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>Tự lưu nháp sau mỗi cú nhấp chuột</span>
            </div>
            <div className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>Giám sát chuyển tab công bằng</span>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
