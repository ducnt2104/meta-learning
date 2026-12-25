import { describe, expect, it } from 'vitest';
import {
  appendOptimisticMessage,
  canModerateTarget,
  computeSlowModeRemainingSec,
  formatChatErrorMessage,
  joinModeLabel,
  markMessageFailed,
  matchesExactDisbandName,
  normalizeJoinMode,
  parseChatShareDeepLink,
  prepareRetryMessage,
  reconcileAckedMessage,
  reconcileIncomingMessage,
  resolveStickerDisplay,
  type OptimisticChatMessage,
} from '@/lib/communityHelpers';
import type { ChatMessageItem } from '@/types';

type NodeFsModule = {
  readFileSync(filePath: string, encoding: 'utf-8'): string;
  existsSync(filePath: string): boolean;
};
type NodePathModule = {
  resolve(...paths: string[]): string;
  dirname(filePath: string): string;
};
type NodeUrlModule = {
  fileURLToPath(url: string): string;
};

const loadNodeBuiltin = async <T>(specifier: string): Promise<T> =>
  (await import(/* @vite-ignore */ specifier)) as T;

const fs = await loadNodeBuiltin<NodeFsModule>('node:fs');
const path = await loadNodeBuiltin<NodePathModule>('node:path');
const { fileURLToPath } = await loadNodeBuiltin<NodeUrlModule>('node:url');

const SRC_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readSrc(relPath: string): string {
  const full = path.resolve(SRC_ROOT, relPath);
  expect(fs.existsSync(full), `Missing file ${relPath}`).toBe(true);
  return fs.readFileSync(full, 'utf-8');
}

