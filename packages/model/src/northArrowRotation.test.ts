import { describe, expect, it } from 'vitest';
import { comandoRotacaoDaSetaNorte } from './annotationFamilies.ts';
import { createEmptyProject } from './defaults.ts';
import { ProjectStore } from './history.ts';
import { localizacaoDe, norteVerdadeiroEmGraus } from './localizacao.ts';

const GRAU = Math.PI / 180;

describe('comandoRotacaoDaSetaNorte: caminho único do campo e do desenho', () => {
  it('seta verdadeira grava a Localização preservando o resto e um desfazer volta o norte', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'setLocalizacao', localizacao: { origemE: 500000, origemN: 7000000, cotaZero: 760, norteVerdadeiro: 10 * GRAU, sistema: 'SIRGAS 2000 / UTM 23S' } });
    const seta = { id: 'sy1', rotation: 0 };
    s.exec(comandoRotacaoDaSetaNorte(s.project, seta, { indica: 'verdadeiro' }, 23.5, { levelId: 'lv_0' }));
    expect(norteVerdadeiroEmGraus(s.project)).toBeCloseTo(23.5, 12);
    expect(localizacaoDe(s.project).origemE).toBe(500000);
    expect(localizacaoDe(s.project).sistema).toBe('SIRGAS 2000 / UTM 23S');
    s.undo();
    expect(norteVerdadeiroEmGraus(s.project)).toBeCloseTo(10, 12);
  });

  it('seta do +y grava só a rotação da instância e não mexe no norte', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'addSymbol', levelId: 'lv_0', item: { id: 'sy1', kind: 'northArrow', at: { x: 5, y: 5 }, rotation: 0 } });
    s.exec(comandoRotacaoDaSetaNorte(s.project, { id: 'sy1', rotation: 0 }, { indica: 'projeto' }, 45, { levelId: 'lv_0' }));
    expect(s.project.levels[0]!.symbols![0]!.rotation).toBe(45);
    expect(norteVerdadeiroEmGraus(s.project)).toBeCloseTo(0, 12);
  });
});
