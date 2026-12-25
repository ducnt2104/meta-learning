import type { Rarity } from './types';
import { inferStyleTagFromText, type Phase2ExpansionItem, type StyleTagId } from './shopTaxonomy';

let cachedExpansion: Phase2ExpansionItem[] | null = null;
let loadPromise: Promise<Phase2ExpansionItem[]> | null = null;
const expansionById = new Map<string, Phase2ExpansionItem>();
const listeners = new Set<() => void>();

const STYLE_PALETTES: Record<StyleTagId, [string, string, string]> = {
  galaxy: ['#312E81', '#7C3AED', '#22D3EE'],
  classic: ['#1E3A8A', '#D97706', '#FDE68A'],
  cyberpunk: ['#090D1F', '#EC4899', '#00F5D4'],
  nature: ['#064E3B', '#10B981', '#A3E635'],
  minimal: ['#334155', '#64748B', '#E2E8F0'],
  anime: ['#831843', '#F472B6', '#38BDF8'],
  ocean: ['#0C4A6E', '#0EA5E9', '#2DD4BF'],
  fire: ['#7F1D1D', '#EF4444', '#FACC15'],
  crystal: ['#164E63', '#67E8F9', '#C084FC'],
  retro: ['#3B0764', '#F97316', '#FDE047'],
};

const DARK_STYLES = new Set<StyleTagId>(['galaxy', 'cyberpunk', 'ocean', 'fire', 'crystal', 'retro']);

function indexExpansionItems(items: Phase2ExpansionItem[]): void {
  expansionById.clear();
  for (const it of items) {
    expansionById.set(it.id, it);
    if (it.id.startsWith('theme:')) {
      expansionById.set(it.id.slice(6), it);
    } else if (it.category === 'themes') {
      expansionById.set(`theme:${it.id}`, it);
    }
  }
}

function notifyListeners(): void {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // isolate subscriber errors
    }
  }
}

export function isPhase2ItemId(id?: string | null): boolean {
  return Boolean(id && id.includes('_p2_'));
}

export function subscribePhase2Expansion(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Lazy-loads the Phase 2 expansion items (478 distinct items bringing Shop to 1,080 total).
 * Keeps the initial app bundle & `shop-catalog` core chunk lean; loads on Shop visit or when a `_p2_` item is rendered.
 */
export async function loadPhase2ExpansionItems(): Promise<Phase2ExpansionItem[]> {
  if (cachedExpansion) return cachedExpansion;
  if (loadPromise) return loadPromise;

  loadPromise = import('./phase2Expansion')
    .then((mod) => {
      cachedExpansion = mod.PHASE2_EXPANSION_ITEMS;
      indexExpansionItems(cachedExpansion);
      notifyListeners();
      return cachedExpansion;
    })
    .catch(() => {
      loadPromise = null;
      return [];
    });
  return loadPromise;
}

export function getCachedPhase2ExpansionItems(): Phase2ExpansionItem[] {
  return cachedExpansion ?? [];
}

/**
 * O(1) lookup for a Phase 2 expansion item by full ID or bare theme ID.
 * If the lazy chunk hasn't loaded yet and `id` is a `_p2_` item, triggers background load automatically.
 */
export function getCachedPhase2ItemById(id?: string | null): Phase2ExpansionItem | undefined {
  if (!id) return undefined;
  const hit = expansionById.get(id) ?? (id.startsWith('theme:') ? expansionById.get(id.slice(6)) : expansionById.get(`theme:${id}`));
  if (hit) return hit;
  if (isPhase2ItemId(id) && !cachedExpansion && !loadPromise) {
    void loadPhase2ExpansionItems();
  }
  return undefined;
}

export interface Phase2VisualMeta {
  id: string;
  name: string;
  colors: [string, string, string];
  style: StyleTagId;
  rarity: Rarity;
  isDark: boolean;
}

function humanizeSlug(id: string): string {
  const bare = id.replace(/^theme:/, '').replace(/^[a-z]+_p2_/, '').replace(/_\d+$/, '');
  return bare
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Returns authoritative visual metadata for any `_p2_` item (uses loaded manifest when ready,
 * or deterministic style-matched palette while the lazy chunk streams in — never falls back to legacy `[0]`).
 */
export function resolvePhase2VisualMeta(id: string): Phase2VisualMeta {
  const loaded = getCachedPhase2ItemById(id);
  if (loaded) {
    return {
      id: loaded.id,
      name: loaded.name,
      colors: loaded.colors,
      style: loaded.style,
      rarity: loaded.rarity,
      isDark: DARK_STYLES.has(loaded.style),
    };
  }
  const style = inferStyleTagFromText(id.replace(/_/g, ' '));
  return {
    id,
    name: humanizeSlug(id) || id,
    colors: STYLE_PALETTES[style] ?? STYLE_PALETTES.classic,
    style,
    rarity: 'rare',
    isDark: DARK_STYLES.has(style),
  };
}
