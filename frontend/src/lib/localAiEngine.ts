/**
 * Hardware-Aware Transparent Local AI Engine.
 * Probes WebGPU, RAM (deviceMemory), CPU cores, and storage quota safely without crashing weak devices.
 * Provides 3 user-selectable execution modes (`auto` | `local` | `cloud`) and fast offline study helpers
 * with automatic graceful fallback to Cloud SSE endpoints.
 */

import { ocrFixStream } from './api';
import { getInstalledPackMeta } from './localAssetCache';
import type { CognitiveLevel } from '@/types';

export type LocalAiMode = 'auto' | 'local' | 'cloud';
export type HardwareTier = 'high' | 'standard' | 'light';
export type ExecutionRoute = 'tier0_local' | 'tier1_local_pack' | 'tier2_cloud_sse';

const MODE_STORAGE_KEY = 'ml_local_ai_mode_v1';

export interface DeviceHardwareProfile {
  hasWebGpu: boolean;
  gpuAdapterName: string | null;
  deviceMemoryGb: number | null;
  cpuCores: number;
  storageQuotaMb: number | null;
  tier: HardwareTier;
  summaryVi: string;
  recommendedMode: LocalAiMode;
}

interface NavigatorExtended {
  gpu?: {
    requestAdapter?: () => Promise<{ name?: string; info?: { description?: string; vendor?: string } } | null>;
  };
  deviceMemory?: number;
  hardwareConcurrency?: number;
  storage?: StorageManager;
}

let cachedModeMem: LocalAiMode = 'auto';

export function getLocalAiMode(): LocalAiMode {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(MODE_STORAGE_KEY);
      if (raw === 'auto' || raw === 'local' || raw === 'cloud') {
        cachedModeMem = raw;
        return raw;
      }
    }
  } catch {
    // ignore storage errors
  }
  return cachedModeMem;
}

export function setLocalAiMode(mode: LocalAiMode): void {
  cachedModeMem = mode;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MODE_STORAGE_KEY, mode);
    }
  } catch {
    // ignore
  }
}

/**
 * Safely probes device hardware capabilities (WebGPU, RAM, CPU cores, storage estimate).
 * Guaranteed never to throw on legacy browsers, restricted contexts, or low-RAM phones.
 */
export async function probeDeviceHardware(
  overrideNav?: Partial<{
    hasWebGpu: boolean;
    gpuAdapterName: string | null;
    deviceMemoryGb: number | null;
    cpuCores: number;
    storageQuotaMb: number | null;
  }>
): Promise<DeviceHardwareProfile> {
  const nav = (typeof navigator !== 'undefined' ? navigator : {}) as NavigatorExtended;

  let hasWebGpu = overrideNav?.hasWebGpu ?? false;
  let gpuAdapterName: string | null = overrideNav?.gpuAdapterName ?? null;
  if (overrideNav?.hasWebGpu === undefined && nav.gpu?.requestAdapter) {
    try {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) {
        hasWebGpu = true;
        gpuAdapterName = adapter.info?.description || adapter.info?.vendor || adapter.name || 'GPU tăng tốc';
      }
    } catch {
      hasWebGpu = false;
    }
  }

  const deviceMemoryGb =
    overrideNav?.deviceMemoryGb !== undefined
      ? overrideNav.deviceMemoryGb
      : typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory)
      ? nav.deviceMemory
      : null;

  const cpuCores =
    overrideNav?.cpuCores !== undefined
      ? overrideNav.cpuCores
      : typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency > 0
      ? nav.hardwareConcurrency
      : 4;

  let storageQuotaMb: number | null = overrideNav?.storageQuotaMb ?? null;
  if (storageQuotaMb === null && nav.storage?.estimate) {
    try {
      const est = await nav.storage.estimate();
      if (typeof est.quota === 'number' && est.quota > 0) {
        storageQuotaMb = Math.round(est.quota / (1024 * 1024));
      }
    } catch {
      storageQuotaMb = null;
    }
  }

  let tier: HardwareTier = 'standard';
  if ((deviceMemoryGb !== null && deviceMemoryGb <= 2) || cpuCores <= 2) {
    tier = 'light';
  } else if (hasWebGpu && (deviceMemoryGb === null || deviceMemoryGb >= 8) && cpuCores >= 6) {
    tier = 'high';
  }

  const summaryVi =
    tier === 'high'
      ? 'Thiết bị cấu hình mạnh — Sẵn sàng tách đề, nhận diện ảnh & hỗ trợ cục bộ mượt mà.'
      : tier === 'standard'
      ? 'Thiết bị phổ thông — Tự động cân bằng xử lý cục bộ nhanh và AI Đám mây khi cần suy luận sâu.'
      : 'Thiết bị cấu hình nhẹ — Tự động tối ưu bộ nhớ, ưu tiên tách đề nhanh & AI Đám mây để tránh giật lag.';

  const recommendedMode: LocalAiMode = tier === 'light' ? 'cloud' : 'auto';

  return {
    hasWebGpu,
    gpuAdapterName,
    deviceMemoryGb,
    cpuCores,
    storageQuotaMb,
    tier,
    summaryVi,
    recommendedMode,
  };
}

