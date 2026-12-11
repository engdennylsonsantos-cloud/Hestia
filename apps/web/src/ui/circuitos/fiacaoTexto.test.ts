import { createEmptyProject, familiaDaBiblioteca, type Component, type Familia, type Project } from '@hestia/model';
import { fiacaoDoProjeto } from '@hestia/engine';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { CondutoresDoTrecho } from '../ComponenteCondutores.tsx';
import { t as traduzir, useI18n, type Lang } from '../../editor/i18n.ts';
import { conferirEletrica } from './conferirEletrica.ts';
import { linhaDoCondutor, textoDaOcupacao, type Tradutor } from './fiacaoTexto.ts';

/* Texto da fiação no painel do trecho e na conferência elétrica, nos sete idiomas. */

const IDS = ['fam_quadro_distribuicao_eletrico', 'fam_eletroduto_rigido', 'fam_caixa_octogonal', 'fam_luz_plafon'];
const FAMILIAS: Familia[] = IDS.map((id) => structuredClone(familiaDaBiblioteca(id)!));
const comp = (id: string, familyId: string, extra: Partial<Component> = {}): Component => ({
  id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', order: 0, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: id, ...extra,
});

function projeto(extra: Partial<Project> = {}): Project {
  const els = [comp('qd', IDS[0]!), comp('t1', IDS[1]!, { typeId: 'dn20', values: { L: 3000 }, inclinacao: [Math.PI / 2, 0] }), comp('cx', IDS[2]!), comp('lamp', IDS[3]!, { caixaId: 'cx' })];
  els[0]!.ligacoes = { a: { componenteId: 't1', ligacaoId: 'a' } };
  els[1]!.ligacoes = { a: { componenteId: 'qd', ligacaoId: 'a' }, b: { componenteId: 'cx', ligacaoId: 'a' } };
  els[2]!.ligacoes = { a: { componenteId: 't1', ligacaoId: 'b' } };
  return {
    ...createEmptyProject('f'),
    componentFamilies: Object.fromEntries(FAMILIAS.map((f) => [f.id, f])),
    elements: Object.fromEntries(els.map((e) => [e.id, e])),
    circuitosEletricos: { C1: { id: 'C1', nome: 'C1', tipo: 'iluminacao', quadroId: 'qd', tensao: 127, cor: '#d9480f', pontos: [{ componenteId: 'lamp', potenciaVA: 100 }] } },
    ...extra,
  };
}
const LANGS: Lang[] = ['pt', 'en', 'es', 'de', 'fr', 'it', 'pl'];
const tr = (lang: Lang): Tradutor => ((k: string, a?: Record<string, string | number>) => traduzir(lang, k as never, a)) as Tradutor;

afterEach(() => useI18n.setState({ lang: 'pt' }));

describe('texto da fiação', () => {
  it('linha do condutor em PT e EN, com circuito, seção e cor', () => {
    const p = projeto();
    const neutro = fiacaoDoProjeto(p).trechos.t1!.condutores.find((c) => c.papel === 'neutro')!;
    expect(linhaDoCondutor(p, neutro, tr('pt'))).toBe('Neutro 1,5 mm² · azul · C1');
    expect(linhaDoCondutor(p, neutro, tr('en'))).toBe('Neutral 1,5 mm² · blue · C1');
  });

  it('todas as chaves da fiação existem nos 7 idiomas, sem ficar igual à chave', () => {
    const p = projeto();
    const f = fiacaoDoProjeto(p).trechos.t1!;
    for (const lang of LANGS) {
      for (const c of f.condutores) expect(linhaDoCondutor(p, c, tr(lang)), lang).not.toMatch(/fio_/);
      expect(textoDaOcupacao(f, tr(lang)).texto, lang).not.toMatch(/fio_/);
    }
  });

  it('ocupação acima do limite sai com o aviso; abaixo, o texto normal', () => {
    const baixo = textoDaOcupacao(fiacaoDoProjeto(projeto()).trechos.t1!, tr('pt'));
    expect(baixo.acima).toBe(false);
    expect(baixo.texto).toMatch(/limite 40 %/);
    const alto = textoDaOcupacao(fiacaoDoProjeto(projeto({ dimensionamentoEletrico: { fiacao: { ocupacaoMaxPct: 3 } } })).trechos.t1!, tr('pt'));
    expect(alto.acima).toBe(true);
    expect(alto.texto).toMatch(/acima do limite/);
  });

  it('Conferir elétrica lista o eletroduto cheio demais; sem excesso não lista', () => {
    expect(conferirEletrica(projeto()).some((i) => i.codigo === 'eletroduto_ocupacao_acima')).toBe(false);
    const item = conferirEletrica(projeto({ dimensionamentoEletrico: { fiacao: { ocupacaoMaxPct: 3 } } })).find((i) => i.codigo === 'eletroduto_ocupacao_acima');
    expect(item).toMatchObject({ gravidade: 'aviso', elementId: 't1' });
    expect(item!.texto).toMatch(/3 condutores/);
  });

  it('o painel do trecho lista os condutores, a cor e a ocupação (renderizado), e some fora de eletroduto', () => {
    const p = projeto();
    const html = renderToStaticMarkup(createElement(CondutoresDoTrecho, { p, peca: p.elements.t1 as Component, t: tr('pt') }));
    expect(html).toContain('data-fiacao="condutores"');
    for (const papel of ['Fase', 'Neutro', 'Terra']) expect(html).toContain(`${papel} 1,5 mm² · `);
    expect(html).toContain('background:#1c7ed6');
    expect(html).toContain('Ocupação do eletroduto');
    expect(renderToStaticMarkup(createElement(CondutoresDoTrecho, { p, peca: p.elements.cx as Component, t: tr('pt') }))).toBe('');
    const cheio = projeto({ dimensionamentoEletrico: { fiacao: { ocupacaoMaxPct: 3 } } });
    expect(renderToStaticMarkup(createElement(CondutoresDoTrecho, { p: cheio, peca: cheio.elements.t1 as Component, t: tr('en') }))).toContain('Fill above the limit');
  });
});
