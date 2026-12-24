import React, { useState } from 'react';
import {
  AlertTriangle,
  Headphones,
  Link2,
  ListMusic,
  Loader2,
  Lock,
  Mic,
  Music2,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BGM_PACKS_CATALOG, getBgmPackById, RARITY_META } from '@/catalog';
import { useAudioOptional } from '@/contexts/AudioContext';
import { useEconomy } from '@/contexts/EconomyContext';
import { CustomAudioUriModal } from './CustomAudioUriModal';

export interface GlobalAudioPlayerProps {
  /** Compact layout suitable for Settings tabs or embedded drawers. */
  compact?: boolean;
  onNavigateToShopBgm?: () => void;
  className?: string;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Full embeddable Audio Control Center:
 * - 3 independent volume sliders (BGM/Stream, SFX, Voice/IPA)
 * - Built-in Focus BGM soundscapes (crossfade)
 * - Custom Audio URI Streamer + Personal Playlist Manager
 */
export const GlobalAudioPlayer: React.FC<GlobalAudioPlayerProps> = ({
  compact = false,
  onNavigateToShopBgm,
  className = '',
}) => {
  const audio = useAudioOptional();
  const { isOwned } = useEconomy();
  const [uriModalOpen, setUriModalOpen] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [playlistErr, setPlaylistErr] = useState<string | null>(null);

  if (!audio) {
    return (
      <div className="rounded-xl border border-line bg-surface-muted/40 p-4 text-xs text-ink-muted">
        Trình phát âm thanh đang khởi tạo...
      </div>
    );
  }

  const activePlaylist =
    audio.playlists.find((p) => p.id === audio.activePlaylistId) ?? audio.playlists[0];
  const activeBgmMeta = getBgmPackById(audio.activeBgmPackId) ?? BGM_PACKS_CATALOG[0];

  const handleCreatePlaylist = (e: React.FormEvent) => {
    e.preventDefault();
    const res = audio.createPlaylist(newPlaylistName);
    if (!res.ok) {
      setPlaylistErr(res.error || 'Không thể tạo danh sách phát.');
      return;
    }
    setNewPlaylistName('');
    setPlaylistErr(null);
  };

  return (
    <div className={`space-y-5 ${className}`}>
      {/* 1. Independent 3-Channel Audio Mixer */}
      <section className="card space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-ink">Bộ trộn âm thanh độc lập</h3>
            <p className="text-xs text-ink-muted">
              Điều chỉnh riêng âm lượng nhạc nền, hiệu ứng tương tác và giọng đọc phát âm.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => audio.playSfx('correct')}
              className="btn-secondary px-2.5 py-1 text-[11px] font-semibold"
            >
              <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
              Thử SFX
            </button>
            <button
              type="button"
              onClick={() => audio.speakVoice('Welcome back! Stay focused and enjoy learning.', 'en-US')}
              className="btn-secondary px-2.5 py-1 text-[11px] font-semibold"
            >
              <Mic className="h-3.5 w-3.5 text-violet-500" />
              Thử giọng đọc
            </button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {/* BGM / Custom Stream Channel */}
          <div className="rounded-xl border border-line bg-surface-muted/40 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                <Music2 className="h-4 w-4 text-accent-600" />
                Nhạc nền & Stream
              </span>
              <button
                type="button"
                onClick={() => audio.setBgmMuted(!audio.bgmMuted)}
                className="rounded-lg p-1 text-ink-muted hover:bg-surface hover:text-ink"
                aria-label={audio.bgmMuted ? 'Bật nhạc nền' : 'Tắt nhạc nền'}
              >
                {audio.bgmMuted ? <VolumeX className="h-4 w-4 text-status-danger" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={audio.bgmMuted ? 0 : audio.bgmVolume}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (audio.bgmMuted && v > 0) audio.setBgmMuted(false);
                audio.setBgmVolume(v);
              }}
              aria-label="Âm lượng Nhạc nền"
              className="w-full accent-accent-600"
            />
            <p className="text-right font-mono text-[11px] font-semibold tabular-nums text-ink-muted">
              {audio.bgmMuted ? 'Tắt tiếng' : `${Math.round(audio.bgmVolume * 100)}%`}
            </p>
          </div>

