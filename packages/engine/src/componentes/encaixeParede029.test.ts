import { describe, expect, it } from 'vitest';
import { encaixarNaParede } from './encaixeParede.ts';
import { posarArrastado } from './encaixeArrasto.ts';
import type { CaixaLocal, FaceDeParede, Pose } from './encaixeTipos.ts';

/*
 * Ficha h-esgoto (vistoria 11/12, G7): ao aproximar o módulo da parede, o encaixe não pode sumir nem saltar para a face EXTERNA. A face
 * escolhida é a mais próxima do cursor (a referência da pose), mesmo quando o centro do módulo já entrou na espessura da parede.
 * Parede de 15 cm ao longo de (0,0)→(4,0): face 0 em y=+0,075 (livre y>+0,075) e face 1 em y=−0,075 (livre y<−0,075).
 */

const CAIXA: CaixaLocal = { min: [0, 0, 0], max: [0.8, 0.56, 0.72] };
const PAREDE: readonly FaceDeParede[] = [
  { a: { x: 0, y: 0.075 }, b: { x: 4, y: 0.075 } },
  { a: { x: 4, y: -0.075 }, b: { x: 0, y: -0.075 } },
];

function pose(y: number, rotation = Math.PI): Pose {
  return { x: 2, y, rotation, mirrored: false, z: 0 };
}

describe('encaixe na parede perto da face interna (029)', () => {
  it('a 50, 30, 20 e 12 cm da face o módulo fica na face do cursor, nunca na face externa', () => {
    for (const distancia of [0.5, 0.3, 0.2, 0.12]) {
      // Rotação π põe o FUNDO (local y=0,56) a `distancia` à frente da face interna: pose.y = 0,075 + 0,56 + distancia.
      const r = encaixarNaParede(pose(0.075 + 0.56 + distancia), CAIXA, PAREDE, 0.75);
      expect(r, `distância ${distancia}`).not.toBeNull();
      if (r === null) continue;
      expect(r.face, `distância ${distancia}`).toBe(0);
      expect(r.pose.y).toBeCloseTo(0.075 + 0.56, 9);
      expect(r.pose.rotation).toBeCloseTo(Math.PI, 9);
    }
  });

  it('com o fundo já dentro da espessura (12 cm de penetração) mantém a face interna', () => {
    const r = encaixarNaParede(pose(0.075 + 0.56 - 0.12), CAIXA, PAREDE, 0.75);
    expect(r).not.toBeNull();
    if (r === null) return;
    expect(r.face).toBe(0);
    expect(r.pose.y).toBeCloseTo(0.635, 9);
    // O fundo penetrou a parede: a distância reportada é 0 (contrato: ≥ 0) e a pose o traz de volta para a face.
    expect(r.distancia).toBe(0);
  });

  it('do lado de fora da parede continua encaixando na face externa (o conserto não prende o módulo no lado errado)', () => {
    const r = encaixarNaParede(pose(-0.2), CAIXA, PAREDE, 0.75);
    expect(r).not.toBeNull();
    if (r === null) return;
    expect(r.face).toBe(1);
    expect(r.pose.y).toBeCloseTo(-0.075 - 0.56, 9);
  });

  it('arrasto sem câmera (vista de planta) repete o resultado de encaixarNaParede', () => {
    const desejada = pose(0.075 + 0.56 + 0.12);
    const arrasto = posarArrastado({ alvo: { id: 'cm1', pose: desejada, caixa: CAIXA }, outros: [], faces: PAREDE }, { distanciaParede: 0.75 });
    expect(arrasto.parede).toBe(0);
    expect(arrasto.pose.y).toBeCloseTo(0.635, 9);
    expect(arrasto.pose.rotation).toBeCloseTo(Math.PI, 9);
  });

  it('cursor 12 cm à frente da face, módulo de costas: o fundo pode penetrar, mas o encaixe devolve o fundo colado na face', () => {
    const r = encaixarNaParede(pose(0.075 + 0.12), CAIXA, PAREDE, 0.75);
    expect(r).not.toBeNull();
    if (r === null) return;
    expect(r.face).toBe(0);
    expect(r.pose.y).toBeCloseTo(0.635, 9);
    // O fundo encostado fica na face interna (y=0,075), não na externa (y=−0,075).
    expect(r.pose.y - 0.56).toBeCloseTo(0.075, 9);
  });
});
