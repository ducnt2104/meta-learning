import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { BGM_PACKS_CATALOG, getBgmPackById } from '@/catalog';
import { focusBgmEngine } from '@/effects/bgmEngine';
import {
  ensureAudioUnlocked,
  playSfx as triggerSoundEngineSfx,
  setSoundMasterVolume,
  setSoundMuted as setEngineSoundMuted,
  type SfxEventName,
} from '@/effects/soundEngine';
import { api, getAuthToken } from '@/lib/api';

export const AUDIO_PREFS_STORAGE_KEY = 'metalearn_audio_prefs_v3';
export const DEFAULT_MAX_PLAYLISTS = 3;

export type AudioSourceMode = 'bgm' | 'custom_uri';
export type RepeatMode = 'none' | 'one' | 'all';

export interface CustomAudioTrack {
  id: string;
  title: string;
  artist?: string;
  url: string;
  resolvedUrl?: string;
  durationSec?: number;
  sourceKind: 'direct' | 'proxy' | 'radio';
  addedAt: string;
}

export interface AudioPlaylist {
  id: string;
  name: string;
  tracks: CustomAudioTrack[];
  createdAt: string;
}

export interface AudioPrefsSnapshot {
  bgmVolume: number;
  sfxVolume: number;
  voiceVolume: number;
  bgmMuted: boolean;
  sfxMuted: boolean;
  voiceMuted: boolean;
  activeBgmPackId: string;
  sourceMode: AudioSourceMode;
  repeatMode: RepeatMode;
  shuffle: boolean;
  maxPlaylists: number;
  playlists: AudioPlaylist[];
  activePlaylistId: string;
  activeTrackId: string | null;
}

export interface ResolvedAudioUriResult {
  ok: boolean;
  streamUrl?: string;
  title?: string;
  artist?: string;
  durationSec?: number;
  sourceKind?: 'direct' | 'proxy' | 'radio';
  error?: string;
}

export interface AudioContextValue {
  // Independent 3-channel volume & mute controls
  bgmVolume: number;
  sfxVolume: number;
  voiceVolume: number;
  bgmMuted: boolean;
  sfxMuted: boolean;
  voiceMuted: boolean;
  setBgmVolume: (vol: number) => void;
  setSfxVolume: (vol: number) => void;
  setVoiceVolume: (vol: number) => void;
  setBgmMuted: (muted: boolean) => void;
  setSfxMuted: (muted: boolean) => void;
  setVoiceMuted: (muted: boolean) => void;

  // Global transport & active source
  sourceMode: AudioSourceMode;
  isPlaying: boolean;
  isLoadingStream: boolean;
  activeBgmPackId: string;
  activeTrack: CustomAudioTrack | null;
  currentTimeSec: number;
  durationSec: number;
  repeatMode: RepeatMode;
  shuffle: boolean;
  errorMessage: string | null;

  playBgm: (packId?: string) => void;
  pauseAudio: () => void;
  togglePlay: () => void;
  seekTo: (seconds: number) => void;
  setRepeatMode: (mode: RepeatMode) => void;
  toggleShuffle: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  clearError: () => void;
  fallbackToBgm: () => void;

  // Custom Audio URI Streamer & Personal Playlists
  playlists: AudioPlaylist[];
  activePlaylistId: string;
  activeTrackId: string | null;
  maxPlaylists: number;
  setActivePlaylistId: (id: string) => void;
  createPlaylist: (name: string) => { ok: boolean; playlist?: AudioPlaylist; error?: string };
  renamePlaylist: (playlistId: string, name: string) => void;
  deletePlaylist: (playlistId: string) => void;
  addTrackToPlaylist: (
    playlistId: string,
    track: Omit<CustomAudioTrack, 'id' | 'addedAt'>,
  ) => CustomAudioTrack | null;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  playTrack: (playlistId: string, trackId: string) => Promise<boolean>;
  resolveCustomUri: (rawUrl: string) => Promise<ResolvedAudioUriResult>;
  expandPlaylistSlots: (extraSlots: number) => void;

  // SFX & Voice (Web Speech / IPA)
  playSfx: (event: SfxEventName, packId?: string) => void;
  speakVoice: (text: string, lang?: string) => boolean;
  stopVoice: () => void;
  voiceSpeaking: boolean;
}

