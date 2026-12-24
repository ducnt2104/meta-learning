import { normalizeVietnameseQuery } from '@/lib/aiLocalCache';

export type HandbookChapterId =
  | 'bat-dau-nhanh'
  | 'man-hinh-tinh-nang'
  | 'ai-va-toi-uu'
  | 'coin-va-cua-hang'
  | 'phim-tat-offline-faq';

export type HandbookChapterIcon =
  | 'Compass'
  | 'LayoutGrid'
  | 'Sparkles'
  | 'Coins'
  | 'Keyboard';

export interface HandbookSpotlightLink {
  route: string;
  tourId: string;
  title?: string;
  description: string;
  tip?: string;
  interactive?: boolean;
}

export interface HandbookTopic {
  id: string;
  title: string;
  summary: string;
  steps: string[];
  tip?: string;
  keywords: string[];
  spotlight?: HandbookSpotlightLink;
}

export interface HandbookChapter {
  id: HandbookChapterId;
  order: number;
  title: string;
  shortTitle: string;
  subtitle: string;
  icon: HandbookChapterIcon;
  estimatedMinutes: number;
  topics: HandbookTopic[];
}

export interface HandbookSearchMatch {
  chapterId: HandbookChapterId;
  chapterTitle: string;
  chapterShortTitle: string;
  chapterOrder: number;
  topic: HandbookTopic;
  score: number;
  matchedFields: Array<'title' | 'summary' | 'keywords' | 'steps'>;
}

