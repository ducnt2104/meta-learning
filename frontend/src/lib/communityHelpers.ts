import { STICKERS_CATALOG } from '@/catalog/stickers';
import { isPhase2ItemId, resolvePhase2VisualMeta } from '@/catalog/phase2ExpansionLoader';
import type {
  CanonicalJoinMode,
  ChatMessageItem,
  ChatShareCard,
  RoomRole,
} from '@/types';

export type OptimisticDeliveryStatus = 'sending' | 'sent' | 'failed';

export interface OptimisticChatMessage extends ChatMessageItem {
  _deliveryStatus?: OptimisticDeliveryStatus;
  _errorCode?: string;
  _errorMessage?: string;
  _retryAfterSec?: number;
}

/**
 * Exact-name confirmation guard for destructive Disband actions (Class & Chat Room).
 * Matches backend contract: exact match after trim, non-empty.
 */
export function matchesExactDisbandName(input: string, targetName: string): boolean {
  const cleanedTarget = targetName.trim();
  if (!cleanedTarget) return false;
  return input.trim() === cleanedTarget;
}

/**
 * Normalizes backend join_mode aliases (`AUTO_JOIN` <-> `OPEN`, `APPROVAL_REQUIRED` <-> `APPROVAL`, `INVITE_ONLY`).
 */
export function normalizeJoinMode(mode?: string | null): CanonicalJoinMode {
  const upper = (mode || '').trim().toUpperCase();
  if (upper === 'APPROVAL' || upper === 'APPROVAL_REQUIRED') return 'APPROVAL';
  if (upper === 'INVITE_ONLY') return 'INVITE_ONLY';
  return 'OPEN';
}

export function joinModeLabel(mode?: string | null): string {
  const norm = normalizeJoinMode(mode);
  if (norm === 'APPROVAL') return 'Cần duyệt';
  if (norm === 'INVITE_ONLY') return 'Chỉ theo lời mời';
  return 'Mở tự do';
}

/**
 * Normalizes shared resource URLs, fixing legacy `/library?open=` links to `/library?lab=`.
 */
export function normalizeShareCardUrl(
  kind: string,
  id: string,
  rawUrl?: string | null
): string {
  const cleanId = id.trim();
  const trimmedUrl = (rawUrl || '').trim();

  if (kind === 'lab') {
    if (trimmedUrl.startsWith('/library')) {
      return trimmedUrl.replace(/([?&])open=/, '$1lab=');
    }
    return `/library?lab=${encodeURIComponent(cleanId)}`;
  }
  if (kind === 'exam') {
    if (trimmedUrl.startsWith('/exam/')) return trimmedUrl;
    return `/exam/${encodeURIComponent(cleanId)}`;
  }
  if (kind === 'lesson') {
    if (trimmedUrl.startsWith('/learn/')) return trimmedUrl;
    return `/learn/${encodeURIComponent(cleanId)}`;
  }
  return trimmedUrl || '/';
}

/**
 * Parses deep-link query params for `/chat`:
 * - New format: `?share_kind=lab&share_id=<id>&share_title=<title>&share_url=<url>`
 * - Legacy format: `?share_lab=<slug>&share_title=<title>`
 * Always outputs `/library?lab=...` for labs (never `/library?open=`).
 */
export function parseChatShareDeepLink(searchParams: URLSearchParams): ChatShareCard | null {
  const shareKind = (searchParams.get('share_kind') || '').trim();
  const shareId = (searchParams.get('share_id') || '').trim();
  const shareTitle = (searchParams.get('share_title') || '').trim();
  const shareUrl = (searchParams.get('share_url') || '').trim();
  const shareSubtitle = (searchParams.get('share_subtitle') || '').trim();

  if (shareKind && shareId) {
    return {
      kind: shareKind,
      id: shareId,
      title: shareTitle || shareId,
      subtitle: shareSubtitle || undefined,
      url: normalizeShareCardUrl(shareKind, shareId, shareUrl || undefined),
    };
  }

  const legacyLab = (searchParams.get('share_lab') || '').trim();
  if (legacyLab) {
    return {
      kind: 'lab',
      id: legacyLab,
      title: shareTitle || legacyLab,
      url: normalizeShareCardUrl('lab', legacyLab, shareUrl || undefined),
    };
  }

  return null;
}

