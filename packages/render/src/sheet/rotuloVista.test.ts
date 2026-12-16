import { describe, expect, it } from 'vitest';
import { createEmptyProject, emptyTitleBlock, makeWall, migrateProject, type Project, type Sheet, type SheetViewport, type Wall } from '@hestia/model';
import { buildSheetDrawList } from './build.ts';

const sheet = (viewports: SheetViewport[], over: Partial<Sheet> = {}): Sheet => ({
  id: 'sh1',
  number: 'A-101',
  name: 'Planta',
  size: 'A3',
  orientation: 'landscape',
  margin: 10,
  titleBlock: { ...emptyTitleBlock(), project: 'Casa', client: 'Cliente', author: 'Autor', date: '2026-10-22', revision: 'R0' },
  viewports,
  ...over,
});

const planVp = (over: Partial<SheetViewport> = {}): SheetViewport => ({
  id: 'v1',
  view: { kind: 'plan', levelId: 'lv_0' },
  at: { x: 20, y: 20 },
  size: { w: 200, h: 150 },
  scale: 100,
  ...over,
});

function projectWith(over: Partial<Sheet> = {}, viewports: SheetViewport[] = [planVp()]): Project {
  const p = createEmptyProject();
  const w = makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } });
  p.elements[w.id] = { ...w, order: 1 } as Wall;
  p.nextOrder = 2;
  p.sheets = [sheet(viewports, over)];
  return p;
}

function furnitureOf(p: Project) {
  const list = buildSheetDrawList(p, 'sh1')!;
  return list.groups[list.groups.length - 1]!;
}

describe('rótulo de vista na prancha: posição e tamanhos', () => {
  it('projeto novo: nome 2,5 mm e escala abaixo da linha com 2,0 mm', () => {
    const f = furnitureOf(projectWith());
    const nome = f.texts.find((t) => t.text === 'Térreo')!;
    const escala = f.texts.find((t) => t.text === '1:100')!;
    const linha = f.paths.find((p) => !p.closed && p.pts.length === 2 && p.pts.every((q) => Math.abs(q.y - 15.5) < 1e-9))!;
    expect(nome.at).toEqual({ x: 20, y: 16.5 });
    expect(nome.sizeMm).toBe(2.5);
    expect(escala.at).toEqual({ x: 20, y: 13 });
    expect(escala.sizeMm).toBe(2);
    expect(escala.sizeMm).toBeLessThan(nome.sizeMm);
    expect(linha.pts[0]!.y - escala.at.y - escala.sizeMm).toBeCloseTo(0.5, 9);
  });

  it('posição ao lado: a escala fica na mesma linha do nome, à direita', () => {
    const f = furnitureOf(projectWith({ viewLabel: { scalePosition: 'beside' } }));
    const nome = f.texts.find((t) => t.text === 'Térreo')!;
    const escala = f.texts.find((t) => t.text === '1:100')!;
    expect(escala.at.y).toBe(nome.at.y);
    // Nome com 6 caracteres a 2,5 mm (largura média 0,6) + folga de 2 mm.
    expect(escala.at.x).toBeCloseTo(20 + 6 * 2.5 * 0.6 + 2, 9);
    expect(escala.at.y).toBe(16.5);
  });

  it('tamanhos do nome, da escala e do número vêm da prancha; o número aparece antes do nome', () => {
    const v = planVp({ number: 'A-7' });
    const f = furnitureOf(projectWith({ viewLabel: { nameSizeMm: 3.5, scaleSizeMm: 1.75, numberSizeMm: 2.25, showNumber: true } }, [v]));
    const numero = f.texts.find((t) => t.text === 'A-7')!;
    const nome = f.texts.find((t) => t.text === 'Térreo')!;
    const escala = f.texts.find((t) => t.text === '1:100')!;
    expect(numero.sizeMm).toBe(2.25);
    expect(numero.at).toEqual({ x: 20, y: 16.5 });
    expect(nome.sizeMm).toBe(3.5);
    expect(nome.at.x).toBeCloseTo(20 + 3 * 2.25 * 0.6 + 1.5, 9);
    expect(escala.sizeMm).toBe(1.75);
    expect(escala.at.x).toBe(nome.at.x);
    expect(escala.at.y).toBeLessThan(nome.at.y);
  });

  it('mostrar/ocultar escala e número e linha sob o nome', () => {
    const semNum = furnitureOf(projectWith({ viewLabel: { showNumber: false, showScale: false, rule: false } }));
    expect(semNum.texts.map((t) => t.text)).toContain('Térreo');
    expect(semNum.texts.map((t) => t.text)).not.toContain('1:100');
    expect(semNum.texts.map((t) => t.text)).not.toContain('1');
    expect(semNum.paths.some((p) => !p.closed && p.pts.length === 2 && p.pts.every((q) => Math.abs(q.y - 15.5) < 1e-9))).toBe(false);

    const comNum = furnitureOf(projectWith({ viewLabel: { showNumber: true, showScale: true, rule: true } }));
    expect(comNum.texts.map((t) => t.text)).toContain('1');
    expect(comNum.texts.map((t) => t.text)).toContain('1:100');
  });

  it('configuração por vista sobrescreve a da prancha', () => {
    const v = planVp({ label: { scalePosition: 'beside', scaleSizeMm: 3, nameSizeMm: 3, numberSizeMm: 3, showNumber: true, number: 'V1' } });
    const f = furnitureOf(projectWith({ viewLabel: { scalePosition: 'below', scaleSizeMm: 1.5 } }, [v]));
    const nome = f.texts.find((t) => t.text === 'Térreo')!;
    const escala = f.texts.find((t) => t.text === '1:100')!;
    expect(f.texts.find((t) => t.text === 'V1')?.sizeMm).toBe(3);
    expect(nome.sizeMm).toBe(3);
    expect(escala.sizeMm).toBe(3);
    expect(escala.at.y).toBe(nome.at.y);
  });

  it('projeto antigo sem configuração mantém a escala ao lado, no mesmo tamanho do nome', () => {
    const raw = JSON.parse(JSON.stringify(createEmptyProject())) as Record<string, unknown>;
    delete raw.sheetViewLabel;
    raw.schemaVersion = 36;
    const p = migrateProject(raw);
    const w = makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } });
    p.elements[w.id] = { ...w, order: 1 } as Wall;
    p.nextOrder = 2;
    p.sheets = [sheet([planVp()])];
    const f = furnitureOf(p);
    const nome = f.texts.find((t) => t.text === 'Térreo')!;
    const escala = f.texts.find((t) => t.text === '1:100')!;
    expect(nome.sizeMm).toBe(2.5);
    expect(escala.sizeMm).toBe(2.5);
    expect(escala.at.y).toBe(nome.at.y);
    expect(escala.at.x).toBeCloseTo(20 + 6 * 2.5 * 0.6 + 2, 9);
  });
});
