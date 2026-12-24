import { Link } from 'react-router-dom';
import { BookOpen, GraduationCap, HeartHandshake, Mail, MapPin, Phone, Sparkles, Users } from 'lucide-react';
import { Layout } from '@/components/Layout';

export function AboutPage() {
  return (
    <Layout>
      <div className="mx-auto max-w-4xl space-y-8">
        <header className="space-y-2">
          <span className="badge-accent">Về chúng tôi</span>
          <h1 className="text-2xl font-bold text-ink sm:text-3xl">MetaLearn AI — Đội ngũ DNT</h1>
          <p className="reading-prose text-ink-secondary">
            MetaLearn AI là nền tảng học tập thích ứng, thư viện mô hình trực quan 2D/3D và hệ thống khảo thí thông minh được xây dựng cho học sinh, sinh viên và giáo viên Việt Nam ở mọi cấp học.
          </p>
        </header>

        <section className="grid gap-4 sm:grid-cols-3">
          <div className="card p-5">
            <Sparkles className="mb-3 h-5 w-5 text-accent-600" />
            <h2 className="text-base font-semibold text-ink">Học cá nhân hóa</h2>
            <p className="mt-1.5 text-sm text-ink-muted">
              Tìm đúng kiến thức còn hổng và gợi ý lộ trình ôn tập vừa sức cho từng người học.
            </p>
          </div>
          <div className="card p-5">
            <BookOpen className="mb-3 h-5 w-5 text-accent-600" />
            <h2 className="text-base font-semibold text-ink">Trực quan dễ hiểu</h2>
            <p className="mt-1.5 text-sm text-ink-muted">
              Mô hình 2D/3D và sơ đồ tư duy tương tác giúp nắm bản chất bài học thay vì học thuộc lòng.
            </p>
          </div>
          <div className="card p-5">
            <Users className="mb-3 h-5 w-5 text-accent-600" />
            <h2 className="text-base font-semibold text-ink">Đồng hành cùng giáo viên</h2>
            <p className="mt-1.5 text-sm text-ink-muted">
              Giảm tải khâu soạn đề, chấm điểm, quản lý lớp và chia sẻ ngân hàng câu hỏi cộng đồng.
            </p>
          </div>
        </section>

        <section className="card space-y-4 p-6">
          <div className="flex items-center gap-2">
            <GraduationCap className="h-5 w-5 text-accent-600" />
            <h2 className="text-lg font-semibold text-ink">Phù hợp mọi cấp học</h2>
          </div>
          <p className="reading-prose text-ink-secondary">
            Từ học sinh Tiểu học (Lớp 1–5), THCS (Lớp 6–9), THPT (Lớp 10–12) đến sinh viên Đại học và người tự học, MetaLearn AI hỗ trợ đa dạng giao diện dịu mắt, tùy chỉnh cỡ chữ rõ dấu tiếng Việt và chế độ tối ưu cho máy cấu hình thấp.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Link to="/guide" className="btn-accent text-xs">
              Xem hướng dẫn sử dụng
            </Link>
            <Link to="/library" className="btn-secondary text-xs">
              Khám phá thư viện
            </Link>
          </div>
        </section>

        <section className="card space-y-4 p-6">
          <div className="flex items-center gap-2">
            <HeartHandshake className="h-5 w-5 text-accent-600" />
            <h2 className="text-lg font-semibold text-ink">Thông tin đơn vị phát triển</h2>
          </div>
          <div className="grid gap-3 text-sm text-ink-secondary sm:grid-cols-2">
            <p className="flex items-start gap-2">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-accent-600" />
              <span>
                <strong className="text-ink">Đơn vị:</strong> Đội ngũ DNT — Xã Nam Cát Tiên, Thành phố Đồng Nai
              </span>
            </p>
            <p className="flex items-center gap-2">
              <Mail className="h-4 w-4 shrink-0 text-accent-600" />
              <a href="mailto:dongnaitechnology.vn@gmail.com" className="hover:text-ink hover:underline">
                dongnaitechnology.vn@gmail.com
              </a>
            </p>
            <p className="flex items-center gap-2">
              <Phone className="h-4 w-4 shrink-0 text-accent-600" />
              <a href="tel:0332484932" className="font-mono tabular-nums hover:text-ink hover:underline">
                0332484932
              </a>
            </p>
          </div>
          <p className="border-t border-line pt-3 text-xs text-ink-muted">
            © 2026 MetaLearn AI — Phát triển bởi Đội ngũ DNT. Bảo lưu mọi quyền.
          </p>
        </section>
      </div>
    </Layout>
  );
}
