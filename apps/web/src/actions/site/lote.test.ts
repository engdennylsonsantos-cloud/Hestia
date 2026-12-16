import { describe, expect, it } from 'vitest';
import { ActionError, createActionRegistry, type ActionContext, type JsonValue, type ProjectSnapshot } from '@hestia/action-api';
import { applyCommand, areaAnelComSinal, createEmptyProject, type Command, type Project } from '@hestia/model';
import { loteActions } from './lote.ts';

const registry = createActionRegistry(loteActions);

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

const QUADRADO = [
  { x: 0, y: 0 },
  { x: 12, y: 0 },
  { x: 12, y: 30 },
  { x: 0, y: 30 },
];

const HORARIO = [
  { x: 0, y: 0 },
  { x: 0, y: 30 },
  { x: 12, y: 30 },
  { x: 12, y: 0 },
];

describe('lote.criar', () => {
  it('cria o lote com lados padrão e limites vazios', async () => {
    const c = cenario();
    const r = await c.run('lote.criar', { contorno: QUADRADO });
    expect(r.id).toBe('lt_1');
    const comando = r.comandos[0] as Extract<Command, { type: 'addLot' }>;
    expect(comando.lot).toMatchObject({
      id: 'lt_1',
      kind: 'lot',
      levelId: 'lv_0',
      name: 'Lote',
      limites: {},
      mostrarEdificavel: true,
    });
    expect(comando.lot.contorno).toHaveLength(4);
    expect(comando.lot.lados).toEqual([
      { papel: 'lateral', recuo: 0 },
      { papel: 'lateral', recuo: 0 },
      { papel: 'lateral', recuo: 0 },
      { papel: 'lateral', recuo: 0 },
    ]);
  });

  it('aceita lados, recuos, limites urbanísticos e família', async () => {
    const c = cenario();
    const r = await c.run('lote.criar', {
      levelId: 'lv_1',
      nome: 'Lote 1',
      contorno: QUADRADO,
      lados: [
        { papel: 'frente', recuo: 5 },
        { papel: 'lateral', recuo: 1.5 },
        { papel: 'fundo', recuo: 3 },
        { papel: 'lateral', recuo: 1.5 },
      ],
      limites: { taxaOcupacaoMax: 0.5, coefAproveitamentoMax: 2, permeabilidadeMin: 0.2, gabaritoMax: 9 },
      mostrarEdificavel: false,
      familyId: 'lotfam_solid',
      cor: '#abcdef',
    });
    const comando = r.comandos[0] as Extract<Command, { type: 'addLot' }>;
    expect(comando.lot).toMatchObject({
      levelId: 'lv_1',
      name: 'Lote 1',
      mostrarEdificavel: false,
      familyId: 'lotfam_solid',
      color: '#abcdef',
      limites: { taxaOcupacaoMax: 0.5, coefAproveitamentoMax: 2, permeabilidadeMin: 0.2, gabaritoMax: 9 },
    });
    expect(comando.lot.lados.map((l) => l.papel)).toEqual(['frente', 'lateral', 'fundo', 'lateral']);
  });

  it('normaliza contorno horário e leva os lados junto', async () => {
    const c = cenario();
    const r = await c.run('lote.criar', {
      contorno: HORARIO,
      lados: [
        { papel: 'frente', recuo: 5 },
        { papel: 'lateral', recuo: 1.5 },
        { papel: 'fundo', recuo: 3 },
        { papel: 'lateral', recuo: 1.5 },
      ],
    });
    const comando = r.comandos[0] as Extract<Command, { type: 'addLot' }>;
    expect(areaAnelComSinal(comando.lot.contorno)).toBeGreaterThan(0);
    expect(comando.lot.contorno).toEqual([
      { x: 0, y: 0 },
      { x: 12, y: 0 },
      { x: 12, y: 30 },
      { x: 0, y: 30 },
    ]);
    expect(comando.lot.lados.map((l) => l.papel)).toEqual(['lateral', 'fundo', 'lateral', 'frente']);
  });

  it('recusa nível e família inexistentes, contorno inválido e lados fora da ordem', async () => {
    const c = cenario();
    const semNivel = await erroDe(c.run('lote.criar', { contorno: QUADRADO, levelId: 'lv_99' }));
    expect(semNivel.code).toBe('not_found');
    expect(semNivel.details).toMatchObject({ levelId: 'lv_99' });

    const semFamilia = await erroDe(c.run('lote.criar', { contorno: QUADRADO, familyId: 'lotfam_99' }));
    expect(semFamilia.code).toBe('not_found');

    const doisPontos = await erroDe(c.run('lote.criar', { contorno: QUADRADO.slice(0, 2) }));
    expect(doisPontos.code).toBe('invalid_params');

    const ladosCurtos = await erroDe(
      c.run('lote.criar', {
        contorno: QUADRADO,
        lados: [
          { papel: 'frente', recuo: 1 },
          { papel: 'lateral', recuo: 1 },
          { papel: 'lateral', recuo: 1 },
        ],
      }),
    );
    expect(ladosCurtos.code).toBe('invalid_params');
    expect(ladosCurtos.details).toMatchObject({ lados: 3, arestas: 4 });

    const papelRuim = await erroDe(
      c.run('lote.criar', {
        contorno: QUADRADO,
        lados: [
          { papel: 'frente', recuo: 1 },
          { papel: 'lateral', recuo: 1 },
          { papel: 'fundos', recuo: 1 },
          { papel: 'lateral', recuo: 1 },
        ],
      }),
    );
    expect(papelRuim.code).toBe('invalid_params');
  });

  it('recusa recuo negativo e limite fora da faixa', async () => {
    const c = cenario();
    const recuo = await erroDe(
      c.run('lote.criar', {
        contorno: QUADRADO,
        lados: [
          { papel: 'frente', recuo: -1 },
          { papel: 'lateral', recuo: 0 },
          { papel: 'fundo', recuo: 0 },
          { papel: 'lateral', recuo: 0 },
        ],
      }),
    );
    expect(recuo.code).toBe('invalid_params');

    const taxa = await erroDe(c.run('lote.criar', { contorno: QUADRADO, limites: { taxaOcupacaoMax: 1.5 } }));
    expect(taxa.code).toBe('invalid_params');

    const taxaZero = await erroDe(c.run('lote.criar', { contorno: QUADRADO, limites: { taxaOcupacaoMax: 0 } }));
    expect(taxaZero.code).toBe('invalid_params');

    const coeficiente = await erroDe(c.run('lote.criar', { contorno: QUADRADO, limites: { coefAproveitamentoMax: 101 } }));
    expect(coeficiente.code).toBe('invalid_params');
  });
});
