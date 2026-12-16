import { interruptoresDoComando, resumoDoComando } from '@hestia/engine';
import type { ComandoEletrico, Id, TipoComandoEletrico } from '@hestia/model';
import { useMemo, type ReactElement } from 'react';
import { editor, useProject } from '../../editor/controller.ts';
import { useT, type Lang } from '../../editor/i18n.ts';
import { useUi } from '../../editor/state.ts';
import { Botao, Secao, Vazio } from '../kit/index.ts';
import { textoDe } from './circuitosAcoes.ts';

/*
 * Seção "Comandos de iluminação" (ficha M56): lista o que cada interruptor acende, deixa selecionar ou apagar o comando e
 * liga a ferramenta Interruptor. Só mostra e grava o que o usuário pediu; nada é sugerido.
 */

const CHAVE_TIPO: Record<TipoComandoEletrico, 'm56_tipo_simples' | 'm56_tipo_paralelo' | 'm56_tipo_intermediario'> = {
  simples: 'm56_tipo_simples',
  paralelo: 'm56_tipo_paralelo',
  intermediario: 'm56_tipo_intermediario',
};

/** Ids que o comando envolve (interruptores e luminárias), para selecionar no desenho. */
export const idsDoComando = (c: ComandoEletrico): Id[] => [...interruptoresDoComando(c), ...c.luminariaIds];

/** Texto curto de cada comando na lista. */
export function textoDoComando(c: ComandoEletrico, lang: Lang = 'pt'): string {
  const r = resumoDoComando(c);
  return textoDe('m56_texto', lang, { tipo: textoDe(CHAVE_TIPO[r.tipo], lang), interruptores: r.interruptores, luminarias: r.luminarias });
}

export function ComandosSecao(): ReactElement {
  const project = useProject();
  const { t, lang } = useT();
  const comandos = useMemo(() => Object.values(project.comandosEletricos ?? {}), [project]);
  const selecionar = (c: ComandoEletrico): void => useUi.setState({ selection: idsDoComando(c) });
  const apagar = (c: ComandoEletrico): void => editor.store.exec({ type: 'removeComandoEletrico', id: c.id });
  return (
    <Secao titulo={t('m56_titulo')} recolhivel estadoId="circuitos.comandos" acoes={<Botao variante="small" onClick={() => editor.setTool('interruptor')}>{t('m56_ligar')}</Botao>}>
      {comandos.length === 0 ? (
        <Vazio>{t('m56_vazio')}</Vazio>
      ) : (
        <ul className="circ-pontos" aria-label={t('m56_lista_aria')}>
          {comandos.map((c) => (
            <li key={c.id} className="circ-ponto" data-comando={c.id}>
              <span className="circ-ponto-nome">{textoDoComando(c, lang)}</span>
              <Botao variante="small" onClick={() => selecionar(c)}>{t('m56_selecionar')}</Botao>
              <Botao variante="danger" onClick={() => apagar(c)}>{t('m56_apagar')}</Botao>
            </li>
          ))}
        </ul>
      )}
    </Secao>
  );
}
