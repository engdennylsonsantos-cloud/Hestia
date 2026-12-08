import { useEffect, useState, type ReactElement } from 'react';
import type { PassoSugerido } from '@hestia/engine';
import { useProjectVersion } from '../../editor/controller.ts';
import { useT } from '../../editor/i18n.ts';
import { useUi } from '../../editor/state.ts';
import { Botao } from '../kit/index.ts';
import { ATRASO_PROXIMO_PASSO_MS, definirGuiaOculto, executarPasso, ignorarPasso, passosAtuais, useGuia } from './proximoPassoAcoes.ts';
import './proximoPasso.css';

/*
 * Barra fina "Próximo passo" acima da barra de status (ficha M62): UMA sugestão por vez, sem animação. Recalcula 500 ms depois da última
 * mudança, só da disciplina de trabalho ativa. Nunca diz onde colocar um ponto elétrico. "Ocultar guia" guarda a preferência no navegador.
 */
export function ProximoPassoBarra(): ReactElement | null {
  const { t } = useT();
  const oculto = useGuia((s) => s.oculto);
  const versao = useProjectVersion();
  const levelId = useUi((s) => s.levelId);
  const planViewId = useUi((s) => s.planViewId);
  const minha = useUi((s) => s.minhaDisciplina);
  const [passo, setPasso] = useState<PassoSugerido | null>(null);
  useEffect(() => {
    if (oculto) { setPasso(null); return undefined; }
    const id = setTimeout(() => setPasso(passosAtuais()[0] ?? null), ATRASO_PROXIMO_PASSO_MS);
    return () => clearTimeout(id);
  }, [oculto, versao, levelId, planViewId, minha]);
  if (oculto || !passo) return null;
  const texto = t(`m62_${passo.textoChave}` as never, passo.args);
  return (
    <div className="pp-barra" role="status" aria-label={t('m62_titulo')} data-passo={passo.chave}>
      <span className="pp-rotulo">{t('m62_titulo')}</span>
      <span className="pp-texto">{texto}</span>
      <Botao variante="small" onClick={() => executarPasso(passo)}>{t('m62_fazer')}</Botao>
      <Botao variante="small" onClick={() => ignorarPasso(passo.chave)}>{t('m62_ignorar')}</Botao>
      <Botao variante="small" onClick={() => definirGuiaOculto(true)}>{t('m62_ocultar')}</Botao>
    </div>
  );
}
