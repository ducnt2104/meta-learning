import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Link2, Loader2, Music2, Play, Plus, Radio, X } from 'lucide-react';
import { useAudioOptional, validateAudioUriFormat } from '@/contexts/AudioContext';

export interface CustomAudioUriModalProps {
  open: boolean;
  onClose: () => void;
  defaultPlaylistId?: string;
}

export const CustomAudioUriModal: React.FC<CustomAudioUriModalProps> = ({
  open,
  onClose,
  defaultPlaylistId,
}) => {
  const audio = useAudioOptional();
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [playlistId, setPlaylistId] = useState(
    defaultPlaylistId || audio?.activePlaylistId || 'pl_focus_default',
  );
  const [resolving, setResolving] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [resolvedPreview, setResolvedPreview] = useState<{
    streamUrl: string;
    sourceKind: 'direct' | 'proxy' | 'radio';
    durationSec?: number;
  } | null>(null);

  if (!open || !audio) return null;

  const effectivePlaylistId = audio.playlists.some((p) => p.id === playlistId)
    ? playlistId
    : audio.playlists[0]?.id || 'pl_focus_default';

  const handleTestUri = async () => {
    const check = validateAudioUriFormat(url);
    if (!check.valid) {
      setStatusError(check.error || 'Liên kết chưa hợp lệ.');
      setResolvedPreview(null);
      return;
    }
    setResolving(true);
    setStatusError(null);
    const res = await audio.resolveCustomUri(url);
    setResolving(false);
    if (!res.ok || !res.streamUrl) {
      setResolvedPreview(null);
      setStatusError(res.error || 'Không thể kết nối luồng âm thanh này.');
      return;
    }
    setResolvedPreview({
      streamUrl: res.streamUrl,
      sourceKind: res.sourceKind || 'direct',
      durationSec: res.durationSec,
    });
    if (!title.trim() && res.title) setTitle(res.title);
    if (!artist.trim() && res.artist) setArtist(res.artist);
  };

  const handleSubmit = async (e: React.FormEvent, playImmediately: boolean) => {
    e.preventDefault();
    const check = validateAudioUriFormat(url);
    if (!check.valid || !check.normalized) {
      setStatusError(check.error || 'Vui lòng nhập đường dẫn âm thanh hợp lệ.');
      return;
    }

    let preview = resolvedPreview;
    if (!preview) {
      setResolving(true);
      setStatusError(null);
      const res = await audio.resolveCustomUri(check.normalized);
      setResolving(false);
      if (!res.ok || !res.streamUrl) {
        setStatusError(res.error || 'Không thể phát liên kết này.');
        return;
      }
      preview = {
        streamUrl: res.streamUrl,
        sourceKind: res.sourceKind || 'direct',
        durationSec: res.durationSec,
      };
      if (!title.trim() && res.title) setTitle(res.title);
    }

    const added = audio.addTrackToPlaylist(effectivePlaylistId, {
      title: title.trim() || 'Âm thanh học tập',
      artist: artist.trim() || undefined,
      url: check.normalized,
      resolvedUrl: preview.streamUrl,
      durationSec: preview.durationSec,
      sourceKind: preview.sourceKind,
    });

    if (added && playImmediately) {
      await audio.playTrack(effectivePlaylistId, added.id);
    }

    setUrl('');
    setTitle('');
    setArtist('');
    setResolvedPreview(null);
    setStatusError(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Thêm liên kết âm thanh tùy chỉnh"
      onClick={onClose}
    >
      <div
        className="card w-full max-w-lg space-y-4 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-600/15 text-accent-600">
              <Radio className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-ink">Thêm nguồn âm thanh (Custom URI)</h3>
              <p className="text-xs text-ink-muted">
                Hỗ trợ link trực tiếp (.mp3, .ogg, .m4a, .wav), radio học tập hoặc liên kết nhạc công khai.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e, true)} className="space-y-3.5">
          <div className="space-y-1.5">
            <label className="label text-xs" htmlFor="custom-audio-uri-input">
              Đường dẫn âm thanh (URL)
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  id="custom-audio-uri-input"
                  type="url"
                  required
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value);
                    setResolvedPreview(null);
                    setStatusError(null);
                  }}
                  placeholder="https://example.com/lofi-study.mp3"
                  className="input pl-9 text-xs"
                />
              </div>
              <button
                type="button"
                disabled={resolving || !url.trim()}
                onClick={() => void handleTestUri()}
                className="btn-secondary shrink-0 px-3 text-xs font-semibold"
              >
                {resolving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Kiểm tra'}
              </button>
            </div>
          </div>

          {statusError && (
            <div className="rounded-xl border border-status-danger/35 bg-status-danger/10 p-3 text-xs text-status-danger space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{statusError}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  audio.fallbackToBgm();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink shadow-sm hover:bg-surface-muted"
              >
                <Music2 className="h-3.5 w-3.5 text-accent-600" />
                Chuyển nhanh sang Nhạc nền Tập trung
              </button>
            </div>
          )}

          {resolvedPreview && (
            <div className="flex items-center gap-2 rounded-xl border border-status-success/35 bg-status-success/10 px-3 py-2 text-xs text-status-success">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                Kết nối luồng thành công (
                {resolvedPreview.sourceKind === 'proxy'
                  ? 'Proxy an toàn'
                  : resolvedPreview.sourceKind === 'radio'
                  ? 'Radio trực tuyến'
                  : 'Âm thanh trực tiếp'}
                ).
              </span>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label text-xs" htmlFor="custom-audio-title">
                Tên bản nhạc
              </label>
              <input
                id="custom-audio-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: Piano đêm mưa ôn thi"
                className="input text-xs"
              />
            </div>
            <div>
              <label className="label text-xs" htmlFor="custom-audio-artist">
                Nghệ sĩ / Nguồn (tùy chọn)
              </label>
              <input
                id="custom-audio-artist"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                placeholder="VD: Study Radio"
                className="input text-xs"
              />
            </div>
          </div>

          <div>
            <label className="label text-xs" htmlFor="custom-audio-playlist">
              Lưu vào danh sách phát
            </label>
            <select
              id="custom-audio-playlist"
              value={effectivePlaylistId}
              onChange={(e) => setPlaylistId(e.target.value)}
              className="input text-xs"
            >
              {audio.playlists.map((pl) => (
                <option key={pl.id} value={pl.id}>
                  {pl.name} ({pl.tracks.length} bài)
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
            <button type="button" onClick={onClose} className="btn-ghost text-xs">
              Hủy
            </button>
            <button
              type="button"
              disabled={resolving || !url.trim()}
              onClick={(e) => void handleSubmit(e, false)}
              className="btn-secondary text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" />
              Lưu vào Playlist
            </button>
            <button
              type="submit"
              disabled={resolving || !url.trim()}
              className="btn-accent text-xs font-semibold"
            >
              {resolving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              Lưu & Phát ngay
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CustomAudioUriModal;
