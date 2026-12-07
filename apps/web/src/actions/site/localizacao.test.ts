import { describe, expect, it } from 'vitest';
import { ActionError, createActionRegistry, type ActionContext, type JsonValue, type ProjectSnapshot } from '@hestia/action-api';
import { applyCommand, createEmptyProject, validateProject, type Command, type Project } from '@hestia/model';
import { localizacaoActions } from './localizacao.ts';

const registry = createActionRegistry(localizacaoActions);

interface Cenario {
  readonly base: Project;
  readonly ensaio: Project;
  comandos: Command[];
  run(id: string, params: Readonly<Record<string, JsonValue>>): Promise<{ comandos: readonly Command[] }>;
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
      return { comandos: gerados };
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

describe('localizacao.definir', () => {
  it('projeta latitude/longitude para UTM e grava o sistema', async () => {
    const c = cenario();
    const r = await c.run('localizacao.definir', { latitude: -23.5505, longitude: -46.6333, altitude: 760, norte: 0.2 });
    expect(r.comandos).toHaveLength(1);
    const comando = r.comandos[0] as Extract<Command, { type: 'setLocalizacao' }>;
    expect(comando.type).toBe('setLocalizacao');
    expect(comando.localizacao).not.toBeNull();
    expect(comando.localizacao!.origemE).toBeCloseTo(333_287.915, 3);
    expect(comando.localizacao!.origemN).toBeCloseTo(7_394_588.319, 3);
    expect(comando.localizacao).toMatchObject({
      cotaZero: 760,
      norteVerdadeiro: 0.2,
      sistema: 'SIRGAS 2000 / UTM 23S',
    });
  });

  it('aceita o par plano em metros e o sistema informado', async () => {
    const c = cenario();
    const r = await c.run('localizacao.definir', {
      origemE: 500_000,
      origemN: 7_400_000,
      cotaZero: 760,
      norte: 0.3,
      sistema: 'SIRGAS 2000 / UTM 23S',
    });
    const comando = r.comandos[0] as Extract<Command, { type: 'setLocalizacao' }>;
    expect(comando.localizacao).toEqual({
      origemE: 500_000,
      origemN: 7_400_000,
      cotaZero: 760,
      norteVerdadeiro: 0.3,
      sistema: 'SIRGAS 2000 / UTM 23S',
    });
  });

  it('trata altitude como cotaZero e zera a localização quando tudo é zero', async () => {
    const c = cenario();
    const comAltitude = await c.run('localizacao.definir', { origemE: 10, origemN: 20, altitude: 812.37 });
    const comando = comAltitude.comandos[0] as Extract<Command, { type: 'setLocalizacao' }>;
    expect(comando.localizacao?.cotaZero).toBe(812.37);

    const zerada = await c.run('localizacao.definir', { origemE: 0, origemN: 0 });
    expect(zerada.comandos[0]).toEqual({ type: 'setLocalizacao', localizacao: null });
  });

  it('aplica no projeto e não introduz erro novo de validação', async () => {
    const c = cenario();
    await c.run('localizacao.definir', { latitude: -23.5505, longitude: -46.6333, altitude: 760 });
    const antes = new Set(validateProject(c.base).filter((i) => i.severity === 'error').map((i) => `${i.code}:${i.elementId ?? ''}`));
    const projeto = structuredClone(c.base);
    for (const comando of c.comandos) applyCommand(projeto, comando);
    const depois = new Set(validateProject(projeto).filter((i) => i.severity === 'error').map((i) => `${i.code}:${i.elementId ?? ''}`));
    expect([...depois].filter((chave) => !antes.has(chave))).toEqual([]);
    expect(projeto.localizacao?.cotaZero).toBe(760);
    expect(projeto.localizacao?.sistema).toBe('SIRGAS 2000 / UTM 23S');
  });

  it('recusa latitude/longitude fora da faixa, par incompleto e as duas formas juntas', async () => {
    const c = cenario();
    const latitude = await erroDe(c.run('localizacao.definir', { latitude: 91, longitude: 0 }));
    expect(latitude.code).toBe('invalid_params');

    const longitude = await erroDe(c.run('localizacao.definir', { latitude: 0, longitude: -181 }));
    expect(longitude.code).toBe('invalid_params');

    const soLatitude = await erroDe(c.run('localizacao.definir', { latitude: -23.55 }));
    expect(soLatitude.code).toBe('invalid_params');

    const semNada = await erroDe(c.run('localizacao.definir', {}));
    expect(semNada.code).toBe('invalid_params');

    const duasFormas = await erroDe(c.run('localizacao.definir', { latitude: 0, longitude: 0, origemE: 1, origemN: 2 }));
    expect(duasFormas.code).toBe('invalid_params');

    const duasAltitudes = await erroDe(c.run('localizacao.definir', { origemE: 1, origemN: 2, altitude: 3, cotaZero: 4 }));
    expect(duasAltitudes.code).toBe('invalid_params');

    const norteInvalido = await erroDe(c.run('localizacao.definir', { origemE: 1, origemN: 2, norte: Number.NaN }));
    expect(norteInvalido.code).toBe('invalid_params');
  });
});
