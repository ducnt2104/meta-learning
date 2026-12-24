import { Link } from 'react-router-dom';
import { FileText } from 'lucide-react';
import { Layout } from '@/components/Layout';

export function TermsPage() {
  return (
    <Layout>
      <article className="mx-auto max-w-3xl space-y-6">
        <header className="space-y-2 border-b border-line pb-5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent-600">
            <FileText className="h-4 w-4" /> Điều khoản pháp lý
          </div>
          <h1 className="text-2xl font-bold text-ink sm:text-3xl">Điều khoản Sử dụng MetaLearn AI</h1>
          <p className="text-xs text-ink-muted">Cập nhật năm 2026 · Đơn vị vận hành: Đội ngũ DNT</p>
        </header>

        <section className="card space-y-4 p-6 reading-prose text-ink-secondary">
          <div>
            <h2 className="text-base font-semibold text-ink">1. Phạm vi áp dụng</h2>
            <p className="mt-1">
              Khi truy cập và sử dụng MetaLearn AI cho mục đích học tập, giảng dạy hoặc tổ chức kiểm tra trực tuyến, bạn đồng ý tuân thủ các quy định dưới đây.
            </p>
          </div>

          <div>
            <h2 className="text-base font-semibold text-ink">2. Tài khoản & Xác thực Email</h2>
            <p className="mt-1">
              Người dùng đăng ký tài khoản bằng địa chỉ email hợp lệ và xác thực bằng mã OTP 6 số. Bạn chịu trách nhiệm giữ bí mật mật khẩu đăng nhập và sử dụng đúng vai trò Học sinh hoặc Giáo viên.
            </p>
          </div>

          <div>
            <h2 className="text-base font-semibold text-ink">3. Quy tắc ứng xử & Trung thực học thuật</h2>
            <p className="mt-1">
              Không đăng tải nội dung vi phạm pháp luật, phản cảm hoặc sao chép trái phép bản quyền. Trong phòng thi trực tuyến, thí sinh cần tuân thủ quy chế thời gian và giám sát của giáo viên tổ chức.
            </p>
          </div>

          <div>
            <h2 className="text-base font-semibold text-ink">4. Học liệu & Ngân hàng câu hỏi</h2>
            <p className="mt-1">
              Giáo viên và người dùng giữ quyền đối với đề thi, bài giảng do mình tạo lập. Khi chọn chế độ công khai cộng đồng, nội dung có thể được giáo viên và học sinh khác tham khảo hoặc nhân bản phục vụ học tập phi thương mại.
            </p>
          </div>

          <div>
            <h2 className="text-base font-semibold text-ink">5. Trợ lý AI học tập</h2>
            <p className="mt-1">
              Lời giải và gợi ý từ AI nhằm hỗ trợ tự học và tham khảo nhanh. Giáo viên và học sinh nên kiểm chứng lại với sách giáo khoa và đáp án chính thức của nhà trường.
            </p>
          </div>

          <div>
            <h2 className="text-base font-semibold text-ink">6. Liên hệ & Bản quyền</h2>
            <p className="mt-1">
              Mọi thắc mắc về điều khoản xin liên hệ <strong>Đội ngũ DNT</strong> tại Xã Nam Cát Tiên, Thành phố Đồng Nai · Email:{' '}
              <a href="mailto:dongnaitechnology.vn@gmail.com" className="text-accent-600 hover:underline">
                dongnaitechnology.vn@gmail.com
              </a>{' '}
              · Hotline:{' '}
              <a href="tel:0332484932" className="font-mono text-accent-600 hover:underline">
                0332484932
              </a>
              .
            </p>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
          <span>© 2026 MetaLearn AI — Phát triển bởi Đội ngũ DNT. Bảo lưu mọi quyền.</span>
          <Link to="/privacy" className="font-semibold text-accent-600 hover:underline">
            Xem Chính sách Bảo mật →
          </Link>
        </div>
      </article>
    </Layout>
  );
}
