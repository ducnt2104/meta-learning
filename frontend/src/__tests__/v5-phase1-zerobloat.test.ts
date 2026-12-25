import { describe, expect, it } from 'vitest';
import { ApiError, apiStreamPost, toFriendlyErrorMessage } from '@/lib/api';

const RAW_COMPONENTS = import.meta.glob<string>('../components/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const RAW_PAGES = import.meta.glob<string>('../pages/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const RAW_CORE = import.meta.glob<string>(
  ['../contexts/AuthContext.tsx', '../lib/indexedDb.ts', '../lib/api.ts', '../handbook/handbookData.ts'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  }
);

describe('v5 Phase 1 — Zero-Bloat, Guest Purge & Friendly Error Mapping', () => {
  it('deletes SyncGuestModal and removes Guest Mode UI/headers from core app files', () => {
    expect(RAW_COMPONENTS['../components/SyncGuestModal.tsx']).toBeUndefined();

    const auditedFiles: Array<[string, string]> = [
      ['components/Layout.tsx', RAW_COMPONENTS['../components/Layout.tsx'] || ''],
      ['components/StudyFocusBar.tsx', RAW_COMPONENTS['../components/StudyFocusBar.tsx'] || ''],
      ['contexts/AuthContext.tsx', RAW_CORE['../contexts/AuthContext.tsx'] || ''],
      ['lib/indexedDb.ts', RAW_CORE['../lib/indexedDb.ts'] || ''],
      ['lib/api.ts', RAW_CORE['../lib/api.ts'] || ''],
      ['handbook/handbookData.ts', RAW_CORE['../handbook/handbookData.ts'] || ''],
      ['pages/SettingsPage.tsx', RAW_PAGES['../pages/SettingsPage.tsx'] || ''],
      ['pages/ExamRoomPage.tsx', RAW_PAGES['../pages/ExamRoomPage.tsx'] || ''],
      ['pages/LearnPage.tsx', RAW_PAGES['../pages/LearnPage.tsx'] || ''],
      ['pages/LearningPathPage.tsx', RAW_PAGES['../pages/LearningPathPage.tsx'] || ''],
      ['pages/LibraryPage.tsx', RAW_PAGES['../pages/LibraryPage.tsx'] || ''],
    ];

    for (const [rel, content] of auditedFiles) {
      expect(content.length, `${rel} must be loaded`).toBeGreaterThan(0);
      expect(content, `${rel} should not reference SyncGuestModal`).not.toMatch(/SyncGuestModal/);
      expect(content, `${rel} should not reference getGuestSessionId`).not.toMatch(/getGuestSessionId/);
      expect(content, `${rel} should not reference syncGuestData`).not.toMatch(/syncGuestData|sync-guest/);
      expect(content, `${rel} should not display Guest Mode Vietnamese copy`).not.toMatch(
        /Chế độ Khách|chế độ Khách|chế độ khách|Hồ sơ Khách|Tài khoản Khách/
      );
    }

    // api.ts may explicitly delete legacy header, but must NEVER set X-Guest-Session-Id
    const apiSrc = RAW_CORE['../lib/api.ts'] || '';
    expect(apiSrc).not.toMatch(/headers\.set\(['"]X-Guest-Session-Id['"]/);
    expect(apiSrc).not.toMatch(/['"]X-Guest-Session-Id['"]\s*:/);
  });

  it('has zero leaked technical jargon in student/teacher UI outside /admin', () => {
    const allUiEntries: Array<[string, string]> = [
      ...Object.entries(RAW_PAGES),
      ...Object.entries(RAW_COMPONENTS),
    ];

    const forbiddenUiLiterals: Array<{ label: string; rx: RegExp }> = [
      { label: 'IndexedDB in toast/JSX', rx: /['"`][^'"`]*IndexedDB[^'"`]*['"`]/i },
      { label: 'WASM badge in JSX', rx: /WASM sẵn sàng|RK4 WASM|WebAssembly|Rust Core/i },
      { label: 'Raw ms latency display', rx: /\(\{searchElapsedMs\}\s*ms\)/ },
      { label: 'CORS in user message', rx: /bị chặn CORS/i },
      { label: 'WebSocket in tooltip', rx: /WebSocket đang kết nối/i },
      {
        label: 'FSRS/SM-2 student jargon',
        rx: /thuật toán FSRS|lịch FSRS|FSRS-5|FSRS hẹn|Lịch ôn FSRS|\(SM-2\)|thuật toán SM-2|ghi nhớ SM-2/i,
      },
      { label: 'Dev JSON button hype', rx: /JSON siêu tốc/i },
    ];

    const violations: string[] = [];
    for (const [key, content] of allUiEntries) {
      if (key.includes('Admin')) continue;
      // Strip import statements and single-line comments so only runtime/JSX UI code is checked
      const runtimeContent = content
        .split(/\r?\n/)
        .filter((line) => {
          const t = line.trim();
          return !t.startsWith('//') && !t.startsWith('*') && !t.startsWith('import ') && !/from\s+['"]@\/lib\/indexedDb['"]/.test(t);
        })
        .join('\n');
      for (const rule of forbiddenUiLiterals) {
        if (rule.rx.test(runtimeContent)) {
          violations.push(`${key}: matched [${rule.label}]`);
        }
      }
    }

    expect(allUiEntries.length).toBeGreaterThan(20);
    expect(violations).toEqual([]);
  });

  it('toFriendlyErrorMessage maps HTTP status codes and strips stack traces / technical codes', () => {
    // 1. Clean Vietnamese message passes through unchanged
    expect(toFriendlyErrorMessage(new ApiError('Mã phòng thi không tồn tại.', 404))).toBe(
      'Mã phòng thi không tồn tại.'
    );

    // 2. HTTP status defaults produce friendly Vietnamese messages
    expect(toFriendlyErrorMessage(new ApiError('Yêu cầu thất bại (401)', 401))).toContain('đăng nhập');
    expect(toFriendlyErrorMessage(new ApiError('Yêu cầu thất bại (403)', 403))).toContain('quyền');
    expect(toFriendlyErrorMessage(new ApiError('Yêu cầu thất bại (413)', 413))).toContain('dung lượng');
    expect(toFriendlyErrorMessage(new ApiError('Yêu cầu thất bại (429)', 429, 'RATE_LIMIT', 15))).toContain(
      '15 giây'
    );
    expect(toFriendlyErrorMessage(new ApiError('Yêu cầu thất bại (500)', 500))).toContain('tạm thời');
    expect(toFriendlyErrorMessage(new ApiError('', 0, 'NETWORK_ERROR'))).toContain('kết nối');

    // 3. Raw stack traces, internal error codes, and technical jargon get stripped
    const stackErr = new Error('TypeError: Cannot read properties of undefined\n    at foo.ts:42:10');
    const friendlyStack = toFriendlyErrorMessage(stackErr, 'Không thể xử lý yêu cầu.');
    expect(friendlyStack).toBe('Không thể xử lý yêu cầu.');
    expect(friendlyStack).not.toMatch(/TypeError|at foo\.ts/);

    expect(toFriendlyErrorMessage(new ApiError('HTTP_502: MongoDB BSON decode failed', 502))).not.toMatch(
      /HTTP_502|MongoDB|BSON/i
    );
    expect(toFriendlyErrorMessage(new Error('Failed to fetch'))).toBe(
      'Đã xảy ra sự cố tạm thời. Vui lòng thử lại sau.'
    );
    expect(toFriendlyErrorMessage(new Error('WASM panicked at index out of bounds'))).not.toMatch(
      /WASM|panicked/i
    );
    expect(toFriendlyErrorMessage('{"error":"internal","stack":"trace"}')).not.toMatch(/\{|"stack"/);

    // 4. HTML proxy errors & Axum/framework error strings are stripped cleanly
    const html502 = '<!DOCTYPE html><html><head><title>502 Bad Gateway</title></head><body><h1>502 Bad Gateway</h1></body></html>';
    const cleanHtmlErr = toFriendlyErrorMessage(new ApiError(html502, 502));
    expect(cleanHtmlErr).toContain('tạm thời');
    expect(cleanHtmlErr).not.toMatch(/<html|DOCTYPE|Bad Gateway/i);

    const axumErr = 'Failed to deserialize the JSON body into the target type: missing field `topic`';
    const cleanAxum = toFriendlyErrorMessage(new ApiError(axumErr, 422));
    expect(cleanAxum).toContain('định dạng');
    expect(cleanAxum).not.toMatch(/deserialize|missing field/i);

    expect(toFriendlyErrorMessage(new ApiError('Internal server error', 500))).not.toMatch(
      /Internal server error/i
    );
  });

  it('apiStreamPost strips HTML/proxy error bodies and preserves code & retryAfterSec', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response('<!DOCTYPE html><html><body>502 Bad Gateway</body></html>', {
        status: 502,
        headers: { 'Content-Type': 'text/html', 'Retry-After': '12' },
      })) as typeof fetch;

    try {
      await expect(apiStreamPost('/api/test/stream', { a: 1 }, () => {})).rejects.toMatchObject({
        status: 502,
        code: 'HTTP_502',
        retryAfterSec: 12,
      });
      try {
        await apiStreamPost('/api/test/stream', { a: 1 }, () => {});
      } catch (e) {
        expect(e).toBeInstanceOf(ApiError);
        expect((e as ApiError).message).not.toMatch(/<html|DOCTYPE|Bad Gateway/i);
        expect((e as ApiError).message).toContain('tạm thời');
      }
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
