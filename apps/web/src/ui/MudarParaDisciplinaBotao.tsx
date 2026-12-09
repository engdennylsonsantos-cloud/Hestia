import type { ReactElement } from 'react';
import { rotuloDaDisciplina } from '@hestia/model';
import { editor } from '../editor/controller.ts';
import { useT } from '../editor/i18n.ts';
import { mudarParaDisciplina, ofertaVisivel, useOfertaDisciplina } from '../editor/ofertaDisciplina.ts';
import { useUi } from '../editor/state.ts';
import { Botao } from './kit/index.ts';

/** Botão "Mudar para <disciplina>" da barra de status (ficha M61): aparece só enquanto o aviso que o gerou está na barra. */
export function MudarParaDisciplinaBotao(): ReactElement | null {
  const { t, lang } = useT();
  const oferta = useOfertaDisciplina((s) => s.oferta);
  const status = useUi((s) => s.status);
  if (!oferta || !ofertaVisivel(oferta, status, lang)) return null;
  return (
    <Botao variante="small" onClick={() => mudarParaDisciplina(oferta.disciplina)}>
      {t('m61_mudar_para', { disciplina: rotuloDaDisciplina(editor.project, lang, oferta.disciplina) })}
    </Botao>
  );
}
