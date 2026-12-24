import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookMarked,
  BookOpen,
  ClipboardCheck,
  GraduationCap,
  Keyboard,
  PlayCircle,
  SlidersHorizontal,
  Sparkles,
  Users,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { launchOnboardingTour } from '@/components/OnboardingTour';
import { openHandbook } from '@/components/HandbookCornerWidget';

type GuideRole = 'STUDENT' | 'TEACHER';

const STUDENT_GUIDE = [
  {
    step: '01',
    title: 'Đăng ký & Chọn cấp học',
    desc: 'Xác thực email bằng mã OTP 6 số, chọn đúng cấp học (Tiểu học đến Đại học) để nội dung gợi ý sát chương trình.',
    to: '/register',
    cta: 'Đăng ký ngay',
  },
  {
    step: '02',
    title: 'Chẩn đoán & Học theo lộ trình',
    desc: 'Nhập chủ đề cần ôn hoặc chụp ảnh bài tập, làm nhanh bài chẩn đoán 5 phút và xem sơ đồ tư duy tương tác.',
    to: '/learn',
    cta: 'Mở Học thích ứng',
  },
  {
    step: '03',
    title: 'Vào phòng thi & Xem đáp án ngay',
    desc: 'Nhập mã đề từ giáo viên, làm đủ 4 phần chuẩn A50 (trắc nghiệm, đúng/sai, trả lời ngắn 4 ô, tự luận) và hỏi AI giải thích riêng từng câu sau khi nộp.',
    to: '/join',
    cta: 'Vào phòng thi',
  },
  {
    step: '04',
    title: 'Ôn sổ tay câu sai & Lớp học',
    desc: 'Tham gia lớp bằng mã mời để nhận bài tập, đồng thời ôn tập định kỳ những câu từng làm nhầm.',
    to: '/mistakes',
    cta: 'Mở Sổ tay câu sai',
  },
];

const TEACHER_GUIDE = [
  {
    step: '01',
    title: 'Tạo đề từ tệp sẵn có hoặc AI',
    desc: 'Tải lên tệp Word, Excel, PDF, Ảnh hoặc dùng mẫu chuẩn có sẵn. Tự đặt mã phòng thi dễ nhớ và xuất bản in A50.',
    to: '/exams/new',
    cta: 'Tạo đề thi mới',
  },
  {
    step: '02',
    title: 'Ngân hàng câu hỏi & Ma trận đề',
    desc: 'Phân loại câu hỏi theo chương, mức độ nhận thức và chọn chia sẻ riêng tư, theo lớp hoặc công khai cộng đồng.',
    to: '/banks',
    cta: 'Mở Ngân hàng đề',
  },
  {
    step: '03',
    title: 'Quản lý lớp & Thêm học sinh linh hoạt',
    desc: 'Mời học sinh qua mã lớp, tìm kiếm tài khoản hoặc nhập danh sách Excel/CSV hàng loạt.',
    to: '/classes',
    cta: 'Mở Lớp học',
  },
  {
    step: '04',
    title: 'Theo dõi kết quả & Phân tích điểm',
    desc: 'Xem phổ điểm, tỷ lệ đúng từng câu hỏi và bảng xếp hạng trực quan ngay sau khi học sinh nộp bài.',
    to: '/teacher',
    cta: 'Bảng quản lý GV',
  },
];

const SHORTCUTS = [
  { key: 'Ctrl + K / Cmd + K', desc: 'Mở nhanh thanh tìm kiếm đề thi, lớp học, mô hình và đổi giao diện' },
  { key: 'Esc', desc: 'Đóng hộp thoại, bảng cài đặt hoặc thanh tìm kiếm nhanh' },
  { key: '↑ / ↓ + Enter', desc: 'Di chuyển và chọn mục trong tìm kiếm nhanh' },
  { key: '← / → / Backspace', desc: 'Di chuyển nhanh giữa 4 ô điền đáp án ngắn Phần III (A50)' },
];