          {/* SFX Channel */}
          <div className="rounded-xl border border-line bg-surface-muted/40 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                <Headphones className="h-4 w-4 text-emerald-500" />
                Hiệu ứng SFX
              </span>
              <button
                type="button"
                onClick={() => audio.setSfxMuted(!audio.sfxMuted)}
                className="rounded-lg p-1 text-ink-muted hover:bg-surface hover:text-ink"
                aria-label={audio.sfxMuted ? 'Bật SFX' : 'Tắt SFX'}
              >
                {audio.sfxMuted ? <VolumeX className="h-4 w-4 text-status-danger" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={audio.sfxMuted ? 0 : audio.sfxVolume}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (audio.sfxMuted && v > 0) audio.setSfxMuted(false);
                audio.setSfxVolume(v);
              }}
              aria-label="Âm lượng Hiệu ứng SFX"
              className="w-full accent-emerald-600"
            />
            <p className="text-right font-mono text-[11px] font-semibold tabular-nums text-ink-muted">
              {audio.sfxMuted ? 'Tắt tiếng' : `${Math.round(audio.sfxVolume * 100)}%`}
            </p>
          </div>

          {/* Voice / Pronunciation Channel */}
          <div className="rounded-xl border border-line bg-surface-muted/40 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                <Mic className="h-4 w-4 text-violet-500" />
                Giọng đọc & IPA
              </span>
              <button
                type="button"
                onClick={() => audio.setVoiceMuted(!audio.voiceMuted)}
                className="rounded-lg p-1 text-ink-muted hover:bg-surface hover:text-ink"
                aria-label={audio.voiceMuted ? 'Bật giọng đọc' : 'Tắt giọng đọc'}
              >
                {audio.voiceMuted ? <VolumeX className="h-4 w-4 text-status-danger" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={audio.voiceMuted ? 0 : audio.voiceVolume}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (audio.voiceMuted && v > 0) audio.setVoiceMuted(false);
                audio.setVoiceVolume(v);
              }}
              aria-label="Âm lượng Giọng đọc"
              className="w-full accent-violet-600"
            />
            <p className="text-right font-mono text-[11px] font-semibold tabular-nums text-ink-muted">
              {audio.voiceMuted ? 'Tắt tiếng' : `${Math.round(audio.voiceVolume * 100)}%`}
            </p>
          </div>
        </div>
      </section>

      {/* 2. Active Transport Deck */}
      <section className="card space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-accent-600">
              {audio.sourceMode === 'custom_uri' ? 'Đang phát từ Playlist cá nhân' : 'Nhạc nền Tập trung'}
            </span>
            <h4 className="truncate text-base font-bold text-ink">
              {audio.sourceMode === 'custom_uri' && audio.activeTrack
                ? audio.activeTrack.title
                : activeBgmMeta?.name}
            </h4>
            <p className="text-xs text-ink-muted">
              {audio.sourceMode === 'custom_uri' && audio.activeTrack
                ? audio.activeTrack.artist || audio.activeTrack.url
                : activeBgmMeta?.description}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {audio.sourceMode === 'custom_uri' && (
              <>
                <button
                  type="button"
                  onClick={audio.toggleShuffle}
                  className={`rounded-lg p-2 ${
                    audio.shuffle ? 'bg-accent-600/15 text-accent-600' : 'text-ink-muted hover:bg-surface-muted'
                  }`}
                  aria-label="Phát ngẫu nhiên"
                >
                  <Shuffle className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={audio.prevTrack}
                  className="rounded-lg p-2 text-ink-secondary hover:bg-surface-muted"
                  aria-label="Bài trước"
                >
                  <SkipBack className="h-4 w-4" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={audio.togglePlay}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-600 text-white shadow-md hover:bg-accent-700"
              aria-label={audio.isPlaying ? 'Tạm dừng' : 'Phát'}
            >
              {audio.isLoadingStream ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : audio.isPlaying ? (
                <Pause className="h-5 w-5" />
              ) : (
                <Play className="h-5 w-5" />
              )}
            </button>

            {audio.sourceMode === 'custom_uri' && (
              <>
                <button
                  type="button"
                  onClick={audio.nextTrack}
                  className="rounded-lg p-2 text-ink-secondary hover:bg-surface-muted"
                  aria-label="Bài tiếp theo"
                >
                  <SkipForward className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    audio.setRepeatMode(
                      audio.repeatMode === 'all' ? 'one' : audio.repeatMode === 'one' ? 'none' : 'all',
                    )
                  }
                  className={`rounded-lg p-2 ${
                    audio.repeatMode !== 'none'
                      ? 'bg-accent-600/15 text-accent-600'
                      : 'text-ink-muted hover:bg-surface-muted'
                  }`}
                  aria-label="Chế độ lặp"
                >
                  {audio.repeatMode === 'one' ? (
                    <Repeat1 className="h-4 w-4" />
                  ) : (
                    <Repeat className="h-4 w-4" />
                  )}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Seek scrubber for Custom URI streams */}
        {audio.sourceMode === 'custom_uri' && audio.durationSec > 0 && (
          <div className="flex items-center gap-2.5 text-[11px] font-mono tabular-nums text-ink-muted">
            <span>{formatTime(audio.currentTimeSec)}</span>
            <input
              type="range"
              min={0}
              max={audio.durationSec}
              step={1}
              value={Math.min(audio.currentTimeSec, audio.durationSec)}
              onChange={(e) => audio.seekTo(Number(e.target.value))}
              className="w-full accent-accent-600"
              aria-label="Tua thời gian phát"
            />
            <span>{formatTime(audio.durationSec)}</span>
          </div>
        )}

        {audio.errorMessage && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {audio.errorMessage}
            </span>
            <button
              type="button"
              onClick={audio.fallbackToBgm}
              className="rounded-lg bg-surface px-3 py-1 text-xs font-semibold text-ink shadow-sm hover:bg-surface-muted"
            >
              Phát Nhạc nền tích hợp
            </button>
          </div>
        )}
      </section>

      {/* 3. Built-in Focus BGM Packs */}
      <section className="card space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-ink">Kho Nhạc nền Tập trung</h3>
            <p className="text-xs text-ink-muted">
              Âm thanh tổng hợp mượt mà, chuyển bài dịu êm và không cần tải file nặng.
            </p>
          </div>
          {onNavigateToShopBgm && (
            <button type="button" onClick={onNavigateToShopBgm} className="btn-secondary text-xs">
              Mở khóa thêm gói nhạc
            </button>
          )}
        </div>

        <div className={`grid gap-2.5 ${compact ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
          {BGM_PACKS_CATALOG.map((pack) => {
            const owned = pack.price === 0 || isOwned(pack.id);
            const active =
              audio.sourceMode === 'bgm' && audio.activeBgmPackId === pack.id && audio.isPlaying;
            const rarity = RARITY_META[pack.rarity];
            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => {
                  if (!owned) {
                    if (onNavigateToShopBgm) onNavigateToShopBgm();
                    return;
                  }
                  if (active) audio.pauseAudio();
                  else audio.playBgm(pack.id);
                }}
                className={`flex items-start justify-between gap-2 rounded-xl border p-3 text-left transition-all ${
                  active
                    ? 'border-accent-500 bg-accent-600/10 ring-1 ring-accent-500'
                    : owned
                    ? 'border-line bg-surface hover:bg-surface-muted/60'
                    : 'border-dashed border-line bg-surface-muted/30 opacity-85 hover:opacity-100'
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: pack.config.accentColor }}
                    />
                    <span className="truncate text-xs font-bold text-ink">{pack.name}</span>
                  </div>
                  <p className="line-clamp-2 text-[11px] text-ink-muted">{pack.description}</p>
                  <span
                    className="inline-block rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                    style={{ backgroundColor: rarity.bgTint, color: rarity.color }}
                  >
                    {rarity.label}
                  </span>
                </div>

                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface">
                  {!owned ? (
                    <Lock className="h-3.5 w-3.5 text-amber-500" />
                  ) : active ? (
                    <Pause className="h-3.5 w-3.5 text-accent-600" />
                  ) : (
                    <Play className="h-3.5 w-3.5 text-ink-secondary" />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Personal Custom Audio URI Playlists */}
      <section className="card space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
              <ListMusic className="h-4 w-4 text-accent-600" />
              Danh sách phát cá nhân (Custom Audio URI)
            </h3>
            <p className="text-xs text-ink-muted">
              Đã tạo {audio.playlists.length}/{audio.maxPlaylists} danh sách phát · Tự động giữ nhạc khi chuyển trang.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setUriModalOpen(true)}
            className="btn-accent text-xs font-semibold"
          >
            <Link2 className="h-3.5 w-3.5" />
            Thêm URL nhạc
          </button>
        </div>

        {/* Playlist Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {audio.playlists.map((pl) => {
            const selected = pl.id === activePlaylist?.id;
            return (
              <div
                key={pl.id}
                className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                  selected
                    ? 'border-accent-500 bg-accent-600 text-white'
                    : 'border-line bg-surface-muted/50 text-ink-secondary hover:text-ink'
                }`}
              >
                <button type="button" onClick={() => audio.setActivePlaylistId(pl.id)}>
                  {pl.name} ({pl.tracks.length})
                </button>
                {audio.playlists.length > 1 && (
                  <button
                    type="button"
                    onClick={() => audio.deletePlaylist(pl.id)}
                    className={`ml-1 rounded p-0.5 ${selected ? 'hover:bg-white/20' : 'hover:bg-surface'}`}
                    aria-label={`Xóa playlist ${pl.name}`}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Create new playlist */}
        <form onSubmit={handleCreatePlaylist} className="flex flex-wrap gap-2">
          <input
            value={newPlaylistName}
            onChange={(e) => {
              setNewPlaylistName(e.target.value);
              setPlaylistErr(null);
            }}
            placeholder="Tên danh sách phát mới..."
            className="input max-w-xs py-1.5 text-xs"
          />
          <button type="submit" className="btn-secondary py-1.5 text-xs font-semibold">
            <Plus className="h-3.5 w-3.5" />
            Tạo Playlist
          </button>
        </form>
        {playlistErr && <p className="text-xs text-status-danger">{playlistErr}</p>}

        {/* Tracks in selected playlist */}
        {activePlaylist && activePlaylist.tracks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-surface-muted/30 p-6 text-center text-xs text-ink-muted space-y-2">
            <p>Chưa có bản nhạc nào trong "{activePlaylist.name}".</p>
            <button
              type="button"
              onClick={() => setUriModalOpen(true)}
              className="btn-secondary mx-auto text-xs"
            >
              <Link2 className="h-3.5 w-3.5" />
              Thêm liên kết âm thanh đầu tiên
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {activePlaylist?.tracks.map((tr) => {
              const isCurrent =
                audio.sourceMode === 'custom_uri' && audio.activeTrackId === tr.id;
              return (
                <li
                  key={tr.id}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs ${
                    isCurrent ? 'bg-accent-600/10' : 'hover:bg-surface-muted/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (isCurrent && audio.isPlaying) {
                        audio.pauseAudio();
                      } else {
                        void audio.playTrack(activePlaylist.id, tr.id);
                      }
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-600/15 text-accent-600">
                      {isCurrent && audio.isPlaying ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">{tr.title}</p>
                      <p className="truncate text-[10px] text-ink-muted">
                        {tr.artist || tr.url}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => audio.removeTrackFromPlaylist(activePlaylist.id, tr.id)}
                    className="rounded-lg p-1.5 text-ink-muted hover:bg-status-danger/10 hover:text-status-danger"
                    aria-label={`Xóa ${tr.title}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <CustomAudioUriModal
        open={uriModalOpen}
        onClose={() => setUriModalOpen(false)}
        defaultPlaylistId={activePlaylist?.id}
      />
    </div>
  );
};

export default GlobalAudioPlayer;
