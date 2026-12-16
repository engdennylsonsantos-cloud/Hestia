import { describe, expect, it } from 'vitest';
import { ActionError, createActionRegistry, type ActionContext, type JsonValue, type ProjectSnapshot } from '@hestia/action-api';
import { applyCommand, areaComSinal, createEmptyProject, validateProject, type Command, type Project } from '@hestia/model';
import { massaActions } from './massa.ts';

const registry = createActionRegistry(massaActions);

interface Cenario {
  readonly base: Project;
  readonly ensaio: Project;
  comandos: Command[];
  run(id: string, params: Readonly<Record<string, JsonValue>>): Promise<{ id?: string; comandos: readonly Command[] }>;
}

function cenario(): Cenario {
  const base = createEmptyProject('teste');
  const ensaio = structuredClone(base);
  const comandos: Command[] = [];
  let sequencia = 0;
  const c: Cenario = {
    base,
    ensaio,
    comandos,
    async run(id, params) {
      const ctx: ActionContext = {
        sessionId: 'teste',
        pluginId: null,
        rev: 1,
        read: () => structuredClone(ensaio) as unknown as ProjectSnapshot,
        newId: (prefixo) => `${prefixo}_${++sequencia}`,
      };
      const saida = await registry.run(id, params, ctx);
      const gerados = (saida.commands ?? []) as readonly Command[];
      for (const comando of gerados) applyCommand(ensaio, comando);
      c.comandos.push(...gerados);
      const resultado = saida.result;
      const idNovo =
        typeof resultado === 'object' && resultado !== null && !Array.isArray(resultado) && typeof resultado.id === 'string'
          ? resultado.id
          : undefined;
      return { ...(idNovo ? { id: idNovo } : {}), comandos: gerados };
    },
  };
  return c;
}

async function erroDe(promessa: Promise<unknown>): Promise<ActionError> {
  try {
    await promessa;
  } catch (e) {
    if (e instanceof ActionError) return e;
    throw e;
  }
  throw new Error('esperava ActionError');
}

const CIRCULO = { forma: 'circulo', raio: 4 };

