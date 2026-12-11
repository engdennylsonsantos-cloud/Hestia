import type { ReactElement } from 'react';
import { fiacaoDoProjeto } from '@hestia/engine';
import type { Component, Project } from '@hestia/model';
import { useProject } from '../editor/controller.ts';
import { useT } from '../editor/i18n.ts';
import { linhaDoCondutor, textoDaOcupacao, type Tradutor } from './circuitos/fiacaoTexto.ts';
import { Group } from './fields.tsx';

/** Parte de apresentação (testável sem o editor): a seção "Condutores no trecho" de UMA peça de eletroduto, ou `null`. */
export function CondutoresDoTrecho({ p, peca, t }: { p: Project; peca: Component; t: Tradutor }): ReactElement | null {
  if (p.circuitosEletricos === undefined || p.componentFamilies?.[peca.familyId]?.categoria !== 'eletroduto') return null;
  const f = fiacaoDoProjeto(p).trechos[peca.id];
  if (!f) {
    return (
      <Group title={t('fio_grp')}>
        <div className="hint" data-fiacao="vazio">{t('fio_sem')}</div>
      </Group>
    );
  }
  const ocupacao = textoDaOcupacao(f, t);
  return (
    <Group title={t('fio_grp')}>
      <ul className="fiacao-lista" data-fiacao="condutores" style={{ margin: 0, paddingLeft: 0, listStyle: 'none' }}>
        {f.condutores.map((c) => (
          <li key={c.id} className="prow" data-papel={c.papel} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span aria-hidden style={{ flex: '0 0 10px', height: 10, borderRadius: 2, background: c.cor, border: '1px solid rgba(0,0,0,.35)' }} />
            <span className="val" style={{ textAlign: 'left' }}>{linhaDoCondutor(p, c, t)}</span>
          </li>
        ))}
      </ul>
      <div className={ocupacao.acima ? 'hint warn' : 'hint'} data-fiacao="ocupacao" role={ocupacao.acima ? 'alert' : undefined} style={ocupacao.acima ? { color: '#c92a2a' } : undefined}>{ocupacao.texto}</div>
    </Group>
  );
}

/*
 * Seção "Condutores no trecho" do painel de propriedades de um eletroduto (fiação como objeto): lista os condutores que passam
 * pela peça, com seção, cor e circuito, e a taxa de ocupação contra o limite do projeto. Só aparece com uma peça de eletroduto
 * selecionada e circuitos no projeto; nas demais peças não ocupa lugar.
 */
export function ComponenteCondutores({ components }: { components: readonly Component[] }): ReactElement | null {
  const p = useProject();
  const { t } = useT();
  if (components.length !== 1) return null;
  return <CondutoresDoTrecho p={p} peca={components[0]!} t={t as unknown as Tradutor} />;
}
