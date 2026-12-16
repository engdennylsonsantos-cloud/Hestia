import { describe, expect, it } from 'vitest';
import { createEmptyProject, familiaDaBiblioteca, type Component, type Project } from '@hestia/model';
import { exportIfc } from './ifcExport.ts';
import type { IfcGeometry } from './ifcTypes.ts';

/* Fiação no IFC: um IFCCABLESEGMENT por condutor do circuito, no grupo do circuito, com o Hestia_Condutor. Sem condutor, arquivo igual. */

const TS = '2026-01-01T00:00:00';
const EMPTY: IfcGeometry = { walls: [], openings: [], floors: [], slabs: [], roofs: [], stairs: [] };
const IDS = ['fam_quadro_distribuicao_eletrico', 'fam_eletroduto_rigido', 'fam_caixa_octogonal', 'fam_luz_plafon'];
const count = (text: string, type: string): number => (text.match(new RegExp(`=${type}\\(`, 'g')) ?? []).length;
const linhas = (text: string, type: string): string[] => text.split('\n').filter((l) => new RegExp(`^#\\d+=${type}\\(`).test(l));
const comp = (id: string, familyId: string, extra: Partial<Component> = {}): Component => ({ id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', order: 1, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: id, ...extra });

function projeto(): Project {
  const p = createEmptyProject('Fiação');
  p.componentFamilies = Object.fromEntries(IDS.map((id) => [id, structuredClone(familiaDaBiblioteca(id)!)]));
  const els = [comp('qd', IDS[0]!), comp('t1', IDS[1]!, { typeId: 'dn20', values: { L: 3000 } }), comp('cx', IDS[2]!), comp('lamp', IDS[3]!, { caixaId: 'cx' })];
  els[0]!.ligacoes = { a: { componenteId: 't1', ligacaoId: 'a' } };
  els[1]!.ligacoes = { a: { componenteId: 'qd', ligacaoId: 'a' }, b: { componenteId: 'cx', ligacaoId: 'a' } };
  els[2]!.ligacoes = { a: { componenteId: 't1', ligacaoId: 'b' } };
  for (const e of els) p.elements[e.id] = e;
  p.circuitosEletricos = { c1: { id: 'c1', nome: 'C1', tipo: 'iluminacao', quadroId: 'qd', tensao: 127, cor: '#d9480f', pontos: [{ componenteId: 'lamp', potenciaVA: 100 }] } };
  return p;
}

describe('ifc: fiação', () => {
  it('3 condutores (fase, neutro, terra) viram 3 IFCCABLESEGMENT CONDUCTORSEGMENT, contidos no pavimento', () => {
    const text = exportIfc(projeto(), EMPTY, { timestamp: TS });
    expect(count(text, 'IFCCABLESEGMENT')).toBe(3);
    for (const l of linhas(text, 'IFCCABLESEGMENT')) expect(l).toContain('.CONDUCTORSEGMENT.');
    const m = /^#(\d+)=IFCCABLESEGMENT/m.exec(text);
    expect(m).not.toBeNull();
    const contido = linhas(text, 'IFCRELCONTAINEDINSPATIALSTRUCTURE').join('\n');
    expect(contido).toContain(`#${m![1]}`);
  });

  it('os condutores entram no grupo do circuito, que passa a ter o ponto mais os 3 condutores', () => {
    const text = exportIfc(projeto(), EMPTY, { timestamp: TS });
    const grupo = linhas(text, 'IFCRELASSIGNSTOGROUP').find((l) => /\(([#\d]+,){3}#\d+\)/.test(l));
    expect(grupo).toBeDefined();
  });

  it('o pset Hestia_Condutor (nome fora do reservado Pset_) leva papel, seção, cor e comprimento', () => {
    const text = exportIfc(projeto(), EMPTY, { timestamp: TS });
    expect(count(text, 'IFCPROPERTYSET')).toBeGreaterThan(0);
    expect(text).toContain("'Hestia_Condutor'");
    expect(text).toContain("IFCPROPERTYSINGLEVALUE('Papel',$,IFCLABEL('neutro'),$)");
    expect(text).toContain("IFCPROPERTYSINGLEVALUE('Cor',$,IFCLABEL('azul'),$)");
    expect(text).toMatch(/IFCPROPERTYSINGLEVALUE\('Comprimento',\$,IFCPOSITIVELENGTHMEASURE\(3\.?0*\),\$\)/);
    expect(text).toMatch(/IFCPROPERTYSINGLEVALUE\('SecaoMm2',\$,IFCREAL\(1\.5/);
    expect(text).not.toMatch(/'Pset_Hestia_Condutor'/);
  });

  it('é determinístico e sem circuito ou sem rede não escreve nenhum condutor', () => {
    expect(exportIfc(projeto(), EMPTY, { timestamp: TS })).toBe(exportIfc(projeto(), EMPTY, { timestamp: TS }));
    const sem = projeto();
    delete sem.circuitosEletricos;
    expect(count(exportIfc(sem, EMPTY, { timestamp: TS }), 'IFCCABLESEGMENT')).toBe(0);
    const solta = projeto();
    for (const id of ['qd', 't1', 'cx']) solta.elements[id] = { ...(solta.elements[id] as Component), ligacoes: undefined };
    expect(count(exportIfc(solta, EMPTY, { timestamp: TS }), 'IFCCABLESEGMENT')).toBe(0);
  });
});
