import React, { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Delete, X } from 'lucide-react';

export interface A50ValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

/**
 * Validates and normalizes a Bộ GD&ĐT A50 Part III Short Answer.
 * Rules:
 * - Maximum 4 characters
 * - Only characters from 0-9, '-' (index 0 only), and ',' ('.' auto-normalized to ',')
 * - At most one ',' and cannot be leading, trailing, or immediately after '-'
 * - Standalone '-' is invalid
 */
export function validateA50ShortAnswer(val: string): A50ValidationResult {
  const normalized = (val || '').replace(/\s+/g, '').replace(/\./g, ',');
  if (!normalized) {
    return { valid: true, normalized: '' };
  }
  if (normalized.length > 4) {
    return {
      valid: false,
      normalized: normalized.slice(0, 4),
      error: 'Đáp án chuẩn phiếu A50 chỉ gồm tối đa 4 ký tự.',
    };
  }
  if (!/^[0-9,-]+$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Chỉ được nhập chữ số (0–9), dấu trừ (-) và dấu phẩy (,).',
    };
  }
  const minusIndex = normalized.indexOf('-');
  if (minusIndex > 0 || normalized.lastIndexOf('-') > 0) {
    return {
      valid: false,
      normalized,
      error: 'Dấu trừ (-) chỉ được đặt ở ô đầu tiên.',
    };
  }
  if (normalized === '-') {
    return {
      valid: false,
      normalized,
      error: 'Cần nhập thêm chữ số sau dấu trừ (-).',
    };
  }
  const commaFirst = normalized.indexOf(',');
  const commaLast = normalized.lastIndexOf(',');
  if (commaFirst !== commaLast) {
    return {
      valid: false,
      normalized,
      error: 'Chỉ được dùng tối đa một dấu phẩy (,).',
    };
  }
  if (commaFirst === 0) {
    return {
      valid: false,
      normalized,
      error: 'Dấu phẩy (,) không thể đặt ở ô đầu tiên.',
    };
  }
  if (commaFirst === normalized.length - 1) {
    return {
      valid: false,
      normalized,
      error: 'Dấu phẩy (,) không thể nằm ở vị trí cuối cùng.',
    };
  }
  if (normalized.startsWith('-,')) {
    return {
      valid: false,
      normalized,
      error: 'Sau dấu trừ (-) phải là chữ số trước dấu phẩy (,).',
    };
  }
  return { valid: true, normalized };
}

/**
 * Filters arbitrary pasted text into up to 4 valid progressive A50 characters.
 */
export function sanitizeA50Paste(raw: string): string {
  const cleaned = (raw || '').replace(/\s+/g, '').replace(/\./g, ',');
  let out = '';
  let hasComma = false;

  for (const ch of cleaned) {
    if (out.length >= 4) break;
    if (ch >= '0' && ch <= '9') {
      out += ch;
    } else if (ch === '-' && out.length === 0) {
      out += '-';
    } else if (ch === ',' && !hasComma && out.length > 0 && out !== '-' && out.length < 3) {
      out += ',';
      hasComma = true;
    }
  }
  return out;
}

function canInsertCharAt(chars: string[], idx: number, ch: string): { ok: boolean; reason?: string } {
  if (ch >= '0' && ch <= '9') return { ok: true };
  if (ch === '-') {
    if (idx !== 0) {
      return { ok: false, reason: 'Dấu trừ (-) chỉ được đặt ở ô đầu tiên.' };
    }
    return { ok: true };
  }
  if (ch === ',') {
    if (idx === 0) {
      return { ok: false, reason: 'Dấu phẩy (,) không thể đặt ở ô đầu tiên.' };
    }
    if (idx === 3) {
      return { ok: false, reason: 'Dấu phẩy (,) không thể đặt ở ô cuối cùng.' };
    }
    if (idx === 1 && chars[0] === '-') {
      return { ok: false, reason: 'Sau dấu trừ (-) phải là chữ số.' };
    }
    const otherHasComma = chars.some((c, i) => i !== idx && c === ',');
    if (otherHasComma) {
      return { ok: false, reason: 'Mỗi đáp án chỉ có tối đa 1 dấu phẩy (,).' };
    }
    return { ok: true };
  }
  return { ok: false, reason: 'Chỉ chấp nhận chữ số 0–9, dấu trừ (-) và dấu phẩy (,).' };
}