/**
 * Decides the safest execution route for a task based on user mode, hardware tier,
 * network connectivity, and whether optional local packs are installed.
 */
export function resolveExecutionRoute(
  task: 'parse' | 'ocr_fix' | 'deep_explain' | 'bloom_tag' | 'summary',
  hardware: Pick<DeviceHardwareProfile, 'tier'>,
  mode: LocalAiMode = getLocalAiMode(),
  isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true
): ExecutionRoute {
  // Deterministic AST parsing & Bloom classification always run at Tier 0 locally (<20ms)
  if (task === 'parse' || task === 'bloom_tag') return 'tier0_local';

  // Offline always stays local gracefully
  if (!isOnline) {
    return getInstalledPackMeta('offline_study_pack') ? 'tier1_local_pack' : 'tier0_local';
  }

  if (mode === 'cloud') return 'tier2_cloud_sse';

  if (mode === 'local') {
    // Deep explanation still uses Cloud SSE when online unless offline, while OCR-fix/summary stay local
    if (task === 'deep_explain') return 'tier2_cloud_sse';
    return hardware.tier === 'light' ? 'tier0_local' : 'tier1_local_pack';
  }

  // 'auto' mode: constrained devices offload heavy OCR cleanup & deep reasoning to Cloud SSE
  if (task === 'deep_explain') return 'tier2_cloud_sse';
  if (task === 'ocr_fix') {
    return hardware.tier === 'light' ? 'tier2_cloud_sse' : 'tier1_local_pack';
  }
  return 'tier0_local';
}

// ============================================================
// Fast Offline Helpers (Zero-Crash Deterministic Rules)
// ============================================================

const COMMON_CHEM_FORMULAS = /\b(H2O|CO2|SO2|SO3|NO2|NH3|CH4|C2H5OH|HCl|HNO3|H2SO4|H3PO4|NaOH|KOH|Ca\(OH\)2|NaCl|CaCO3|Fe2O3|Fe3O4|CuSO4|AgNO3|BaSO4|KMnO4|K2Cr2O7)\b/g;

/**
 * Cleans noisy OCR output locally while preserving question numbering, option prefixes,
 * Vietnamese diacritics, and math/chemistry notation.
 */
export function normalizeOcrTextLocal(rawText: string, subjectHint = ''): string {
  if (!rawText) return '';
  let text = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ')
    // Normalize common OCR misreads of question headers ("Cầu 1:", "Càu 1.")
    .replace(/(^|\n)\s*C[âàáảãầấẩẫậăằắẳẵặuư][uư]\s*(\d{1,3})\s*([.:)])/gim, '$1Câu $2$3')
    // Normalize Part headers
    .replace(/(^|\n)\s*PH[ÂẦÁA]N\s+(I{1,3}|IV)\b/gim, '$1PHẦN $2')
    // Normalize math symbols often mangled by OCR
    .replace(/<=|≤/g, '\\le ')
    .replace(/>=|≥/g, '\\ge ')
    .replace(/!=|≠/g, '\\ne ')
    .replace(/±/g, '\\pm ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // Wrap obvious chemistry formulas cleanly when subject looks like Chemistry
  if (/hóa|hoa|chem/i.test(subjectHint)) {
    text = text.replace(COMMON_CHEM_FORMULAS, (formula) => {
      const formatted = formula.replace(/(\d+)/g, '_$1');
      return `$\\mathrm{${formatted}}$`;
    });
  }

  return text;
}

/**
 * Classifies a Vietnamese question into GDPT 2018 Bloom cognitive levels offline.
 */