/**
 * Computes remaining slow-mode cooldown seconds from an absolute epoch ms deadline.
 */
export function computeSlowModeRemainingSec(
  untilMs: number | null | undefined,
  nowMs = Date.now()
): number {
  if (typeof untilMs !== 'number' || !Number.isFinite(untilMs)) return 0;
  const diff = untilMs - nowMs;
  if (diff <= 0) return 0;
  return Math.ceil(diff / 1000);
}

/**
 * Maps backend Phase 3 chat enforcement error codes to clear Vietnamese user feedback.
 */
export function formatChatErrorMessage(
  code?: string | null,
  fallback?: string | null,
  retryAfterSec?: number
): string {
  const upper = (code || '').trim().toUpperCase();
  if (upper === 'ROOM_DISBANDED') {
    return 'Nhóm / phòng này đã bị giải tán và không còn nhận tin nhắn mới.';
  }
  if (upper === 'BANNED') {
    return 'Bạn đã bị chặn khỏi phòng trò chuyện này.';
  }
  if (upper === 'ROOM_LOCKED') {
    return 'Phòng đang ở chế độ Chỉ đọc (chỉ Chủ phòng và Phó quản trị được gửi tin).';
  }
  if (upper === 'SLOW_MODE') {
    if (typeof retryAfterSec === 'number' && retryAfterSec > 0) {
      return `Chế độ chậm đang bật — vui lòng chờ ${Math.ceil(retryAfterSec)} giây rồi gửi lại.`;
    }
    return 'Chế độ chậm đang bật — vui lòng chờ vài giây trước khi gửi tin tiếp theo.';
  }
  if (upper === 'RESTRICTED') {
    return fallback?.trim() || 'Tài khoản của bạn đang bị hạn chế quyền gửi nội dung trong phòng này.';
  }
  return fallback?.trim() || 'Không thể gửi tin nhắn lúc này.';
}

/**
 * Extracts normalized `clientMsgId` from any message item.
 */
export function getMessageClientId(msg: Pick<ChatMessageItem, 'clientMsgId' | 'client_msg_id'>): string {
  return (msg.clientMsgId || msg.client_msg_id || '').trim();
}

/**
 * Appends an optimistic message immediately (<16ms UI update).
 */
export function appendOptimisticMessage(
  list: OptimisticChatMessage[],
  optimistic: OptimisticChatMessage
): OptimisticChatMessage[] {
  const cid = getMessageClientId(optimistic);
  if (cid && list.some((m) => getMessageClientId(m) === cid || m.id === optimistic.id)) {
    return list;
  }
  return [...list, { ...optimistic, _deliveryStatus: 'sending' }];
}

/**
 * Reconciles WS `chat:ack` (or REST response) with the optimistic message list.
 * Guarantees zero duplicates even if the WS `chat:message` echo arrived first.
 */
export function reconcileAckedMessage(
  list: OptimisticChatMessage[],
  clientMsgId: string,
  ack: {
    id?: string;
    createdAtMs?: number;
    message?: ChatMessageItem;
  }
): OptimisticChatMessage[] {
  const serverId = ack.message?.id || ack.id;
  const alreadyHasServerId = Boolean(serverId && list.some((m) => m.id === serverId));

  if (alreadyHasServerId) {
    // Echo arrived before ack -> remove any leftover temp bubble matching clientMsgId
    return list.filter((m) => {
      if (m.id === serverId) return true;
      return getMessageClientId(m) !== clientMsgId;
    });
  }

  let matched = false;
  const next = list.map((m) => {
    if (getMessageClientId(m) === clientMsgId || m.id === clientMsgId) {
      matched = true;
      return {
        ...m,
        ...(ack.message || {}),
        id: serverId || m.id,
        created_at_ms: ack.message?.created_at_ms ?? ack.createdAtMs ?? m.created_at_ms,
        clientMsgId,
        client_msg_id: clientMsgId,
        _deliveryStatus: 'sent' as const,
        _errorCode: undefined,
        _errorMessage: undefined,
        _retryAfterSec: undefined,
      };
    }
    return m;
  });

  if (!matched && ack.message) {
    return [
      ...next,
      {
        ...ack.message,
        clientMsgId,
        client_msg_id: clientMsgId,
        _deliveryStatus: 'sent',
      },
    ];
  }
  return next;
}

