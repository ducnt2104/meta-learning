import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Download, Feather, Network, RotateCcw, Sparkles, TrendingUp } from 'lucide-react';
import type { LabCatalogItem, LabEngineProps } from '@/labs-catalog/types';

type LitMode = 'narrative_arc' | 'character_web' | 'poem_rhythm' | 'rhetoric_analyzer';

export interface ArcNode {
  id: string;
  stage: string;
  title: string;
  tension: number; // 0..100
  detail: string;
  quote: string;
}

export interface CharNode {
  id: string;
  name: string;
  role: string;
  traits: string;
  x: number;
  y: number;
  color: string;
}

export interface CharEdge {
  from: string;
  to: string;
  relation: string;
}

export interface PoemLine {
  words: Array<{ text: string; tone: 'B' | 'T'; rhyme?: boolean; caesuraAfter?: boolean }>;
}

export interface RhetoricSpan {
  id: string;
  phrase: string;
  device: string;
  effect: string;
}

export interface LitProfile {
  arcNodes: ArcNode[];
  charNodes: CharNode[];
  charEdges: CharEdge[];
  poemLines: PoemLine[];
  rhetorics: RhetoricSpan[];
}

/** Classifies a Vietnamese syllable into Bằng ('B') or Trắc ('T') tone. */
function classifyViTone(rawWord: string): 'B' | 'T' {
  const clean = rawWord.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '').toLowerCase();
  if (!clean) return 'B';
  // Check NFD combining diacritics: acute (\u0301), hook above (\u0309), tilde (\u0303), dot below (\u0323) => Trắc
  const nfd = clean.normalize('NFD');
  if (/[\u0301\u0309\u0303\u0323]/.test(nfd)) return 'T';
  // Closed stop codas (c, ch, p, t) are always Trắc in Vietnamese prosody
  if (/(ch|[cpt])$/.test(clean)) return 'T';
  return 'B';
}

function buildPoemLineFromText(line: string, caesuraPositions: number[] = []): PoemLine {
  const tokens = line
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  return {
    words: tokens.map((text, idx) => ({
      text,
      tone: classifyViTone(text),
      rhyme: idx === tokens.length - 1,
      caesuraAfter: caesuraPositions.includes(idx),
    })),
  };
}

function isTayTienWork(item: LabCatalogItem): boolean {
  const haystack = `${item.id} ${item.title}`.toLowerCase();
  return (
    haystack.includes('tây tiến') ||
    haystack.includes('tay-tien') ||
    haystack.includes('tay tien') ||
    haystack.includes('quang dũng')
  );
}

function extractShortWorkTitle(title: string): string {
  const split = title.split(/[—–-]/)[0]?.trim();
  return split && split.length >= 3 ? split : title.trim();
}

