import { useState, type ReactElement } from 'react';
import type { Component } from '@hestia/model';
import { editor, useProject } from '../editor/controller.ts';
import { useT } from '../editor/i18n.ts';
import { useUi } from '../editor/state.ts';
import type { OpcaoSeletor } from './SeletorEstavel.tsx';
import { Aviso, LinhaCampo, ListaSuspensa } from './kit/index.ts';
import { resumoPecasDaSelecao, trocarPecaPeloPainel } from './componentPropPeca.ts';

/** Seletor de família compatível para peças de conexão MEP (M11), acima do seletor de Tipo. */
export function SeletorPecaConexao({ components }: { components: readonly Component[] }): ReactElement | null {
  const { t } = useT();
  const p = useProject();
  const [aviso, setAviso] = useState<string | null>(null);
  const resumo = resumoPecasDaSelecao(p, components);
  if (resumo.opcoes.length === 0) return null;

  const opcoes: OpcaoSeletor[] = [];
  if (resumo.atualFamilyId) {
    const atualNome = p.componentFamilies?.[resumo.atualFamilyId]?.nome ?? resumo.atualFamilyId;
    opcoes.push({ valor: resumo.atualFamilyId, rotulo: atualNome });
  } else {
    opcoes.push({ valor: '__misto__', rotulo: t('mov_varios') });
  }
  for (const o of resumo.opcoes) {
    const extra = o.recusa === 'refazer_ramal'
      ? ` (${t('m11_refaz_ramal')})`
      : o.comReducao
        ? ` (${t('m11_com_reducao')})`
        : '';
    opcoes.push({ valor: o.familyId, rotulo: `${o.nome}${extra}` });
  }

  const onChange = (novaFamId: string): void => {
    if (!novaFamId || novaFamId === '__misto__' || novaFamId === resumo.atualFamilyId) return;
    const item = resumo.opcoes.find((o) => o.familyId === novaFamId);
    const r = trocarPecaPeloPainel(editor.store, components.map((c) => c.id), novaFamId, item?.tipoId);
    if (!r.ok) {
      setAviso(r.motivo ?? t('m11_sem_opcoes'));
      useUi.setState({ status: { key: 'm11_sem_opcoes' } });
      return;
    }
    setAviso(r.alertas.length > 0 ? r.alertas.join(' ') : null);
    useUi.setState({ status: { key: 'm11_trocadas', args: { n: r.trocadas } } });
  };

  return (
    <>
      <LinhaCampo rotulo={t('m11_peca_conexao')} id="p-comp-peca">
        <ListaSuspensa
          id="p-comp-peca"
          value={resumo.atualFamilyId ?? '__misto__'}
          opcoes={opcoes}
          ariaLabel={t('m11_peca_conexao')}
          onChange={onChange}
        />
      </LinhaCampo>
      {aviso ? <Aviso nivel="aviso">{aviso}</Aviso> : null}
    </>
  );
}
