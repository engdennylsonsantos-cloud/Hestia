/**
 * Diagnóstico e contrato de materiais das esquadrias (Parte 1): perfis ALUMINIO, PVC e MADEIRA
 * do catálogo (`catalogoComposicoes.ts`) e perfis trocados em composições precisam chegar às malhas 3D
 * e à cena exportada com o material real de cada perfil — nunca tudo como madeira.
 */
import { describe, expect, it } from 'vitest';
import { frameOfWall, openingGeometry, resolveLevel } from '@hestia/engine';
import {
  applyCommand,
  createEmptyProject,
  makeWall,
  materialEfetivoDoBatente,
  openingCompositionOf,
  openingTypeById,
  type Opening,
  type Project,
} from '@hestia/model';
import { ModelScene, openingPieces } from '@hestia/render';
import { exportarCenaDoProjeto } from '../render/integracao/exportarCenaProjeto.ts';

function projetoEsquadrias(): Project {
  const p = createEmptyProject('esquadrias-perfis');
  p.elements.w1 = { ...makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 18, y: 0 }, height: 3 }), order: 1 };

  // Clona tipos de porta com perfil trocado mantendo propositalmente frameMaterialId antigo ('mat_madeira')
  const basePorta = openingTypeById(p, 'ot_p90')!;
  const baseComp = openingCompositionOf(basePorta);
  applyCommand(p, {
    type: 'upsertOpeningType',
    openingType: {
      ...basePorta,
      id: 'ot_porta_trocada_alu',
      code: 'P-ALU-BUG',
      name: 'Porta trocada alumínio',
      frameMaterialId: 'mat_madeira',
      composition: { ...baseComp, frame: { ...baseComp.frame, profile: { presetId: 'prf_alu_l25' } } },
    },
  });
  applyCommand(p, {
    type: 'upsertOpeningType',
    openingType: {
      ...basePorta,
      id: 'ot_porta_trocada_pvc',
      code: 'P-PVC-BUG',
      name: 'Porta trocada PVC',
      frameMaterialId: 'mat_madeira',
      composition: { ...baseComp, frame: { ...baseComp.frame, profile: { presetId: 'prf_pvc_60' } } },
    },
  });

  const add = (id: string, kind: 'door' | 'window', typeId: string, offset: number): void => {
    const o: Opening = { id, kind, typeId, hostId: 'w1', offset, flipHand: false, flipFacing: false, sillOverride: null, mark: id };
    applyCommand(p, { type: 'addOpening', opening: o });
  };

  add('d_mad', 'door', 'ot_pband40_90', 1.5);
  add('d_alu', 'door', 'ot_pband40_alu_90', 4.0);
  add('d_pvc', 'door', 'ot_pband40_pvc_90', 6.5);
  add('d_sw_alu', 'door', 'ot_porta_trocada_alu', 9.0);
  add('d_sw_pvc', 'door', 'ot_porta_trocada_pvc', 11.0);
  add('w_alu', 'window', 'ot_jcomb_fa150x120', 13.0);
  add('w_pvc', 'window', 'ot_jcomb_pvc_150x120', 15.0);
  add('w_mad', 'window', 'ot_jcomb_madeira_150x120', 17.0);
  return p;
}

