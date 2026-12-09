import { describe, expect, it } from 'vitest';
import { alturaBaseDoBicoMm, ambientesDoNivel, diagnosticarRede, salaIsolada, trechoDeTubo } from '@hestia/engine';
import { familiaDaBiblioteca, isComponent, type Component } from '@hestia/model';
import { makeEnv, P, tool } from './testEnv.ts';

/* Ficha M96: alternar "Ligar à rede" na Grade no ambiente conecta os chuveiros criados à rede de incêndio via M13 em 1 Ctrl+Z. */

const ERROS_CRITICOS = new Set(['conexao_afastada', 'incompativel', 'ligacao_incompativel', 'conexoes_coladas', 'conexao_invalida']);

function cenaIncendio(ligarRede: boolean) {
  const fSpk = familiaDaBiblioteca('fam_inc_sprinkler_pendente')!;
  const fTubo = familiaDaBiblioteca('fam_tubo_inc')!;
  const store = salaIsolada(6, 3, [structuredClone(fSpk), structuredClone(fTubo)]);
  const c = makeEnv(store);
  const lv = 'lv_0';
  const peDireito = ambientesDoNivel(c.store.project, lv)[0]!.peDireito;
  const zRede = (alturaBaseDoBicoMm(c.store.project, peDireito) + 90) / 1000 + 0.35;
  c.store.exec({
    type: 'addComponent',
    component: trechoDeTubo([0.5, 2.4, zRede], [5.5, 2.4, zRede], fTubo, 25, { id: 'rede_inc', levelId: lv })!,
  });
  const origOptions = c.env.options;
  c.env.options = () => ({ ...origOptions(), gradeLigarRede: ligarRede } as never);
  return c;
}

describe('M96 — Grade de chuveiros com Ligar à rede (M13)', () => {
  it('com gradeLigarRede ligado, coloca os chuveiros e liga à rede de incêndio em 1 único passo de desfazer', () => {
    const c = cenaIncendio(true);
    const idsAntes = JSON.stringify(Object.keys(c.store.project.elements).sort());
    const t = tool('gradeAmbiente', c.env);
    t.click(P(3, 1.5));
    t.confirm();

    const comps = Object.values(c.store.project.elements).filter(isComponent);
    const spks = comps.filter((k) => k.familyId === 'fam_inc_sprinkler_pendente');
    const tubos = comps.filter((k) => k.familyId === 'fam_tubo_inc');
    expect(spks).toHaveLength(2);
    expect(tubos.length).toBeGreaterThan(1);
    expect(spks.every((s) => Object.keys(s.ligacoes ?? {}).length === 1)).toBe(true);

    const diag = diagnosticarRede(c.store.project);
    expect(diag.filter((d) => ERROS_CRITICOS.has(d.codigo))).toEqual([]);
    expect(diag.filter((d) => d.elementId.startsWith('cm') && d.codigo === 'ligacao_aberta')).toEqual([]);

    c.store.undo();
    expect(JSON.stringify(Object.keys(c.store.project.elements).sort())).toBe(idsAntes);
  });

  it('com gradeLigarRede desligado, coloca apenas os chuveiros sem criar tubos', () => {
    const c = cenaIncendio(false);
    const t = tool('gradeAmbiente', c.env);
    t.click(P(3, 1.5));
    t.confirm();

    const comps = Object.values(c.store.project.elements).filter((e): e is Component => isComponent(e));
    expect(comps.filter((k) => k.familyId === 'fam_inc_sprinkler_pendente')).toHaveLength(2);
    expect(comps.filter((k) => k.familyId === 'fam_tubo_inc')).toHaveLength(1);
  });
});