export function GuidePage() {
  const [role, setRole] = useState<GuideRole>('STUDENT');
  const items = role === 'STUDENT' ? STUDENT_GUIDE : TEACHER_GUIDE;

  return (
    <Layout>
      <div className="mx-auto max-w-5xl space-y-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="badge-accent">Trung tâm hướng dẫn</span>
            <h1 className="mt-2 text-2xl font-bold text-ink sm:text-3xl">Hướng dẫn sử dụng MetaLearn AI</h1>
            <p className="mt-1 text-sm text-ink-muted">
              Làm quen nhanh các tính năng học tập, mô hình 2D/3D và phòng thi chuẩn A50.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openHandbook()}
              className="btn-secondary text-xs"
            >
              <BookMarked className="h-4 w-4 text-accent-600" />
              Mở Cuốn Sổ Hướng Dẫn nhanh
            </button>
            <button
              type="button"
              onClick={() => launchOnboardingTour(role)}
              className="btn-accent text-xs"
            >
              <PlayCircle className="h-4 w-4" />
              Chạy hướng dẫn tương tác
            </button>
          </div>
        </header>

        {/* Role Switch */}
        <div className="inline-flex rounded-xl border border-line bg-surface-muted/60 p-1">
          <button
            type="button"
            onClick={() => setRole('STUDENT')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              role === 'STUDENT' ? 'bg-accent-600 text-white' : 'text-ink-secondary hover:text-ink'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" /> Dành cho Học sinh
          </button>
          <button
            type="button"
            onClick={() => setRole('TEACHER')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              role === 'TEACHER' ? 'bg-accent-600 text-white' : 'text-ink-secondary hover:text-ink'
            }`}
          >
            <GraduationCap className="h-3.5 w-3.5" /> Dành cho Giáo viên
          </button>
        </div>

        {/* Step-by-step Cards */}
        <section className="grid gap-4 sm:grid-cols-2">
          {items.map((item) => (
            <div key={item.step} className="card flex flex-col justify-between p-5">
              <div>
                <span className="font-mono text-xs font-bold text-accent-600">BƯỚC {item.step}</span>
                <h2 className="mt-1 text-base font-semibold text-ink">{item.title}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{item.desc}</p>
              </div>
              <Link
                to={item.to}
                className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-accent-600 hover:underline"
              >
                {item.cta} →
              </Link>
            </div>
          ))}
        </section>

        {/* Quick Tips Grid */}
        <section className="grid gap-4 md:grid-cols-2">
          <div className="card space-y-3 p-5">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <Keyboard className="h-4 w-4 text-accent-600" /> Phím tắt hữu ích
            </h2>
            <ul className="space-y-2 text-xs">
              {SHORTCUTS.map((s) => (
                <li key={s.key} className="flex items-start justify-between gap-3 border-b border-line pb-2 last:border-0 last:pb-0">
                  <kbd className="shrink-0 rounded border border-line bg-surface-muted px-2 py-0.5 font-mono text-[11px] font-semibold text-ink">
                    {s.key}
                  </kbd>
                  <span className="text-right text-ink-muted">{s.desc}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="card space-y-3 p-5">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <SlidersHorizontal className="h-4 w-4 text-accent-600" /> Tối ưu đọc & thiết bị
            </h2>
            <ul className="space-y-2 text-xs leading-relaxed text-ink-secondary">
              <li className="flex items-start gap-2">
                <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-600" />
                <span>Chọn 4 mức cỡ chữ (Nhỏ, Chuẩn, Lớn, Rất lớn) để đọc đề thi lâu không mỏi mắt.</span>
              </li>
              <li className="flex items-start gap-2">
                <ClipboardCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-600" />
                <span>Bật Chế độ máy cấu hình yếu trong Cài đặt để tắt hiệu ứng nặng trên máy tính đời cũ.</span>
              </li>
              <li className="flex items-start gap-2">
                <Users className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-600" />
                <span>Cần hỗ trợ trực tiếp? Gọi 0332484932 hoặc bấm nút Góp ý ở góc dưới màn hình.</span>
              </li>
            </ul>
            <Link to="/settings" className="btn-secondary inline-flex text-xs">
              Mở trang Cài đặt
            </Link>
          </div>
        </section>
      </div>
    </Layout>
  );
}