export interface A50ShortAnswerInputProps {
  value: string;
  onChange?: (next: string) => void;
  readOnly?: boolean;
  preview?: boolean;
  disabled?: boolean;
  showQuickKeys?: boolean;
  showValidation?: boolean;
  unit?: string | null;
  status?: 'default' | 'correct' | 'wrong';
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function A50ShortAnswerInput({
  value,
  onChange,
  readOnly = false,
  preview = false,
  disabled = false,
  showQuickKeys,
  showValidation = true,
  unit,
  status = 'default',
  label,
  size = 'md',
  className = '',
}: A50ShortAnswerInputProps) {
  const isLocked = readOnly || preview || disabled;
  const displayQuickKeys = showQuickKeys ?? !isLocked;
  const inputRefs = useRef<Array<HTMLInputElement | null>>([null, null, null, null]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [rejectionHint, setRejectionHint] = useState<string | null>(null);

  const normalizedRaw = (value || '').replace(/\s+/g, '').replace(/\./g, ',').slice(0, 4);
  const chars = [0, 1, 2, 3].map((i) => normalizedRaw[i] || '');
  const validation = validateA50ShortAnswer(normalizedRaw);

  const focusBox = (idx: number) => {
    const clamped = Math.max(0, Math.min(3, idx));
    setActiveIndex(clamped);
    requestAnimationFrame(() => {
      const el = inputRefs.current[clamped];
      if (el) {
        el.focus();
        el.select();
      }
    });
  };

  const commitChars = (nextChars: string[], nextFocusIdx?: number) => {
    const compacted = nextChars.join('').slice(0, 4);
    setRejectionHint(null);
    onChange?.(compacted);
    if (typeof nextFocusIdx === 'number') {
      focusBox(nextFocusIdx);
    }
  };

  const handleCharInput = (slotIdx: number, rawInput: string) => {
    if (isLocked) return;
    const cleaned = rawInput.replace(/\s+/g, '').replace(/\./g, ',');
    if (!cleaned) {
      // Deletion via mobile virtual keyboard
      const next = [...chars];
      next.splice(slotIdx, 1);
      commitChars(next, Math.max(0, slotIdx));
      return;
    }

    // If user typed/pasted multiple chars at once
    if (cleaned.length > 1) {
      // If typing on an already-filled box, browser gives old+new (2 chars)
      const prevChar = chars[slotIdx];
      if (cleaned.length === 2 && prevChar && (cleaned[0] === prevChar || cleaned[1] === prevChar)) {
        const typed = cleaned[0] === prevChar ? cleaned[1] : cleaned[0];
        applySingleChar(slotIdx, typed);
        return;
      }
      const pasted = sanitizeA50Paste(cleaned);
      commitChars(pasted.split(''), Math.min(3, pasted.length));
      return;
    }

    applySingleChar(slotIdx, cleaned);
  };

  const applySingleChar = (slotIdx: number, ch: string) => {
    const effectiveIdx = Math.min(slotIdx, normalizedRaw.length);
    const check = canInsertCharAt(chars, effectiveIdx, ch);
    if (!check.ok) {
      setRejectionHint(check.reason || 'Ký tự không hợp lệ cho ô này.');
      return;
    }
    const next = [...chars];
    next[effectiveIdx] = ch;
    commitChars(next, Math.min(3, effectiveIdx + 1));
  };

  const handleKeyDown = (slotIdx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (isLocked) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focusBox(slotIdx - 1);
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      focusBox(Math.min(normalizedRaw.length, slotIdx + 1));
      return;
    }
    if (e.key === 'Backspace') {
      e.preventDefault();
      const next = [...chars];
      if (next[slotIdx]) {
        next.splice(slotIdx, 1);
        commitChars(next, slotIdx);
      } else if (slotIdx > 0) {
        next.splice(slotIdx - 1, 1);
        commitChars(next, slotIdx - 1);
      }
      return;
    }
    if (e.key === 'Delete') {
      e.preventDefault();
      if (chars[slotIdx]) {
        const next = [...chars];
        next.splice(slotIdx, 1);
        commitChars(next, slotIdx);
      }
      return;
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    if (isLocked) return;
    e.preventDefault();
    const pasted = sanitizeA50Paste(e.clipboardData.getData('text') || '');
    commitChars(pasted.split(''), Math.min(3, pasted.length));
  };

  const handleQuickMinus = () => {
    if (isLocked) return;
    if (normalizedRaw.startsWith('-')) {
      const stripped = normalizedRaw.slice(1);
      commitChars(stripped.split(''), Math.min(3, stripped.length));
      return;
    }
    const nextStr = `-${normalizedRaw}`.slice(0, 4);
    commitChars(nextStr.split(''), Math.min(3, nextStr.length));
  };

  const handleQuickComma = () => {
    if (isLocked) return;
    const targetIdx = Math.min(3, Math.max(activeIndex, normalizedRaw.length));
    const check = canInsertCharAt(chars, targetIdx, ',');
    if (!check.ok) {
      setRejectionHint(check.reason || 'Không thể đặt dấu phẩy tại vị trí này.');
      return;
    }
    const next = [...chars];
    next[targetIdx] = ',';
    commitChars(next, Math.min(3, targetIdx + 1));
  };

  const handleQuickBackspace = () => {
    if (isLocked || normalizedRaw.length === 0) return;
    const nextStr = normalizedRaw.slice(0, -1);
    commitChars(nextStr.split(''), Math.max(0, nextStr.length));
  };

  const sizeClass =
    size === 'sm'
      ? 'h-9 w-9 text-base rounded-lg'
      : size === 'lg'
      ? 'h-14 w-14 text-2xl rounded-xl'
      : 'h-12 w-12 text-xl rounded-xl';

  const statusBoxClass = (hasVal: boolean) => {
    if (status === 'correct') {
      return 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-200';
    }
    if (status === 'wrong') {
      return 'border-rose-500 bg-rose-50 text-rose-900 dark:border-rose-600 dark:bg-rose-950/50 dark:text-rose-200';
    }
    if (hasVal) {
      return 'border-accent-500 bg-accent-50/40 text-ink dark:border-accent-500 dark:bg-accent-950/35';
    }
    return 'border-line-strong bg-surface text-ink';
  };

  return (
    <div className={`space-y-2 ${className}`}>
      {label && <p className="text-xs font-medium text-ink-secondary">{label}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex items-center gap-2" role="group" aria-label="Ô điền đáp án chuẩn A50 (4 ký tự)">
          {[0, 1, 2, 3].map((idx) => {
            const ch = chars[idx];
            if (isLocked) {
              return (
                <div
                  key={idx}
                  className={`flex items-center justify-center border-2 font-mono font-bold tabular-nums select-none ${sizeClass} ${statusBoxClass(Boolean(ch))}`}
                >
                  {ch || <span className="text-ink-muted/35">_</span>}
                </div>
              );
            }
            return (
              <input
                key={idx}
                ref={(el) => {
                  inputRefs.current[idx] = el;
                }}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                spellCheck={false}
                maxLength={2}
                value={ch}
                aria-label={`Ký tự thứ ${idx + 1} trên 4`}
                placeholder="_"
                onFocus={() => {
                  if (idx > normalizedRaw.length) {
                    focusBox(normalizedRaw.length);
                  } else {
                    setActiveIndex(idx);
                  }
                }}
                onChange={(e) => handleCharInput(idx, e.target.value)}
                onKeyDown={(e) => handleKeyDown(idx, e)}
                onPaste={handlePaste}
                className={`border-2 text-center font-mono font-bold tabular-nums transition-colors placeholder:text-ink-muted/35 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-500/25 ${sizeClass} ${statusBoxClass(Boolean(ch))}`}
              />
            );
          })}
        </div>

        {unit && <span className="text-sm font-medium text-ink-secondary">{unit}</span>}

        {displayQuickKeys && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleQuickMinus}
              title="Thêm/Bỏ dấu trừ ở ô đầu"
              className="flex h-10 min-w-[40px] items-center justify-center rounded-lg border border-line bg-surface-muted px-2.5 font-mono text-base font-bold text-ink hover:border-accent-500 hover:bg-accent-50 dark:hover:bg-accent-950/40"
            >
              −
            </button>
            <button
              type="button"
              onClick={handleQuickComma}
              title="Chèn dấu phẩy thập phân"
              className="flex h-10 min-w-[40px] items-center justify-center rounded-lg border border-line bg-surface-muted px-2.5 font-mono text-base font-bold text-ink hover:border-accent-500 hover:bg-accent-50 dark:hover:bg-accent-950/40"
            >
              ,
            </button>
            <button
              type="button"
              onClick={handleQuickBackspace}
              disabled={normalizedRaw.length === 0}
              title="Xóa ký tự cuối"
              className="flex h-10 min-w-[40px] items-center justify-center rounded-lg border border-line bg-surface-muted px-2.5 text-ink hover:border-rose-400 hover:text-rose-600 disabled:opacity-40"
            >
              <Delete className="h-4 w-4" />
            </button>
            {normalizedRaw.length > 0 && (
              <button
                type="button"
                onClick={() => commitChars([], 0)}
                title="Xóa toàn bộ"
                className="flex h-10 items-center justify-center rounded-lg border border-line bg-surface px-2 text-xs text-ink-muted hover:text-rose-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {showValidation && !isLocked && (
        <div className="min-h-[18px] text-xs">
          {rejectionHint ? (
            <p className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{rejectionHint}</span>
            </p>
          ) : !validation.valid && validation.error ? (
            <p className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{validation.error}</span>
            </p>
          ) : normalizedRaw ? (
            <p className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>
                Đáp án hợp lệ chuẩn A50: <strong className="font-mono">{validation.normalized}</strong>
              </span>
            </p>
          ) : (
            <p className="text-ink-muted">
              Nhập tối đa 4 ký tự gồm chữ số (0–9), dấu trừ (−) ở ô đầu, hoặc dấu phẩy (,). Dấu chấm (.) tự chuyển thành (,).
            </p>
          )}
        </div>
      )}
    </div>
  );
}
