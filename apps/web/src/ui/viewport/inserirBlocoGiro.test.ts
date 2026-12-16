import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject, makeWall, ProjectStore } from '@hestia/model';
import { useUi } from '../../editor/state.ts';
import {
  cancelarInsercaoBloco,
  girarInsercaoBloco,
  iniciarInsercaoBloco,
  moverInsercaoBloco,
  useInsercaoBloco,
} from './inserirBloco.ts';

/** Diferença angular normalizada para (−π, π]. */
function deltaAngulo(a: number, b: number): number {
  let d = (a - b) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  else if (d <= -Math.PI) d += 2 * Math.PI;
  return d;
}

function setupComParede(): ProjectStore {
  const store = new ProjectStore(createEmptyProject());
  const levelId = store.project.levels[0]!.id;
  store.exec({
    type: 'addWall',
    wall: makeWall({
      id: 'w1',
      typeId: Object.keys(store.project.wallTypes)[0]!,
      levelId,
      a: { x: 0, y: 2 },
      b: { x: 4, y: 2 },
    }),
  });
  useUi.setState({ levelId, selection: [], view: 'plan' });
  return store;
}

const ativo = () => {
  const a = useInsercaoBloco.getState().ativo;
  if (!a) throw new Error('inserção deveria estar ativa');
  return a;
};

describe('giro da inserção ao vivo (Espaço/R)', () => {
  beforeEach(() => {
    cancelarInsercaoBloco();
    useUi.setState({ view: 'plan', selection: [] });
  });

  it('em espaço livre gira 90° por toque, como o R', () => {
    const store = setupComParede();
    expect(iniciarInsercaoBloco('fam_vaso_sanitario', 'clique', store)).toBe(true);
    moverInsercaoBloco({ x: 1, y: 0.5 }, { semEncaixe: true });
    const antes = ativo().rascunho.rotation;
    girarInsercaoBloco(Math.PI / 2);
    expect(deltaAngulo(ativo().rascunho.rotation, antes)).toBeCloseTo(Math.PI / 2, 9);
    expect(ativo().paredeSnap).toBeUndefined();
  });

  it('encaixado na parede, girar não solta a peça e mantém as costas na parede', () => {
    const store = setupComParede();
    expect(iniciarInsercaoBloco('fam_vaso_sanitario', 'clique', store)).toBe(true);
    const mov = moverInsercaoBloco({ x: 2, y: 1.55 }, { semEncaixe: false, cameraPos: { x: 2, y: -1 } })!;
    expect(mov.paredeSnap).toBeDefined();
    const antes = { x: mov.rascunho.x, y: mov.rascunho.y, rotation: mov.rascunho.rotation };

    girarInsercaoBloco(Math.PI / 2);

    const depois = ativo();
    expect(depois.paredeSnap).toBe(mov.paredeSnap);
    // A peça continua na mesma face da parede (mesma posição) e com as costas nela; o giro não a solta nem desliza.
    expect(depois.rascunho.x).toBeCloseTo(antes.x, 9);
    expect(depois.rascunho.y).toBeCloseTo(antes.y, 9);
    expect(deltaAngulo(depois.rascunho.rotation, antes.rotation)).toBeCloseTo(0, 9);
  });

  it('girar duas vezes encaixado também não deixa a peça solta', () => {
    const store = setupComParede();
    expect(iniciarInsercaoBloco('fam_vaso_sanitario', 'clique', store)).toBe(true);
    moverInsercaoBloco({ x: 2, y: 1.55 }, { semEncaixe: false, cameraPos: { x: 2, y: -1 } });
    const antes = ativo().rascunho;
    girarInsercaoBloco(Math.PI / 2);
    girarInsercaoBloco(Math.PI / 2);
    const depois = ativo();
    expect(depois.paredeSnap).toBeDefined();
    expect(depois.rascunho.y).toBeCloseTo(antes.y, 9);
    expect(depois.rascunho.rotation).toBeCloseTo(antes.rotation, 9);
  });

  it('com outra parede ao lado, o giro escolhe a parede para onde as costas apontam', () => {
    const store = setupComParede();
    const levelId = store.project.levels[0]!.id;
    store.exec({
      type: 'addWall',
      wall: makeWall({ id: 'w2', typeId: Object.keys(store.project.wallTypes)[0]!, levelId, a: { x: 0, y: 2 }, b: { x: 0, y: -1 } }),
    });
    expect(iniciarInsercaoBloco('fam_vaso_sanitario', 'clique', store)).toBe(true);
    const mov = moverInsercaoBloco({ x: 0.55, y: 1.55 }, { semEncaixe: false, cameraPos: { x: 2, y: -1 } })!;
    expect(mov.paredeSnap).toBeDefined();
    const antesFace = mov.paredeSnap;
    const antesRot = mov.rascunho.rotation;

    girarInsercaoBloco(Math.PI / 2);

    const depois = ativo();
    expect(depois.paredeSnap).toBeDefined();
    expect(depois.paredeSnap).not.toBe(antesFace);
    // A rotação escolhida põe as costas (local +Y) contra a nova parede, sem deixar a caixa virada ao contrário.
    const face = depois.faces[depois.paredeSnap!]!;
    const comp = Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y);
    const rotDaFace = Math.atan2(-(face.b.y - face.a.y) / comp, -(face.b.x - face.a.x) / comp);
    expect(deltaAngulo(depois.rascunho.rotation, rotDaFace)).toBeCloseTo(0, 9);
    expect(deltaAngulo(depois.rascunho.rotation, antesRot)).toBeCloseTo(Math.PI / 2, 9);
  });
});