export const HANDBOOK_CHAPTERS: HandbookChapter[] = [
  {
    id: 'bat-dau-nhanh',
    order: 1,
    title: 'Bắt đầu nhanh & Tư duy sử dụng',
    shortTitle: 'Bắt đầu nhanh',
    subtitle:
      'Nắm gọn bố cục 5 khu vực chính, chuyển đổi vai trò Học sinh/Giáo viên, tìm nhanh Ctrl + K và quy trình học khép kín hiệu quả nhất.',
    icon: 'Compass',
    estimatedMinutes: 3,
    topics: [
      {
        id: 'tong-quan-bang-dieu-khien',
        title: 'Tổng quan Bảng điều khiển & Thanh điều hướng 5 mục',
        summary:
          'Toàn bộ tính năng MetaLearn AI được gom gọn trong đúng 5 nhóm điều hướng rõ ràng để bạn không bao giờ bị rối khi chuyển màn hình.',
        steps: [
          'Tổng quan: Theo dõi tiến độ học tập, chuỗi điểm danh hằng ngày, đề thi gần đây và thống kê lớp học (với Giáo viên).',
          'Học tập & Thư viện: Gồm Thư viện mô phỏng 2D/3D tương tác, Học thích ứng AI và Sổ tay câu sai.',
          'Phòng thi & Đề thi: Nhập mã vào phòng thi ngay, tạo đề thi mới từ tệp hoặc quản lý Ngân hàng & Ma trận đề.',
          'Lớp học: Tham gia lớp học bằng mã mời, xem thông báo, làm bài tập và mở bài giảng tương tác 5 khối.',
          'Cài đặt & Hướng dẫn: Tùy biến 20 giao diện, 4 mức cỡ chữ, hiệu năng thiết bị và cập nhật hồ sơ cá nhân.',
        ],
        tip: 'Trên điện thoại, 5 mục này nằm cố định ngay thanh điều hướng phía dưới cùng để bạn thao tác dễ dàng bằng một ngón tay.',
        keywords: [
          'tổng quan',
          'bảng điều khiển',
          'thanh điều hướng',
          'menu',
          'dashboard',
          '5 mục',
          'di động',
        ],
        spotlight: {
          route: '/dashboard',
          tourId: 'nav-overview',
          description:
            'Bấm vào Tổng quan bất kỳ lúc nào để quay về bảng điều khiển chính xem tiến độ, chuỗi ngày học và việc cần làm hôm nay.',
          tip: 'Nếu bạn là Giáo viên, nút Tổng quan sẽ đưa thẳng tới trung tâm quản lý đề thi và lớp học.',
        },
      },
      {
        id: 'chuyen-doi-hoc-sinh-giao-vien',
        title: 'Vai trò Học sinh / Giáo viên, Cấp học & Chế độ Khách',
        summary:
          'Cá nhân hóa chương trình học từ Tiểu học đến Đại học và dễ dàng bắt đầu ngay cả khi chưa đăng nhập.',
        steps: [
          'Bạn có thể trải nghiệm chế độ Khách ngay lập tức: lộ trình học và bài làm vẫn được tự động lưu tạm an toàn trên thiết bị.',
          'Khi đăng ký tài khoản bằng email xác thực mã OTP 6 số, hãy chọn đúng vai trò Học sinh hoặc Giáo viên và cấp học hiện tại.',
          'Nếu đã học ở chế độ Khách trước đó, bấm "Đăng nhập để đồng bộ" trên thanh thông báo đầu trang để gom toàn bộ dữ liệu lên tài khoản đám mây.',
          'Bạn có thể đổi cấp học, khối lớp và tên trường bất cứ lúc nào trong mục Cài đặt → Hồ sơ học tập.',
        ],
        tip: 'Chọn đúng khối lớp giúp AI điều chỉnh độ khó câu hỏi, cách giải thích và gợi ý học liệu sát sách giáo khoa hơn.',
        keywords: [
          'học sinh',
          'giáo viên',
          'vai trò',
          'cấp học',
          'khối lớp',
          'chế độ khách',
          'đồng bộ',
          'hồ sơ',
        ],
        spotlight: {
          route: '/settings',
          tourId: 'nav-settings',
          description:
            'Mở Cài đặt để cập nhật Họ tên, Cấp học (Tiểu học đến Đại học), Khối lớp và Trường học cho hồ sơ của bạn.',
          tip: 'Hồ sơ đầy đủ giúp tên và lớp tự điền sẵn khi bạn vào phòng thi.',
        },
      },
      {
        id: 'tim-nhanh-ctrl-k',
        title: 'Tìm kiếm siêu tốc mọi thứ bằng Ctrl + K',
        summary:
          'Thanh tìm kiếm nhanh cho phép bạn nhảy thẳng tới bất kỳ đề thi, lớp học, mô phỏng hoặc giao diện nào trong chưa đầy 1 giây.',
        steps: [
          'Nhấn tổ hợp phím Ctrl + K (hoặc Cmd + K trên macOS), hay bấm trực tiếp vào ô "Tìm nhanh..." trên thanh công cụ.',
          'Gõ từ khóa tiếng Việt có dấu hoặc không dấu (ví dụ: "toan", "so tay", "cua hang", "giao dien toi").',
          'Dùng phím mũi tên ↑ / ↓ để di chuyển và nhấn Enter để mở ngay kết quả mong muốn.',
          'Nhấn Esc bất cứ lúc nào để đóng hộp tìm kiếm nhanh.',
        ],
        tip: 'Bạn còn có thể đổi giao diện, bật Chế độ máy yếu hoặc mở lại Hướng dẫn tương tác ngay trong thanh Ctrl + K.',
        keywords: [
          'ctrl k',
          'cmd k',
          'tìm nhanh',
          'tìm kiếm',
          'command palette',
          'lệnh nhanh',
          'phím tắt',
        ],
        spotlight: {
          route: '/dashboard',
          tourId: 'header-search-btn',
          description:
            'Bấm nút Tìm nhanh này (hoặc nhấn Ctrl + K) để tra cứu tức thì đề thi, lớp học, mô hình 2D/3D và cài đặt giao diện.',
          tip: 'Hỗ trợ gõ tiếng Việt không dấu cực nhanh.',
          interactive: true,
        },
      },
      {
        id: 'luong-hoc-khep-kin',
        title: 'Tư duy học khép kín: Chẩn đoán → Lộ trình → Luyện đề → Ôn câu sai',
        summary:
          'Thay vì học tràn lan tốn thời gian, hãy đi theo vòng lặp 4 bước được thiết kế để vá đúng lỗ hổng kiến thức của riêng bạn.',
        steps: [
          'Bước 1 — Chẩn đoán 5 phút: Vào Học thích ứng AI, nhập chủ đề cần ôn (hoặc tải tài liệu) và làm nhanh bài đánh giá năng lực.',
          'Bước 2 — Học theo Lộ trình & Mô phỏng: Xem sơ đồ tư duy kiến thức, mở mô hình 2D/3D minh họa trực quan để hiểu sâu bản chất.',
          'Bước 3 — Kiểm tra chuẩn A50: Vào Phòng thi để rèn tốc độ và làm quen đủ 4 dạng câu hỏi thi thật.',
          'Bước 4 — Khóa chặt lỗ hổng bằng Sổ tay câu sai: Mọi câu làm nhầm tự động vào Sổ tay; ôn lại bằng thẻ Flashcard ngắt quãng tới khi thành thạo 100%.',
        ],
        tip: 'Mỗi vòng lặp hoàn chỉnh còn mang về rất nhiều MetaLearn Coin để bạn mở khóa giao diện và hiệu ứng yêu thích.',
        keywords: [
          'luồng học',
          'tư duy',
          'chẩn đoán',
          'lộ trình',
          'ôn câu sai',
          'phương pháp học',
          'hiệu quả',
        ],
        spotlight: {
          route: '/learn',
          tourId: 'learn-diagnostic-card',
          description:
            'Bắt đầu chu trình học thông minh tại đây: nhập chủ đề hoặc tải tài liệu lên để AI tạo bài chẩn đoán 5 phút và lộ trình riêng.',
          tip: 'Bạn có thể chọn trình độ tự đánh giá từ Mất gốc đến Nâng cao.',
        },
      },
    ],
  },
  {
    id: 'man-hinh-tinh-nang',
    order: 2,
    title: 'Hướng dẫn chi tiết từng màn hình & từng nút bấm',
    shortTitle: 'Màn hình & Tính năng',
    subtitle:
      'Làm chủ từng nút bấm tại Thư viện 2D/3D, Học thích ứng AI, Phòng thi A50, Trình tạo đề, Ngân hàng câu hỏi, Sổ tay câu sai và Lớp học 2.0.',
    icon: 'LayoutGrid',
    estimatedMinutes: 6,
    topics: [
      {
        id: 'thu-vien-mo-phong-2d-3d',
        title: 'Thư viện Học liệu & 6 Studio Mô phỏng 2D/3D Tương tác',
        summary:
          'Trực quan hóa các khái niệm khó bằng mô hình xoay 3D, thí nghiệm kéo thả tham số và kho tài liệu phân loại theo cấp học.',
        steps: [
          'Mở mục Học tập & Thư viện → Thư viện 2D/3D để truy cập 6 Studio tương tác sẵn có: Không gian 3D (Hình học thiết diện, Phân tử, ADN, Tế bào, Hệ Mặt Trời), Toán học (Đồ thị & Lượng giác), Vật lí (Mạch điện, Lò xo, Thấu kính, Ném xiên, Sóng cơ), Hóa học (Bảng tuần hoàn 118 nguyên tố), Tin học (Thuật toán DP, Dijkstra/BFS/DFS, Sắp xếp) và Dòng thời gian Lịch sử.',
          'Dùng bộ lọc sâu theo Cấp học, Khối lớp, Môn học, Chương và Loại học liệu để tìm nhanh bài cần xem.',
          'Bấm biểu tượng Tải lưu ngoại tuyến trên từng học liệu để mở xem lại mượt mà ngay cả khi không có mạng.',
          'Bấm nút In ấn trên cửa sổ xem học liệu để xuất bản in sạch đẹp, rõ nét công thức.',
        ],
        tip: 'Trên mô hình 3D, bạn có thể kéo để xoay mọi góc nhìn, cuộn chuột để phóng to/thu nhỏ và kéo thanh trượt thay đổi thông số trực tiếp.',
        keywords: [
          'thư viện',
          '2d',
          '3d',
          'mô phỏng',
          'studio',
          'vật lí',
          'hóa học',
          'toán học',
          'thuật toán',
          'lịch sử',
          'bảng tuần hoàn',
        ],
        spotlight: {
          route: '/library',
          tourId: 'library-3d-studio',
          description:
            'Khu vực Studio tương tác 2D/3D cho phép bạn chọn 6 môn học và trực tiếp thao tác xoay, kéo thanh trượt ngay trên trình duyệt.',
          tip: 'Học liệu có dấu tick xanh là nội dung đã được Giáo viên thẩm định chất lượng.',
        },
      },
      {
        id: 'hoc-thich-ung-photo-to-study',
        title: 'Học thích ứng AI & Chụp ảnh bài tập (Photo-to-Study)',
        summary:
          'Biến mọi chủ đề sách giáo khoa hoặc bức ảnh chụp đề bài khó thành bài giảng cá nhân hóa kèm công thức rõ ràng.',
        steps: [
          'Tại trang Học thích ứng AI, nhập tên chủ đề bạn muốn ôn hoặc tải lên tệp bài học sẵn có để hệ thống tự tóm lược.',
          'Chọn mức độ hiện tại (Mất gốc / Biết cơ bản / Khá / Nâng cao) và mục tiêu học tập, rồi làm bài chẩn đoán 5 phút.',
          'Muốn giải nhanh một bài tập trong vở hoặc sách in? Chọn khu vực Chụp ảnh bài tập (Photo-to-Study), chọn môn học và tải ảnh chụp rõ nét lên.',
          'AI sẽ trích xuất công thức toán học, giải thích từng bước và cho phép bạn bấm "Lưu vào Sổ tay câu sai" để ôn lại sau.',
        ],
        tip: 'Mọi lộ trình bạn tạo đều được tự động lưu lại ở danh sách phía dưới để tiếp tục học bất cứ lúc nào.',
        keywords: [
          'học thích ứng',
          'chụp ảnh',
          'photo to study',
          'ảnh bài tập',
          'chẩn đoán',
          'lộ trình học',
          'trích xuất công thức',
        ],
        spotlight: {
          route: '/learn',
          tourId: 'learn-diagnostic-card',
          description:
            'Nhập chủ đề ôn tập hoặc dùng tính năng Chụp ảnh bài tập tại đây để nhận lộ trình và lời giải từng bước ngay lập tức.',
          tip: 'Thử chọn một trong các chủ đề gợi ý nhanh để trải nghiệm chỉ trong 10 giây.',
        },
      },
      {
        id: 'phong-thi-chuan-a50',
        title: 'Phòng thi chuẩn phiếu A50 (4 Phần) & Đáp án tức thì',
        summary:
          'Trải nghiệm phòng thi trực tuyến chuẩn cấu trúc 4 phần thi mới, tự động lưu nháp liên tục và phân tích kết quả ngay sau khi nộp.',
        steps: [
          'Mở Phòng thi & Đề thi → Vào phòng thi, nhập mã đề (hoặc dán thẳng đường dẫn phòng thi giáo viên gửi) rồi bấm Vào phòng thi.',
          'Làm đủ 4 dạng câu hỏi chuẩn A50: Phần I (Trắc nghiệm 4 lựa chọn), Phần II (Đúng/Sai từng ý a, b, c, d), Phần III (Điền đáp án ngắn 4 ô số với phím mũi tên ← →) và Phần IV (Tự luận có bảng gõ công thức, bảng nháp vẽ tay và đính kèm ảnh bài làm).',
          'Bấm biểu tượng Cờ đánh dấu ở góc câu hỏi khó để quay lại kiểm tra nhanh trên Phiếu trả lời A50 bên cạnh.',
          'Sau khi nộp bài, xem ngay tổng điểm, phân tích điểm từng phần, bảng so khớp đáp án tức thì (theo cấu hình đề) và bấm "Hỏi AI giải thích" riêng tại những câu bạn muốn hiểu sâu.',
        ],
        tip: 'Mọi đáp án bạn chọn được tự lưu ngoại tuyến theo thời gian thực — lỡ F5 hay rớt mạng cũng không mất bài làm.',
        keywords: [
          'phòng thi',
          'a50',
          '4 ô',
          'trắc nghiệm',
          'đúng sai',
          'trả lời ngắn',
          'tự luận',
          'đáp án tức thì',
          'nhập mã',
          'cắm cờ',
        ],
        spotlight: {
          route: '/join',
          tourId: 'exam-code-input',
          description:
            'Nhập mã phòng thi hoặc dán toàn bộ đường dẫn phòng thi vào ô này rồi nhấn Enter để vào phòng thi chuẩn A50 ngay.',
          tip: 'Bạn có thể chuyển sang tab Lịch sử làm bài ngay phía trên để xem lại tất cả bài thi đã nộp.',
          interactive: true,
        },
      },
      {
        id: 'trinh-tao-de-keo-tha',
        title: 'Trình tạo đề kéo-thả Word/Excel/PDF/Ảnh & 3 Tệp mẫu chuẩn',
        summary:
          'Tạo đề thi chuyên nghiệp trong vài phút bằng cách kéo-thả tệp sẵn có, sinh câu hỏi AI hoặc tự biên soạn từng phần.',
        steps: [
          'Vào Phòng thi & Đề thi → Tạo đề thi mới. Ở tab Tải tệp lên, kéo-thả tệp Word (.docx), Excel (.xlsx), PDF, Ảnh đề thi, văn bản (.txt/.md/.json) hoặc tệp nén (.zip).',
          'Chưa có mẫu chuẩn? Bấm tải 3 tệp mẫu có sẵn (Mẫu Word, Mẫu Excel, Mẫu Văn bản) để điền câu hỏi cực nhanh và chuẩn định dạng.',
          'Đặt mã phòng thi dễ nhớ theo ý muốn (không giới hạn độ dài, tự kiểm tra trùng mã tức thì), chỉnh thời gian làm bài (hoặc đặt 0 phút cho đề tự luyện không giới hạn thời gian).',
          'Tùy chỉnh trộn câu hỏi, trộn đáp án, sinh đề con theo nhóm, quy tắc chống gian lận, bảng xếp hạng và bấm Xuất bản in (Word/HTML) chuẩn phiếu A50 khi cần thi giấy.',
        ],
        tip: 'Bạn có thể nhập điểm hàng loạt cho cả Phần I, II, III, IV chỉ bằng một cú bấm thay vì sửa lẻ từng câu.',
        keywords: [
          'tạo đề',
          'word',
          'excel',
          'pdf',
          'ảnh',
          'kéo thả',
          'file mẫu',
          'mã đề',
          'in ấn',
          'trộn đề',
          'chống gian lận',
        ],
        spotlight: {
          route: '/exams/new',
          tourId: 'nav-exam',
          description:
            'Mở mục Phòng thi & Đề thi → Tạo đề thi mới để kéo-thả tệp Word/Excel/PDF/Ảnh và phát hành phòng thi ngay.',
          tip: 'Có sẵn chế độ xem trước câu hỏi để kiểm tra lỗi chính tả và công thức trước khi lưu.',
        },
      },
      {
        id: 'ngan-hang-va-ma-tran-cong-khai',
        title: 'Ngân hàng câu hỏi & Ma trận đề công khai cộng đồng',
        summary:
          'Xây dựng kho câu hỏi dùng lại nhiều năm, thiết kế ma trận theo chương/mức độ nhận thức và chia sẻ cho cộng đồng giáo viên.',
        steps: [
          'Mở mục Ngân hàng & Ma trận để tạo ngân hàng câu hỏi theo môn học, khối lớp và gắn thẻ 4 mức độ nhận thức (Nhận biết, Thông hiểu, Vận dụng, Vận dụng cao).',
          'Thiết lập Ma trận đề thi quy định chính xác số câu từng phần, từng chương và sinh nhiều mã đề con tương đương trong vài giây.',
          'Chọn chế độ hiển thị Riêng tư, Giao cho lớp học hoặc Công khai cộng đồng kèm đường dẫn tùy chỉnh và mã QR chia sẻ.',
          'Ở tab Cộng đồng, duyệt các ngân hàng và ma trận công khai, bấm Sao chép về kho cá nhân hoặc Tạo đề thi ngay từ ma trận đó.',
        ],
        tip: 'Gắn dấu Sao yêu thích cho những ngân hàng thường dùng để mở nhanh hơn mỗi đợt kiểm tra.',
        keywords: [
          'ngân hàng',
          'ma trận',
          'công khai',
          'cộng đồng',
          'sao chép',
          'clone',
          'mức độ nhận thức',
          'đề con',
          'qr',
        ],
        spotlight: {
          route: '/banks',
          tourId: 'nav-exam',
          description:
            'Truy cập Ngân hàng & Ma trận trong nhóm Phòng thi & Đề thi để quản lý kho câu hỏi cá nhân và khám phá kho cộng đồng.',
          tip: 'Mọi ngân hàng công khai đều có mã QR để chia sẻ tức thì với đồng nghiệp.',
        },
      },
      {
        id: 'so-tay-cau-sai-flashcard-sm2',
        title: 'Sổ tay câu sai & Thẻ lật Flashcard ôn lặp SM-2',
        summary:
          'Tự động thu thập những câu bạn từng làm sai và lên lịch nhắc ôn theo thuật toán lặp lại ngắt quãng khoa học.',
        steps: [
          'Vào Học tập & Thư viện → Sổ tay câu sai để xem tổng số câu cần ôn hôm nay, số câu đã thành thạo và lọc theo môn học.',
          'Chuyển sang chế độ Thẻ lật Flashcard để tự nhẩm lại lời giải trước khi lật mặt sau kiểm tra đáp án và lời giải chi tiết.',
          'Đánh giá mức độ ghi nhớ của bạn (Quên / Khó / Tốt / Dễ): hệ thống ôn lặp SM-2 tự tính toán ngày nhắc ôn tiếp theo tối ưu nhất.',
          'Bấm Chia sẻ bộ câu sai để tạo liên kết công khai cùng bạn bè luyện chung những câu "bẫy" hay gặp.',
        ],
        tip: 'Mỗi lần hoàn thành ôn tập trong Sổ tay câu sai, bạn được thưởng +15 MetaLearn Coin (tối đa 20 lần/ngày).',
        keywords: [
          'sổ tay câu sai',
          'lỗi sai',
          'flashcard',
          'sm-2',
          'lặp lại ngắt quãng',
          'thẻ lật',
          'chia sẻ bộ câu sai',
        ],
        spotlight: {
          route: '/mistakes',
          tourId: 'mistake-flashcard-btn',
          description:
            'Bấm nút ôn tập Flashcard tại Sổ tay câu sai để luyện lại những câu từng làm nhầm theo lịch lặp lại ngắt quãng SM-2.',
          tip: 'Bạn cũng có thể thêm câu sai thủ công từ vở bài tập hoặc từ tính năng Chụp ảnh bài tập.',
          interactive: true,
        },
      },
      {
        id: 'lop-hoc-2-va-bai-giang-5-khoi',
        title: 'Lớp học 2.0 & Trình soạn Bài giảng tương tác 5 khối',
        summary:
          'Quản lý lớp học trọn vẹn từ điểm danh thành viên, bảng tin, giao bài tập/đề thi đến soạn bài giảng đa phương tiện trực quan.',
        steps: [
          'Vào mục Lớp học: Học sinh bấm Tham gia lớp và nhập mã mời hoặc quét mã QR; Giáo viên bấm Tạo lớp mới với mã lớp tự chọn và màu chủ đề riêng.',
          'Thêm học sinh linh hoạt bằng 3 cách: chia sẻ mã lớp/QR, tìm trực tiếp theo tài khoản hoặc nhập danh sách hàng loạt từ tệp Excel/CSV.',
          'Đăng thông báo ghim trên Bảng tin (có thể bật yêu cầu học sinh bấm xác nhận đã đọc), giao bài kiểm tra/tự luận có hạn nộp và theo dõi sổ điểm lớp.',
          'Mở Trình soạn Bài giảng tương tác để ghép 5 loại khối nội dung: (1) Văn bản & Công thức, (2) Sơ đồ tư duy cây, (3) Biểu đồ dữ liệu Cột/Đường/Tròn, (4) Mô hình 2D/3D nhúng trực tiếp, (5) Câu hỏi kiểm tra nhanh — sau đó giao cho nhiều lớp hoặc xuất bản lên Thư viện.',
        ],
        tip: 'Giáo viên có thể xuất bảng điểm toàn lớp ra tệp bảng tính chỉ với một lần nhấn.',
        keywords: [
          'lớp học',
          'bài giảng',
          '5 khối',
          'giao bài',
          'mã lớp',
          'excel',
          'csv',
          'sổ điểm',
          'bảng tin',
          'biểu đồ',
        ],
        spotlight: {
          route: '/classes',
          tourId: 'classroom-create-btn',
          description:
            'Bắt đầu tạo lớp học mới (Giáo viên) hoặc tham gia lớp học bằng mã mời (Học sinh) ngay tại nút này.',
          tip: 'Trong mỗi lớp học đều có tab Bài giảng để mở Trình soạn Bài giảng 5 khối tương tác.',
          interactive: true,
        },
      },
    ],
  },
  {
    id: 'ai-va-toi-uu',
    order: 3,
    title: 'Hệ thống AI & Mẹo tối ưu kết quả',
    shortTitle: 'AI & Mẹo tối ưu',
    subtitle:
      'Khai thác tối đa trợ lý AI học tập: Gợi ý Socratic 3 bước, Chụp ảnh giải bài, Bộ nhớ đệm tức thì, Sơ đồ tư duy xuất PNG và Pomodoro.',
    icon: 'Sparkles',
    estimatedMinutes: 4,
    topics: [
      {
        id: 'goi-y-socratic-3-buoc',
        title: 'Gợi ý tư duy Socratic 3 bước — Học hiểu bản chất thay vì chép giải',
        summary:
          'Khi gặp câu khó lúc luyện tập, AI không vội đưa đáp án ngay mà dẫn dắt tư duy qua 3 nấc gợi ý để não bạn tự bật ra lời giải.',
        steps: [
          'Ở chế độ Luyện tập trong Phòng thi hoặc bài Chẩn đoán, bấm nút "Gợi ý Socratic" ngay bên dưới câu hỏi đang phân vân.',
          'Nấc 1 (Định hướng): AI nêu khái niệm nền tảng hoặc dữ kiện mấu chốt cần chú ý trong đề bài.',
          'Nấc 2 (Công thức & Bước chuyển): Nếu vẫn bí, bấm "Gợi ý bước 2" để nhận công thức trung gian hoặc phương pháp giải.',
          'Nấc 3 (Hướng dẫn chi tiết): Bấm "Gợi ý bước 3" để xem trình tự xử lý từng bước và tự rút ra đáp án cuối cùng.',
        ],
        tip: 'Hãy thử dừng lại tự nghĩ 20–30 giây sau Nấc 1 trước khi mở Nấc 2 — tốc độ nhớ lâu của bạn sẽ tăng gấp đôi!',
        keywords: [
          'socratic',
          'gợi ý',
          '3 bước',
          'tư duy',
          'luyện tập',
          'không chép giải',
          'ai',
        ],
        spotlight: {
          route: '/learn',
          tourId: 'nav-learn',
          description:
            'Mở Học tập & Thư viện → Học thích ứng AI để sử dụng nút Gợi ý Socratic 3 bước trong quá trình làm bài chẩn đoán.',
          tip: 'Gợi ý Socratic cũng có sẵn trong các đề thi được giáo viên bật chế độ Luyện tập.',
        },
      },
      {
        id: 'chup-anh-bai-kho-giai-chi-tiet',
        title: 'Mẹo Chụp ảnh bài khó (Photo-to-Study) chuẩn xác 99%',
        summary:
          'Áp dụng vài mẹo nhỏ khi chụp ảnh giúp AI nhận diện công thức toán/lý/hóa và hình vẽ cực nhanh, sạch lỗi.',
        steps: [
          'Đặt trang sách hoặc vở trên mặt phẳng đủ sáng, tránh bóng tay che lên chữ hoặc công thức.',
          'Chụp thẳng góc và cắt khung ảnh tập trung vào 1 bài tập duy nhất thay vì chụp cả trang nhiều cột.',
          'Chọn đúng Môn học trước khi tải ảnh để AI áp dụng ký hiệu chuẩn của môn đó (ví dụ phương trình hóa học hay vector vật lí).',
          'Sau khi đọc lời giải, bấm "Lưu vào Sổ tay câu sai" nếu đây là dạng bài mới để hệ thống tự nhắc ôn lại sau 1 ngày và 3 ngày.',
        ],
        tip: 'Ảnh chụp màn hình từ tài liệu PDF hoặc đề ôn trực tuyến cũng tải lên trực tiếp được mà không cần chụp lại bằng điện thoại.',
        keywords: [
          'chụp ảnh',
          'bài khó',
          'photo',
          'công thức',
          'lời giải chi tiết',
          'mẹo chụp ảnh',
          'ocr',
        ],
        spotlight: {
          route: '/learn',
          tourId: 'learn-diagnostic-card',
          description:
            'Kéo tới khung Chụp ảnh bài tập trong trang Học thích ứng AI để tải ảnh đề bài và nhận lời giải từng bước kèm công thức chuẩn.',
          tip: 'Hỗ trợ ảnh JPG, PNG và WEBP từ cả máy tính lẫn camera điện thoại.',
        },
      },
      {
        id: 'tai-su-dung-kien-thuc-thu-vien',
        title: 'Tái sử dụng kiến thức Thư viện siêu tốc & Phản hồi tức thì',
        summary:
          'Tận dụng kho học liệu cộng đồng đã kiểm duyệt kết hợp bộ nhớ đệm thông minh giúp tra cứu và hỏi AI gần như không phải chờ.',
        steps: [
          'Trước khi tạo mới hoàn toàn một lộ trình hoặc bài giảng, hãy gõ từ khóa vào Thư viện để kiểm tra xem đã có học liệu hoặc mô phỏng sẵn hay chưa.',
          'Các học liệu đã mở và các lời giải AI bạn từng hỏi sẽ được lưu bộ nhớ đệm thông minh trên thiết bị trong 24 giờ.',
          'Khi mở lại câu hỏi cũ hoặc nội dung tương tự, kết quả hiển thị gần như tức thì mà không tốn thời gian chờ đợi.',
          'Nếu bạn bấm hỏi liên tiếp nhiều câu nhanh, hệ thống tự động hủy yêu cầu cũ thừa thãi và ưu tiên trả lời câu bạn đang xem.',
        ],
        tip: 'Tải sẵn các mô phỏng 2D/3D hay dùng về chế độ ngoại tuyến để mở ngay trong lớp học ngay cả khi mạng yếu.',
        keywords: [
          'tái sử dụng',
          'thư viện',
          'siêu tốc',
          'bộ nhớ đệm',
          'tức thì',
          'hiệu năng',
          'kiểm duyệt',
        ],
        spotlight: {
          route: '/library',
          tourId: 'library-3d-studio',
          description:
            'Khám phá ngay kho học liệu và 6 Studio mô phỏng sẵn có để tái sử dụng kiến thức trực quan cực nhanh.',
          tip: 'Lọc "Chỉ hiện đã kiểm duyệt" để ưu tiên tài liệu chất lượng cao từ giáo viên.',
        },
      },
      {
        id: 'so-do-tu-duy-xuat-png',
        title: 'Tạo Sơ đồ tư duy tương tác & Xuất ảnh PNG chất lượng cao',
        summary:
          'Hệ thống hóa cả chương học trên một bức tranh trực quan: dễ phóng to, đóng mở nhánh và tải về làm tài liệu ôn thi.',
        steps: [
          'Mở bất kỳ lộ trình học nào trong Học thích ứng AI hoặc khối Sơ đồ tư duy trong Bài giảng tương tác.',
          'Nhấp vào từng nút nhánh để xem tóm tắt kiến thức và công thức trọng tâm nằm bên trong.',
          'Dùng nút + / − để phóng to/thu nhỏ, bấm nút Toàn màn hình khi muốn trình chiếu trên lớp học.',
          'Bấm nút "Tải ảnh PNG" ở thanh công cụ góc trên sơ đồ để lưu ngay hình ảnh sắc nét về máy tính hoặc điện thoại.',
        ],
        tip: 'Rất tiện để in sơ đồ ra giấy dán góc học tập hoặc chèn thẳng vào slide thuyết trình nhóm.',
        keywords: [
          'sơ đồ tư duy',
          'mindmap',
          'xuất png',
          'tải ảnh',
          'phóng to',
          'nhánh kiến thức',
        ],
        spotlight: {
          route: '/learn',
          tourId: 'nav-learn',
          description:
            'Sơ đồ tư duy tương tác được tạo tự động trong mỗi lộ trình học và có thể xuất thành ảnh PNG chỉ với 1 lần nhấn.',
          tip: 'Mỗi nhánh kiến thức được phân màu tự động để mắt ghi nhớ cấu trúc bài nhanh hơn.',
        },
      },
      {
        id: 'hoi-ai-tung-cau-sai-va-pomodoro',
        title: 'Hỏi AI giải thích riêng từng câu sai & Đồng hồ tập trung Pomodoro',
        summary:
          'Kết hợp giải thích theo yêu cầu đúng câu bạn chưa hiểu cùng bộ đếm tập trung chống xao nhãng để đạt hiệu suất tối đa.',
        steps: [
          'Sau khi nộp bài thi, bấm bộ lọc "Chỉ xem câu sai" để tập trung hoàn toàn vào phần cần cải thiện.',
          'Tại từng câu sai, bấm nút "Hỏi AI giải thích" — AI phân tích rõ vì sao phương án bạn chọn chưa đúng và cách tránh bẫy lần sau.',
          'Khi ôn bài dài, mở Thanh Tập Trung (Pomodoro) chọn chu kỳ 15/3, 25/5, 50/10 hoặc 90/20 phút kèm âm thanh nền dịu nhẹ (Mưa nhẹ, Rừng đêm, Lo-fi không lời).',
          'Bật Chế độ tập trung (Zen) để ẩn thanh điều hướng xung quanh, giữ không gian học yên tĩnh tuyệt đối.',
        ],
        tip: 'Mỗi phiên Pomodoro hoàn thành thưởng ngay +25 MetaLearn Coin (tối đa 12 phiên/ngày).',
        keywords: [
          'giải thích câu sai',
          'hỏi ai',
          'pomodoro',
          'tập trung',
          'zen',
          'âm thanh nền',
          'mưa',
          'lofi',
        ],
        spotlight: {
          route: '/library',
          tourId: 'focus-study-bar',
          description:
            'Mở Thanh Tập Trung Pomodoro tại đây để hẹn giờ học 25/5 hoặc 50/10, bật nhạc nền êm dịu và nhận thưởng Coin khi hoàn thành phiên.',
          tip: 'Âm thanh nền luôn mặc định tắt — bạn hoàn toàn chủ động bật khi cần.',
        },
      },
    ],
  },
  {
    id: 'coin-va-cua-hang',
    order: 4,
    title: 'Hệ thống MetaLearn Coin, Nhiệm vụ & Cửa hàng 520+ Hiệu ứng',
    shortTitle: 'Coin & Cửa hàng',
    subtitle:
      'Học chăm nhận thưởng MetaLearn Coin minh bạch, nhân thưởng chuỗi ngày tới x2.5 và cá nhân hóa giao diện với 520+ vật phẩm thật.',
    icon: 'Coins',
    estimatedMinutes: 4,
    topics: [
      {
        id: 'cach-kiem-metalearn-coin',
        title: 'Cách kiếm MetaLearn Coin (MLC) từ hoạt động học tập hằng ngày',
        summary:
          'Mọi nỗ lực học tập thực chất trên MetaLearn AI đều được ghi nhận bằng MetaLearn Coin (MLC) miễn phí 100%, không cần nạp tiền.',
        steps: [
          'Điểm danh hằng ngày: Nhận cơ bản +20 MLC mỗi ngày và tự động nhân theo chuỗi ngày liên tiếp (x1.0 → x1.2 → x1.5 → x2.0 → x2.5).',
          'Khởi đầu & Sổ tay: Hoàn thành Hướng dẫn tương tác lần đầu (+100 MLC), đọc xong chương Sổ tay đầu tiên (+40 MLC) và mỗi chương tiếp theo (+15 MLC).',
          'Học tập & Luyện thi: Hoàn thành học phần lộ trình (+50 MLC, tối đa 10/ngày), nộp đề thi (+30 MLC, tối đa 10/ngày) và thưởng thêm +40 MLC khi đạt điểm từ 80% trở lên.',
          'Ôn luyện bền bỉ: Chuỗi trả lời đúng luyện tập (+15 MLC), ôn Sổ tay câu sai (+15 MLC), hoàn thành phiên Pomodoro (+25 MLC) và tạo học liệu/đề mới (+35 MLC).',
        ],
        tip: 'Bấm vào biểu tượng Ví MetaLearn Coin trên thanh trên cùng để xem số dư, điểm danh nhanh và theo dõi lịch sử nhận/đổi Coin minh bạch.',
        keywords: [
          'metalearn coin',
          'mlc',
          'kiếm coin',
          'thưởng',
          'nhiệm vụ',
          'điểm danh',
          'chuỗi ngày',
          'ví coin',
        ],
        spotlight: {
          route: '/shop',
          tourId: 'header-coin-wallet',
          description:
            'Bấm vào Ví MetaLearn Coin để kiểm tra số dư MLC, điểm danh chuỗi ngày và đi thẳng tới Cửa hàng Hiệu ứng.',
          tip: 'Mọi khoản thưởng đều được ghi sổ lịch sử chi tiết và đồng bộ đám mây an toàn.',
          interactive: true,
        },
      },
      {
        id: 'chuoi-ngay-va-cot-moc',
        title: 'Hệ số nhân Chuỗi ngày (x1.0 → x2.5) & Cột mốc thành tích',
        summary:
          'Duy trì thói quen học đều đặn mỗi ngày giúp lượng Coin nhận được tăng vọt và mở khóa các gói thưởng cột mốc giá trị.',
        steps: [
          'Chuỗi 1–2 ngày: hệ số x1.0 (20 MLC/ngày). Chuỗi từ 3 ngày: x1.2 (24 MLC). Chuỗi từ 5 ngày: x1.5 (30 MLC).',
          'Chuỗi từ 7 ngày liên tiếp: hệ số x2.0 (40 MLC/ngày). Chuỗi từ 14 ngày trở lên: đạt đỉnh x2.5 (50 MLC/ngày).',
          'Khi đạt các cột mốc học tập lớn (số đề đã hoàn thành, số câu sai đã làm chủ, chuỗi ngày bền bỉ), vào khu vực Nhiệm vụ để bấm nhận thưởng 50–300 MLC mỗi mốc.',
        ],
        tip: 'Chỉ cần đăng nhập bấm điểm danh trong 2 giây mỗi sáng là bạn đã giữ trọn chuỗi nhân x2.5.',
        keywords: [
          'chuỗi ngày',
          'streak',
          'hệ số nhân',
          'x2.5',
          'cột mốc',
          'thành tích',
          'milestone',
        ],
        spotlight: {
          route: '/shop',
          tourId: 'header-coin-wallet',
          description:
            'Theo dõi số ngày điểm danh liên tiếp và hệ số nhân thưởng hiện tại ngay trên thanh ví MetaLearn Coin.',
          tip: 'Duy trì 14 ngày liên tục để chạm mức nhân thưởng x2.5 tối đa.',
        },
      },
      {
        id: 'cua-hang-10-danh-muc-520-hieu-ung',
        title: 'Cửa hàng 10 Danh mục × 52 Vật phẩm (520+ Hiệu ứng thật)',
        summary:
          'Mỗi vật phẩm trong Cửa hàng đều kích hoạt hiệu ứng hình ảnh hoặc âm thanh thật trên giao diện — không phải hình ảnh tĩnh minh họa.',
        steps: [
          'Mở Cửa hàng MetaLearn Coin (/shop) để duyệt trọn bộ 10 danh mục: (1) Danh hiệu, (2) Huy hiệu, (3) Hiệu ứng giao diện, (4) Gói âm thanh, (5) Nền nghệ thuật, (6) Hiệu ứng hoàn thành nhiệm vụ, (7) Vệt con trỏ chuột, (8) Hiệu ứng nhấn chuột, (9) Ảnh đại diện, (10) Khung ảnh đại diện — mỗi danh mục gồm 52 vật phẩm độc đáo.',
          'Ngoài ra bạn còn có thể mở khóa 14 chủ đề giao diện đặc biệt (Hiện đại, Thiên nhiên, Lễ hội) bên cạnh 6 giao diện miễn phí có sẵn.',
          'Vật phẩm phân theo 5 bậc độ hiếm: Phổ thông, Hiếm, Sử thi, Huyền thoại và Thần thoại.',
          'Mỗi danh mục đều có sẵn tối thiểu 2 vật phẩm miễn phí (0 MLC) để bạn trang bị và trải nghiệm ngay từ ngày đầu.',
        ],
        tip: 'Dùng bộ lọc theo độ hiếm, trạng thái "Đã sở hữu" hoặc ô tìm kiếm nhanh trong Cửa hàng để tìm đúng phong cách yêu thích.',
        keywords: [
          'cửa hàng',
          'shop',
          '10 danh mục',
          '520',
          'hiệu ứng',
          'danh hiệu',
          'huy hiệu',
          'âm thanh',
          'vệt chuột',
          'khung ảnh',
          'độ hiếm',
        ],
        spotlight: {
          route: '/shop',
          tourId: 'shop-categories',
          description:
            'Chuyển qua lại giữa 10 danh mục vật phẩm và 20 chủ đề giao diện tại thanh danh mục Cửa hàng này.',
          tip: 'Đừng quên thử các vật phẩm miễn phí 0 MLC có sẵn ở từng danh mục trước khi đổi Coin!',
          interactive: true,
        },
      },
      {
        id: 'xem-truoc-preset-va-ngau-nhien',
        title: 'Xem trước trực tiếp, Bộ trang bị (Preset) & Phối ngẫu nhiên',
        summary:
          'Thử thoải mái mọi hiệu ứng trước khi đổi Coin và lưu sẵn nhiều phong cách khác nhau cho từng khung giờ học.',
        steps: [
          'Bấm nút "Xem trước" trên bất kỳ vật phẩm nào để chạy thử hiệu ứng thật ngay trên màn hình (di chuột thử vệt sáng, bấm thử hiệu ứng nổ hạt hoặc nghe thử gói âm thanh) trước khi quyết định mở khóa.',
          'Sau khi phối xong một bộ ứng ý (Giao diện + Nền + Khung ảnh + Âm thanh + Vệt chuột), bấm "Lưu Preset" để đặt tên như "Ôn thi tĩnh lặng" hoặc "Bứt phá cuối tuần".',
          'Đổi toàn bộ 10 loại trang bị chỉ bằng 1 lần chạm vào Preset đã lưu.',
          'Muốn đổi gió bất ngờ? Bấm nút "Phối ngẫu nhiên" để hệ thống tự kết hợp các vật phẩm bạn đang sở hữu thành phong cách mới lạ.',
        ],
        tip: 'Khi vào Phòng thi trực tuyến, các hiệu ứng gây phân tâm được tự động tiết chế để đảm bảo trải nghiệm làm bài mượt nhất.',
        keywords: [
          'xem trước',
          'preview',
          'preset',
          'bộ trang bị',
          'ngẫu nhiên',
          'phối đồ',
          'trang bị',
        ],
        spotlight: {
          route: '/shop',
          tourId: 'shop-categories',
          description:
            'Mở Cửa hàng để dùng tính năng Xem trước trực tiếp, lưu Bộ trang bị Preset và Phối ngẫu nhiên chỉ trong 1 chạm.',
          tip: 'Mọi bộ Preset bạn lưu đều được đồng bộ lên tài khoản khi bạn đăng nhập trên máy khác.',
        },
      },
    ],
  },
  {
    id: 'phim-tat-offline-faq',
    order: 5,
    title: 'Phím tắt, Cài đặt, Chế độ Ngoại tuyến & FAQ',
    shortTitle: 'Phím tắt & FAQ',
    subtitle:
      'Tổng hợp phím tắt tốc độ, 20 giao diện & 4 cỡ chữ, tối ưu máy cấu hình yếu, cơ chế tự lưu ngoại tuyến và giải đáp lỗi thường gặp.',
    icon: 'Keyboard',
    estimatedMinutes: 4,
    topics: [
      {
        id: 'bang-phim-tat-he-thong',
        title: 'Bảng phím tắt toàn hệ thống & Thao tác nhanh',
        summary:
          'Ghi nhớ 5 nhóm phím tắt cốt lõi để di chuyển và làm bài thi nhanh hơn hẳn thao tác chuột thông thường.',
        steps: [
          'Ctrl + K (hoặc Cmd + K trên macOS): Mở/đóng nhanh Thanh tìm kiếm toàn hệ thống.',
          '↑ / ↓ và Enter: Chọn nhanh kết quả trong Thanh tìm kiếm nhanh.',
          '← / → và Backspace trong Phần III (A50): Tự nhảy mượt giữa 4 ô điền đáp án trả lời ngắn mà không cần nhấp từng ô.',
          '← / → và Esc khi chạy Hướng dẫn Spotlight: Chuyển bước trước/sau hoặc đóng hướng dẫn nhanh.',
          'Esc: Đóng ngay các cửa sổ nổi, Sổ tay hướng dẫn hoặc bảng cài đặt nhanh.',
        ],
        tip: 'Trên điện thoại cảm ứng, mọi nút bấm chính đều đạt chuẩn kích thước tối thiểu 44×44px để chạm chính xác không bị nhầm.',
        keywords: [
          'phím tắt',
          'shortcut',
          'ctrl k',
          'esc',
          'mũi tên',
          'bàn phím',
          'thao tác nhanh',
        ],
        spotlight: {
          route: '/dashboard',
          tourId: 'header-search-btn',
          description:
            'Nhấn Ctrl + K hoặc bấm nút Tìm nhanh này để trải nghiệm thao tác điều hướng hoàn toàn bằng bàn phím.',
          tip: 'Mẹo: Gõ tên giao diện bất kỳ vào Ctrl + K để đổi màu màn hình trong 1 giây.',
        },
      },
      {
        id: '20-giao-dien-4-co-chu',
        title: '20 Chủ đề Giao diện, 4 Mức cỡ chữ & 3 Kiểu bo góc',
        summary:
          'Tùy chỉnh màu sắc, phông chữ và độ lớn chữ chuẩn dễ đọc để học nhiều giờ liền hoặc trình chiếu lớp học không mỏi mắt.',
        steps: [
          '6 giao diện miễn phí sẵn dùng: Sáng Tinh Khiết, Tối OLED, Giấy Đọc Sách (dịu mắt ban đêm), Tương Phản Cao (siêu rõ nét), Đại Ngàn Cát Tiên và Đại Dương Sâu.',
          '14 giao diện mở khóa đặc sắc: Kính Băng Giá, Cyberpunk Neon, Synthwave 80s, Bento Pastel, Nord Bắc Âu, Tokyo Night, Dracula, Catppuccin Mocha, Vũ Trụ Tinh Vân, Nhật Thực Vàng Đen, cùng 4 giao diện lễ hội Tết Nguyên Đán, Giáng Sinh, Trung Thu và Hoa Anh Đào.',
          'Chỉnh 4 mức cỡ chữ toàn hệ thống (Nhỏ 15px, Chuẩn 16px, Lớn 18px, Rất lớn 20px) — mức 18px–20px cực kỳ lý tưởng khi giáo viên chiếu lên máy chiếu lớp học.',
          'Chọn 4 kiểu phông chữ (Inter, Lexend đọc nhanh, Merriweather sách giáo khoa, JetBrains Mono cho công thức) và 3 mức bo góc (Sắc nét, Mềm mại, Viên thuốc).',
        ],
        tip: 'Cài đặt giao diện được ghi nhớ ngay từ mili-giây đầu tiên khi mở trang nên không bao giờ bị chớp sáng màn hình.',
        keywords: [
          '20 giao diện',
          'chủ đề',
          'theme',
          'cỡ chữ',
          '4 mức',
          'bo góc',
          'phông chữ',
          'máy chiếu',
          'tối',
          'giấy đọc sách',
        ],
        spotlight: {
          route: '/settings',
          tourId: 'header-theme-btn',
          description:
            'Bấm nút Giao diện để đổi nhanh chủ đề màu sắc, chỉnh 4 mức cỡ chữ và tùy biến hiển thị ngay lập tức.',
          tip: 'Chọn giao diện "Giấy đọc sách" hoặc "Tối OLED" nếu bạn thường xuyên ôn bài buổi tối.',
          interactive: true,
        },
      },
      {
        id: 'che-do-may-yeu-va-hieu-ung',
        title: 'Chế độ Máy yếu, Giảm chuyển động & Tắt/bật từng lớp hiệu ứng',
        summary:
          'Giữ tốc độ mượt mà, tiết kiệm pin tối đa trên laptop đời cũ hoặc điện thoại phổ thông nhờ công tắc hiệu năng thông minh.',
        steps: [
          'Mở Cài đặt → Hiệu năng & Hiệu ứng, bật công tắc "Chế độ máy cấu hình yếu" để tắt toàn bộ hiệu ứng làm mờ, hạt rơi và chuyển động nặng chỉ bằng 1 chạm.',
          'Hoặc giữ giao diện đẹp nhưng bật "Giảm chuyển động" nếu mắt bạn nhạy cảm với hiệu ứng chuyển cảnh.',
          'Chủ động bật/tắt độc lập từng lớp hiệu ứng Cửa hàng: Vệt chuột, Hiệu ứng nhấn chuột, Nền nghệ thuật, Hiệu ứng hoàn thành nhiệm vụ và Gói âm thanh.',
          'Điều chỉnh thanh âm lượng tổng riêng biệt để không làm phiền mọi người xung quanh khi học ở thư viện.',
        ],
        tip: 'Bộ máy hiệu năng cao tự động tạm dừng hiệu ứng chạy nền khi bạn chuyển sang thẻ trình duyệt khác để tiết kiệm pin.',
        keywords: [
          'máy yếu',
          'hiệu năng',
          'giảm chuyển động',
          'tắt hiệu ứng',
          'tắt âm thanh',
          'tiết kiệm pin',
          'mượt',
          'lag',
        ],
        spotlight: {
          route: '/settings',
          tourId: 'nav-settings',
          description:
            'Vào trang Cài đặt để bật Chế độ máy yếu hoặc tắt/bật từng lớp hiệu ứng và âm thanh theo nhu cầu thiết bị.',
          tip: 'Mọi thay đổi hiệu năng áp dụng ngay lập tức mà không cần tải lại trang.',
        },
      },
      {
        id: 'che-do-luu-ngoai-tuyen-tu-dong',
        title: 'Chế độ Lưu ngoại tuyến tự động & Đồng bộ đám mây thông minh',
        summary:
          'An tâm làm bài kiểm tra và học tập ngay cả khi Wi-Fi chập chờn — dữ liệu luôn được bảo vệ và tự đồng bộ khi có mạng.',
        steps: [
          'Trong Phòng thi, mỗi lần bạn chọn đáp án hoặc gõ tự luận, hệ thống tự động lưu nháp ngoại tuyến ngay trên thiết bị.',
          'Nếu rớt mạng đúng lúc bấm Nộp bài, bài nộp được đưa vào Hàng chờ đồng bộ an toàn và hiển thị thanh trạng thái phía trên.',
          'Ngay khi thiết bị có lại Internet, hệ thống tự động gửi bài nộp, cập nhật tiến độ và đồng bộ ví MetaLearn Coin lên đám mây mà không bị trùng lặp.',
          'Bạn cũng có thể bấm "Lưu ngoại tuyến" trên các mô phỏng 2D/3D ở Thư viện để mở học ở nơi không có Wi-Fi.',
        ],
        tip: 'Nhìn biểu tượng Trực tuyến / Ngoại tuyến ở góc thanh bên để luôn biết tình trạng kết nối và đồng bộ của bạn.',
        keywords: [
          'ngoại tuyến',
          'offline',
          'mất mạng',
          'rớt mạng',
          'tự lưu',
          'lưu nháp',
          'đồng bộ đám mây',
          'hàng chờ',
        ],
        spotlight: {
          route: '/join',
          tourId: 'nav-exam',
          description:
            'Phòng thi luôn kích hoạt Lưu ngoại tuyến tự động giúp bảo vệ toàn bộ bài làm của bạn ngay cả khi mạng bị gián đoạn.',
          tip: 'Khi có mạng trở lại, bạn cũng có thể bấm nút "Đồng bộ ngay" trên thanh thông báo nếu muốn gửi tức thì.',
        },
      },
      {
        id: 'faq-khac-phuc-su-co',
        title: 'Câu hỏi thường gặp (FAQ) — Xử lý lỗi OTP, Âm thanh & Đề thi',
        summary:
          'Giải đáp nhanh những tình huống hay gặp nhất để bạn tự xử lý trong 30 giây không gián đoạn việc học.',
        steps: [
          'Không nhận được mã OTP email? Hãy kiểm tra thư mục Thư rác (Spam) hoặc Quảng cáo, đảm bảo gõ đúng địa chỉ email rồi chờ đồng hồ đếm ngược kết thúc để bấm "Gửi lại mã".',
          'Không nghe thấy âm thanh Pomodoro hoặc Gói âm thanh? Trình duyệt yêu cầu ít nhất 1 lần bấm chuột/chạm màn hình trước khi phát âm; ngoài ra hãy kiểm tra công tắc âm lượng trong Cài đặt và đảm bảo máy không đang tắt tiếng.',
          'Tải tệp đề thi lên bị thiếu đáp án hoặc lệch công thức? Hãy tải 3 tệp mẫu chuẩn trong trang Tạo đề để so chiếu định dạng, hoặc chỉnh sửa trực tiếp từng câu ở màn hình xem trước trước khi lưu.',
          'Mở Sổ tay hoặc chạy lại hướng dẫn ở đâu? Luôn bấm nút Cuốn Sổ ở góc dưới bên phải màn hình, hoặc liên hệ Đội ngũ DNT qua nút Góp ý / hotline hỗ trợ 0332484932.',
        ],
        tip: 'Bạn có thể gửi ảnh mô tả lỗi hoặc đề xuất tính năng mới trực tiếp cho Đội ngũ DNT ngay tại nút Góp ý ở góc màn hình.',
        keywords: [
          'faq',
          'lỗi',
          'otp',
          'email',
          'âm thanh',
          'không nghe tiếng',
          'tải đề lỗi',
          'hỗ trợ',
          'hotline',
          'góp ý',
          'khắc phục',
        ],
        spotlight: {
          route: '/settings',
          tourId: 'floating-handbook-btn',
          description:
            'Bất cứ lúc nào cần xem lại FAQ, tra cứu phím tắt hay chạy lại Hướng dẫn tương tác, bạn chỉ cần bấm vào nút Cuốn Sổ ngay góc dưới bên phải này!',
          tip: 'Trên điện thoại, bạn có thể thu gọn nút Sổ tay sát mép phải bằng mũi tên nhỏ bên cạnh.',
          interactive: true,
        },
      },
    ],
  },
];

