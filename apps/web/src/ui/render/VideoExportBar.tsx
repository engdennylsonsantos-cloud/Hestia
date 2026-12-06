import { NumField } from '../fields.tsx';
import { ListaSuspensa } from '../kit/ListaSuspensa.tsx';
import { memo, type ReactElement } from 'react';
import {
  DEFAULT_RENDER_VIDEO,
  RENDER_VIDEO_FPS,
  RENDER_VIDEO_LIMITS,
  RENDER_VIDEO_OUTPUT_FORMATS,
  type RenderVideoFps,
  type RenderVideoOutputFormat,
  type RenderVideoQuality,
  type RenderVideoSettings,
} from '@hestia/model';
import { useT } from '../../editor/i18n.ts';
import { Icon } from '../Icon.tsx';

function formatarTempoCurto(segundos: number): string {
  const s = Math.max(0, Math.round(segundos));
  const min = Math.floor(s / 60);
  const rem = s % 60;
  return min > 0 ? `${min}m ${String(rem).padStart(2, '0')}s` : `${rem}s`;
}

export interface VideoExportBarProps {
  video: RenderVideoSettings;
  outputFormat: RenderVideoOutputFormat;
  totalFrames: number;
  estimatedSeconds: number;
  podeGerar: boolean;
  ffmpegAvailable: boolean;
  videoNotice: string | null;
  hasEnoughKeyframes: boolean;
  onChangeVideo: (next: RenderVideoSettings) => void;
  onGerarVideo: () => void;
  onOpenOptionalComponents?: () => void;
  onDismissNotice?: () => void;
}

/** Barra inferior de parâmetros, estimativa e avisos da exportação de vídeo. */
export const VideoExportBar = memo(function VideoExportBar({
  video,
  outputFormat,
  totalFrames,
  estimatedSeconds,
  podeGerar,
  ffmpegAvailable,
  videoNotice,
  hasEnoughKeyframes,
  onChangeVideo,
  onGerarVideo,
  onOpenOptionalComponents,
  onDismissNotice,
}: VideoExportBarProps): ReactElement {
  const { t } = useT();
  const resValue = `${video.width}x${video.height}`;

  return (
    <>
      <div className="rv-video-settings">
        <label className="rv-video-field">
          <span>{t('rv_video_name')}</span>
          <input
            type="text"
            id="rv-video-name"
            value={video.name}
            maxLength={80}
            onChange={(e) => onChangeVideo({ ...video, name: e.target.value })}
          />
        </label>
        <label className="rv-video-field">
          <span>{t('rv_video_resolution')}</span>
          <ListaSuspensa
            id="rv-video-resolution"
            ariaLabel={t('rv_video_resolution')}
            value={resValue}
            opcoes={RENDER_VIDEO_LIMITS.resolutions.map(([w, h]) => ({ valor: `${w}x${h}`, rotulo: `${w}×${h}` }))}
            onChange={(v) => {
              const [w, h] = v.split('x').map(Number);
              if (w && h) onChangeVideo({ ...video, width: w, height: h });
            }}
          />
        </label>
        <label className="rv-video-field">
          <span>{t('rv_video_fps')}</span>
          <ListaSuspensa
            id="rv-video-fps"
            ariaLabel={t('rv_video_fps')}
            value={String(video.fps)}
            opcoes={RENDER_VIDEO_FPS.map((f) => ({ valor: String(f), rotulo: `${f} fps` }))}
            onChange={(v) => onChangeVideo({ ...video, fps: Number(v) as RenderVideoFps })}
          />
        </label>
        <label className="rv-video-field">
          <span>{t('rv_video_quality')}</span>
          <ListaSuspensa
            id="rv-video-quality"
            ariaLabel={t('rv_video_quality')}
            value={video.quality}
            opcoes={[
              { valor: 'fast', rotulo: t('rv_video_quality_fast') },
              { valor: 'final', rotulo: t('rv_video_quality_final') },
            ]}
            onChange={(v) => onChangeVideo({ ...video, quality: v as RenderVideoQuality })}
          />
        </label>
        {video.quality === 'final' ? (
          <label className="rv-video-field">
            <span>{t('rv_video_samples')}</span>
            <NumField
              id="rv-video-samples"
              min={RENDER_VIDEO_LIMITS.minSamples}
              max={RENDER_VIDEO_LIMITS.maxSamples}
              decimals={0}
              value={video.samplesPerFrame ?? DEFAULT_RENDER_VIDEO.samplesPerFrame ?? 16}
              onCommit={(v) => {
                const n = Math.max(1, Math.min(256, Math.round(v || 16)));
                onChangeVideo({ ...video, samplesPerFrame: n });
              }}
            />
          </label>
        ) : null}
        <label className="rv-video-field">
          <span>{t('rv_video_format')}</span>
          <ListaSuspensa
            id="rv-video-format"
            ariaLabel={t('rv_video_format')}
            value={outputFormat}
            opcoes={RENDER_VIDEO_OUTPUT_FORMATS.map((fmt) => ({ valor: fmt, rotulo: t(fmt === 'png' ? 'rv_video_format_png' : 'rv_video_format_mp4') }))}
            onChange={(v) => onChangeVideo({ ...video, outputFormat: v as RenderVideoOutputFormat })}
          />
        </label>

        {totalFrames > 0 ? (
          <span className="rv-tl-estimate">
            {t('rv_video_estimate', { time: formatarTempoCurto(estimatedSeconds) })}
          </span>
        ) : null}

        <button
          type="button"
          id="rv-video-generate"
          className="rv-cenas-btn rv-cenas-btn-primary"
          disabled={!podeGerar}
          onClick={onGerarVideo}
        >
          <Icon name="film" size={14} />
          <span>{t('rv_video_generate')}</span>
        </button>
      </div>

      {!ffmpegAvailable && outputFormat === 'mp4' ? (
        <div className="rv-video-notice" data-testid="video-ffmpeg-hint">
          <span>{t('rv_video_missing_ffmpeg_hint')}</span>
          {onOpenOptionalComponents ? (
            <button type="button" id="rv-video-install-ffmpeg" className="rv-cenas-btn" onClick={onOpenOptionalComponents}>
              {t('rv_video_install_ffmpeg')}
            </button>
          ) : null}
        </div>
      ) : null}

      {videoNotice ? (
        <div className="rv-video-notice" role="status">
          <span>{videoNotice}</span>
          {onOpenOptionalComponents ? (
            <button type="button" className="rv-cenas-btn" onClick={onOpenOptionalComponents}>
              {t('rv_video_install_ffmpeg')}
            </button>
          ) : null}
          {onDismissNotice ? (
            <button type="button" className="rv-cenas-btn" onClick={onDismissNotice} aria-label={t('dlm_btn_close')}>
              <Icon name="close" size={12} />
            </button>
          ) : null}
        </div>
      ) : null}

      {!hasEnoughKeyframes ? <p className="rv-cenas-vazia">{t('rv_video_need_scenes')}</p> : null}
    </>
  );
});
