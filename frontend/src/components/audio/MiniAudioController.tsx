import React, { useState } from 'react';
import {
  AlertTriangle,
  Headphones,
  Link2,
  Loader2,
  Mic,
  Music2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BGM_PACKS_CATALOG, getBgmPackById } from '@/catalog';
import { useAudioOptional } from '@/contexts/AudioContext';
import { useEconomy } from '@/contexts/EconomyContext';
import { CustomAudioUriModal } from './CustomAudioUriModal';

export interface MiniAudioControllerProps {
  variant?: 'hub' | 'topbar' | 'inline';
  onOpenFullPlayer?: () => void;
  className?: string;
}

/**
 * Embeddable compact global audio controller (zero `fixed` overlap).
 * Designed for FloatingQuickHub, header mini-bar, or sidebar docks.
 */
export const MiniAudioController: React.FC<MiniAudioControllerProps> = ({
  variant = 'hub',
  onOpenFullPlayer,
  className = '',
}) => {
  const audio = useAudioOptional();
  const { isOwned } = useEconomy();
  const [uriModalOpen, setUriModalOpen] = useState(false);
  const [showMixer, setShowMixer] = useState(variant === 'hub');

  if (!audio) return null;

  const activeBgmMeta = getBgmPackById(audio.activeBgmPackId) ?? BGM_PACKS_CATALOG[0];
  const ownedBgmPacks = BGM_PACKS_CATALOG.filter((p) => p.price === 0 || isOwned(p.id));
  const nowPlayingLabel =
    audio.sourceMode === 'custom_uri' && audio.activeTrack
      ? audio.activeTrack.title
      : activeBgmMeta?.name ?? 'Nhạc nền tập trung';

  if (variant === 'topbar') {
    return (
      <>
        <div className={`inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-muted/75 px-2 py-1 text-xs ${className}`}>
          <button
            type="button"
            onClick={audio.togglePlay}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-600 text-white hover:bg-accent-700"
            aria-label={audio.isPlaying ? 'Tạm dừng nhạc nền' : 'Phát nhạc nền'}
          >
            {audio.isLoadingStream ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : audio.isPlaying ? (
              <Pause className="h-3 w-3" />
            ) : (
              <Play className="h-3 w-3" />
            )}
          </button>
          <button
            type="button"
            onClick={() => (onOpenFullPlayer ? onOpenFullPlayer() : setUriModalOpen(true))}
            className="max-w-[130px] truncate pr-1 text-[11px] font-medium text-ink hover:text-accent-600"
            title={nowPlayingLabel}
          >
            {nowPlayingLabel}
          </button>
          <button
            type="button"
            onClick={() => audio.setBgmMuted(!audio.bgmMuted)}
            className="rounded-full p-1 text-ink-muted hover:bg-surface hover:text-ink"
            aria-label={audio.bgmMuted ? 'Bật tiếng nhạc nền' : 'Tắt tiếng nhạc nền'}
          >
            {audio.bgmMuted ? <VolumeX className="h-3.5 w-3.5 text-status-danger" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
        </div>
        <CustomAudioUriModal open={uriModalOpen} onClose={() => setUriModalOpen(false)} />
      </>
    );
  }

  return (
    <>
      <div className={`space-y-3 text-xs ${className}`}>
        {/* Now Playing Strip */}
        <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-muted/60 px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={audio.togglePlay}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-600 text-white hover:bg-accent-700"
              aria-label={audio.isPlaying ? 'Tạm dừng' : 'Phát'}
            >
              {audio.isLoadingStream ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : audio.isPlaying ? (
                <Pause className="h-4 w-4" />
              ) : (
                <Play className="h-4 w-4" />
              )}
            </button>
            <div className="min-w-0">
              <p className="truncate font-semibold text-ink">{nowPlayingLabel}</p>
              <p className="text-[10px] text-ink-muted">
                {audio.sourceMode === 'custom_uri' ? 'Custom Audio URI' : 'Nhạc nền Tập trung'}
                {audio.isPlaying ? ' · Đang phát' : ' · Tạm dừng'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {audio.sourceMode === 'custom_uri' && (
              <>
                <button
                  type="button"
                  onClick={audio.prevTrack}
                  className="rounded-lg p-1.5 text-ink-muted hover:bg-surface hover:text-ink"
                  aria-label="Bài trước"
                >
                  <SkipBack className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={audio.nextTrack}
                  className="rounded-lg p-1.5 text-ink-muted hover:bg-surface hover:text-ink"
                  aria-label="Bài kế tiếp"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setUriModalOpen(true)}
              className="rounded-lg p-1.5 text-ink-muted hover:bg-surface hover:text-accent-600"
              title="Thêm liên kết âm thanh (Custom URI)"
              aria-label="Thêm liên kết âm thanh"
            >
              <Link2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowMixer((s) => !s)}
              className={`rounded-lg p-1.5 ${
                showMixer ? 'bg-accent-600/15 text-accent-600' : 'text-ink-muted hover:bg-surface hover:text-ink'
              }`}
              title="Bộ chỉnh 3 kênh âm lượng"
              aria-label="Bộ chỉnh âm lượng"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Stream Error Fallback */}
        {audio.errorMessage && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] text-amber-700 dark:text-amber-300 space-y-1.5">
            <div className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{audio.errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={audio.fallbackToBgm}
              className="rounded-md bg-surface px-2 py-1 text-[10px] font-semibold text-ink shadow-sm hover:bg-surface-muted"
            >
              Chuyển sang Nhạc nền tích hợp
            </button>
          </div>
        )}

        {/* Quick Owned Focus BGM Picker */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {ownedBgmPacks.slice(0, 6).map((pack) => {
            const active =
              audio.sourceMode === 'bgm' && audio.activeBgmPackId === pack.id && audio.isPlaying;
            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => (active ? audio.pauseAudio() : audio.playBgm(pack.id))}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'border-accent-500 bg-accent-600 text-white'
                    : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
                }`}
              >
                <Music2 className="h-3 w-3" />
                <span>{pack.name}</span>
              </button>
            );
          })}
        </div>

        {/* 3 Independent Volume Sliders */}
        {showMixer && (
          <div className="space-y-2 rounded-xl border border-line bg-surface-muted/40 p-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => audio.setBgmMuted(!audio.bgmMuted)}
                className="flex w-16 shrink-0 items-center gap-1 text-[11px] font-medium text-ink-secondary hover:text-ink"
              >
                {audio.bgmMuted ? <VolumeX className="h-3.5 w-3.5 text-status-danger" /> : <Music2 className="h-3.5 w-3.5 text-accent-600" />}
                <span>Nhạc nền</span>
              </button>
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
                aria-label="Âm lượng nhạc nền"
                className="w-full accent-accent-600"
              />
              <span className="w-8 text-right font-mono text-[10px] tabular-nums text-ink-muted">
                {audio.bgmMuted ? '0%' : `${Math.round(audio.bgmVolume * 100)}%`}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => audio.setSfxMuted(!audio.sfxMuted)}
                className="flex w-16 shrink-0 items-center gap-1 text-[11px] font-medium text-ink-secondary hover:text-ink"
              >
                {audio.sfxMuted ? <VolumeX className="h-3.5 w-3.5 text-status-danger" /> : <Headphones className="h-3.5 w-3.5 text-emerald-500" />}
                <span>SFX</span>
              </button>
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
                aria-label="Âm lượng hiệu ứng SFX"
                className="w-full accent-emerald-600"
              />
              <span className="w-8 text-right font-mono text-[10px] tabular-nums text-ink-muted">
                {audio.sfxMuted ? '0%' : `${Math.round(audio.sfxVolume * 100)}%`}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => audio.setVoiceMuted(!audio.voiceMuted)}
                className="flex w-16 shrink-0 items-center gap-1 text-[11px] font-medium text-ink-secondary hover:text-ink"
              >
                {audio.voiceMuted ? <VolumeX className="h-3.5 w-3.5 text-status-danger" /> : <Mic className="h-3.5 w-3.5 text-violet-500" />}
                <span>Giọng đọc</span>
              </button>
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
                aria-label="Âm lượng giọng đọc phát âm"
                className="w-full accent-violet-600"
              />
              <span className="w-8 text-right font-mono text-[10px] tabular-nums text-ink-muted">
                {audio.voiceMuted ? '0%' : `${Math.round(audio.voiceVolume * 100)}%`}
              </span>
            </div>
          </div>
        )}

        {onOpenFullPlayer && (
          <button
            type="button"
            onClick={onOpenFullPlayer}
            className="btn-secondary w-full py-1.5 text-[11px] font-semibold"
          >
            Mở trình quản lý Playlist & Nhạc nền
          </button>
        )}
      </div>

      <CustomAudioUriModal open={uriModalOpen} onClose={() => setUriModalOpen(false)} />
    </>
  );
};

export default MiniAudioController;