export const TOTAL_HANDBOOK_CHAPTERS = HANDBOOK_CHAPTERS.length;

export function getHandbookChapterById(id: string): HandbookChapter | undefined {
  return HANDBOOK_CHAPTERS.find((c) => c.id === id);
}

/**
 * Lightweight 1-edit-distance check for short typo tolerance (tokens >= 4 chars).
 */
function isWithinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else {
      edits += 1;
      if (edits > 1) return false;
      if (a.length > b.length) {
        i += 1;
      } else if (b.length > a.length) {
        j += 1;
      } else {
        i += 1;
        j += 1;
      }
    }
  }
  if (i < a.length || j < b.length) edits += 1;
  return edits <= 1;
}

interface IndexedTopic {
  chapter: HandbookChapter;
  topic: HandbookTopic;
  normTitle: string;
  normSummary: string;
  normSteps: string;
  normKeywords: string[];
  normChapter: string;
  titleWords: string[];
  keywordWords: string[];
}

const SEARCH_INDEX: IndexedTopic[] = HANDBOOK_CHAPTERS.flatMap((chapter) => {
  const normChapter = normalizeVietnameseQuery(`${chapter.title} ${chapter.shortTitle} ${chapter.subtitle}`);
  return chapter.topics.map((topic) => {
    const normTitle = normalizeVietnameseQuery(topic.title);
    const normSummary = normalizeVietnameseQuery(topic.summary);
    const normSteps = normalizeVietnameseQuery(
      `${topic.steps.join(' ')} ${topic.tip || ''}`
    );
    const normKeywords = topic.keywords.map((kw) => normalizeVietnameseQuery(kw)).filter(Boolean);
    return {
      chapter,
      topic,
      normTitle,
      normSummary,
      normSteps,
      normKeywords,
      normChapter,
      titleWords: normTitle.split(' ').filter(Boolean),
      keywordWords: normKeywords.flatMap((k) => k.split(' ')).filter(Boolean),
    };
  });
});