/**
 * Reconciles an incoming WS `chat:message` broadcast with existing messages.
 * Deduplicates by both server `id` AND `clientMsgId` so optimistic sends never double-render.
 */
export function reconcileIncomingMessage(
  list: OptimisticChatMessage[],
  incoming: ChatMessageItem
): OptimisticChatMessage[] {
  const incomingCid = getMessageClientId(incoming);
  const existingIdx = list.findIndex(
    (m) =>
      m.id === incoming.id ||
      (incomingCid !== '' && (getMessageClientId(m) === incomingCid || m.id === incomingCid))
  );

  if (existingIdx >= 0) {
    const merged: OptimisticChatMessage = {
      ...list[existingIdx],
      ...incoming,
      _deliveryStatus: 'sent',
      _errorCode: undefined,
      _errorMessage: undefined,
      _retryAfterSec: undefined,
    };
    const next = list.slice();
    next[existingIdx] = merged;
    return next;
  }

  return [...list, { ...incoming, _deliveryStatus: 'sent' }];
}

/**
 * Marks an optimistic message as `failed` with inline retry details.
 */
export function markMessageFailed(
  list: OptimisticChatMessage[],
  clientMsgId: string,
  failure: { code?: string; message?: string; retryAfterSec?: number }
): OptimisticChatMessage[] {
  return list.map((m) => {
    if (getMessageClientId(m) === clientMsgId || m.id === clientMsgId) {
      return {
        ...m,
        _deliveryStatus: 'failed',
        _errorCode: failure.code,
        _errorMessage: formatChatErrorMessage(failure.code, failure.message, failure.retryAfterSec),
        _retryAfterSec: failure.retryAfterSec,
      };
    }
    return m;
  });
}

/**
 * Transitions a `failed` message back to `sending` for retry.
 */
export function prepareRetryMessage(
  list: OptimisticChatMessage[],
  clientMsgId: string
): OptimisticChatMessage[] {
  return list.map((m) => {
    if (getMessageClientId(m) === clientMsgId || m.id === clientMsgId) {
      return {
        ...m,
        _deliveryStatus: 'sending',
        _errorCode: undefined,
        _errorMessage: undefined,
        _retryAfterSec: undefined,
      };
    }
    return m;
  });
}

/**
 * Pure RBAC hierarchy guard matching Phase 3 Backend:
 * - Nobody can restrict/kick/ban OWNER
 * - MODERATOR cannot act on OWNER or sibling MODERATOR
 * - OWNER and global ADMIN can act on MODERATOR and MEMBER
 */
export function canModerateTarget(
  actorRole: RoomRole | 'ADMIN' | string | null | undefined,
  targetRole: RoomRole | string,
  isSelf: boolean
): boolean {
  if (isSelf) return false;
  if (targetRole === 'OWNER') return false;
  if (actorRole === 'ADMIN' || actorRole === 'OWNER') {
    return targetRole === 'MODERATOR' || targetRole === 'MEMBER';
  }
  if (actorRole === 'MODERATOR') {
    return targetRole === 'MEMBER';
  }
  return false;
}

export interface ResolvedSticker {
  id: string;
  packId: string;
  packName: string;
  glyph: string;
  label: string;
  bg: string;
  accent: string;
}