export function buildLitProfile(item: LabCatalogItem): LitProfile {
  const s = `${item.id} ${item.title}`.toLowerCase();
  const shortTitle = extractShortWorkTitle(item.title);
  const tayTien = isTayTienWork(item);
  const isTruyenKieu = s.includes('truyện kiều') || s.includes('truyen-kieu') || s.includes('nguyễn du');
  const isChiPheo = s.includes('chí phèo') || s.includes('chi-pheo');
  const isVoNhat = s.includes('vợ nhặt') || s.includes('vo-nhat');

  // Check if item defines a select param with narrative stage options
  const stageSelectParam = item.preset_params.find(
    (p) => p.kind === 'select' && Array.isArray(p.options) && p.options.length >= 3,
  );

  const stageNames = ['Trình bày', 'Thắt nút', 'Phát triển', 'Cao trào', 'Mở nút'];
  const defaultTensions = [26, 56, 76, 94, 48];

  const arcNodes: ArcNode[] = isChiPheo
    ? [
        { id: '1', stage: 'Trình bày', title: 'Tiếng chửi & Xuất thân lương thiện', tension: 25, detail: 'Chí Phèo xuất hiện với tiếng chửi cả làng Vũ Đại; hồi ức về anh canh điền hiền lành bị Bá Kiến đẩy vào tù.', quote: '“Hắn vừa đi vừa chửi…”' },
        { id: '2', stage: 'Thắt nút', title: 'Tha hóa thành “con quỷ dữ”', tension: 55, detail: 'Ra tù, Chí Phèo rạch mặt ăn vạ, trở thành tay sai đâm thuê chém mướn cho Bá Kiến.', quote: '“Cả làng Vũ Đại không ai dây vào hắn.”' },
        { id: '3', stage: 'Phát triển', title: 'Gặp Thị Nở & Bát cháo hành', tension: 72, detail: 'Tình yêu mộc mạc và bát cháo hành đánh thức phần người, khát khao hoàn lương của Chí.', quote: '“Hắn thèm lương thiện, hắn muốn làm hòa với mọi người biết bao!”' },
        { id: '4', stage: 'Cao trào', title: 'Bị từ chối & Đâm chết Bá Kiến', tension: 96, detail: 'Bà cô Thị Nở ngăn cản; Chí nhận ra kẻ cướp đi nhân hình nhân tính mình chính là Bá Kiến và tự sát.', quote: '“Ai cho tao lương thiện?”' },
        { id: '5', stage: 'Mở nút', title: 'Cái lò gạch cũ', tension: 42, detail: 'Thị Nở nhìn xuống bụng thoáng nghĩ đến cái lò gạch cũ — vòng luẩn quẩn bi kịch chưa có lối thoát.', quote: '“Đột nhiên thị thấy thoáng hiện ra một cái lò gạch cũ bỏ không…”' },
      ]
    : isVoNhat
      ? [
          { id: '1', stage: 'Trình bày', title: 'Bối cảnh nạn đói 1945', tension: 32, detail: 'Xóm ngụ cư xác xơ, cái chết bủa vây; Tràng làm nghề đẩy xe bò thuê nghèo khó.', quote: '“Người chết như ngả rạ.”' },
          { id: '2', stage: 'Thắt nút', title: '“Nhặt” vợ qua bốn bát bánh đúc', tension: 60, detail: 'Chỉ bằng vài câu hò đùa và bốn bát bánh đúc, người đàn bà theo không Tràng về làm vợ.', quote: '“Này nói đùa chứ có về với tớ thì ra khuân hàng lên xe rồi cùng về.”' },
          { id: '3', stage: 'Phát triển', title: 'Tâm trạng ngỡ ngàng & Bà cụ Tứ', tension: 75, detail: 'Bà cụ Tứ từ ngạc nhiên, xót xa đến thương cảm và dang tay đón nhận con dâu mới.', quote: '“Biết thế nào hở con, ai giàu ba họ, ai khó ba đời?”' },
          { id: '4', stage: 'Cao trào', title: 'Bữa cơm ngày đói & Nồi chè khoán', tension: 88, detail: 'Bữa cơm đón dâu chỉ có rau chuối, muối và nồi cháo cám đắng chát nhưng thấm đẫm tình người.', quote: '“Miệng bà lão nghẹn bứ, nước mắt rỉ ra…”' },
          { id: '5', stage: 'Mở nút', title: 'Đám người đói & Lá cờ đỏ', tension: 58, detail: 'Trong óc Tràng hiện lên hình ảnh người đi phá kho thóc Nhật và lá cờ đỏ bay phấp phới.', quote: '“Ánh sáng cách mạng mở ra niềm tin tương lai.”' },
        ]
      : tayTien
        ? [
            { id: '1', stage: 'Khởi cảm', title: 'Nỗi nhớ chơi vơi về Sông Mã – Tây Bắc', tension: 35, detail: 'Tiếng gọi Sông Mã và Tây Tiến mở ra dòng hồi ức tha thiết về núi rừng hùng vĩ, khắc nghiệt.', quote: '“Sông Mã xa rồi Tây Tiến ơi!”' },
            { id: '2', stage: 'Hành quân', title: 'Chặng đường gập ghềnh & đêm liên hoan', tension: 68, detail: 'Đối lập giữa dốc núi hiểm trở, thác dữ với đêm hội đuốc hoa và cảnh sông nước Châu Mộc thơ mộng.', quote: '“Dốc lên khúc khuỷu dốc thăm thẳm”' },
            { id: '3', stage: 'Chân dung', title: 'Tượng đài người lính Tây Tiến oai hùng', tension: 92, detail: 'Ngoại hình tiều tụy vì sốt rét nhưng khí phách dữ oai hùm, tâm hồn hào hoa lãng mạn.', quote: '“Tây Tiến đoàn binh không mọc tóc”' },
            { id: '4', stage: 'Bi tráng', title: 'Sự hi sinh cao cả & Sông Mã độc hành', tension: 96, detail: 'Cái chết được nâng tầm sử thi bằng bút pháp bi tráng: áo bào thay chiếu, sông Mã gầm khúc độc hành.', quote: '“Áo bào thay chiếu anh về đất”' },
            { id: '5', stage: 'Lời thề', title: 'Hồn về Sầm Nứa chẳng về xuôi', tension: 58, detail: 'Khép lại bài thơ bằng lời thề gắn bó trọn đời với đồng đội và miền Tây Bắc.', quote: '“Tây Tiến người đi không hẹn ước”' },
          ]
        : stageSelectParam && stageSelectParam.options
          ? stageSelectParam.options.slice(0, 5).map((opt, idx) => ({
              id: String(idx + 1),
              stage: stageNames[idx] ?? `Chặng ${idx + 1}`,
              title: opt.label.replace(/^\d+\.\s*/, ''),
              tension: defaultTensions[idx] ?? 60,
              detail:
                item.guided_experiment_steps[idx]?.instruction ??
                `${shortTitle}: Phân tích trọng tâm chặng "${opt.label}" trong chương ${item.chapter}.`,
              quote: `Chặng ${idx + 1} · ${shortTitle}`,
            }))
          : [
              { id: '1', stage: 'Trình bày', title: `Bối cảnh: ${shortTitle}`, tension: 24, detail: item.summary, quote: `Tác phẩm trọng tâm: ${shortTitle}` },
              { id: '2', stage: 'Thắt nút', title: 'Mâu thuẫn & Tình huống trung tâm', tension: 56, detail: item.guided_experiment_steps[0]?.instruction ?? `Thiết lập tình huống trung tâm của "${shortTitle}".`, quote: `Chương: ${item.chapter}` },
              { id: '3', stage: 'Phát triển', title: 'Diễn biến tâm lí & Hình tượng', tension: 76, detail: item.guided_experiment_steps[1]?.instruction ?? `Triển khai hệ thống chi tiết nghệ thuật trong "${shortTitle}".`, quote: `Từ khóa: ${item.tags.slice(0, 3).join(' · ') || shortTitle}` },
              { id: '4', stage: 'Cao trào', title: 'Điểm bùng nổ tư tưởng – cảm xúc', tension: 95, detail: item.guided_experiment_steps[2]?.instruction ?? `Khoảnh khắc hội tụ giá trị hiện thực và nhân đạo trong "${shortTitle}".`, quote: `Chủ đề cốt lõi: ${item.chapter}` },
              { id: '5', stage: 'Mở nút', title: 'Dư âm & Thông điệp nhân văn', tension: 46, detail: item.interactive_micro_quiz[0]?.explanation ?? `Khép lại mạch nghệ thuật của "${shortTitle}" và mở rộng suy ngẫm.`, quote: `Ngữ văn lớp ${item.grade}` },
            ];

  const charNodes: CharNode[] = isTruyenKieu
    ? [
        { id: 'c1', name: 'Thúy Kiều', role: 'Nhân vật trung tâm', traits: 'Tài sắc vẹn toàn, giàu đức hi sinh, 15 năm lưu lạc nhưng giữ trọn tâm hồn nhân hậu.', x: 290, y: 120, color: '#a855f7' },
        { id: 'c2', name: 'Kim Trọng', role: 'Mối tình đầu lí tưởng', traits: 'Thư sinh tài hoa, thủy chung, biểu tượng tình yêu tự do trong sáng.', x: 115, y: 60, color: '#38bdf8' },
        { id: 'c3', name: 'Từ Hải', role: 'Anh hùng cứu khổ', traits: 'Đầu đội trời chân đạp đất, hiện thân ước mơ công lí và tự do.', x: 470, y: 65, color: '#f59e0b' },
        { id: 'c4', name: 'Thế lực hắc ám', role: 'Mã Giám Sinh · Tú Bà · Sở Khanh', traits: 'Đại diện đồng tiền tàn nhẫn chà đạp nhân phẩm con người.', x: 130, y: 205, color: '#ef4444' },
        { id: 'c5', name: 'Hoạn Thư', role: 'Tương phản phức tạp', traits: 'Sắc sảo, ghen tuông thâm độc nhưng biết phục tài Kiều.', x: 465, y: 205, color: '#ec4899' },
      ]
    : tayTien
      ? [
          { id: 'c1', name: 'Người lính Tây Tiến', role: 'Hình tượng trung tâm', traits: 'Hào hoa, lãng mạn, ngang tàng và sẵn sàng hi sinh vì Tổ quốc.', x: 290, y: 120, color: '#a855f7' },
          { id: 'c2', name: 'Núi rừng Tây Bắc', role: 'Không gian hùng vĩ', traits: 'Dốc thăm thẳm, thác gầm, cọp trêu người — thử thách ý chí chiến sĩ.', x: 115, y: 65, color: '#ef4444' },
          { id: 'c3', name: 'Đêm hội & Châu Mộc', role: 'Vẻ đẹp thơ mộng', traits: 'Đuốc hoa, khèn điệu nàng e ấp, hoa đong đưa trên dòng nước lũ.', x: 470, y: 65, color: '#10b981' },
          { id: 'c4', name: 'Sông Mã', role: 'Nhân chứng sử thi', traits: 'Mở đầu bằng tiếng gọi tha thiết và khép lại bằng khúc độc hành bi tráng.', x: 130, y: 205, color: '#38bdf8' },
          { id: 'c5', name: 'Quang Dũng', role: 'Cái tôi trữ tình', traits: 'Bút pháp lãng mạn kết hợp bi tráng, giàu chất nhạc và chất họa.', x: 465, y: 205, color: '#f59e0b' },
        ]
      : [
          { id: 'c1', name: shortTitle.slice(0, 22), role: 'Hình tượng chủ đạo', traits: `Kết tinh tư tưởng nghệ thuật và nhân văn trong "${item.title}".`, x: 290, y: 125, color: '#a855f7' },
          { id: 'c2', name: item.tags[0] ? `Trục: ${item.tags[0]}` : 'Lực lượng đối lập', role: 'Mâu thuẫn – Xung đột', traits: `Tạo áp lực và thử thách làm nổi bật chiều sâu nhân vật trong "${shortTitle}".`, x: 115, y: 70, color: '#ef4444' },
          { id: 'c3', name: item.tags[1] ? `Giá trị: ${item.tags[1]}` : 'Điểm tựa nhân văn', role: 'Ánh sáng tư tưởng', traits: 'Khơi gợi khát vọng sống, lòng nhân ái và sức mạnh tinh thần giữa hoàn cảnh.', x: 470, y: 70, color: '#10b981' },
          { id: 'c4', name: 'Không gian – Thời đại', role: item.chapter.slice(0, 22), traits: `Bối cảnh chương "${item.chapter}" (Lớp ${item.grade}) định hình số phận và thông điệp.`, x: 135, y: 205, color: '#38bdf8' },
          { id: 'c5', name: 'Điểm nhìn tác giả', role: 'Giọng điệu nghệ thuật', traits: item.summary, x: 460, y: 205, color: '#f59e0b' },
        ];

  const charEdges: CharEdge[] = [
    { from: 'c1', to: 'c2', relation: isTruyenKieu ? 'Tình yêu khắc cốt' : tayTien ? 'Thử thách ý chí' : 'Xung đột & Tương tác' },
    { from: 'c1', to: 'c3', relation: isTruyenKieu ? 'Tri kỉ – Công lí' : tayTien ? 'Lãng mạn – Hào hoa' : 'Nâng đỡ – Thức tỉnh' },
    { from: 'c1', to: 'c4', relation: isTruyenKieu ? 'Chà đạp & Đẩy đọa' : tayTien ? 'Gắn bó sử thi' : 'Chi phối bối cảnh' },
    { from: 'c1', to: 'c5', relation: isTruyenKieu ? 'Ghen tuông – Khoan dung' : tayTien ? 'Khắc họa bi tráng' : 'Điểm nhìn – Giọng điệu' },
  ];

  // Work-specific poetic / textual rhythm & tone lines (never leaks Tây Tiến or Kiều into unrelated works)
  const poemLines: PoemLine[] = tayTien
    ? [
        buildPoemLineFromText('Dốc lên khúc khuỷu dốc thăm thẳm', [1, 3]),
        buildPoemLineFromText('Heo hút cồn mây súng ngửi trời', [1, 3]),
        buildPoemLineFromText('Ngàn thước lên cao ngàn thước xuống', [3]),
        buildPoemLineFromText('Nhà ai Pha Luông mưa xa khơi', [1, 3]),
      ]
    : isTruyenKieu || s.includes('lục bát')
      ? [
          {
            words: [
              { text: 'Trăm', tone: 'B' },
              { text: 'năm', tone: 'B', caesuraAfter: true },
              { text: 'trong', tone: 'B' },
              { text: 'cõi', tone: 'T', caesuraAfter: true },
              { text: 'người', tone: 'B' },
              { text: 'ta', tone: 'B', rhyme: true },
            ],
          },
          {
            words: [
              { text: 'Chữ', tone: 'T' },
              { text: 'tài', tone: 'B', caesuraAfter: true },
              { text: 'chữ', tone: 'T' },
              { text: 'mệnh', tone: 'T', caesuraAfter: true },
              { text: 'khéo', tone: 'T' },
              { text: 'là', tone: 'B', rhyme: true, caesuraAfter: true },
              { text: 'ghét', tone: 'T' },
              { text: 'nhau', tone: 'B' },
            ],
          },
          {
            words: [
              { text: 'Trải', tone: 'T' },
              { text: 'qua', tone: 'B', caesuraAfter: true },
              { text: 'một', tone: 'T' },
              { text: 'cuộc', tone: 'T', caesuraAfter: true },
              { text: 'bể', tone: 'T' },
              { text: 'dâu', tone: 'B', rhyme: true },
            ],
          },
          {
            words: [
              { text: 'Những', tone: 'T' },
              { text: 'điều', tone: 'B', caesuraAfter: true },
              { text: 'trông', tone: 'B' },
              { text: 'thấy', tone: 'T', caesuraAfter: true },
              { text: 'mà', tone: 'B' },
              { text: 'đau', tone: 'B', rhyme: true, caesuraAfter: true },
              { text: 'đớn', tone: 'T' },
              { text: 'lòng', tone: 'B' },
            ],
          },
        ]
      : [
          buildPoemLineFromText(shortTitle, [1, 3]),
          buildPoemLineFromText(
            item.summary.split(/[.,;]/)[0]?.split(/\s+/).slice(0, 8).join(' ') || item.chapter,
            [2, 5],
          ),
          buildPoemLineFromText(
            item.chapter.split(/[—–-]/).join(' ').split(/\s+/).slice(0, 7).join(' '),
            [1, 3],
          ),
        ];

  // Work-specific rhetoric spans — Tây Tiến spans ONLY appear when active work IS Tây Tiến!
  const rhetorics: RhetoricSpan[] = tayTien
    ? [
        {
          id: 'r1',
          phrase: 'Dốc lên khúc khuỷu dốc thăm thẳm',
          device: 'Điệp từ + Từ láy giàu thanh trắc',
          effect: 'Tái hiện địa hình Tây Bắc hiểm trở, gập ghềnh, tôn lên ý chí kiên cường của người lính Tây Tiến.',
        },
        {
          id: 'r2',
          phrase: 'Heo hút cồn mây súng ngửi trời',
          device: 'Đảo ngữ + Nhân hóa tinh nghịch',
          effect: 'Gợi độ cao chót vót chạm mây, đồng thời toát lên chất lãng mạn hào hoa, lạc quan tuổi trẻ.',
        },
        {
          id: 'r3',
          phrase: 'Ngàn thước lên cao, ngàn thước xuống',
          device: 'Tiểu đối + Điệp cấu trúc',
          effect: 'Cắt câu thơ làm đôi sắc nét, khắc họa độ dốc dựng đứng đầy thách thức của núi rừng.',
        },
        {
          id: 'r4',
          phrase: 'Nhà ai Pha Luông mưa xa khơi',
          device: 'Toàn thanh bằng (B-B-B-B-B-B-B)',
          effect: 'Tạo độ mở mênh mông, êm dịu sau chuỗi thanh trắc gân guốc, mang lại cảm giác bình yên sâu lắng.',
        },
      ]
    : isChiPheo
      ? [
          {
            id: 'r1',
            phrase: 'Hắn vừa đi vừa chửi... Chửi cả làng Vũ Đại',
            device: 'Mở đầu trực tiếp + Điệp động từ “chửi”',
            effect: 'Khắc họa tiếng kêu tuyệt vọng của con người bị xã hội cự tuyệt quyền làm người.',
          },
          {
            id: 'r2',
            phrase: 'Bát cháo hành bốc khói thơm phức',
            device: 'Chi tiết nghệ thuật biểu tượng giàu giá trị nhân đạo',
            effect: 'Tượng trưng cho tình thương mộc mạc lần đầu tiên đánh thức bản chất lương thiện của Chí Phèo.',
          },
          {
            id: 'r3',
            phrase: 'Ai cho tao lương thiện?',
            device: 'Câu hỏi tu từ xoáy sâu bi kịch',
            effect: 'Tố cáo xã hội thực dân phong kiến đẩy người nông dân lương thiện vào bước đường cùng.',
          },
        ]
      : isVoNhat
        ? [
            {
              id: 'r1',
              phrase: 'Người chết như ngả rạ',
              device: 'So sánh gợi hình + Bút pháp hiện thực nghiêm ngặt',
              effect: 'Tái hiện khung cảnh thê thảm của nạn đói năm 1945 làm nền tương phản cho khát vọng sống.',
            },
            {
              id: 'r2',
              phrase: 'Nồi chè khoán — cháo cám đắng chát nghẹn cổ',
              device: 'Chi tiết đối lập giữa lời nói trìu mến và thực tại đói khổ',
              effect: 'Tô đậm tấm lòng nhân hậu, giàu đức hi sinh của bà cụ Tứ và tình người trong hoạn nạn.',
            },
            {
              id: 'r3',
              phrase: 'Đám người đói và lá cờ đỏ bay phấp phới',
              device: 'Hình ảnh biểu tượng kết thúc mở',
              effect: 'Thắp lên niềm tin đổi đời và hướng đi cách mạng phía trước cho người lao động nghèo.',
            },
          ]
        : [
            {
              id: 'r1',
              phrase: `${shortTitle} — ${item.chapter}`,
              device: 'Trục chủ đề & Không gian nghệ thuật',
              effect: item.summary,
            },
            ...item.guided_experiment_steps.slice(0, 2).map((st, idx) => ({
              id: `r${idx + 2}`,
              phrase: st.instruction,
              device:
                item.preset_params[idx]?.label
                  ? `Thông số khảo sát: ${item.preset_params[idx].label}`
                  : `Lớp nghĩa nghệ thuật #${idx + 1}`,
              effect:
                st.hint ??
                `Làm rõ cấu trúc biểu đạt và hiệu quả thẩm mĩ đặc trưng trong "${shortTitle}".`,
            })),
            ...(item.interactive_micro_quiz[0]
              ? [
                  {
                    id: 'r4',
                    phrase: item.interactive_micro_quiz[0].question,
                    device: `Trọng tâm tư tưởng (${item.tags.slice(0, 2).join(', ') || item.chapter})`,
                    effect: item.interactive_micro_quiz[0].explanation,
                  },
                ]
              : []),
          ];

  return { arcNodes, charNodes, charEdges, poemLines, rhetorics };
}