/**
 * Instant Vietnamese diacritic-insensitive & typo-tolerant fuzzy search across all
 * 5 Handbook chapters and every topic.
 */
export function fuzzySearchHandbook(query: string): HandbookSearchMatch[] {
  const normalized = normalizeVietnameseQuery(query);
  if (!normalized) return [];

  const tokens = normalized.split(' ').filter((t) => t.length > 0);
  if (tokens.length === 0) return [];

  const results: HandbookSearchMatch[] = [];

  for (const item of SEARCH_INDEX) {
    let score = 0;
    const matched = new Set<'title' | 'summary' | 'keywords' | 'steps'>();
    let matchedTokenCount = 0;

    // Full phrase bonus
    if (item.normTitle.includes(normalized)) {
      score += 110;
      matched.add('title');
    }
    if (item.normKeywords.some((kw) => kw === normalized || kw.includes(normalized))) {
      score += 85;
      matched.add('keywords');
    }
    if (item.normSummary.includes(normalized)) {
      score += 45;
      matched.add('summary');
    }
    if (item.normSteps.includes(normalized)) {
      score += 28;
      matched.add('steps');
    }
    if (item.normChapter.includes(normalized)) {
      score += 20;
    }

    // Per-token matching + typo tolerance
    for (const token of tokens) {
      let tokenHit = false;

      if (item.normTitle.includes(token)) {
        score += item.titleWords.some((w) => w === token) ? 34 : 24;
        matched.add('title');
        tokenHit = true;
      } else if (token.length >= 4 && item.titleWords.some((w) => isWithinOneEdit(token, w))) {
        score += 14;
        matched.add('title');
        tokenHit = true;
      }

      if (item.normKeywords.some((kw) => kw.includes(token))) {
        score += item.keywordWords.some((w) => w === token) ? 30 : 20;
        matched.add('keywords');
        tokenHit = true;
      } else if (token.length >= 4 && item.keywordWords.some((w) => isWithinOneEdit(token, w))) {
        score += 12;
        matched.add('keywords');
        tokenHit = true;
      }

      if (item.normSummary.includes(token)) {
        score += 15;
        matched.add('summary');
        tokenHit = true;
      }

      if (item.normSteps.includes(token)) {
        score += 9;
        matched.add('steps');
        tokenHit = true;
      }

      if (item.normChapter.includes(token)) {
        score += 7;
        tokenHit = true;
      }

      if (tokenHit) matchedTokenCount += 1;
    }

    // Require all tokens to match for multi-word queries, or high-confidence partial hit
    const minRequired = tokens.length <= 2 ? tokens.length : Math.ceil(tokens.length * 0.7);
    if (score > 0 && matchedTokenCount >= minRequired) {
      if (matchedTokenCount === tokens.length && tokens.length > 1) {
        score += 25;
      }
      results.push({
        chapterId: item.chapter.id,
        chapterTitle: item.chapter.title,
        chapterShortTitle: item.chapter.shortTitle,
        chapterOrder: item.chapter.order,
        topic: item.topic,
        score,
        matchedFields: Array.from(matched),
      });
    }
  }

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.chapterOrder - b.chapterOrder;
  });

  return results;
}