describe('Phase 3 Community, Two-Way Consent & Optimistic Chat', () => {
  it('reconciles optimistic sending -> sent without duplicates regardless of ack/echo order', () => {
    const baseOptimistic: OptimisticChatMessage = {
      id: 'cid-001',
      clientMsgId: 'cid-001',
      client_msg_id: 'cid-001',
      channel_id: 'room_math',
      sender_id: 'u1',
      content: 'Xin chào cả phòng!',
      created_at: '2026-12-25T00:00:00.000Z',
      created_at_ms: 1700000000000,
    };

    // Case A: Ack arrives first, then WS broadcast echo arrives
    let list = appendOptimisticMessage([], baseOptimistic);
    expect(list).toHaveLength(1);
    expect(list[0]._deliveryStatus).toBe('sending');

    list = reconcileAckedMessage(list, 'cid-001', {
      id: 'srv-msg-1',
      createdAtMs: 1700000000100,
    });
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe('srv-msg-1');
    expect(list[0]._deliveryStatus).toBe('sent');

    const echo: ChatMessageItem = {
      id: 'srv-msg-1',
      channel_id: 'room_math',
      sender_id: 'u1',
      content: 'Xin chào cả phòng!',
      client_msg_id: 'cid-001',
      created_at: '2026-12-25T00:00:00.100Z',
      created_at_ms: 1700000000100,
    };
    list = reconcileIncomingMessage(list, echo);
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe('srv-msg-1');

    // Case B: WS broadcast echo arrives BEFORE ack
    let listB = appendOptimisticMessage([], {
      ...baseOptimistic,
      id: 'cid-002',
      clientMsgId: 'cid-002',
      client_msg_id: 'cid-002',
    });
    listB = reconcileIncomingMessage(listB, {
      ...echo,
      id: 'srv-msg-2',
      client_msg_id: 'cid-002',
    });
    expect(listB).toHaveLength(1);
    expect(listB[0].id).toBe('srv-msg-2');
    expect(listB[0]._deliveryStatus).toBe('sent');

    listB = reconcileAckedMessage(listB, 'cid-002', { id: 'srv-msg-2' });
    expect(listB).toHaveLength(1);
    expect(listB[0].id).toBe('srv-msg-2');
  });

  it('transitions optimistic message from sending -> failed -> retry -> sent', () => {
    let list = appendOptimisticMessage([], {
      id: 'cid-retry',
      clientMsgId: 'cid-retry',
      channel_id: 'room_1',
      sender_id: 'u1',
      content: 'Câu hỏi Vật lí',
      created_at: '2026-12-25T00:00:00.000Z',
    });

    list = markMessageFailed(list, 'cid-retry', {
      code: 'SLOW_MODE',
      retryAfterSec: 12,
    });
    expect(list[0]._deliveryStatus).toBe('failed');
    expect(list[0]._errorCode).toBe('SLOW_MODE');
    expect(list[0]._errorMessage).toContain('12 giây');

    list = prepareRetryMessage(list, 'cid-retry');
    expect(list[0]._deliveryStatus).toBe('sending');
    expect(list[0]._errorMessage).toBeUndefined();

    list = reconcileAckedMessage(list, 'cid-retry', { id: 'srv-retry-ok' });
    expect(list[0]._deliveryStatus).toBe('sent');
    expect(list[0].id).toBe('srv-retry-ok');
  });

  it('parses both new share_kind=lab and legacy share_lab deep links with /library?lab= URL', () => {
    const newParams = new URLSearchParams({
      share_kind: 'lab',
      share_id: 'phys_spring_oscillator',
      share_title: 'Con lắc lò xo 3D',
      share_url: '/library?lab=phys_spring_oscillator&subject=V%E1%BA%ADt%20l%C3%AD',
    });
    const parsedNew = parseChatShareDeepLink(newParams);
    expect(parsedNew).toEqual({
      kind: 'lab',
      id: 'phys_spring_oscillator',
      title: 'Con lắc lò xo 3D',
      subtitle: undefined,
      url: '/library?lab=phys_spring_oscillator&subject=V%E1%BA%ADt%20l%C3%AD',
    });

    const legacyOpenParams = new URLSearchParams({
      share_kind: 'lab',
      share_id: 'math_parabola',
      share_title: 'Đồ thị Parabol',
      share_url: '/library?open=math_parabola',
    });
    expect(parseChatShareDeepLink(legacyOpenParams)?.url).toBe('/library?lab=math_parabola');

    const legacyLabParams = new URLSearchParams({
      share_lab: 'chem_periodic',
      share_title: 'Bảng tuần hoàn',
    });
    const parsedLegacy = parseChatShareDeepLink(legacyLabParams);
    expect(parsedLegacy).toEqual({
      kind: 'lab',
      id: 'chem_periodic',
      title: 'Bảng tuần hoàn',
      url: '/library?lab=chem_periodic',
    });

    expect(parseChatShareDeepLink(new URLSearchParams())).toBeNull();
  });

  it('enforces exact trimmed name match for Disband confirmation', () => {
    expect(matchesExactDisbandName('12A1 Chuyên Toán', '12A1 Chuyên Toán')).toBe(true);
    expect(matchesExactDisbandName('  12A1 Chuyên Toán  ', '12A1 Chuyên Toán')).toBe(true);
    expect(matchesExactDisbandName('12a1 chuyên toán', '12A1 Chuyên Toán')).toBe(false);
    expect(matchesExactDisbandName('12A1', '12A1 Chuyên Toán')).toBe(false);
    expect(matchesExactDisbandName('', '')).toBe(false);
    expect(matchesExactDisbandName('   ', '   ')).toBe(false);
  });

  it('computes slow-mode remaining seconds and formats enforcement errors cleanly', () => {
    expect(computeSlowModeRemainingSec(null, 10_000)).toBe(0);
    expect(computeSlowModeRemainingSec(9_500, 10_000)).toBe(0);
    expect(computeSlowModeRemainingSec(10_001, 10_000)).toBe(1);
    expect(computeSlowModeRemainingSec(24_200, 10_000)).toBe(15);

    expect(formatChatErrorMessage('ROOM_LOCKED')).toContain('Chỉ đọc');
    expect(formatChatErrorMessage('ROOM_DISBANDED')).toContain('giải tán');
    expect(formatChatErrorMessage('BANNED')).toContain('chặn');
    expect(formatChatErrorMessage('SLOW_MODE', undefined, 5)).toContain('5 giây');
    expect(formatChatErrorMessage('RESTRICTED', 'Cấm gửi liên kết')).toBe('Cấm gửi liên kết');
  });

  it('enforces Room RBAC hierarchy and normalizes join modes & stickers', () => {
    expect(canModerateTarget('OWNER', 'MODERATOR', false)).toBe(true);
    expect(canModerateTarget('OWNER', 'MEMBER', false)).toBe(true);
    expect(canModerateTarget('OWNER', 'OWNER', false)).toBe(false);
    expect(canModerateTarget('MODERATOR', 'MEMBER', false)).toBe(true);
    expect(canModerateTarget('MODERATOR', 'MODERATOR', false)).toBe(false);
    expect(canModerateTarget('MODERATOR', 'OWNER', false)).toBe(false);
    expect(canModerateTarget('MEMBER', 'MEMBER', false)).toBe(false);
    expect(canModerateTarget('ADMIN', 'MEMBER', true)).toBe(false);

    expect(normalizeJoinMode('AUTO_JOIN')).toBe('OPEN');
    expect(normalizeJoinMode('APPROVAL_REQUIRED')).toBe('APPROVAL');
    expect(normalizeJoinMode('INVITE_ONLY')).toBe('INVITE_ONLY');
    expect(joinModeLabel('INVITE_ONLY')).toBe('Chỉ theo lời mời');

    const legacySticker = resolveStickerDisplay('sticker_hoc_tap_co_ban:ok_study');
    expect(legacySticker?.glyph).toBe('👍');
    expect(legacySticker?.label).toBe('Hiểu rồi!');

    const p2Sticker = resolveStickerDisplay('stk_p2_galaxy_01:2');
    expect(p2Sticker).not.toBeNull();
    expect(p2Sticker?.packId).toBe('stk_p2_galaxy_01');
  });

  it('eliminates all window.prompt calls and /library?open= links across Phase 3 files', () => {
    const files = [
      'pages/ChatPage.tsx',
      'pages/ClassroomPage.tsx',
      'pages/CommunityHubPage.tsx',
      'components/chat/ChatModals.tsx',
      'components/chat/RoomModerationModal.tsx',
      'components/chat/StickerPicker.tsx',
      'components/community/CommunityDiscoverPanel.tsx',
      'components/community/CommunityRequestsPanel.tsx',
    ];
    for (const rel of files) {
      const src = readSrc(rel);
      expect(src, `${rel} must not use window.prompt`).not.toContain('window.prompt');
      expect(src, `${rel} must not contain legacy /library?open=`).not.toContain('/library?open=');
    }

    const classroomSrc = readSrc('pages/ClassroomPage.tsx');
    expect(classroomSrc).toContain("await import('xlsx')");
    expect(classroomSrc).not.toMatch(/^import\s+.*from\s+['"]xlsx['"]/m);
    expect(classroomSrc).toContain('invited_count');

    const chatSrc = readSrc('pages/ChatPage.tsx');
    expect(chatSrc).toContain("'chat:message_deleted'");
    expect(chatSrc).toContain('payload.cleared === true');
    expect(chatSrc).not.toContain('luckyMlc: { amount: amt');

    const reqSrc = readSrc('components/community/CommunityRequestsPanel.tsx');
    expect(reqSrc).toContain('PENDING_INVITEE,PENDING_APPROVAL');
    expect(reqSrc).toContain('ACCEPTED,DECLINED,EXPIRED,REVOKED');

    const modSrc = readSrc('components/chat/RoomModerationModal.tsx');
    expect(modSrc).toContain('b.full_name');
    expect(modSrc).toContain('hasAnyRestrictFlag');

    const modalsSrc = readSrc('components/chat/ChatModals.tsx');
    expect(modalsSrc).toContain('invite_errors');
    expect(modalsSrc).toContain('hasAnyRestrictionFlag');
  });
});
