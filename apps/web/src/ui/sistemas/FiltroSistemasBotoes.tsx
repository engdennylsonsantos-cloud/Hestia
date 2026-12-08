import { useState, type ReactElement } from 'react';
import type { AlvoFiltroSistemas, FiltroSistemasVista } from '@hestia/model';
import { useT } from '../../editor/i18n.ts';
import { Botao } from '../kit/index.ts';
import { vars } from '../kit/vars.ts';
import { aplicarFiltro, estadoDaChave, PALETA_FILTRO, planejarCor, planejarIsolar, planejarMeioTom, planejarOcultar } from './filtroSistemasAcoes.ts';

/*
 * Botões do filtro de sistemas numa linha do navegador (ficha M60): olho (ocultar/mostrar), meio-tom, cor e "Só este sistema".
 * Cada clique grava na vista ativa e é uma transação (Ctrl+Z desfaz em 1 passo). Apresentação pura: o alvo, o filtro atual e a lista de
 * chaves vêm de fora.
 */

interface Props {
  chave: string;
  rotulo: string;
  alvo: AlvoFiltroSistemas;
  filtro: FiltroSistemasVista | undefined;
  todas: readonly string[];
}

export function FiltroSistemasBotoes({ chave, rotulo, alvo, filtro, todas }: Props): ReactElement {
  const { t } = useT();
  const [paleta, setPaleta] = useState(false);
  const estado = estadoDaChave(filtro, chave);
  const cor = (c: string | undefined): void => {
    aplicarFiltro(planejarCor(filtro, alvo, chave, c), 'Cor do sistema na vista');
    setPaleta(false);
  };
  return (
    <span className="fs-botoes">
      <Botao variante="icon" icone="eye" aria-label={`${estado.oculto ? t('m60_mostrar') : t('m60_ocultar')}: ${rotulo}`} title={estado.oculto ? t('m60_mostrar') : t('m60_ocultar')} ligado={estado.oculto} onClick={() => aplicarFiltro(planejarOcultar(filtro, alvo, chave), 'Ocultar sistema na vista')} />
      <Botao variante="small" aria-label={`${t('m60_meio_tom')}: ${rotulo}`} title={t('m60_meio_tom')} ligado={estado.meioTom} onClick={() => aplicarFiltro(planejarMeioTom(filtro, alvo, chave), 'Meio-tom do sistema na vista')}>{t('m60_meio_tom')}</Botao>
      <Botao variante="small" aria-label={`${t('m60_cor')}: ${rotulo}`} title={t('m60_cor')} ligado={estado.cor !== undefined} onClick={() => setPaleta((a) => !a)}>
        <span className="fs-amostra" style={vars({ '--cor': estado.cor })} />
        {t('m60_cor')}
      </Botao>
      <Botao variante="small" aria-label={`${t('m60_so_este')}: ${rotulo}`} title={t('m60_so_este')} onClick={() => aplicarFiltro(planejarIsolar(filtro, alvo, chave, todas), 'Isolar sistema na vista')}>{t('m60_so_este')}</Botao>
      {paleta ? (
        <span className="fs-paleta" role="listbox" aria-label={t('m60_cor')}>
          {PALETA_FILTRO.map((c) => (
            <button key={c} type="button" role="option" aria-selected={estado.cor === c} aria-label={c} className="fs-amostra fs-escolha" style={vars({ '--cor': c })} onClick={() => cor(c)} />
          ))}
          <Botao variante="small" onClick={() => cor(undefined)}>{t('m60_sem_cor')}</Botao>
        </span>
      ) : null}
    </span>
  );
}