describe('materiais de esquadrias em 3D e na cena exportada', () => {
  it('resolve material efetivo do batente quando o perfil é alumínio ou PVC', () => {
    const p = projetoEsquadrias();
    expect(materialEfetivoDoBatente(openingTypeById(p, 'ot_porta_trocada_alu')!)).toBe('mat_aluminio');
    expect(materialEfetivoDoBatente(openingTypeById(p, 'ot_porta_trocada_pvc')!)).toBe('mat_pvc');
    expect(materialEfetivoDoBatente(openingTypeById(p, 'ot_pband40_90')!)).toBe('mat_madeira');
  });

  it('exporta perfis ALUMINIO, PVC e MADEIRA do catálogo e trocados com os materiais reais (nunca alumínio/PVC como madeira)', () => {
    const p = projetoEsquadrias();
    const { cena } = exportarCenaDoProjeto(p);
    const mats = cena.materials;

    const materiaisDaMalha = (elementId: string): Set<string> => {
      const ent = cena.entities.find((x) => x.id === elementId);
      expect(ent?.mesh, `malha exportada para ${elementId}`).toBeDefined();
      return new Set(ent!.mesh!.groups.map((g) => g.materialId).filter((id): id is string => typeof id === 'string'));
    };

    // Portas e janelas do catálogo de composições
    expect(materiaisDaMalha('d_mad').has('mat_madeira')).toBe(true);
    expect(materiaisDaMalha('d_alu').has('mat_aluminio')).toBe(true);
    expect(materiaisDaMalha('d_alu').has('mat_madeira')).toBe(false);
    expect(materiaisDaMalha('d_pvc').has('mat_pvc')).toBe(true);
    expect(materiaisDaMalha('d_pvc').has('mat_madeira')).toBe(false);

    expect(materiaisDaMalha('w_alu').has('mat_aluminio')).toBe(true);
    expect(materiaisDaMalha('w_alu').has('mat_madeira')).toBe(false);
    expect(materiaisDaMalha('w_pvc').has('mat_pvc')).toBe(true);
    expect(materiaisDaMalha('w_pvc').has('mat_madeira')).toBe(false);
    expect(materiaisDaMalha('w_mad').has('mat_madeira')).toBe(true);

    // Perfis trocados de madeira para alumínio/PVC
    expect(materiaisDaMalha('d_sw_alu').has('mat_aluminio')).toBe(true);
    expect(materiaisDaMalha('d_sw_alu').has('mat_madeira')).toBe(false);
    expect(materiaisDaMalha('d_sw_pvc').has('mat_pvc')).toBe(true);
    expect(materiaisDaMalha('d_sw_pvc').has('mat_madeira')).toBe(false);

    // Propriedades PBR exportadas diferenciam alumínio (metálico), PVC (fosco claro) e madeira
    const matAlu = mats.find((x) => x.id === 'mat_aluminio');
    const matPvc = mats.find((x) => x.id === 'mat_pvc');
    const matMad = mats.find((x) => x.id === 'mat_madeira');
    expect(matAlu?.metalness).toBe(1);
    expect(matPvc?.metalness ?? 0).toBe(0);
    expect(matPvc?.color).not.toBe(matMad?.color);
  });

  it('openingPieces no 3D propaga material do perfil de batente e ModelScene preserva userData.materialId', () => {
    const p = projetoEsquadrias();
    const lv = resolveLevel(p, 'lv_0');
    const o = p.elements['d_sw_alu'] as Opening;
    const f = frameOfWall(p, o.hostId)!;
    const g = openingGeometry(p, o, f);
    const pecas = openingPieces(p, o, g, f, 3, false);
    const batentes = pecas.filter((x) => x.role === 'jamb' || x.role === 'head');
    expect(batentes.length).toBeGreaterThan(0);
    for (const b of batentes) expect(b.materialId).toBe('mat_aluminio');

    // Atualização incremental de ModelScene preserva userData.materialId
    const cena3d = new ModelScene({ instanciar: true });
    cena3d.update(p, [lv], { edges: false, shadows: false, dark: false });
    const p2 = structuredClone(p);
    (p2.elements['d_alu'] as Opening).offset += 0.2;
    const lv2 = resolveLevel(p2, 'lv_0');
    cena3d.update(p2, [lv2], { edges: false, shadows: false, dark: false });
    const picksComMat: string[] = [];
    cena3d.scene.traverse((obj) => {
      if (obj.userData?.caixasPick && typeof obj.userData.materialId === 'string') {
        picksComMat.push(obj.userData.materialId);
      }
    });
    expect(picksComMat).toContain('mat_aluminio');
    expect(picksComMat).toContain('mat_pvc');
    cena3d.dispose();
  });

  it('ferragens acompanham a cor do perfil e vidro refletivo exporta com metalness/brilho', () => {
    const p = createEmptyProject('vidros-e-ferragens');
    p.elements.w1 = { ...makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 14, y: 0 }, height: 3 }), order: 1 };
    const basePorta = openingTypeById(p, 'ot_p90')!;
    const baseJanela = openingTypeById(p, 'ot_j120')!;

    applyCommand(p, {
      type: 'upsertOpeningType',
      openingType: { ...basePorta, id: 'ot_p_preto', code: 'P-PT', name: 'Porta Preto', frameMaterialId: 'mat_aluminio_preto', leafMaterialId: 'mat_aluminio_preto' },
    });
    applyCommand(p, {
      type: 'upsertOpeningType',
      openingType: { ...basePorta, id: 'ot_p_bronze_hw', code: 'P-BRZ', name: 'Porta Bronze Inox', frameMaterialId: 'mat_aluminio_bronze', hardwareMaterialId: 'mat_inox' },
    });
    applyCommand(p, {
      type: 'upsertOpeningType',
      openingType: { ...baseJanela, id: 'ot_j_refl', code: 'J-REFL', name: 'Janela Refletiva', frameMaterialId: 'mat_aluminio_branco', glassKind: 'reflective' },
    });

    const add = (id: string, kind: 'door' | 'window', typeId: string, offset: number): Opening => {
      const o: Opening = { id, kind, typeId, hostId: 'w1', offset, flipHand: false, flipFacing: false, sillOverride: null, mark: id };
      applyCommand(p, { type: 'addOpening', opening: o });
      return o;
    };
    const oPreto = add('d_preto', 'door', 'ot_p_preto', 2);
    const oBronze = add('d_bronze', 'door', 'ot_p_bronze_hw', 6);
    add('w_refl', 'window', 'ot_j_refl', 10);

    const f = frameOfWall(p, 'w1')!;
    const hwPreto = openingPieces(p, oPreto, openingGeometry(p, oPreto, f), f, 3, false).filter((x) => x.role === 'handle' || x.role === 'hinge');
    expect(hwPreto.length).toBeGreaterThan(0);
    for (const h of hwPreto) expect(h.materialId).toBe('mat_aluminio_preto');

    const hwBronze = openingPieces(p, oBronze, openingGeometry(p, oBronze, f), f, 3, false).filter((x) => x.role === 'handle' || x.role === 'hinge');
    expect(hwBronze.length).toBeGreaterThan(0);
    for (const h of hwBronze) expect(h.materialId).toBe('mat_inox');

    const { cena } = exportarCenaDoProjeto(p);
    const matRefl = cena.materials.find((m) => m.id === 'mat_vidro#reflective');
    expect(matRefl).toBeDefined();
    expect(matRefl!.metalness).toBeGreaterThan(0.4);
    expect(matRefl!.alphaMode).toBe('blend');
    const entJan = cena.entities.find((x) => x.id === 'w_refl')!;
    expect(entJan.mesh?.groups.some((g) => g.materialId === 'mat_vidro#reflective')).toBe(true);
  });
});
