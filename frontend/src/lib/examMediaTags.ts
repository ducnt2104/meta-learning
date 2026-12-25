import type { Question, QuestionMediaBlock } from '@/types';
import { createId } from './id';

const TAG_REGEX = /\[(CHART|DIAGRAM|GRAPH|MODEL3D|IMAGE)\]([\s\S]*?)\[\/\1\]/gi;

function parseKeyValueFallback(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  const parts = raw
    .split(/[;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx > 0) {
      const k = part.slice(0, eqIdx).trim().toLowerCase();
      const v = part.slice(eqIdx + 1).trim();
      out[k] = v;
    }
  }
  return out;
}

function parseDataSeriesShorthand(raw: string): Array<Record<string, string | number>> {
  return raw
    .split(',')
    .map((seg) => seg.trim())
    .filter(Boolean)
    .map((seg) => {
      const colonIdx = seg.indexOf(':');
      if (colonIdx === -1) return { name: seg, value: 0 };
      const name = seg.slice(0, colonIdx).trim();
      const valStr = seg.slice(colonIdx + 1).trim().replace(',', '.');
      const num = Number(valStr);
      return { name, value: Number.isFinite(num) ? num : 0 };
    });
}

function tryParseJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // fall through to shorthand parser
  }
  return null;
}

/**
 * Extracts `[CHART]...[/CHART]`, `[DIAGRAM]...[/DIAGRAM]`, `[GRAPH]...[/GRAPH]`,
 * `[MODEL3D]...[/MODEL3D]`, and `[IMAGE]...[/IMAGE]` blocks from plain text or DOCX text,
 * returning cleaned prose + structured `QuestionMediaBlock[]`.
 * 100% backward compatible: text without these tags is returned untouched.
 */
export function extractExamMediaTags(input: string): {
  cleanText: string;
  blocks: QuestionMediaBlock[];
} {
  if (!input || !input.includes('[')) {
    return { cleanText: input || '', blocks: [] };
  }

  const blocks: QuestionMediaBlock[] = [];
  const cleanText = input
    .replace(TAG_REGEX, (_match, rawTag: string, rawBody: string) => {
      const tag = rawTag.toUpperCase();
      const body = rawBody.trim();
      if (!body) return '';

      const jsonObj = tryParseJsonObject(body);
      if (tag === 'CHART') {
        if (jsonObj) {
          blocks.push({
            id: createId('mb'),
            type: 'chart',
            title: typeof jsonObj.title === 'string' ? jsonObj.title : 'Biểu đồ số liệu',
            caption: typeof jsonObj.caption === 'string' ? jsonObj.caption : null,
            exam_safe: true,
            config: jsonObj,
          });
        } else {
          const kv = parseKeyValueFallback(body);
          const data = kv.data ? parseDataSeriesShorthand(kv.data) : [];
          blocks.push({
            id: createId('mb'),
            type: 'chart',
            title: kv.title || 'Biểu đồ số liệu',
            caption: kv.caption || null,
            exam_safe: true,
            config: {
              chartType: kv.type || 'bar',
              unit: kv.unit || '',
              data,
              series: [{ key: 'value', label: kv.label || 'Giá trị', color: '#4f46e5' }],
            },
          });
        }
        return '';
      }

      if (tag === 'DIAGRAM') {
        if (jsonObj) {
          blocks.push({
            id: createId('mb'),
            type: 'diagram',
            title: typeof jsonObj.title === 'string' ? jsonObj.title : 'Sơ đồ trực quan',
            caption: typeof jsonObj.caption === 'string' ? jsonObj.caption : null,
            exam_safe: true,
            config: jsonObj,
          });
        } else {
          blocks.push({
            id: createId('mb'),
            type: 'diagram',
            title: 'Sơ đồ quy trình / tư duy',
            caption: null,
            exam_safe: true,
            config: { code: body },
          });
        }
        return '';
      }

      if (tag === 'GRAPH') {
        if (jsonObj) {
          blocks.push({
            id: createId('mb'),
            type: 'graph',
            title: typeof jsonObj.title === 'string' ? jsonObj.title : 'Đồ thị hàm số',
            caption: typeof jsonObj.caption === 'string' ? jsonObj.caption : null,
            exam_safe: true,
            config: jsonObj,
          });
        } else {
          const kv = parseKeyValueFallback(body);
          const expression = kv.expr || kv.expression || body;
          blocks.push({
            id: createId('mb'),
            type: 'graph',
            title: kv.title || `Đồ thị y = ${expression}`,
            caption: kv.caption || null,
            exam_safe: true,
            config: {
              expression,
              x_range: [-5, 5],
              y_range: [-5, 5],
            },
          });
        }
        return '';
      }

      if (tag === 'MODEL3D') {
        if (jsonObj) {
          blocks.push({
            id: createId('mb'),
            type: 'model3d',
            title: typeof jsonObj.title === 'string' ? jsonObj.title : 'Mô hình hình học 3D',
            caption: typeof jsonObj.caption === 'string' ? jsonObj.caption : null,
            exam_safe: true,
            config: jsonObj,
          });
        } else {
          const kv = parseKeyValueFallback(body);
          blocks.push({
            id: createId('mb'),
            type: 'model3d',
            title: kv.title || 'Mô hình hình học 3D',
            caption: kv.caption || null,
            exam_safe: true,
            config: {
              shape: kv.shape || kv.solid || 'pyramid',
              radius: Number(kv.radius || 1.4) || 1.4,
              height: Number(kv.height || 2.2) || 2.2,
              wireframe: kv.wireframe === 'true',
              showLabels: kv.labels !== 'false',
            },
          });
        }
        return '';
      }

      if (tag === 'IMAGE') {
        const kv = jsonObj || parseKeyValueFallback(body);
        const url =
          (typeof kv.url === 'string' ? kv.url : '') ||
          (typeof kv.src === 'string' ? kv.src : '') ||
          body;
        blocks.push({
          id: createId('mb'),
          type: 'image',
          title: typeof kv.title === 'string' ? kv.title : 'Hình minh họa',
          caption: typeof kv.caption === 'string' ? kv.caption : null,
          exam_safe: true,
          config: { url },
        });
        return '';
      }

      return '';
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { cleanText, blocks };
}

/**
 * Post-processes imported questions (from `.txt`, `.docx`, or pasted text) so embedded
 * media tags in either `content` or `explanation` become rich `media_blocks[]`.
 */
export function enrichQuestionsWithMediaTags(questions: Question[]): Question[] {
  return questions.map((q) => {
    const stemRes = extractExamMediaTags(q.content || '');
    const expRes = q.explanation ? extractExamMediaTags(q.explanation) : null;
    if (stemRes.blocks.length === 0 && (!expRes || expRes.blocks.length === 0)) {
      return q;
    }
    return {
      ...q,
      content: stemRes.cleanText || q.content,
      media_blocks: [...(q.media_blocks || []), ...stemRes.blocks],
      ...(expRes && expRes.blocks.length > 0
        ? {
            explanation: expRes.cleanText,
            explanation_media_blocks: [
              ...(q.explanation_media_blocks || []),
              ...expRes.blocks,
            ],
          }
        : {}),
    };
  });
}
