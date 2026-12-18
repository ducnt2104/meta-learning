import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { Layout } from '@/components/Layout';

export function NotFoundPage() {
  return (
    <Layout>
      <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
          <Compass className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">Không tìm thấy trang</h1>
        <p className="mt-2 max-w-md text-sm text-zinc-500 dark:text-zinc-400">
          Đường dẫn bạn truy cập không tồn tại hoặc đã được di chuyển.
        </p>
        <Link to="/" className="btn-primary mt-6">
          <ArrowLeft className="h-4 w-4" />
          Quay về trang chủ
        </Link>
      </div>
    </Layout>
  );
}
