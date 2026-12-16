/**
 * Miniatura de uma captura (W10c): `<img>` com Blob URL e `object-fit`, carregada só quando o
 * cartão entra na tela (IntersectionObserver) — uma grade de 500 capturas não lê 500 PNGs de uma vez.
 *
 * EXR é HDR linear e MP4 é vídeo: nenhum dos dois abre em `<img>`. O cartão mostra o selo `EXR`
 * ou o selo ▶ de vídeo, sem decodificar o arquivo para gerar miniatura.
 */

import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useT } from '../../../editor/i18n.ts';
import { extensaoDaCaptura, formatarResolucao, medidaDaCaptura, type Captura } from './capturas.ts';
import type { GaleriaHost } from './host.ts';
import { converterCaminhoParaSrc } from './host.ts';
import { useMiniaturaCaptura } from './imagens.ts';

/** Primeiro quadro do vídeo como miniatura: `#t=0.1` faz o `<video>` pintar um quadro sem tocar. */
const INSTANTE_QUADRO_CAPA = '#t=0.1';

/** URL do vídeo (via host) só enquanto o cartão está visível; `null` sem host de caminho ou em falha. */
function useUrlVideoMiniatura(host: GaleriaHost, nome: string, ativa: boolean): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    setSrc(null);
    if (!ativa || !host.caminho) return;
    let vivo = true;
    host
      .caminho(nome)
      .then((caminho) => {
        if (vivo) setSrc(caminho ? converterCaminhoParaSrc(caminho) : null);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [host, nome, ativa]);
  return src;
}

/** Margem do observador: carrega um pouco antes de o cartão aparecer na rolagem. */
const MARGEM_OBSERVADOR = '300px';

export interface MiniaturaProps {
  captura: Captura;
  host: GaleriaHost;
}

export function Miniatura({ captura, host }: MiniaturaProps): ReactElement {
  const { t } = useT();
  const alvo = useRef<HTMLSpanElement | null>(null);
  const [visivel, setVisivel] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    if (visivel) return;
    const elemento = alvo.current;
    if (!elemento || typeof IntersectionObserver === 'undefined') return;
    const observador = new IntersectionObserver(
      (entradas) => {
        if (entradas.some((entrada) => entrada.isIntersecting)) setVisivel(true);
      },
      { rootMargin: MARGEM_OBSERVADOR },
    );
    observador.observe(elemento);
    return () => observador.disconnect();
  }, [visivel]);

  const extensao = extensaoDaCaptura(captura.nome);
  const video = extensao === 'mp4';
  const exr = extensao === 'exr';
  const imagem = useMiniaturaCaptura(host, captura, visivel && !exr && !video);
  const medida = imagem.medida ?? medidaDaCaptura(captura);
  const srcVideo = useUrlVideoMiniatura(host, captura.nome, visivel && video);

  return (
    <span className="rv-gal-thumb" ref={alvo}>
      {imagem.url ? (
        <img className="rv-gal-thumb-img" src={imagem.url} alt="" loading="lazy" decoding="async" draggable={false} />
      ) : video ? (
        <span className="rv-gal-thumb-vazia rv-gal-thumb-video" aria-hidden="true">
          {srcVideo ? (
            <video
              className="rv-gal-thumb-img rv-gal-thumb-capa"
              src={`${srcVideo}${INSTANTE_QUADRO_CAPA}`}
              muted
              playsInline
              preload="metadata"
              tabIndex={-1}
            />
          ) : null}
          <span className="rv-gal-video-selo">▶ {t('rv_gallery_video_badge')}</span>
        </span>
      ) : (
        <span className={exr ? 'rv-gal-thumb-vazia rv-gal-thumb-exr' : 'rv-gal-thumb-vazia'} aria-hidden="true" />
      )}
      {medida ? <span className="rv-gal-selo">{formatarResolucao(medida)}</span> : null}
      {imagem.falhou ? <span className="rv-gal-selo rv-gal-selo-falha">{t('rv_gallery_missing')}</span> : null}
    </span>
  );
}
