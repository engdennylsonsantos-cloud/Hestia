import { describe, expect, it } from 'vitest';
import { P, clickAt, makeEnv, tool } from './testEnv.ts';

describe('ferramenta Linha de detalhe: cota da prévia', () => {
  it('cota o comprimento do traço em desenho e limpa ao concluir', () => {
    const { env } = makeEnv();
    const t = tool('detailLine', env);
    expect(t.tempDims!()).toEqual([]);
    clickAt(t, 0, 0);
    t.move(P(3, 4));
    const [dim] = t.tempDims!();
    expect(dim?.value).toBeCloseTo(5, 9);
    clickAt(t, 3, 4);
    expect(t.tempDims!()).toEqual([]);
  });
});

describe('ferramenta Linha de detalhe: estilo de linha', () => {
  it('grava o estilo escolhido e o ajuste do comprimento; sem escolha usa Fina e herda o rótulo', () => {
    const a = makeEnv();
    const t0 = tool('detailLine', a.env);
    clickAt(t0, 0, 0);
    clickAt(t0, 3, 0);
    const l0 = a.store.project.levels.find((l) => l.id === 'lv_0')!.detailLines!.at(-1)!;
    expect(l0.styleId).toBe('ls_fina');
    expect(l0.style).toBeUndefined();
    expect('showLength' in l0).toBe(false);
    const b = makeEnv();
    b.options.detailLineStyleId = 'ls_medida';
    b.options.detailLineShowLength = false;
    const t1 = tool('detailLine', b.env);
    clickAt(t1, 0, 0);
    clickAt(t1, 3, 0);
    const l1 = b.store.project.levels.find((l) => l.id === 'lv_0')!.detailLines!.at(-1)!;
    expect(l1).toMatchObject({ styleId: 'ls_medida', showLength: false });
  });
});
