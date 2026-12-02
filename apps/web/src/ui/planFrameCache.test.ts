import { describe, expect, it, vi } from 'vitest';
import { createEmptyProject } from '@hestia/model';
import { obterOuMontarListaPlanta, somenteChromeDaFaixaMudou, type AtualizacaoPlanta } from './planFrameCache.ts';

describe('planFrameCache', () => {
  it('reaproveita a lista de desenho em cache quando projeto, versão, nível e contexto não mudam', () => {
    const p1 = createEmptyProject('a');
    const falsoUpdate = { mock: 'update-1' } as unknown as AtualizacaoPlanta;
    const montar = vi.fn(() => falsoUpdate);

    const a = obterOuMontarListaPlanta(
      { project: p1, version: 1, levelId: 'lv_0', contexto: 'ctx-1', dinamico: 'idle' },
      montar,
    );
    const b = obterOuMontarListaPlanta(
      { project: p1, version: 1, levelId: 'lv_0', contexto: 'ctx-1', dinamico: 'idle' },
      montar,
    );

    expect(a.cacheHit).toBe(false);
    expect(b.cacheHit).toBe(true);
    expect(b.atualizacao).toBe(falsoUpdate);
    expect(montar).toHaveBeenCalledTimes(1);
  });

  it('invalida o cache quando versão, nível, contexto ou referência do projeto mudam', () => {
    const p1 = createEmptyProject('a');
    const p2 = createEmptyProject('b');
    const montar = vi.fn(() => ({ mock: Math.random() } as unknown as AtualizacaoPlanta));

    obterOuMontarListaPlanta({ project: p1, version: 1, levelId: 'lv_0', contexto: 'c', dinamico: 'd' }, montar);
    obterOuMontarListaPlanta({ project: p1, version: 2, levelId: 'lv_0', contexto: 'c', dinamico: 'd' }, montar);
    obterOuMontarListaPlanta({ project: p1, version: 2, levelId: 'lv_1', contexto: 'c', dinamico: 'd' }, montar);
    obterOuMontarListaPlanta({ project: p1, version: 2, levelId: 'lv_1', contexto: 'c2', dinamico: 'd' }, montar);
    obterOuMontarListaPlanta({ project: p2, version: 2, levelId: 'lv_1', contexto: 'c2', dinamico: 'd' }, montar);

    expect(montar).toHaveBeenCalledTimes(5);
  });

  it('somenteChromeDaFaixaMudou ignora ribbon, fileMenu, status e cursor, mas detecta tool e selection', () => {
    const base = { ribbon: 'arquitetura', fileMenu: false, status: 'ok', cursor: { x: 0, y: 0 }, tool: 'select', selection: [] as string[] };
    const mudRib = { ...base, ribbon: 'vista', fileMenu: true, status: 'outro', cursor: { x: 1, y: 2 } };
    const mudTool = { ...base, tool: 'wall' };
    const mudSel = { ...base, selection: ['w1'] };

    expect(somenteChromeDaFaixaMudou(mudRib, base)).toBe(true);
    expect(somenteChromeDaFaixaMudou(mudTool, base)).toBe(false);
    expect(somenteChromeDaFaixaMudou(mudSel, base)).toBe(false);
  });
});
