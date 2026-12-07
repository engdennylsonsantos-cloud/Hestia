/**
 * Captura ampliada da galeria (W10c): visualização em tela cheia dentro da view, `Esc` fecha
 * (`UI §6.3`). A imagem é o Blob URL do `<img>` com `object-fit: contain`; a resolução vem do IHDR.
 * Vídeo MP4 abre no player HTML5 com o caminho validado do host convertido pelo `convertFileSrc`.
 */

import { useEffect, useState, type ReactElement } from 'react';
import { useT } from '../../../editor/i18n.ts';
import {
  ehVideo,
  formatarData,
  formatarResolucao,
  formatarTamanho,
  medidaDaCaptura,
  type Captura,
} from './capturas.ts';
import type { GaleriaHost } from './host.ts';
import { converterCaminhoParaSrc } from './host.ts';
import { useImagemCaptura } from './imagens.ts';

export interface VisualizadorCapturaProps {
  captura: Captura;
  host: GaleriaHost;
  onFechar: () => void;
}

/** Player do vídeo da captura (mesma casca da ampliada, controles nativos do HTML5). */
export function PlayerVideoCaptura({ src, nome }: { src: string; nome: string }): ReactElement {
  return (
    <video
      className="rv-gal-ampliada rv-gal-video"
      src={src}
      controls
      playsInline
      preload="metadata"
      aria-label={nome}
    />
  );
}

export function VisualizadorCaptura({ captura, host, onFechar }: VisualizadorCapturaProps): ReactElement {
  const { t, lang } = useT();
  const video = ehVideo(captura.nome);
  const imagem = useImagemCaptura(host, captura.nome, !video);
  const [srcVideo, setSrcVideo] = useState<string | null>(null);
  const [falhouVideo, setFalhouVideo] = useState(false);

  useEffect(() => {
    setSrcVideo(null);
    setFalhouVideo(false);
    if (!video) return;
    if (!host.caminho) {
      setFalhouVideo(true);
      return;
    }
    let vivo = true;
    host
      .caminho(captura.nome)
      .then((caminho) => {
        if (!vivo) return;
        const src = caminho ? converterCaminhoParaSrc(caminho) : null;
        setSrcVideo(src);
        setFalhouVideo(src === null);
      })
      .catch(() => {
        if (vivo) setFalhouVideo(true);
      });
    return () => {
      vivo = false;
    };
  }, [host, captura.nome, video]);

  const medida = video ? imagem.medida ?? medidaDaCaptura(captura) : imagem.medida;
  const sufixoMedida = medida ? ` · ${formatarResolucao(medida)}` : '';
  return (
    <div className="rv-gal-overlay" role="dialog" aria-modal="true" aria-label={t('rv_gallery_view_aria')}>
      <header className="rv-gal-overlay-cabeca">
        <span className="rv-gal-overlay-nome">{captura.nome}</span>
        <span className="rv-gal-overlay-meta">
          {formatarData(captura.modificadoEpochMs, lang)} · {formatarTamanho(captura.tamanhoBytes, lang)}
          {sufixoMedida}
        </span>
        <button type="button" className="rv-btn" onClick={onFechar}>
          {t('rv_gallery_close')}
        </button>
      </header>
      <div className="rv-gal-overlay-corpo">
        {video ? (
          srcVideo ? (
            <PlayerVideoCaptura src={srcVideo} nome={captura.nome} />
          ) : (
            <p className="rv-gal-overlay-estado" role="status">
              {falhouVideo ? t('rv_gallery_missing') : t('rv_gallery_loading_video')}
            </p>
          )
        ) : imagem.url ? (
          <img className="rv-gal-ampliada" src={imagem.url} alt={captura.nome} decoding="async" draggable={false} />
        ) : (
          <p className="rv-gal-overlay-estado" role="status">
            {imagem.falhou ? t('rv_gallery_missing') : t('rv_gallery_loading_image')}
          </p>
        )}
      </div>
    </div>
  );
}