const DIRECT_AUDIO_EXT_RE = /\.(mp3|ogg|oga|m4a|wav|aac|flac|opus|webm)(\?.*)?$/i;
const BLOCKED_HOST_RE =
  /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0|\[::1\]|172\.(1[6-9]|2\d|3[0-1])\.)/i;

export function validateAudioUriFormat(rawUrl: string): {
  valid: boolean;
  normalized?: string;
  isDirectAudio?: boolean;
  error?: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Vui lòng nhập đường dẫn âm thanh hợp lệ.' };
  }
  if (trimmed.length > 1024) {
    return { valid: false, error: 'Đường dẫn quá dài (tối đa 1024 ký tự).' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Đường dẫn không đúng định dạng URL (cần bắt đầu bằng https://).' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, error: 'Chỉ hỗ trợ giao thức http:// hoặc https://.' };
  }
  if (BLOCKED_HOST_RE.test(parsed.hostname)) {
    return { valid: false, error: 'Không hỗ trợ địa chỉ nội bộ vì lý do bảo mật.' };
  }
  const isDirectAudio = DIRECT_AUDIO_EXT_RE.test(parsed.pathname + parsed.search);
  return { valid: true, normalized: parsed.toString(), isDirectAudio };
}

function createDefaultPrefs(): AudioPrefsSnapshot {
  const defaultPlaylist: AudioPlaylist = {
    id: 'pl_focus_default',
    name: 'Nhạc học tập của tôi',
    tracks: [],
    createdAt: new Date().toISOString(),
  };
  return {
    bgmVolume: 0.35,
    sfxVolume: 0.45,
    voiceVolume: 0.85,
    bgmMuted: false,
    sfxMuted: false,
    voiceMuted: false,
    activeBgmPackId: BGM_PACKS_CATALOG[2]?.id ?? BGM_PACKS_CATALOG[0]?.id ?? 'bgm_lofi_hoc_tap',
    sourceMode: 'bgm',
    repeatMode: 'all',
    shuffle: false,
    maxPlaylists: DEFAULT_MAX_PLAYLISTS,
    playlists: [defaultPlaylist],
    activePlaylistId: defaultPlaylist.id,
    activeTrackId: null,
  };
}

function loadSavedPrefs(): AudioPrefsSnapshot {
  const fallback = createDefaultPrefs();
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(AUDIO_PREFS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AudioPrefsSnapshot>;
    const playlists =
      Array.isArray(parsed.playlists) && parsed.playlists.length > 0
        ? parsed.playlists
        : fallback.playlists;
    const activePlaylistId = playlists.some((p) => p.id === parsed.activePlaylistId)
      ? (parsed.activePlaylistId as string)
      : playlists[0].id;
    return {
      bgmVolume: clamp01(parsed.bgmVolume, fallback.bgmVolume),
      sfxVolume: clamp01(parsed.sfxVolume, fallback.sfxVolume),
      voiceVolume: clamp01(parsed.voiceVolume, fallback.voiceVolume),
      bgmMuted: Boolean(parsed.bgmMuted),
      sfxMuted: Boolean(parsed.sfxMuted),
      voiceMuted: Boolean(parsed.voiceMuted),
      activeBgmPackId:
        parsed.activeBgmPackId && getBgmPackById(parsed.activeBgmPackId)
          ? parsed.activeBgmPackId
          : fallback.activeBgmPackId,
      sourceMode: parsed.sourceMode === 'custom_uri' ? 'custom_uri' : 'bgm',
      repeatMode:
        parsed.repeatMode === 'none' || parsed.repeatMode === 'one' || parsed.repeatMode === 'all'
          ? parsed.repeatMode
          : 'all',
      shuffle: Boolean(parsed.shuffle),
      maxPlaylists: Math.max(DEFAULT_MAX_PLAYLISTS, Number(parsed.maxPlaylists) || DEFAULT_MAX_PLAYLISTS),
      playlists,
      activePlaylistId,
      activeTrackId: typeof parsed.activeTrackId === 'string' ? parsed.activeTrackId : null,
    };
  } catch {
    return fallback;
  }
}

function clamp01(val: unknown, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

function inferTitleFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const seg = parsed.pathname.split('/').filter(Boolean).pop();
    if (seg) {
      return decodeURIComponent(seg).replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_]+/g, ' ').trim() || parsed.hostname;
    }
    return parsed.hostname;
  } catch {
    return 'Âm thanh tùy chỉnh';
  }
}

