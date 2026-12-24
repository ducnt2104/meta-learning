import { Link } from 'react-router-dom';
import { Mail, MapPin, Phone } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

interface BrandFooterProps {
  compact?: boolean;
}

export function BrandFooter({ compact = false }: BrandFooterProps) {
  if (compact) {
    return (
      <footer className="no-print mt-12 border-t border-line bg-surface/80 py-5 text-xs text-ink-muted">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-medium text-ink-secondary">
              © 2026 MetaLearn AI — Phát triển bởi Đội ngũ DNT. Bảo lưu mọi quyền.
            </p>
            <nav aria-label="Liên kết pháp lý và hướng dẫn" className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <Link to="/about" className="hover:text-ink hover:underline">
                Giới thiệu
              </Link>
              <Link to="/guide" className="hover:text-ink hover:underline">
                Hướng dẫn
              </Link>
              <Link to="/terms" className="hover:text-ink hover:underline">
                Điều khoản
              </Link>
              <Link to="/privacy" className="hover:text-ink hover:underline">
                Bảo mật
              </Link>
            </nav>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Xã Nam Cát Tiên, Thành phố Đồng Nai
            </span>
            <a href="mailto:dongnaitechnology.vn@gmail.com" className="inline-flex items-center gap-1.5 hover:text-ink">
              <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              dongnaitechnology.vn@gmail.com
            </a>
            <a href="tel:0332484932" className="inline-flex items-center gap-1.5 font-mono tabular-nums hover:text-ink">
              <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              0332484932
            </a>
          </div>
        </div>
      </footer>
    );
  }

  return (
    <footer className="no-print border-t border-line bg-surface py-10 text-sm text-ink-muted">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid gap-8 md:grid-cols-[1.4fr_1fr_1fr]">
          <div className="space-y-3">
            <Link to="/" className="inline-flex items-center gap-2.5">
              <BrandLogo className="h-7 w-7" />
              <span className="text-base font-semibold tracking-tight text-ink">
                MetaLearn <span className="text-accent-600">AI</span>
              </span>
            </Link>
            <p className="max-w-sm text-xs leading-relaxed text-ink-muted">
              Nền tảng học tập thích ứng, mô hình trực quan 2D/3D và khảo thí thông minh cho mọi cấp học từ Tiểu học đến Đại học.
            </p>
            <p className="text-xs font-medium text-ink-secondary">Đơn vị phát triển: Đội ngũ DNT</p>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ink">Thông tin & Hỗ trợ</h2>
            <ul className="space-y-2 text-xs">
              <li>
                <Link to="/about" className="hover:text-ink hover:underline">
                  Giới thiệu MetaLearn AI
                </Link>
              </li>
              <li>
                <Link to="/guide" className="hover:text-ink hover:underline">
                  Hướng dẫn sử dụng
                </Link>
              </li>
              <li>
                <Link to="/terms" className="hover:text-ink hover:underline">
                  Điều khoản sử dụng
                </Link>
              </li>
              <li>
                <Link to="/privacy" className="hover:text-ink hover:underline">
                  Chính sách bảo mật
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ink">Liên hệ Đội ngũ DNT</h2>
            <ul className="space-y-2 text-xs">
              <li className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-600" aria-hidden="true" />
                <span>Xã Nam Cát Tiên, Thành phố Đồng Nai</span>
              </li>
              <li>
                <a
                  href="mailto:dongnaitechnology.vn@gmail.com"
                  className="inline-flex items-center gap-2 hover:text-ink hover:underline"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0 text-accent-600" aria-hidden="true" />
                  dongnaitechnology.vn@gmail.com
                </a>
              </li>
              <li>
                <a
                  href="tel:0332484932"
                  className="inline-flex items-center gap-2 font-mono tabular-nums hover:text-ink hover:underline"
                >
                  <Phone className="h-3.5 w-3.5 shrink-0 text-accent-600" aria-hidden="true" />
                  0332484932
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8 border-t border-line pt-5 text-xs text-ink-muted">
          © 2026 MetaLearn AI — Phát triển bởi Đội ngũ DNT. Bảo lưu mọi quyền.
        </div>
      </div>
    </footer>
  );
}
