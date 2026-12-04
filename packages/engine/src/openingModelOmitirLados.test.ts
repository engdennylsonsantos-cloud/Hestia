import { describe, expect, it } from 'vitest';
import { createEmptyProject, makeWall, ProjectStore, type Opening, type OpeningType, type Project } from '@hestia/model';
import { frameOfWall, openingGeometry } from './resolve.ts';
import type { OpeningGeometry } from './types.ts';
import { buildOpeningModel, type BuildOpeningOptions } from './openingModel.ts';
import type { OpeningPart } from './openingModelTypes.ts';
import { modeloDaEsquadriaCortina, omitirLadosDaEsquadria, type EsquadriaCortina } from './cortinaEsquadrias.ts';
import type { PortaCortinaProjeto } from './kernelCortinaServico.ts';

interface Cena {
  p: Project;
  o: Opening;
  g: OpeningGeometry;
  t: OpeningType;
}

/** Parede comum de 4 m com um vão no meio (o mesmo molde dos testes do modelo). */
function cena(base: string, extra: Partial<OpeningType> = {}): Cena {
  const s = new ProjectStore(createEmptyProject());
  const t = s.project.openingTypes[base];
  if (!t) throw new Error(`tipo padrão ausente: ${base}`);
  s.exec({ type: 'upsertOpeningType', openingType: { ...t, id: 'ot_x', ...extra } });
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }) });
  s.exec({
    type: 'addOpening',
    opening: {
      id: 'v',
      kind: t.kind,
      typeId: 'ot_x',
      hostId: 'w',
      offset: 2,
      flipHand: false,
      flipFacing: false,
      sillOverride: null,
      mark: '',
    },
  });
  const p = s.project;
  const o = p.elements.v as Opening;
  const f = frameOfWall(p, 'w')!;
  return { p, o, g: openingGeometry(p, o, f), t: p.openingTypes.ot_x! };
}

const modelo = (c: Cena, opts?: BuildOpeningOptions) => buildOpeningModel(c.p, c.o, c.g, frameOfWall(c.p, 'w')!, opts);
const de = (parts: OpeningPart[], role: OpeningPart['role']) => parts.filter((x) => x.role === role);

describe('omitirLados: batente da cortina não é desenhado sobre o montante (decisão 0056 §7.6)', () => {
  it('porta 90x210 em cortina: sem ombreiras nem cabeça próprias e folha até a face do vão', () => {
    const c = cena('ot_p90');
    // Célula de 1,00 m com montante de 50 mm: o vão livre entre as faces é 1,00 − 2 × 0,025 = 0,95 m.
    const meioMontante = 0.025;
    const vao = 1.0;
    const livre = vao - 2 * meioMontante;
    const virtual: OpeningGeometry = { ...c.g, width: livre, roughWidth: livre, height: 2.1, roughHeight: 2.1 };
    const m = buildOpeningModel(c.p, c.o, virtual, frameOfWall(c.p, 'w')!, {
      omitirLados: { esquerda: true, direita: true, topo: true },
    });
    expect(m.parts.filter((x) => x.id === 'jamb-left' || x.id === 'jamb-right')).toHaveLength(0);
    expect(de(m.parts, 'jamb')).toHaveLength(0);
    expect(de(m.parts, 'head')).toHaveLength(0);
    const folha = de(m.parts, 'leaf')[0]!;
    // A folha cresce até o montante: vão − 2 × meio-montante, com tolerância de 1 mm.
    expect(folha.box.t1 - folha.box.t0).toBeCloseTo(livre, 3);
    expect(folha.box.t0).toBeCloseTo(-livre / 2, 6);
    expect(folha.box.t1).toBeCloseTo(livre / 2, 6);
  });

  it('esquadria virtual da cortina recebe os lados do kernel e desenha a folha até o montante', () => {
    const c = cena('ot_p90');
    const meioMontante = 0.025;
    const vao = 1.0;
    const livre = vao - 2 * meioMontante;
    const virtual: OpeningGeometry = { ...c.g, width: livre, roughWidth: livre, height: 2.1, roughHeight: 2.1 };
    const porta: PortaCortinaProjeto = {
      wallId: 'w',
      i: 0,
      j: 0,
      openingTypeId: 'ot_x',
      grade: false,
      flipMao: false,
      flipSentido: false,
      janela: false,
      lados: { esquerda: true, direita: true, base: false, topo: true },
      flags: 0,
      s0: 0,
      s1: livre,
      z0: 0,
      z1: 2.1,
      profundidade: 0.1,
      soleira: 0,
      larguraLivre: livre,
      alturaLivre: 2.1,
      folhaMinima: 0.6,
      zRegiao: 0,
    };
    const e: EsquadriaCortina = {
      id: 'cortina-esq|w|0|0',
      wallId: 'w',
      i: 0,
      j: 0,
      celula: { i: 0, j: 0, s: 0.125, z: 0.5, nu: 4, nv: 2 },
      opening: c.o,
      geometria: virtual,
      quadro: frameOfWall(c.p, 'w')!,
      baseZ: 0,
      altura: 3,
      porta,
      omitirLados: omitirLadosDaEsquadria(porta, c.t),
    };
    const m = modeloDaEsquadriaCortina(c.p, e);
    expect(de(m.parts, 'jamb')).toHaveLength(0);
    expect(de(m.parts, 'head')).toHaveLength(0);
    const folha = de(m.parts, 'leaf')[0]!;
    expect(folha.box.t1 - folha.box.t0).toBeCloseTo(livre, 3);
  });

  it('parede comum: sem omitirLados, a mesma porta mantém as peças e a folha de antes', () => {
    const c = cena('ot_p90');
    const m = modelo(c);
    // Contagem literal medida antes da mudança (porta de giro rebate, sem soleira): batente + folha + ferragens.
    expect(m.parts).toHaveLength(15);
    expect(de(m.parts, 'jamb')).toHaveLength(2);
    expect(de(m.parts, 'head')).toHaveLength(1);
    const folha = de(m.parts, 'leaf')[0]!;
    // Folha 0,9 − 2 × 0,05 + 2 × (0,015 − 0,004) = 0,822 m (o valor dos testes do modelo).
    expect(folha.box.t1 - folha.box.t0).toBeCloseTo(0.822, 9);
  });

  it('mapeia os lados do kernel e nunca omite a base de porta com soleira', () => {
    const lados = { esquerda: true, direita: true, base: true, topo: true };
    const porta = cena('ot_p90').t;
    expect(omitirLadosDaEsquadria({ lados }, porta)).toEqual(lados);
    const comSoleira = { ...porta, threshold: { thickness: 0.02 } };
    expect(omitirLadosDaEsquadria({ lados }, comSoleira)).toEqual({ ...lados, base: false });
    const janela = cena('ot_j120').t;
    expect(omitirLadosDaEsquadria({ lados }, janela)).toEqual(lados);
  });
});