const AudioContextReact = createContext<AudioContextValue | null>(null);

export const AudioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [prefs, setPrefs] = useState<AudioPrefsSnapshot>(loadSavedPrefs);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingStream, setIsLoadingStream] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [voiceSpeaking, setVoiceSpeaking] = useState(false);

  const htmlAudioRef = useRef<HTMLAudioElement | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  // Ensure Web Audio unlocks on first user gesture
  useEffect(() => {
    ensureAudioUnlocked();
  }, []);

  // Sync SFX volume & mute to soundEngine
  useEffect(() => {
    setSoundMasterVolume(prefs.sfxVolume);
    setEngineSoundMuted(prefs.sfxMuted);
  }, [prefs.sfxVolume, prefs.sfxMuted]);

  // Sync BGM & HTMLAudio volume + mute
  useEffect(() => {
    focusBgmEngine.setVolume(prefs.bgmVolume);
    focusBgmEngine.setMuted(prefs.bgmMuted);
    if (htmlAudioRef.current) {
      htmlAudioRef.current.volume = prefs.bgmMuted ? 0 : prefs.bgmVolume;
      htmlAudioRef.current.muted = prefs.bgmMuted;
    }
  }, [prefs.bgmVolume, prefs.bgmMuted]);

  // Persist locally + debounced sync to backend when authenticated
  useEffect(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(AUDIO_PREFS_STORAGE_KEY, JSON.stringify(prefs));
      }
    } catch {
      // ignore storage quota errors
    }

    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
    }
    if (typeof window !== 'undefined' && getAuthToken()) {
      syncTimerRef.current = window.setTimeout(() => {
        api
          .put('/api/economy/audio-prefs', {
            bgm_volume: prefs.bgmVolume,
            sfx_volume: prefs.sfxVolume,
            voice_volume: prefs.voiceVolume,
            bgm_muted: prefs.bgmMuted,
            sfx_muted: prefs.sfxMuted,
            voice_muted: prefs.voiceMuted,
            active_bgm_pack: prefs.activeBgmPackId,
            max_playlists: prefs.maxPlaylists,
            playlists: prefs.playlists.map((pl) => ({
              id: pl.id,
              name: pl.name,
              tracks: pl.tracks.map((tr) => ({
                id: tr.id,
                title: tr.title,
                artist: tr.artist ?? '',
                url: tr.url,
                source_kind: tr.sourceKind,
              })),
            })),
          })
          .catch(() => {
            // Keep local persistence intact if backend endpoint unavailable or offline
          });
      }, 1200);
    }
    return () => {
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, [prefs]);

  const activePlaylist = useMemo(
    () => prefs.playlists.find((p) => p.id === prefs.activePlaylistId) ?? prefs.playlists[0],
    [prefs.playlists, prefs.activePlaylistId],
  );

  const activeTrack = useMemo(() => {
    if (!activePlaylist || !prefs.activeTrackId) return null;
    return activePlaylist.tracks.find((t) => t.id === prefs.activeTrackId) ?? null;
  }, [activePlaylist, prefs.activeTrackId]);

  const stopHtmlAudio = useCallback(() => {
    const el = htmlAudioRef.current;
    if (!el) return;
    try {
      el.pause();
    } catch {
      // ignore
    }
  }, []);

  const playBgm = useCallback(
    (packId?: string) => {
      const targetId = packId && getBgmPackById(packId) ? packId : prefsRef.current.activeBgmPackId;
      stopHtmlAudio();
      setErrorMessage(null);
      setIsLoadingStream(false);
      setPrefs((prev) => ({
        ...prev,
        activeBgmPackId: targetId,
        sourceMode: 'bgm',
      }));
      const started = focusBgmEngine.start(targetId);
      setIsPlaying(started);
    },
    [stopHtmlAudio],
  );

  const pauseAudio = useCallback(() => {
    focusBgmEngine.stop(0.25);
    stopHtmlAudio();
    setIsPlaying(false);
    setIsLoadingStream(false);
  }, [stopHtmlAudio]);

  const resolveCustomUri = useCallback(async (rawUrl: string): Promise<ResolvedAudioUriResult> => {
    const check = validateAudioUriFormat(rawUrl);
    if (!check.valid || !check.normalized) {
      return { ok: false, error: check.error || 'Đường dẫn âm thanh không hợp lệ.' };
    }

    // Attempt backend resolver first (handles proxy streaming, Range headers, CORS & SSRF checks)
    try {
      const res = await api.post<{
        stream_url?: string;
        proxy_url?: string;
        token?: string;
        title?: string;
        artist?: string;
        duration_sec?: number;
        source_kind?: 'direct' | 'proxy' | 'radio';
      }>('/api/audio/resolve', { url: check.normalized });

      const resolvedStream =
        res.proxy_url ||
        (res.token ? `/api/audio/proxy?token=${encodeURIComponent(res.token)}` : undefined) ||
        res.stream_url;

      if (resolvedStream) {
        return {
          ok: true,
          streamUrl: resolvedStream,
          title: res.title || inferTitleFromUrl(check.normalized),
          artist: res.artist,
          durationSec: res.duration_sec,
          sourceKind: res.source_kind || (res.token ? 'proxy' : 'direct'),
        };
      }
    } catch (err) {
      // If backend explicitly rejected for security/unsupported URL, surface message unless direct audio works
      if (!check.isDirectAudio) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Không thể giải mã liên kết này. Hãy dùng link âm thanh trực tiếp (.mp3, .ogg, .m4a, .wav) hoặc chuyển sang nhạc nền tích hợp.';
        return { ok: false, error: msg };
      }
    }

    // Direct audio URL fallback (e.g. guest mode or direct CORS-enabled MP3/OGG/WAV/M4A stream)
    if (check.isDirectAudio) {
      return {
        ok: true,
        streamUrl: check.normalized,
        title: inferTitleFromUrl(check.normalized),
        sourceKind: 'direct',
      };
    }

    return {
      ok: false,
      error: 'Liên kết không chứa luồng âm thanh trực tiếp. Bạn có thể chuyển sang Nhạc nền Tập trung tích hợp.',
    };
  }, []);

  const ensureHtmlAudio = useCallback((): HTMLAudioElement | null => {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!htmlAudioRef.current) {
      const el = new Audio();
      el.preload = 'metadata';
      el.crossOrigin = 'anonymous';
      el.volume = prefsRef.current.bgmMuted ? 0 : prefsRef.current.bgmVolume;
      el.muted = prefsRef.current.bgmMuted;
      htmlAudioRef.current = el;
    }
    return htmlAudioRef.current;
  }, []);

  const playTrack = useCallback(
    async (playlistId: string, trackId: string): Promise<boolean> => {
      const pl = prefsRef.current.playlists.find((p) => p.id === playlistId);
      const track = pl?.tracks.find((t) => t.id === trackId);
      if (!pl || !track) return false;

      focusBgmEngine.stop(0.2);
      setErrorMessage(null);
      setIsLoadingStream(true);
      setCurrentTimeSec(0);
      setDurationSec(track.durationSec ?? 0);
      setPrefs((prev) => ({
        ...prev,
        sourceMode: 'custom_uri',
        activePlaylistId: playlistId,
        activeTrackId: trackId,
      }));

      let streamUrl = track.resolvedUrl || track.url;
      if (!track.resolvedUrl) {
        const resolved = await resolveCustomUri(track.url);
        if (!resolved.ok || !resolved.streamUrl) {
          setIsLoadingStream(false);
          setIsPlaying(false);
          setErrorMessage(
            resolved.error || 'Không thể phát liên kết âm thanh này. Hãy thử nhạc nền tích hợp.',
          );
          return false;
        }
        streamUrl = resolved.streamUrl;
        setPrefs((prev) => ({
          ...prev,
          playlists: prev.playlists.map((item) =>
            item.id === playlistId
              ? {
                  ...item,
                  tracks: item.tracks.map((tr) =>
                    tr.id === trackId
                      ? {
                          ...tr,
                          resolvedUrl: streamUrl,
                          sourceKind: resolved.sourceKind ?? tr.sourceKind,
                          durationSec: resolved.durationSec ?? tr.durationSec,
                        }
                      : tr,
                  ),
                }
              : item,
          ),
        }));
      }

      const audioEl = ensureHtmlAudio();
      if (!audioEl) {
        setIsLoadingStream(false);
        setErrorMessage('Trình duyệt không hỗ trợ phát âm thanh HTML5.');
        return false;
      }

      try {
        audioEl.src = streamUrl;
        audioEl.volume = prefsRef.current.bgmMuted ? 0 : prefsRef.current.bgmVolume;
        audioEl.muted = prefsRef.current.bgmMuted;
        await audioEl.play();
        setIsPlaying(true);
        setIsLoadingStream(false);

        if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
          try {
            navigator.mediaSession.metadata = new MediaMetadata({
              title: track.title,
              artist: track.artist || 'MetaLearn AI Study Audio',
              album: pl.name,
            });
          } catch {
            // MediaMetadata optional in some environments
          }
        }
        return true;
      } catch {
        setIsLoadingStream(false);
        setIsPlaying(false);
        setErrorMessage(
          'Luồng âm thanh bị chặn CORS, hết hạn hoặc không hỗ trợ. Chuyển nhanh sang Nhạc nền Tập trung?',
        );
        return false;
      }
    },
    [ensureHtmlAudio, resolveCustomUri],
  );

  const nextTrack = useCallback(() => {
    const pl = prefsRef.current.playlists.find((p) => p.id === prefsRef.current.activePlaylistId);
    if (!pl || pl.tracks.length === 0) return;
    const curIdx = pl.tracks.findIndex((t) => t.id === prefsRef.current.activeTrackId);
    let nextIdx = 0;
    if (prefsRef.current.shuffle && pl.tracks.length > 1) {
      do {
        nextIdx = Math.floor(Math.random() * pl.tracks.length);
      } while (nextIdx === curIdx);
    } else if (curIdx >= 0) {
      nextIdx = (curIdx + 1) % pl.tracks.length;
    }
    void playTrack(pl.id, pl.tracks[nextIdx].id);
  }, [playTrack]);

  const prevTrack = useCallback(() => {
    const pl = prefsRef.current.playlists.find((p) => p.id === prefsRef.current.activePlaylistId);
    if (!pl || pl.tracks.length === 0) return;
    const curIdx = pl.tracks.findIndex((t) => t.id === prefsRef.current.activeTrackId);
    const prevIdx = curIdx > 0 ? curIdx - 1 : pl.tracks.length - 1;
    void playTrack(pl.id, pl.tracks[prevIdx].id);
  }, [playTrack]);

  // Attach HTMLAudio playback events
  useEffect(() => {
    const audioEl = ensureHtmlAudio();
    if (!audioEl) return;

    const onTimeUpdate = () => setCurrentTimeSec(audioEl.currentTime || 0);
    const onDuration = () => {
      if (Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
        setDurationSec(audioEl.duration);
      }
    };
    const onEnded = () => {
      if (prefsRef.current.repeatMode === 'one') {
        audioEl.currentTime = 0;
        void audioEl.play().catch(() => {});
        return;
      }
      if (prefsRef.current.repeatMode === 'all') {
        nextTrack();
      } else {
        setIsPlaying(false);
      }
    };
    const onError = () => {
      setIsLoadingStream(false);
      setIsPlaying(false);
      setErrorMessage(
        'Không thể tải luồng âm thanh này (lỗi mạng hoặc định dạng). Bạn có thể chuyển sang Nhạc nền Tập trung.',
      );
    };

    audioEl.addEventListener('timeupdate', onTimeUpdate);
    audioEl.addEventListener('loadedmetadata', onDuration);
    audioEl.addEventListener('durationchange', onDuration);
    audioEl.addEventListener('ended', onEnded);
    audioEl.addEventListener('error', onError);

    return () => {
      audioEl.removeEventListener('timeupdate', onTimeUpdate);
      audioEl.removeEventListener('loadedmetadata', onDuration);
      audioEl.removeEventListener('durationchange', onDuration);
      audioEl.removeEventListener('ended', onEnded);
      audioEl.removeEventListener('error', onError);
    };
  }, [ensureHtmlAudio, nextTrack]);

  useEffect(() => {
    return () => {
      focusBgmEngine.dispose();
      if (htmlAudioRef.current) {
        htmlAudioRef.current.pause();
        htmlAudioRef.current.src = '';
      }
    };
  }, []);

  const togglePlay = useCallback(() => {
    if (isPlaying) {
      pauseAudio();
      return;
    }
    if (prefsRef.current.sourceMode === 'custom_uri' && activePlaylist && prefsRef.current.activeTrackId) {
      const audioEl = htmlAudioRef.current;
      if (audioEl && audioEl.src) {
        audioEl
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => {
            void playTrack(activePlaylist.id, prefsRef.current.activeTrackId as string);
          });
      } else {
        void playTrack(activePlaylist.id, prefsRef.current.activeTrackId);
      }
      return;
    }
    playBgm(prefsRef.current.activeBgmPackId);
  }, [isPlaying, pauseAudio, activePlaylist, playTrack, playBgm]);

  const seekTo = useCallback((seconds: number) => {
    const audioEl = htmlAudioRef.current;
    if (!audioEl || !Number.isFinite(seconds)) return;
    const clamped = Math.max(0, Math.min(audioEl.duration || seconds, seconds));
    audioEl.currentTime = clamped;
    setCurrentTimeSec(clamped);
  }, []);

  const fallbackToBgm = useCallback(() => {
    setErrorMessage(null);
    playBgm(prefsRef.current.activeBgmPackId);
  }, [playBgm]);

  const createPlaylist = useCallback((name: string) => {
    const clean = name.trim();
    if (!clean) return { ok: false, error: 'Tên danh sách phát không được để trống.' };
    if (prefsRef.current.playlists.length >= prefsRef.current.maxPlaylists) {
      return {
        ok: false,
        error: `Đã đạt giới hạn ${prefsRef.current.maxPlaylists} danh sách phát. Bạn có thể mở rộng thêm tại mục Tiện ích Cửa hàng.`,
      };
    }
    const created: AudioPlaylist = {
      id: `pl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: clean.slice(0, 60),
      tracks: [],
      createdAt: new Date().toISOString(),
    };
    setPrefs((prev) => ({
      ...prev,
      playlists: [...prev.playlists, created],
      activePlaylistId: created.id,
    }));
    return { ok: true, playlist: created };
  }, []);

  const renamePlaylist = useCallback((playlistId: string, name: string) => {
    const clean = name.trim().slice(0, 60);
    if (!clean) return;
    setPrefs((prev) => ({
      ...prev,
      playlists: prev.playlists.map((p) => (p.id === playlistId ? { ...p, name: clean } : p)),
    }));
  }, []);

  const deletePlaylist = useCallback((playlistId: string) => {
    setPrefs((prev) => {
      if (prev.playlists.length <= 1) return prev;
      const nextList = prev.playlists.filter((p) => p.id !== playlistId);
      const nextActiveId =
        prev.activePlaylistId === playlistId ? nextList[0].id : prev.activePlaylistId;
      return {
        ...prev,
        playlists: nextList,
        activePlaylistId: nextActiveId,
        activeTrackId: prev.activePlaylistId === playlistId ? null : prev.activeTrackId,
      };
    });
  }, []);

  const addTrackToPlaylist = useCallback(
    (playlistId: string, track: Omit<CustomAudioTrack, 'id' | 'addedAt'>): CustomAudioTrack | null => {
      const check = validateAudioUriFormat(track.url);
      if (!check.valid || !check.normalized) return null;
      const created: CustomAudioTrack = {
        ...track,
        id: `tr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        url: check.normalized,
        title: track.title.trim() || inferTitleFromUrl(check.normalized),
        addedAt: new Date().toISOString(),
      };
      setPrefs((prev) => ({
        ...prev,
        playlists: prev.playlists.map((p) =>
          p.id === playlistId ? { ...p, tracks: [...p.tracks, created] } : p,
        ),
      }));
      return created;
    },
    [],
  );

  const removeTrackFromPlaylist = useCallback((playlistId: string, trackId: string) => {
    setPrefs((prev) => ({
      ...prev,
      playlists: prev.playlists.map((p) =>
        p.id === playlistId ? { ...p, tracks: p.tracks.filter((t) => t.id !== trackId) } : p,
      ),
      activeTrackId: prev.activeTrackId === trackId ? null : prev.activeTrackId,
    }));
  }, []);

  const expandPlaylistSlots = useCallback((extraSlots: number) => {
    if (!Number.isFinite(extraSlots) || extraSlots <= 0) return;
    setPrefs((prev) => ({
      ...prev,
      maxPlaylists: prev.maxPlaylists + Math.floor(extraSlots),
    }));
  }, []);

  const playSfx = useCallback((event: SfxEventName, packId?: string) => {
    if (prefsRef.current.sfxMuted) return;
    triggerSoundEngineSfx(event, { packId, volume: prefsRef.current.sfxVolume });
  }, []);

  const stopVoice = useCallback(() => {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // speechSynthesis unavailable
    }
    setVoiceSpeaking(false);
  }, []);

  const speakVoice = useCallback(
    (text: string, lang = 'en-US'): boolean => {
      const clean = text.trim();
      if (!clean || prefsRef.current.voiceMuted || prefsRef.current.voiceVolume <= 0.01) {
        return false;
      }
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
        return false;
      }
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(clean);
        utter.lang = lang;
        utter.volume = clamp01(prefsRef.current.voiceVolume, 0.85);
        utter.rate = 0.96;
        utter.onstart = () => setVoiceSpeaking(true);
        utter.onend = () => setVoiceSpeaking(false);
        utter.onerror = () => setVoiceSpeaking(false);
        window.speechSynthesis.speak(utter);
        return true;
      } catch {
        setVoiceSpeaking(false);
        return false;
      }
    },
    [],
  );

  const value = useMemo<AudioContextValue>(
    () => ({
      bgmVolume: prefs.bgmVolume,
      sfxVolume: prefs.sfxVolume,
      voiceVolume: prefs.voiceVolume,
      bgmMuted: prefs.bgmMuted,
      sfxMuted: prefs.sfxMuted,
      voiceMuted: prefs.voiceMuted,
      setBgmVolume: (vol) => setPrefs((p) => ({ ...p, bgmVolume: clamp01(vol, p.bgmVolume) })),
      setSfxVolume: (vol) => setPrefs((p) => ({ ...p, sfxVolume: clamp01(vol, p.sfxVolume) })),
      setVoiceVolume: (vol) => setPrefs((p) => ({ ...p, voiceVolume: clamp01(vol, p.voiceVolume) })),
      setBgmMuted: (muted) => setPrefs((p) => ({ ...p, bgmMuted: Boolean(muted) })),
      setSfxMuted: (muted) => setPrefs((p) => ({ ...p, sfxMuted: Boolean(muted) })),
      setVoiceMuted: (muted) => {
        if (muted) stopVoice();
        setPrefs((p) => ({ ...p, voiceMuted: Boolean(muted) }));
      },
      sourceMode: prefs.sourceMode,
      isPlaying,
      isLoadingStream,
      activeBgmPackId: prefs.activeBgmPackId,
      activeTrack,
      currentTimeSec,
      durationSec,
      repeatMode: prefs.repeatMode,
      shuffle: prefs.shuffle,
      errorMessage,
      playBgm,
      pauseAudio,
      togglePlay,
      seekTo,
      setRepeatMode: (repeatMode) => setPrefs((p) => ({ ...p, repeatMode })),
      toggleShuffle: () => setPrefs((p) => ({ ...p, shuffle: !p.shuffle })),
      nextTrack,
      prevTrack,
      clearError: () => setErrorMessage(null),
      fallbackToBgm,
      playlists: prefs.playlists,
      activePlaylistId: prefs.activePlaylistId,
      activeTrackId: prefs.activeTrackId,
      maxPlaylists: prefs.maxPlaylists,
      setActivePlaylistId: (id) => setPrefs((p) => ({ ...p, activePlaylistId: id })),
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      playTrack,
      resolveCustomUri,
      expandPlaylistSlots,
      playSfx,
      speakVoice,
      stopVoice,
      voiceSpeaking,
    }),
    [
      prefs,
      isPlaying,
      isLoadingStream,
      activeTrack,
      currentTimeSec,
      durationSec,
      errorMessage,
      playBgm,
      pauseAudio,
      togglePlay,
      seekTo,
      nextTrack,
      prevTrack,
      fallbackToBgm,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      playTrack,
      resolveCustomUri,
      expandPlaylistSlots,
      playSfx,
      speakVoice,
      stopVoice,
      voiceSpeaking,
    ],
  );

  return <AudioContextReact.Provider value={value}>{children}</AudioContextReact.Provider>;
};

export function useAudio(): AudioContextValue {
  const ctx = useContext(AudioContextReact);
  if (!ctx) throw new Error('useAudio must be used within AudioProvider');
  return ctx;
}

export function useAudioOptional(): AudioContextValue | null {
  return useContext(AudioContextReact);
}