describe('massa.criar', () => {
  it('cria a massa com duas seções e o id do host', async () => {
    const c = cenario();
    const r = await c.run('massa.criar', {
      nome: 'Torre',
      secoes: [{ perfil: CIRCULO }, { z: 9, perfil: { forma: 'circulo', raio: 3 } }],
    });
    expect(r.id).toBe('mass_1');
    const comando = r.comandos[0] as Extract<Command, { type: 'addMass' }>;
    expect(comando.type).toBe('addMass');
    expect(comando.mass).toMatchObject({
      id: 'mass_1',
      kind: 'mass',
      levelId: 'lv_0',
      name: 'Torre',
      origem: { x: 0, y: 0 },
      baseOffset: 0,
      interpolacao: 'linear',
      resolucao: 64,
    });
    expect(comando.mass.secoes.map((s) => s.z)).toEqual([0, 9]);
    expect(comando.mass.secoes[0]).toMatchObject({ rotacao: 0, escala: 1, dx: 0, dy: 0 });
    expect(comando.mass.secoes[0]!.perfil).toEqual(CIRCULO);
  });

  it('fecha o prisma de uma única seção com a altura padrão ou a pedida', async () => {
    const c = cenario();
    const padrao = await c.run('massa.criar', { secoes: [{ perfil: CIRCULO }] });
    const comandoPadrao = padrao.comandos[0] as Extract<Command, { type: 'addMass' }>;
    expect(comandoPadrao.mass.secoes.map((s) => s.z)).toEqual([0, 3]);

    const comAltura = await c.run('massa.criar', { secoes: [{ z: 0, perfil: CIRCULO, escala: 2 }], altura: 9 });
    const comandoAltura = comAltura.comandos[0] as Extract<Command, { type: 'addMass' }>;
    expect(comandoAltura.mass.secoes.map((s) => s.z)).toEqual([0, 9]);
    expect(comandoAltura.mass.secoes.map((s) => s.escala)).toEqual([2, 2]);
  });

  it('aceita elipse, polígono e perfil livre horário (normalizado), com opções', async () => {
    const c = cenario();
    const r = await c.run('massa.criar', {
      levelId: 'lv_1',
      secoes: [
        { perfil: { forma: 'elipse', rx: 6, ry: 4 } },
        { z: 3, perfil: { forma: 'poligono', lados: 8, raio: 3 } },
        { z: 6, perfil: { forma: 'livre', pontos: [{ x: 0, y: 0 }, { x: 0, y: 2 }, { x: 2, y: 2 }, { x: 2, y: 0 }] } },
      ],
      base: 1.5,
      origem: { x: 10, y: 20 },
      interpolacao: 'suave',
      resolucao: 32,
      arranjo: { n: 3, cx: 0, cy: 0, anguloTotal: Math.PI / 2 },
      cor: '#112233',
    });
    const comando = r.comandos[0] as Extract<Command, { type: 'addMass' }>;
    expect(comando.mass).toMatchObject({
      levelId: 'lv_1',
      baseOffset: 1.5,
      origem: { x: 10, y: 20 },
      interpolacao: 'suave',
      resolucao: 32,
      color: '#112233',
      arranjo: { n: 3, cx: 0, cy: 0, anguloTotal: Math.PI / 2 },
    });
    const livre = comando.mass.secoes[2]!.perfil;
    expect(livre.forma).toBe('livre');
    if (livre.forma === 'livre') expect(areaComSinal(livre.pontos)).toBeGreaterThan(0);
  });

  it('aplica no projeto e não introduz erro novo de validação', async () => {
    const c = cenario();
    await c.run('massa.criar', { secoes: [{ perfil: CIRCULO }, { z: 9, perfil: { forma: 'circulo', raio: 3 } }] });
    const antes = new Set(validateProject(c.base).filter((i) => i.severity === 'error').map((i) => `${i.code}:${i.elementId ?? ''}`));
    const projeto = structuredClone(c.base);
    for (const comando of c.comandos) applyCommand(projeto, comando);
    const depois = new Set(validateProject(projeto).filter((i) => i.severity === 'error').map((i) => `${i.code}:${i.elementId ?? ''}`));
    expect([...depois].filter((chave) => !antes.has(chave))).toEqual([]);
    expect(Object.values(projeto.elements)[0]?.kind).toBe('mass');
  });

  it('recusa nível, seções ausentes/inválidas e o primeiro z diferente de zero', async () => {
    const c = cenario();
    expect((await erroDe(c.run('massa.criar', { levelId: 'lv_99', secoes: [{ perfil: CIRCULO }, { z: 3, perfil: CIRCULO }] }))).code).toBe('not_found');
    expect((await erroDe(c.run('massa.criar', { secoes: [] }))).code).toBe('invalid_params');
    expect((await erroDe(c.run('massa.criar', { secoes: [{ perfil: CIRCULO }], altura: 0 }))).code).toBe('invalid_params');
    expect((await erroDe(c.run('massa.criar', { secoes: [{ z: 1, perfil: CIRCULO }, { z: 3, perfil: CIRCULO }] }))).code).toBe('invalid_params');
    expect((await erroDe(c.run('massa.criar', { secoes: [{ perfil: { forma: 'circulo', raio: 0 } }, { z: 3, perfil: CIRCULO }] }))).code).toBe('invalid_params');
    expect(
      (await erroDe(c.run('massa.criar', { secoes: [{ perfil: CIRCULO }, { z: -1, perfil: CIRCULO }] }))).code,
    ).toBe('invalid_params');
  });

  it('recusa rotação vizinha acima de π, arranjo inválido e perfil desconhecido', async () => {
    const c = cenario();
    expect(
      (await erroDe(c.run('massa.criar', { secoes: [{ perfil: CIRCULO, rotacao: 0 }, { z: 3, perfil: CIRCULO, rotacao: 4 }] }))).code,
    ).toBe('invalid_params');

    expect(
      (await erroDe(c.run('massa.criar', { secoes: [{ perfil: CIRCULO }, { z: 3, perfil: CIRCULO }], arranjo: { n: 1, cx: 0, cy: 0, anguloTotal: 1 } }))).code,
    ).toBe('invalid_params');

    expect((await erroDe(c.run('massa.criar', { secoes: [{ perfil: { forma: 'triangulo' } }] }))).code).toBe('invalid_params');
    expect(
      (await erroDe(c.run('massa.criar', { secoes: [{ perfil: { forma: 'poligono', lados: 2.5, raio: 3 } }, { z: 3, perfil: CIRCULO }] }))).code,
    ).toBe('invalid_params');
  });
});