const PHASE2_STICKER_GLYPHS: Record<string, string[]> = {
  galaxy: ['🌌', '🚀', '🪐', '✨', '☄️', '🔭'],
  classic: ['📜', '🏆', '🎓', '✒️', '📚', '🦉'],
  cyberpunk: ['🤖', '⚡', '💻', '🛸', '🔋', '🌐'],
  nature: ['🌿', '🌸', '🍀', '🦋', '🌳', '☀️'],
  minimal: ['💡', '✅', '🎯', '📌', '📝', '👏'],
  anime: ['🌟', '🔥', '💫', '🎀', '😺', '🎉'],
  ocean: ['🌊', '🐬', '🐚', '⚓', '🧊', '🐋'],
  fire: ['🔥', '⚔️', '👑', '🐉', '💥', '🥇'],
  crystal: ['💎', '❄️', '🔮', '✨', '💠', '👑'],
  retro: ['🕹️', '👾', '📼', '🎸', '🌈', '⭐'],
};

const PHASE2_STICKER_LABELS = [
  'Tuyệt vời!',
  'Cố lên nhé!',
  'Hiểu rồi!',
  'Đỉnh cao!',
  'Tập trung!',
  'Chúc mừng!',
];

export function buildPhase2PackStickers(packId: string): ResolvedSticker[] {
  const meta = resolvePhase2VisualMeta(packId);
  const glyphs = PHASE2_STICKER_GLYPHS[meta.style] || PHASE2_STICKER_GLYPHS.classic;
  return glyphs.map((glyph, idx) => ({
    id: `${packId}:${idx + 1}`,
    packId,
    packName: meta.name,
    glyph,
    label: PHASE2_STICKER_LABELS[idx] || meta.name,
    bg: `${meta.colors[0]}22`,
    accent: meta.colors[1],
  }));
}

/**
 * Resolves any `sticker_id` (legacy `packId:code`, bare legacy `code`, or Phase 2 `stk_p2_*[:idx]`)
 * into a rich renderable sticker card.
 */
export function resolveStickerDisplay(stickerId?: string | null): ResolvedSticker | null {
  const raw = (stickerId || '').trim();
  if (!raw) return null;

  const colonIdx = raw.indexOf(':');
  const packPart = colonIdx > 0 ? raw.slice(0, colonIdx) : '';
  const codePart = colonIdx > 0 ? raw.slice(colonIdx + 1) : raw;

  // 1. Legacy catalog packs (`packId:code` or bare `code` or bare `packId`)
  for (const pack of STICKERS_CATALOG) {
    if (packPart && pack.id !== packPart) continue;
    if (raw === pack.id && pack.config.stickers[0]) {
      const first = pack.config.stickers[0];
      return {
        id: `${pack.id}:${first.code}`,
        packId: pack.id,
        packName: pack.name,
        glyph: first.glyph,
        label: first.label,
        bg: first.bg,
        accent: first.accent,
      };
    }
    const found = pack.config.stickers.find((s) => s.code === codePart);
    if (found) {
      return {
        id: `${pack.id}:${found.code}`,
        packId: pack.id,
        packName: pack.name,
        glyph: found.glyph,
        label: found.label,
        bg: found.bg,
        accent: found.accent,
      };
    }
  }

  // 2. Phase 2 expansion sticker packs (`stk_p2_*` or `stk_p2_*:1..6`)
  const p2PackId = packPart || raw;
  if (isPhase2ItemId(p2PackId)) {
    const entries = buildPhase2PackStickers(p2PackId);
    const idxNum = Number(codePart);
    if (Number.isInteger(idxNum) && idxNum >= 1 && idxNum <= entries.length) {
      return entries[idxNum - 1];
    }
    return entries[0] || null;
  }

  // 3. Safe generic fallback for unknown server sticker ids
  return {
    id: raw,
    packId: packPart || 'sticker',
    packName: 'Nhãn dán',
    glyph: '✨',
    label: codePart.replace(/_/g, ' '),
    bg: '#EEF2FF',
    accent: '#4F46E5',
  };
}
