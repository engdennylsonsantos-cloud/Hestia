import { describe, expect, it } from 'vitest';
import { familiaDaBiblioteca, isComponent, type Component, type Id } from '@hestia/model';
import { tipoDaFamiliaDeTubo } from '@hestia/engine';
import { alcaDeLigacao, alcasDeLigacaoDoSelecionado, ligacoesLivresDoSelecionado, posicaoDaAlca, previaDasAlcasDeLigacao } from './ligacaoAlcas.ts';
import { ligacoesAbertas } from './tuboApoio.ts';
import { origemDaLigacao } from './tuboOrigem.ts';
import { makeEnv, P, tool } from './testEnv.ts';

function setupProjeto() {
  const { store, env } = makeEnv();
  const familias = [
    'fam_tubo_esgoto',
    'fam_vaso_sanitario',
    'fam_caixa_passagem',
  ];
  store.transaction('setup-alcas-ligacao', () => {
    for (const id of familias) {
      const f = familiaDaBiblioteca(id);
      if (f) store.exec({ type: 'upsertFamily', family: structuredClone(f) });
    }
    const addComp = (id: Id, familyId: string, x: number, y: number, z = 0) => {
      const fam = store.project.componentFamilies![familyId]!;
      const t0 = fam.tipos.find((t) => t.id === fam.tipoPadrao) ?? fam.tipos[0];
      const component: Component = {
        id,
        kind: 'component',
        familyId,
        typeId: t0?.id ?? null,
        levelId: env.levelId(),
        order: 0,
        x,
        y,
        z,
        rotation: 0,
        mirrored: false,
        values: { ...(t0?.valores ?? {}) },
        mark: id,
      };
      store.exec({ type: 'addComponent', component });
    };
    addComp('vaso1', 'fam_vaso_sanitario', 1.0, 2.0, 0);
    addComp('cx1', 'fam_caixa_passagem', 3.0, 2.0, 1.2);
    addComp('tubo1', 'fam_tubo_esgoto', 5.0, 2.0, 0);
  });
  return { store, project: store.project, env };
}

const pose = (env: ReturnType<typeof makeEnv>['env'], id: Id) => {
  const c = env.project().elements[id];
  if (!isComponent(c)) throw new Error('não é componente: ' + id);
  return { x: c.x, y: c.y, z: c.z };
};

const porta = (env: ReturnType<typeof makeEnv>['env'], componentId: Id, ligacaoId: string) =>
  ligacoesAbertas(env.project()).find((l) => l.componentId === componentId && l.lig.id === ligacaoId)!;

