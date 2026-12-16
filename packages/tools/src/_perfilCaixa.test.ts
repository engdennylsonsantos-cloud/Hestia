import { describe, it } from 'vitest';
import { ligacoesAbertas } from './tuboApoio.ts';
import { trechoDeTubo } from '@hestia/engine';
import { createEmptyProject, familiaDaBiblioteca, ProjectStore } from '@hestia/model';
import { trocarDnDaPeca } from './trocaPecaAplicar.ts';
import type { AmbienteTroca } from './trocaBitolaAplicar.ts';

describe('perfil caixa', () => {
  it('troca DN da caixa', () => {
    const store = new ProjectStore(createEmptyProject('caixa-dn'));
    const lv = store.project.levels[0]!.id;
    const fCaixa = familiaDaBiblioteca('fam_caixa_inspecao_quadrada')!;
    const fTubo = familiaDaBiblioteca('fam_tubo_esgoto')!;
    for (const f of [fCaixa, fTubo]) store.exec({ type: 'upsertFamily', family: structuredClone(f) });
    const tipo = fCaixa.tipos.find((t) => t.id === 'dn100') ?? fCaixa.tipos[0]!;
    store.exec({ type: 'addComponent', component: { id: 'cx', kind: 'component', familyId: fCaixa.id, typeId: tipo.id, levelId: lv, x: 2, y: 1, z: 0, rotation: 0, mirrored: false, values: { ...tipo.valores }, mark: 'CI' } });
    const portas = ligacoesAbertas(store.project).filter((l) => l.componentId === 'cx');
    portas.forEach((p, i) => {
      const pos = p.lig.posicaoMundo;
      const dir = p.lig.direcaoMundo;
      const a: [number, number, number] = [pos[0] - (dir[0] ?? 0) * 0.6, pos[1] - (dir[1] ?? 0) * 0.6, pos[2]];
      const t = trechoDeTubo(a, [pos[0], pos[1], pos[2]], fTubo, 100, { id: `t${i}`, levelId: lv })!;
      store.exec({ type: 'addComponent', component: t });
      const portaTubo = t.ligacoes?.a ? 'a' : 'b';
      store.exec({ type: 'connectComponents', a: 'cx', ligacaoA: p.lig.id, b: t.id, ligacaoB: portaTubo });
    });
    const env: AmbienteTroca = { project: () => store.project, exec: (c) => store.exec(c), transaction: (l, fn) => store.transaction(l, fn) };
    for (let i = 0; i < 3; i++) {
      const t = performance.now();
      const r = trocarDnDaPeca(env, 'cx', i % 2 === 0 ? 150 : 100);
      console.log(`caixaDn[${i}] ${(performance.now() - t).toFixed(1)} ms ok=${r.ok} ${r.recusa ?? ''} red=${r.reducoes}`);
    }
  }, 120000);
});
