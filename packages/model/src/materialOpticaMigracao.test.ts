/** 0.2.9 rodada 2 — migração da óptica do catálogo ao abrir projetos antigos e dupla face de voil/blackout. */
import { describe, expect, it } from 'vitest';
import { materialDoCatalogoUnico } from './catalogoMateriaisUnico.ts';
import { DEFAULT_MATERIALS } from './defaults.ts';
import { migrateProject } from './migrate.ts';
import { APARENCIA_AGUA_PADRAO, migrarOpticaDoCatalogo } from './materialOpticaMigracao.ts';
import { createEmptyProject } from './defaults.ts';
import { deMaterialDeComponente, deMaterialDoProjeto, paraSceneMaterial, pbrEstendidoDoContrato } from './materialUnico.ts';
import type { Material } from './types.ts';

const antiga = (id: string): Material => ({ id, name: id, color: '#3f9fd0', hatch: 'none', gloss: 0.85, opacity: 0.55, cost: 0, unit: 'm2' });

describe('migração da óptica do catálogo', () => {
  it('mat_agua antigo (sem aparência) ganha IOR, absorção e ondas', () => {
    const m = migrarOpticaDoCatalogo(antiga('mat_agua'));
    expect(m.aparencia).toEqual(APARENCIA_AGUA_PADRAO);
  });

  it('escolha do usuário é mantida e só o que falta é preenchido; idempotente', () => {
    const editado: Material = { ...antiga('mat_agua'), aparencia: { ior: 1.4, ondas: { amplitudeM: 0, comprimentoM: 1, fase: 2 } } };
    const m = migrarOpticaDoCatalogo(editado);
    expect(m.aparencia?.ior).toBe(1.4);
    expect(m.aparencia?.ondas).toEqual({ amplitudeM: 0, comprimentoM: 1, fase: 2 });
    expect(m.aparencia?.absorcao).toEqual(APARENCIA_AGUA_PADRAO.absorcao);
    expect(migrarOpticaDoCatalogo(m)).toBe(m);
    const completo = migrarOpticaDoCatalogo(antiga('mat_agua'));
    expect(migrarOpticaDoCatalogo(completo)).toBe(completo);
  });

  it('voil: transmissão 0,6 e dupla face; transmissão 0 escolhida pelo usuário vale', () => {
    expect(migrarOpticaDoCatalogo(antiga('mat_voil')).aparencia).toEqual({ transmissao: 0.6, duplaFace: true });
    const sem: Material = { ...antiga('mat_voil'), aparencia: { transmissao: 0 } };
    expect(migrarOpticaDoCatalogo(sem).aparencia).toEqual({ transmissao: 0, duplaFace: true });
  });

  it('blackout ganha só dupla face; outros materiais não mudam', () => {
    expect(migrarOpticaDoCatalogo(antiga('comp_tecido_blackout')).aparencia).toEqual({ duplaFace: true });
    const tinta = antiga('mat_tinta');
    expect(migrarOpticaDoCatalogo(tinta)).toBe(tinta);
  });

  it('abrir projeto antigo (migrateProject) aplica a migração; o editado fica como está', () => {
    const p = createEmptyProject();
    const antigo = { ...p, materials: { ...p.materials, mat_agua: antiga('mat_agua'), mat_voil: { ...antiga('mat_voil'), aparencia: { transmissao: 0.2 } } } };
    const aberto = migrateProject(JSON.parse(JSON.stringify(antigo)));
    expect(aberto.materials.mat_agua!.aparencia?.ior).toBe(1.33);
    expect(aberto.materials.mat_voil!.aparencia?.transmissao).toBe(0.2);
    expect(aberto.materials.mat_voil!.aparencia?.duplaFace).toBe(true);
  });
});

describe('dupla face', () => {
  it('voil e blackout do catálogo exportam doubleSided; veludo não', () => {
    for (const id of ['comp_tecido_voil', 'comp_tecido_blackout']) {
      expect(paraSceneMaterial(id, deMaterialDeComponente(materialDoCatalogoUnico(id)!)).doubleSided, id).toBe(true);
    }
    expect(paraSceneMaterial('v', deMaterialDeComponente(materialDoCatalogoUnico('comp_tecido_veludo')!)).doubleSided).toBeUndefined();
  });

  it('caminho do projeto e caminho legado levam a dupla face', () => {
    const voil = materialDoCatalogoUnico('mat_voil')!;
    expect(paraSceneMaterial('mat_voil', deMaterialDoProjeto(voil)).doubleSided).toBe(true);
    expect(pbrEstendidoDoContrato(voil).doubleSided).toBe(true);
    expect(pbrEstendidoDoContrato(DEFAULT_MATERIALS.find((m) => m.id === 'mat_tinta')!).doubleSided).toBeUndefined();
  });
});
