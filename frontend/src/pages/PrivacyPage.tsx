import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { Layout } from '@/components/Layout';

export function PrivacyPage() {
  return (
    <Layout>
      <article className="mx-auto max-w-3xl space-y-6">
        <header className="space-y-2 border-b border-line pb-5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent-600">
            <ShieldCheck className="h-4 w-4" /> Bảo vệ quyền riêng tư
          </div>
          <h1 className="text-2xl font-bold text-ink sm:text-3xl">Chính sách Bảo mật MetaLearn AI</h1>
          <p className="text-xs text-ink-muted">Cập nhật năm 2026 · Đơn vị phát triển: Đội ngũ DNT</p>
        </header>

        <section className="card space-y-4 p-6 reading-prose text-ink-secondary">
          <div>
            <h2 className="text-base font-semibold text-ink">1. Thông tin chúng tôi thu thập</h2>
            <p className="mt-1">
              Chúng tôi chỉ thu thập các thông tin tối thiểu phục vụ việc học và thi: họ tên, tên đăng nhập, địa chỉ email xác thực, cấp học, khối lớp, kết quả bài làm và các học liệu bạn chủ động lưu trên nền tảng.
            </p>
          </div>

          <div>
            <h2 className="text-base font-semibold text-ink">2. Bảo mật tài khoản và dữ liệu</h2>
            <p className="mt-1">
              Mật khẩu của bạn được mã hóa một chiều bằng thuật toán bảo mật chuẩn công nghiệp trước khi lưu trữ. Phiên đăng nhập an toàn và quyền truy cập dữ liệu lớp học, bài làm được phân tách chặt chẽ theo từng tài khoản.
            </p>
          </div>

          <div>
            <h2 className="text-base font-semibold text-ink">3. Lưu nháp tự động trên thiết bị</h2>
            <p className="mt-1">
              Để tránh mất bài khi mất kết nối mạng đột ngột, hệ thống tự động lưu tạm đáp án và tùy chọn giao diện ngay trên trình duyệt của bạn. Bạn có thể đăng xuất hoặc xóa dữ liệu duyệt web bất kỳ lúc nào.
            </p>
          </div>

          <div>
            <h2 className="text-base font-semibold text-ink">4. Cam kết không chia sẻ thương mại</h2>
            <p className="mt-1">
              Đội ngũ DNT cam kết không bán, cho thuê hay chia sẻ thông tin cá nhân của học sinh và giáo viên cho bên thứ ba vì mục đích quảng cáo. Khi bạn chia sẻ bộ thẻ ôn tập ra cộng đồng, mọi thông tin cá nhân đều được ẩn tự động.
            </p>
          </div>

          <div>
            <h2 className="text-base font-semibold text-ink">5. Quyền của người dùng & Liên hệ</h2>
            <p className="mt-1">
              Bạn có thể cập nhật hồ sơ cá nhân trong trang{' '}
              <Link to="/settings" className="text-accent-600 hover:underline">
                Cài đặt
              </Link>{' '}
              hoặc gửi yêu cầu hỗ trợ xóa tài khoản về <strong>Đội ngũ DNT</strong> (Xã Nam Cát Tiên, Thành phố Đồng Nai) qua email{' '}
              <a href="mailto:dongnaitechnology.vn@gmail.com" className="text-accent-600 hover:underline">
                dongnaitechnology.vn@gmail.com
              </a>{' '}
              hoặc hotline{' '}
              <a href="tel:0332484932" className="font-mono text-accent-600 hover:underline">
                0332484932
              </a>
              .
            </p>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
          <span>© 2026 MetaLearn AI — Phát triển bởi Đội ngũ DNT. Bảo lưu mọi quyền.</span>
          <Link to="/terms" className="font-semibold text-accent-600 hover:underline">
            Xem Điều khoản Sử dụng →
          </Link>
        </div>
      </article>
    </Layout>
  );
}