export const LitMindmapStudioEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  setParam,
  isDark,
  onEngineEvent,
}) => {
  const initialMode: LitMode = useMemo(() => {
    const s = `${item.scene} ${item.title}`.toLowerCase();
    if (s.includes('character') || s.includes('nhân vật')) return 'character_web';
    if (s.includes('poem') || s.includes('rhythm') || s.includes('thơ') || s.includes('lục bát') || s.includes('vần') || s.includes('nhịp')) {
      return 'poem_rhythm';
    }
    if (s.includes('rhetoric') || s.includes('tu từ') || s.includes('biện pháp') || s.includes('ẩn dụ') || s.includes('nhân hóa')) {
      return 'rhetoric_analyzer';
    }
    return 'narrative_arc';
  }, [item.scene, item.title]);

  const profile = useMemo(() => buildLitProfile(item), [item]);
  const [mode, setMode] = useState<LitMode>(initialMode);
  const [selectedArcId, setSelectedArcId] = useState('1');
  const [selectedCharId, setSelectedCharId] = useState('c1');
  const [selectedRhetId, setSelectedRhetId] = useState('r1');
  const [showCaesura, setShowCaesura] = useState(true);
  const [exportNote, setExportNote] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
    setSelectedArcId(profile.arcNodes[0]?.id ?? '1');
    setSelectedCharId(profile.charNodes[0]?.id ?? 'c1');
    setSelectedRhetId(profile.rhetorics[0]?.id ?? 'r1');
    setExportNote(null);
  }, [initialMode, item.id, profile.arcNodes, profile.charNodes, profile.rhetorics]);

  const handleLocalReset = () => {
    setMode(initialMode);
    setSelectedArcId(profile.arcNodes[0]?.id ?? '1');
    setSelectedCharId(profile.charNodes[0]?.id ?? 'c1');
    setSelectedRhetId(profile.rhetorics[0]?.id ?? 'r1');
    setShowCaesura(true);
    setExportNote(null);
    for (const p of item.preset_params) {
      setParam(p.key, p.default);
    }
  };

  const handleExportOutline = () => {
    const lines = [
      `# ${item.title}`,
      `- **Chương:** ${item.chapter} (Lớp ${item.grade})`,
      `- **Tóm tắt:** ${item.summary}`,
      '',
      '## 1. Biểu đồ cốt truyện / Tiến trình cảm xúc',
      ...profile.arcNodes.map((n) => `- **${n.stage} — ${n.title}** (Cao trào ${n.tension}%): ${n.detail}`),
      '',
      '## 2. Sơ đồ nhân vật & Hình tượng',
      ...profile.charNodes.map((c) => `- **${c.name}** (${c.role}): ${c.traits}`),
      '',
      '## 3. Phân tích nghệ thuật & Biện pháp tu từ',
      ...profile.rhetorics.map((r) => `- “${r.phrase}” → *${r.device}*: ${r.effect}`),
    ];
    const md = lines.join('\n');
    try {
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${item.id || 'mindmap-ngu-van'}.md`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setExportNote('Đã xuất tệp .md!');
    } catch (err) {
      console.warn('Mindmap file download fallback:', err);
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        void navigator.clipboard.writeText(md).then(
          () => setExportNote('Đã sao chép dàn ý!'),
          () => setExportNote('Không thể xuất tệp trên trình duyệt này.'),
        );
      } else {
        setExportNote('Trình duyệt không hỗ trợ tải tệp.');
      }
    }
    onEngineEvent?.('mindmap_exported', { labId: item.id });
  };

  // React to numeric stage slider if provided in catalog params
  useEffect(() => {
    const firstKey = Object.keys(params)[0];
    if (!firstKey) return;
    const spec = item.preset_params.find((p) => p.key === firstKey);
    if (!spec || spec.max <= spec.min) return;
    const norm = (params[firstKey] - spec.min) / (spec.max - spec.min);
    const idx = Math.max(0, Math.min(profile.arcNodes.length - 1, Math.round(norm * (profile.arcNodes.length - 1))));
    setSelectedArcId(profile.arcNodes[idx].id);
  }, [params, item.preset_params, profile.arcNodes]);

  const activeArc = profile.arcNodes.find((n) => n.id === selectedArcId) ?? profile.arcNodes[0];
  const activeChar = profile.charNodes.find((c) => c.id === selectedCharId) ?? profile.charNodes[0];
  const activeRhet = profile.rhetorics.find((r) => r.id === selectedRhetId) ?? profile.rhetorics[0];

  const arcSvgPts = profile.arcNodes.map((n, i) => ({
    ...n,
    x: 64 + i * 116,
    y: 205 - n.tension * 1.65,
  }));

  return (
    <div
      className={`w-full rounded-2xl border overflow-hidden ${
        isDark ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
      }`}
    >
      {/* Top Studio Tabs */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b text-xs ${
          isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-purple-50/60 border-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['narrative_arc', 'Biểu đồ cốt truyện', TrendingUp],
              ['character_web', 'Sơ đồ nhân vật', Network],
              ['poem_rhythm', 'Thanh điệu & Vần', Feather],
              ['rhetoric_analyzer', 'Biện pháp tu từ', Sparkles],
            ] as const
          ).map(([m, label, Icon]) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium ${
                mode === m
                  ? 'bg-purple-500 text-white font-semibold'
                  : isDark
                    ? 'bg-slate-800 text-slate-300'
                    : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {exportNote && (
            <span className="text-[11px] font-semibold text-emerald-400">{exportNote}</span>
          )}
          <button
            type="button"
            onClick={handleExportOutline}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border ${
              isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
            }`}
            title="Xuất sơ đồ dàn ý Markdown"
          >
            <Download className="w-3.5 h-3.5" /> Xuất dàn ý
          </button>
          <button
            type="button"
            onClick={handleLocalReset}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border ${
              isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
            }`}
            title="Đặt lại sơ đồ Ngữ văn"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Đặt lại
          </button>
          <span className="text-[11px] font-medium opacity-75 hidden sm:inline-flex items-center gap-1 max-w-[180px] truncate">
            <BookOpen className="w-3.5 h-3.5 text-purple-400 shrink-0" /> {item.title}
          </span>
        </div>
      </div>

      {/* Main Interactive Literary Canvas */}
      <div className="p-4">
        {mode === 'narrative_arc' && (
          <div className="space-y-3">
            <svg
              viewBox="0 0 600 230"
              className={`w-full h-[225px] rounded-xl border ${
                isDark ? 'bg-slate-900 border-slate-800' : 'bg-purple-50/30 border-purple-200/70'
              }`}
            >
              {/* Tension horizontal bands */}
              {[50, 110, 170].map((y) => (
                <line key={y} x1={24} y1={y} x2={576} y2={y} stroke={isDark ? '#1e293b' : '#e9d5ff'} strokeDasharray="4 4" />
              ))}

              {/* Smooth Freytag polyline */}
              <path
                d={arcSvgPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')}
                fill="none"
                stroke="#a855f7"
                strokeWidth={3.2}
              />

              {arcSvgPts.map((pt) => {
                const isSel = pt.id === selectedArcId;
                return (
                  <g
                    key={pt.id}
                    className="cursor-pointer"
                    onClick={() => {
                      setSelectedArcId(pt.id);
                      onEngineEvent?.('node_selected', { id: pt.id, title: pt.title });
                    }}
                  >
                    {isSel && <circle cx={pt.x} cy={pt.y} r={20} fill="rgba(168,85,247,0.22)" />}
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={11}
                      fill={isSel ? '#a855f7' : isDark ? '#1e293b' : '#ffffff'}
                      stroke="#a855f7"
                      strokeWidth={2.5}
                    />
                    <text
                      x={pt.x}
                      y={pt.y + 4}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="800"
                      fill={isSel ? '#ffffff' : '#a855f7'}
                    >
                      {pt.id}
                    </text>
                    <text
                      x={pt.x}
                      y={220}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="700"
                      fill={isSel ? '#a855f7' : isDark ? '#94a3b8' : '#475569'}
                    >
                      {pt.stage}
                    </text>
                  </g>
                );
              })}
            </svg>

            <div
              className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
                isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-purple-50/40 border-purple-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-sm text-purple-400">
                  {activeArc.stage}: {activeArc.title}
                </span>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-400">
                  Cao trào: {activeArc.tension}%
                </span>
              </div>
              <p className="leading-relaxed opacity-90">{activeArc.detail}</p>
              <p className="italic text-[11px] opacity-80 border-l-2 border-purple-500 pl-2.5">
                {activeArc.quote}
              </p>
            </div>
          </div>
        )}

        {mode === 'character_web' && (
          <div className="space-y-3">
            <svg
              viewBox="0 0 580 250"
              className={`w-full h-[235px] rounded-xl border ${
                isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'
              }`}
            >
              {profile.charEdges.map((edge, idx) => {
                const a = profile.charNodes.find((c) => c.id === edge.from);
                const b = profile.charNodes.find((c) => c.id === edge.to);
                if (!a || !b) return null;
                const hi = selectedCharId === a.id || selectedCharId === b.id;
                return (
                  <g key={idx}>
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke={hi ? '#a855f7' : isDark ? '#334155' : '#cbd5e1'}
                      strokeWidth={hi ? 2.6 : 1.6}
                      strokeDasharray={hi ? undefined : '4 3'}
                    />
                    <text
                      x={(a.x + b.x) / 2}
                      y={(a.y + b.y) / 2 - 5}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontWeight="600"
                      fill={hi ? '#c084fc' : isDark ? '#94a3b8' : '#475569'}
                    >
                      {edge.relation}
                    </text>
                  </g>
                );
              })}

              {profile.charNodes.map((c) => {
                const isSel = c.id === selectedCharId;
                return (
                  <g
                    key={c.id}
                    className="cursor-pointer"
                    onClick={() => {
                      setSelectedCharId(c.id);
                      onEngineEvent?.('node_selected', { id: c.id, name: c.name });
                    }}
                  >
                    <rect
                      x={c.x - 66}
                      y={c.y - 22}
                      width={132}
                      height={44}
                      rx={12}
                      fill={isSel ? c.color : isDark ? '#0f172a' : '#ffffff'}
                      stroke={c.color}
                      strokeWidth={isSel ? 3 : 2}
                    />
                    <text
                      x={c.x}
                      y={c.y - 2}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="700"
                      fill={isSel ? '#ffffff' : isDark ? '#f8fafc' : '#0f172a'}
                    >
                      {c.name}
                    </text>
                    <text
                      x={c.x}
                      y={c.y + 12}
                      textAnchor="middle"
                      fontSize="9"
                      fill={isSel ? '#f8fafc' : isDark ? '#94a3b8' : '#64748b'}
                    >
                      {c.role.slice(0, 22)}
                    </text>
                  </g>
                );
              })}
            </svg>

            <div
              className={`rounded-xl border p-3 text-xs space-y-1 ${
                isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="font-bold text-sm" style={{ color: activeChar.color }}>
                {activeChar.name} — {activeChar.role}
              </div>
              <p className="opacity-90">{activeChar.traits}</p>
            </div>
          </div>
        )}

        {mode === 'poem_rhythm' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-400 font-bold">B</span> Thanh Bằng (ngang, huyền)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-400 font-bold">T</span> Thanh Trắc (sắc, hỏi, ngã, nặng)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-400 font-bold">Vần</span> Hiệp vần chân/lưng
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowCaesura((v) => !v)}
                className={`px-2 py-1 rounded-lg border text-[11px] ${
                  isDark ? 'border-slate-700' : 'border-slate-300'
                }`}
              >
                {showCaesura ? 'Ẩn ngắt nhịp (/)' : 'Hiện ngắt nhịp (/)'}
              </button>
            </div>

            <div
              className={`rounded-xl border p-4 space-y-3 ${
                isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-purple-50/30 border-purple-200/70'
              }`}
            >
              {profile.poemLines.map((line, lIdx) => (
                <div key={lIdx} className={`flex flex-wrap items-center gap-1.5 ${lIdx % 2 === 0 ? 'pl-4' : ''}`}>
                  {line.words.map((w, wIdx) => (
                    <React.Fragment key={wIdx}>
                      <span
                        className={`inline-flex flex-col items-center px-2 py-1 rounded-lg border ${
                          w.rhyme
                            ? 'border-amber-500 bg-amber-500/20'
                            : w.tone === 'B'
                              ? 'border-sky-500/35 bg-sky-500/10'
                              : 'border-rose-500/35 bg-rose-500/10'
                        }`}
                      >
                        <span className="text-sm font-semibold">{w.text}</span>
                        <span
                          className={`text-[9px] font-mono font-bold ${
                            w.rhyme ? 'text-amber-400' : w.tone === 'B' ? 'text-sky-400' : 'text-rose-400'
                          }`}
                        >
                          {w.tone}
                          {w.rhyme ? '·Vần' : ''}
                        </span>
                      </span>
                      {showCaesura && w.caesuraAfter && (
                        <span className="text-purple-400 font-bold px-0.5">/</span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}

        {mode === 'rhetoric_analyzer' && (
          <div className="space-y-3">
            <div
              className={`rounded-xl border p-4 space-y-2 ${
                isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="text-[11px] opacity-70 mb-1">Nhấp từng câu thơ để soi chiếu biện pháp tu từ & hiệu quả nghệ thuật:</div>
              {profile.rhetorics.map((r) => {
                const isSel = r.id === selectedRhetId;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedRhetId(r.id)}
                    className={`w-full text-left px-3 py-2 rounded-lg border transition-all text-sm font-medium ${
                      isSel
                        ? 'border-purple-500 bg-purple-500/20 text-purple-300'
                        : isDark
                          ? 'border-slate-800 bg-slate-950/60 hover:bg-slate-800'
                          : 'border-slate-200 bg-white hover:bg-purple-50/40'
                    }`}
                  >
                    “{r.phrase}”
                  </button>
                );
              })}
            </div>

            <div
              className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
                isDark ? 'bg-slate-900/80 border-purple-500/40' : 'bg-purple-50/60 border-purple-200'
              }`}
            >
              <div className="font-bold text-purple-400">Biện pháp tu từ: {activeRhet.device}</div>
              <p className="leading-relaxed opacity-90">{activeRhet.effect}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default LitMindmapStudioEngine;
