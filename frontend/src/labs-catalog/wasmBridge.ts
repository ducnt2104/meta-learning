/**
 * Direct low-latency bridge from 2D/3D Lab Engines & Library Search to `wasm-core`
 * (`sim_compute`, `sim_eval_f32`, `search_index_build`, `search_index_query`)
 * with clean zero-crash TypeScript fallbacks when WASM has not loaded yet.
 */

interface WasmLabExports {
  sim_compute?: (engineId: string, paramsJson: string) => string;
  sim_eval_f32?: (engineId: string, paramsJson: string) => Float32Array;
  search_index_build?: (namespace: string, docsJson: string) => string;
  search_index_query?: (namespace: string, query: string, filtersJson: string, limit: number) => string;
}

let cachedMod: WasmLabExports | null = null;
let initPromise: Promise<WasmLabExports | null> | null = null;

export async function ensureLabWasmLoaded(): Promise<WasmLabExports | null> {
  if (cachedMod) return cachedMod;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const modules = import.meta.glob('../wasm-pkg/wasm_core.js');
      const loader = modules['../wasm-pkg/wasm_core.js'];
      if (!loader) return null;
      const mod = (await loader()) as WasmLabExports & { default?: () => Promise<unknown> };
      if (typeof mod.default === 'function') {
        await mod.default();
      }
      cachedMod = mod;
      return mod;
    } catch {
      return null;
    }
  })();

  return initPromise;
}

/** Synchronous fast-path for 60FPS rAF loops once WASM is warmed up. */
export function simEvalF32Sync(
  engineId: string,
  params: Record<string, unknown>,
): Float32Array | null {
  if (!cachedMod?.sim_eval_f32) {
    void ensureLabWasmLoaded();
    return null;
  }
  try {
    const out = cachedMod.sim_eval_f32(engineId, JSON.stringify(params));
    return out && out.length > 0 ? out : null;
  } catch {
    return null;
  }
}

export function simComputeSync<T = Record<string, unknown>>(
  engineId: string,
  params: Record<string, unknown>,
): T | null {
  if (!cachedMod?.sim_compute) {
    void ensureLabWasmLoaded();
    return null;
  }
  try {
    const raw = cachedMod.sim_compute(engineId, JSON.stringify(params));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as T & { error?: string };
    if (parsed && typeof parsed === 'object' && 'error' in parsed && parsed.error) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function buildLabsWasmSearchIndex(docs: unknown[]): Promise<boolean> {
  const mod = await ensureLabWasmLoaded();
  if (!mod?.search_index_build) return false;
  try {
    mod.search_index_build('labs_v3', JSON.stringify(docs));
    return true;
  } catch {
    return false;
  }
}

export function queryLabsWasmSearchIndex(
  query: string,
  filters: { subject?: string; grade?: string; engine_type?: string; difficulty?: string },
  limit = 500,
): { ids: string[]; elapsedUs: number } | null {
  if (!cachedMod?.search_index_query) return null;
  try {
    const raw = cachedMod.search_index_query('labs_v3', query, JSON.stringify(filters), limit);
    const parsed = JSON.parse(raw) as {
      results?: Array<{ id: string }>;
      elapsed_us?: number;
    };
    if (!Array.isArray(parsed.results)) return null;
    return {
      ids: parsed.results.map((r) => r.id),
      elapsedUs: parsed.elapsed_us ?? 0,
    };
  } catch {
    return null;
  }
}
