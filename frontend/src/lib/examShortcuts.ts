import type { PublicExamResponse } from '@/types';

/**
 * Pure guard for global exam keyboard shortcuts (`1`–`4` select option, `←`/`→` switch questions).
 * Strictly ignores shortcuts when focus is inside `<input>`, `<textarea>`, `<select>`,
 * `<math-field>`, or any `[contenteditable]` element, or when modifier keys (Ctrl/Alt/Meta) are pressed.
 */
export function shouldIgnoreExamShortcut(
  target: EventTarget | null,
  modifiers?: { ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }
): boolean {
  if (modifiers && (modifiers.ctrlKey || modifiers.metaKey || modifiers.altKey)) {
    return true;
  }
  if (!target || typeof target !== 'object') return false;
  const el = target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
    closest?: (selector: string) => unknown;
  };
  const tag = String(el.tagName || '').toUpperCase();
  if (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    tag === 'MATH-FIELD'
  ) {
    return true;
  }
  if (el.isContentEditable === true) return true;
  const ceAttr = el.getAttribute?.('contenteditable');
  if (ceAttr === '' || ceAttr === 'true' || ceAttr === 'plaintext-only') {
    return true;
  }
  if (typeof el.closest === 'function') {
    if (el.closest('input, textarea, select, math-field, [contenteditable="true"], [contenteditable=""]')) {
      return true;
    }
  }
  return false;
}

/**
 * Pure lobby access guard: requires login ONLY when `exam.require_login === true` and viewer is not logged in.
 */
export function shouldRequireExamLogin(
  exam: Pick<PublicExamResponse, 'require_login'> | null | undefined,
  isAuthenticated: boolean
): boolean {
  if (isAuthenticated) return false;
  return Boolean(exam?.require_login);
}

/**
 * Pure lobby class-field requirement guard: shown & required ONLY when `exam.ask_class_name === true`.
 */
export function shouldShowRequiredClassField(
  exam: Pick<PublicExamResponse, 'ask_class_name'> | null | undefined
): boolean {
  return Boolean(exam?.ask_class_name);
}