describe('L4 — alças nos pontos de ligação livres do elemento selecionado', () => {
  it('o componente selecionado mostra uma alça em cada ponto livre (e um trecho de tubo fica com os pegadores dele)', () => {
    const { env } = setupProjeto();
    env.setSelection(['vaso1']);
    const livresVaso = ligacoesLivresDoSelecionado(env);
    expect(livresVaso.length).toBeGreaterThan(0);
    expect(livresVaso.every((l) => l.componentId === 'vaso1')).toBe(true);
    expect(alcasDeLigacaoDoSelecionado(env)).toHaveLength(livresVaso.length);
    expect(previaDasAlcasDeLigacao(env)).toHaveLength(livresVaso.length * 4);

    env.setSelection(['cx1']);
    const livresCaixa = ligacoesLivresDoSelecionado(env);
    expect(livresCaixa.length).toBeGreaterThan(1);
    expect(previaDasAlcasDeLigacao(env)).toHaveLength(livresCaixa.length * 4);

    env.setSelection(['tubo1']);
    expect(ligacoesLivresDoSelecionado(env)).toEqual([]);
    expect(previaDasAlcasDeLigacao(env)).toEqual([]);

    env.setSelection([]);
    expect(previaDasAlcasDeLigacao(env)).toEqual([]);
  });

  it('a alça é deslocada para fora do corpo e o clique começa o tubo com o DN e o sistema do ponto, sem mover a peça', () => {
    const { env } = setupProjeto();
    env.setSelection(['vaso1']);
    const livre = porta(env, 'vaso1', 'esgoto');
    const alca = alcasDeLigacaoDoSelecionado(env).find((a) => a.aberta.lig.id === 'esgoto')!;
    expect(alca.porta).toEqual({ x: livre.lig.posicaoMundo[0], y: livre.lig.posicaoMundo[1] });
    expect(alca.at).not.toEqual(alca.porta);
    const at = alca.at;
    const hold = alcaDeLigacao(env, at);
    expect(hold).not.toBeNull();
    expect(hold!.at).toEqual(at);

    const chamadas: Array<{ cid: Id; lid: string; destino: unknown }> = [];
    env.iniciarTuboDaLigacao = (cid, lid, destino) => chamadas.push({ cid, lid, destino });
    const antes = pose(env, 'vaso1');
    const s = tool('select', env);
    s.move(P(at.x, at.y));
    s.down!(P(at.x, at.y));
    s.up!(P(at.x, at.y));

    expect(chamadas).toEqual([{ cid: 'vaso1', lid: 'esgoto', destino: undefined }]);
    expect(pose(env, 'vaso1')).toEqual(antes);

    const o = origemDaLigacao(env.project(), 'vaso1', 'esgoto');
    expect('erro' in o).toBe(false);
    if (!('erro' in o)) {
      expect(o.ferramenta).toBe('tubo');
      expect(o.dn).toBe(100);
      expect(o.dominio).toBe('esgoto');
      expect(o.sistema).toBe('Esgoto primário');
      expect(o.familiaId).not.toBeNull();
      expect(tipoDaFamiliaDeTubo(o.familiaId!)?.dominio).toBe('esgoto');
    }
  });

  it('arrastar a alça começa o traçado no destino e não move a peça', () => {
    const { env } = setupProjeto();
    env.setSelection(['vaso1']);
    const at = alcasDeLigacaoDoSelecionado(env).find((a) => a.aberta.lig.id === 'esgoto')!.at;
    const chamadas: Array<{ cid: Id; lid: string; destino: unknown }> = [];
    env.iniciarTuboDaLigacao = (cid, lid, destino) => chamadas.push({ cid, lid, destino });
    const antes = pose(env, 'vaso1');
    const s = tool('select', env);
    s.move(P(at.x, at.y));
    s.down!(P(at.x, at.y));
    s.drag!(P(at.x + 0.5, at.y + 0.3));
    s.up!(P(at.x + 0.5, at.y + 0.3));

    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]!.cid).toBe('vaso1');
    expect(chamadas[0]!.lid).toBe('esgoto');
    expect(chamadas[0]!.destino).not.toBeUndefined();
    expect(pose(env, 'vaso1')).toEqual(antes);
  });

  it('a mesma alça vale para porta de eletroduto: a ferramenta é o Eletroduto e o DN vem do ponto', () => {
    const { env } = setupProjeto();
    const o = origemDaLigacao(env.project(), 'cx1', 'd');
    expect('erro' in o).toBe(false);
    if (!('erro' in o)) {
      expect(o.ferramenta).toBe('eletroduto');
      // A caixa de passagem nasce no tipo padrão DN 25; o DN vem sempre do ponto, não da ferramenta.
      expect(o.dn).toBe(25);
      expect(o.dominio).toBe('eletroduto');
    }
  });

  it('sem a seleção única do componente, não há alça nem chamada de traçado', () => {
    const { env } = setupProjeto();
    const chamadas: unknown[] = [];
    env.iniciarTuboDaLigacao = (...args) => chamadas.push(args);
    env.setSelection(['vaso1']);
    const at = alcasDeLigacaoDoSelecionado(env).find((a) => a.aberta.lig.id === 'esgoto')!.at;
    env.setSelection([]);
    expect(alcaDeLigacao(env, at)).toBeNull();
    env.setSelection(['vaso1', 'cx1']);
    expect(alcaDeLigacao(env, at)).toBeNull();
    expect(chamadas).toEqual([]);
  });

  it('a alça fica a 14 px da porta, para fora do centro da peça; sem direção radial, na diagonal', () => {
    const porta = { x: 1.05, y: 1.025 };
    const centro = { x: 1, y: 1 };
    const fora = posicaoDaAlca(porta, centro, 0.01);
    expect(fora.x).toBeCloseTo(1.1752198067399884, 12);
    expect(fora.y).toBeCloseTo(1.087609903369994, 12);
    const diagonal = posicaoDaAlca({ x: 2, y: 2 }, { x: 2, y: 2 }, 0.01);
    expect(diagonal.x).toBeCloseTo(2.0989949493661166, 12);
    expect(diagonal.y).toBeCloseTo(2.0989949493661166, 12);
  });

  it('arrastar o corpo (longe das alças) continua movendo a peça', () => {
    const { env } = setupProjeto();
    env.setSelection(['vaso1']);
    const antes = pose(env, 'vaso1');
    const s = tool('select', env);
    s.move(P(1, 2));
    s.down!(P(1, 2));
    s.drag!(P(1.3, 2.2));
    s.up!(P(1.3, 2.2));
    expect(pose(env, 'vaso1').x).toBeGreaterThan(antes.x + 0.2);
  });
});
