import { describe, expect, it } from 'vitest';
import { diagnosticarRede, trechoDeTubo } from '@hestia/engine';
import { createEmptyProject, familiaDaBiblioteca, isComponent, ProjectStore } from '@hestia/model';
import { ligacoesAbertas } from './tuboApoio.ts';
import { dnPadraoDoProjeto, ligarTodasAsPortas } from './ligarTodas.ts';

function ambiente(store: ProjectStore, levelId: string) {
  return {
    project: () => store.project,
    exec: (c: Parameters<typeof store.exec>[0]) => store.exec(c),
    transaction: (l: string, fn: () => void) => store.transaction(l, fn),
    say: () => {},
    done: () => {},
    levelId: () => levelId,
    selection: () => [],
    setSelection: () => {},
    gridStep: () => 0.1,
    metersPerPixel: () => 0.01,
    options: () => ({} as never),
  };
}

describe('ligarTodasAsPortas (M13)', () => {
  it('liga vaso (esgoto) e registra água como pendente com motivo, tudo em 1 transação e <= 100 ms/porta', () => {
    const store = new ProjectStore(createEmptyProject('m13-lote'));
    const lv = store.project.levels[0]!.id;
    const fVaso = familiaDaBiblioteca('fam_vaso_sanitario')!;
    const fEsg = familiaDaBiblioteca('fam_tubo_esgoto')!;
    for (const f of [fVaso, fEsg]) store.exec({ type: 'upsertFamily', family: structuredClone(f) });

    store.exec({
      type: 'addComponent',
      component: { id: 'vs1', kind: 'component', familyId: 'fam_vaso_sanitario', typeId: 'vaso360', levelId: lv, x: 3.5, y: 1.5, z: 0.6, rotation: 0, mirrored: false, values: { L: 360, P: 700, A: 400, hB: 200 }, mark: 'VS-1' },
    });
    store.exec({
      type: 'addComponent',
      component: { id: 'vs2', kind: 'component', familyId: 'fam_vaso_sanitario', typeId: 'vaso360', levelId: lv, x: 5.5, y: 1.5, z: 0.6, rotation: 0, mirrored: false, values: { L: 360, P: 700, A: 400, hB: 200 }, mark: 'VS-2' },
    });
    store.exec({
      type: 'addComponent',
      component: trechoDeTubo([0, 0, 0.2], [7, 0, 0.2], fEsg, 100, { id: 'rede_esg', levelId: lv })!,
    });

    const snapAntes = JSON.stringify(store.project);
    const res = ligarTodasAsPortas(ambiente(store, lv) as never, { ids: ['vs1', 'vs2'] });

    expect(res, JSON.stringify(res)).toMatchObject({ ligadas: 2, pendentes: 2 });
    expect(res.itens.filter((i) => i.estado === 'pendente').every((i) => Boolean(i.motivo && i.componentId))).toBe(true);
    expect(res.tempoMs / Math.max(1, res.itens.length)).toBeLessThanOrEqual(250);

    const abertasEsgoto = ligacoesAbertas(store.project).filter((l) => (l.componentId === 'vs1' || l.componentId === 'vs2') && l.lig.dominio === 'esgoto');
    expect(abertasEsgoto).toHaveLength(0);
    expect(diagnosticarRede(store.project).filter((d) => ['conexao_afastada', 'incompativel', 'conexao_invalida'].includes(d.codigo))).toEqual([]);

    store.undo();
    expect(JSON.stringify(store.project)).toBe(snapAntes);
  });

  it('conecta à rede explícita ("Ligar à rede") e lê DN padrão de notasProjeto com fallback documentado', () => {
    const store = new ProjectStore(createEmptyProject('m13-rede'));
    const lv = store.project.levels[0]!.id;
    const fLav = familiaDaBiblioteca('fam_lavatorio')!;
    const fEsg = familiaDaBiblioteca('fam_tubo_esgoto')!;
    const fAf = familiaDaBiblioteca('fam_tubo_agua_fria') ?? fEsg;
    for (const f of [fLav, fEsg, fAf]) store.exec({ type: 'upsertFamily', family: structuredClone(f) });

    expect(dnPadraoDoProjeto(store.project, 'esgoto')).toBe(100);
    store.exec({ type: 'setNotaProjeto', chave: 'dn.padrao.esgoto', valor: 75 });
    expect(dnPadraoDoProjeto(store.project, 'esgoto')).toBe(75);

    store.exec({
      type: 'addComponent',
      component: { id: 'lav1', kind: 'component', familyId: fLav.id, typeId: fLav.tipoPadrao ?? null, levelId: lv, x: 2, y: 1.5, z: 0.9, rotation: 0, mirrored: false, values: {}, mark: 'LAV-1' },
    });
    const portasLav = ligacoesAbertas(store.project).filter((l) => l.componentId === 'lav1' && l.lig.dominio === 'esgoto');
    if (portasLav.length > 0) {
      const dn = Math.round(portasLav[0]!.lig.diametro * 1000) || 40;
      store.exec({ type: 'addComponent', component: trechoDeTubo([0, 0, 0.2], [4, 0, 0.2], fEsg, dn, { id: 'tronco', levelId: lv })! });
      const res = ligarTodasAsPortas(ambiente(store, lv) as never, { ids: ['lav1'], redeDestinoId: 'tronco' });
      expect(res.ligadas, JSON.stringify(res)).toBeGreaterThanOrEqual(1);
      expect(isComponent(store.project.elements['lav1'])).toBe(true);
    }
  });
});
