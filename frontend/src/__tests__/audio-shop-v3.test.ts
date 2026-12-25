import { describe, expect, it } from 'vitest';
import {
  ALL_V3_EXTENSION_ITEMS,
  BGM_PACKS_CATALOG,
  PETS_CATALOG,
  resolvePetEvolutionStage,
} from '@/catalog';
import { validateAudioUriFormat } from '@/contexts/AudioContext';
import { MYSTERY_BOX_TIERS, UTILITY_OFFERS } from '@/components/shop/ShopExtrasPanel';
import { playSfx } from '@/effects/soundEngine';

describe('Audio URI Validator & Security Guardrails', () => {
  it('accepts direct public HTTPS audio streams', () => {
    const mp3 = validateAudioUriFormat('https://cdn.example.com/music/focus-lofi.mp3');
    expect(mp3.valid).toBe(true);
    expect(mp3.isDirectAudio).toBe(true);

    const ogg = validateAudioUriFormat('https://stream.example.org/ambient.ogg?quality=high');
    expect(ogg.valid).toBe(true);
    expect(ogg.isDirectAudio).toBe(true);
  });

  it('rejects private/SSRF hosts and invalid schemes', () => {
    expect(validateAudioUriFormat('http://127.0.0.1:8080/a.mp3').valid).toBe(false);
    expect(validateAudioUriFormat('http://localhost/audio.wav').valid).toBe(false);
    expect(validateAudioUriFormat('http://192.168.1.5/test.mp3').valid).toBe(false);
    expect(validateAudioUriFormat('http://10.0.0.1/internal.mp3').valid).toBe(false);
    expect(validateAudioUriFormat('http://169.254.169.254/latest/meta-data').valid).toBe(false);
    expect(validateAudioUriFormat('file:///etc/passwd').valid).toBe(false);
    expect(validateAudioUriFormat('javascript:alert(1)').valid).toBe(false);
    expect(validateAudioUriFormat('').valid).toBe(false);
  });

  it('marks non-direct public URLs as proxy-eligible', () => {
    const ext = validateAudioUriFormat('https://soundcloud.com/artist/focus-mix');
    expect(ext.valid).toBe(true);
    expect(ext.isDirectAudio).toBe(false);
  });
});

describe('SFX, Focus BGM, Study Pet & Shop v3.0 Extras Contracts', () => {
  it('triggers all semantic SFX events safely in headless test env', () => {
    const events = ['click', 'correct', 'wrong', 'quest', 'gift', 'levelup', 'coin', 'unlock'] as const;
    for (const ev of events) {
      expect(() => playSfx(ev)).not.toThrow();
    }
  });

  it('provides 12 Focus BGM soundscapes with valid parameters', () => {
    expect(BGM_PACKS_CATALOG).toHaveLength(12);
    expect(BGM_PACKS_CATALOG.filter((p) => p.price === 0).length).toBeGreaterThanOrEqual(3);
    for (const pack of BGM_PACKS_CATALOG) {
      expect(pack.config.bpm).toBeGreaterThanOrEqual(40);
      expect(pack.config.rootFreq).toBeGreaterThan(80);
      expect(pack.config.scaleRatios.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('resolves 4-stage Study Pet evolution monotonically for every pet', () => {
    expect(PETS_CATALOG).toHaveLength(10);
    for (const pet of PETS_CATALOG) {
      const s1 = resolvePetEvolutionStage(0, pet);
      const s2 = resolvePetEvolutionStage(200, pet);
      const s3 = resolvePetEvolutionStage(600, pet);
      const s4 = resolvePetEvolutionStage(1500, pet);
      expect([s1.stage, s2.stage, s3.stage, s4.stage]).toEqual([1, 2, 3, 4]);
    }
  });

  it('defines valid Mystery Box pity tiers, utility offers, and v3 extension catalog counts', () => {
    expect(MYSTERY_BOX_TIERS).toHaveLength(3);
    for (const tier of MYSTERY_BOX_TIERS) {
      expect(tier.price).toBeGreaterThan(0);
      expect(tier.pityThreshold).toBeGreaterThan(0);
    }
    expect(UTILITY_OFFERS.map((u) => u.id)).toEqual([
      'streak_freeze',
      'arena_ticket',
      'double_mlc_24h',
      'ai_pro_pack',
      'extra_playlist_slots',
    ]);
    expect(ALL_V3_EXTENSION_ITEMS.length).toBe(62);
  });
});
