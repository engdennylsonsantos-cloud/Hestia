import type { ReactElement } from 'react';
import { pecasDeLinhaCompativeis } from '@hestia/tools';
import { useProject } from '../editor/controller.ts';
import { useT } from '../editor/i18n.ts';
import { useUi } from '../editor/state.ts';
import { Botao, Dica, LinhaCampo, ListaSuspensa, Secao } from './kit/index.ts';

/** Painel de opções da ferramenta Peça em linha (M15), escrito só sobre `./kit`. */
export function PecaLinhaProperties(): ReactElement {
  const p = useProject();
  const { t } = useT();
  const options = useUi((s) => s.options);
  const pecas = pecasDeLinhaCompativeis(p);
  const selecionada = options.pecaLinhaFamilyId && pecas.some((x) => x.familyId === options.pecaLinhaFamilyId)
    ? options.pecaLinhaFamilyId
    : (pecas[0]?.familyId ?? '');
  const giro = ((options.pecaLinhaGiro ?? 0) % 4 + 4) % 4;
  const set = (patch: Partial<typeof options>): void => useUi.setState((s) => ({ options: { ...s.options, ...patch } }));

  return (
    <Secao titulo={t('m15_painel_titulo')}>
      <LinhaCampo rotulo={t('m15_peca_rotulo')} id="place-peca-linha">
        <ListaSuspensa
          id="place-peca-linha"
          value={selecionada}
          opcoes={pecas.map((q) => ({ valor: q.familyId, rotulo: q.nome }))}
          ariaLabel={t('m15_peca_rotulo')}
          onChange={(v) => set({ pecaLinhaFamilyId: v })}
        />
      </LinhaCampo>
      <div className="prow">
        <span className="plabel">{t('m15_giro_rotulo')}</span>
        <Botao variante="small" onClick={() => set({ pecaLinhaGiro: (giro + 1) % 4 })}>
          {`${giro * 90}° (+90°)`}
        </Botao>
      </div>
      <Dica>{t('m15_dica_atalhos')}</Dica>
    </Secao>
  );
}