export function suggestBloomLevelLocal(
  content: string,
  questionType: string = 'MCQ_SINGLE'
): CognitiveLevel {
  const lower = (content || '').toLowerCase();
  if (
    /cực trị|giá trị lớn nhất|giá trị nhỏ nhất|tham số m|biện luận|chứng minh rằng|tối ưu|tổng quát|mọi giá trị|có bao nhiêu giá trị nguyên/.test(
      lower
    )
  ) {
    return 'HIGH_APPLY';
  }
  if (
    /tính |tìm |giải phương trình|xác định giá trị|viết phương trình|tính diện tích|tính thể tích|xác suất|cường độ|hiệu suất|phản ứng hoàn toàn/.test(
      lower
    ) ||
    questionType === 'SHORT_ANSWER' ||
    questionType === 'ESSAY'
  ) {
    return 'APPLY';
  }
  if (
    /phát biểu nào.*đúng|phát biểu nào.*sai|định nghĩa|khái niệm|đơn vị đo|công thức nào|ký hiệu|thuộc loại|là gì|nào sau đây là/.test(
      lower
    )
  ) {
    return 'REMEMBER';
  }
  return 'UNDERSTAND';
}

/**
 * Generates a concise bulleted study summary from raw document text offline.
 */
export function generateStudySummaryLocal(text: string, maxPoints = 6): string[] {
  const sentences = (text || '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25 && s.length <= 260 && !/^[A-D]\.\s/.test(s));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of sentences) {
    const key = s.toLowerCase().slice(0, 40);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= maxPoints) break;
  }
  return out;
}

/**
 * Generates quick study flashcards from extracted questions offline.
 */
export function generateFlashcardsLocal(
  questions: Array<{ content: string; options?: string[]; correct_index?: number | null; explanation?: string; accepted_answers?: string[] }>
): Array<{ front: string; back: string }> {
  return questions
    .filter((q) => q.content && q.content.trim().length > 0)
    .map((q) => {
      let answer = '';
      if (typeof q.correct_index === 'number' && q.options?.[q.correct_index]) {
        answer = `${String.fromCharCode(65 + q.correct_index)}. ${q.options[q.correct_index]}`;
      } else if (q.accepted_answers?.length) {
        answer = q.accepted_answers.join(' / ');
      }
      const back = [answer, q.explanation].filter(Boolean).join('\n\n') || 'Xem lại lý thuyết liên quan.';
      return { front: q.content.trim(), back };
    });
}

/**
 * Smart OCR text normalizer: runs instant local cleanup first, then optionally streams
 * Cloud SSE LaTeX/OCR repair when route resolves to `tier2_cloud_sse` (with safe fallback).
 */
export async function normalizeOcrTextSmart(
  rawText: string,
  options: {
    subject?: string;
    isTwoColumn?: boolean;
    deep?: boolean;
    hardware?: Pick<DeviceHardwareProfile, 'tier'>;
    mode?: LocalAiMode;
  } = {},
  onDelta?: (partialText: string) => void,
  signal?: AbortSignal
): Promise<{ text: string; route: ExecutionRoute }> {
  const localCleaned = normalizeOcrTextLocal(rawText, options.subject || '');
  const hw = options.hardware || { tier: 'standard' as HardwareTier };
  const route = resolveExecutionRoute('ocr_fix', hw, options.mode);

  if (route !== 'tier2_cloud_sse' || !localCleaned.trim()) {
    return { text: localCleaned, route };
  }

  let acc = '';
  let finalDoneText = '';
  try {
    await ocrFixStream(
      {
        text: localCleaned,
        subject: options.subject,
        is_two_column: options.isTwoColumn,
        deep: options.deep,
      },
      (ev) => {
        try {
          const parsed = JSON.parse(ev.data) as { delta?: string; text?: string };
          if (ev.event === 'chunk' && typeof parsed.delta === 'string') {
            acc += parsed.delta;
            onDelta?.(acc);
          } else if (ev.event === 'done' && typeof parsed.text === 'string' && parsed.text.trim()) {
            finalDoneText = parsed.text.trim();
          }
        } catch {
          // ignore non-JSON frame
        }
      },
      signal
    );
    return { text: finalDoneText || acc || localCleaned, route: 'tier2_cloud_sse' };
  } catch {
    return { text: localCleaned, route: 'tier0_local' };
  }
}
