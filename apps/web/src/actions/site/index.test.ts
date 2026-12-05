import { describe, expect, it } from 'vitest';
import { createActionRegistry, type ActionContext, type JsonValue, type ProjectSnapshot } from '@hestia/action-api';
import { applyCommand, createEmptyProject, validateProject, type Command, type Project } from '@hestia/model';
import { siteActions } from './index.ts';

const registry = createActionRegistry(siteActions);

interface Cenario {
  readonly base: Project;
  readonly ensaio: Project;
  readonly comandos: Command[];
  run(id: string, params?: Readonly<Record<string, JsonValue>>): Promise<{ id?: string; comandos: readonly Command[] }>;
}

function cenario(): Cenario {
  const base = createEmptyProject('teste');
  const ensaio = structuredClone(base);
  const comandos: Command[] = [];
  let sequencia = 0;
  return {
    base,
    ensaio,
    comandos,
    async run(id, params = {}) {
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
      comandos.push(...gerados);
      const resultado = saida.result;
      const idNovo =
        typeof resultado === 'object' && resultado !== null && !Array.isArray(resultado) && typeof resultado.id === 'string'
          ? resultado.id
          : undefined;
      return { ...(idNovo ? { id: idNovo } : {}), comandos: gerados };
    },
  };
}

function erros(p: Project): Set<string> {
  return new Set(
    validateProject(p)
      .filter((i) => i.severity === 'error')
      .map((i) => `${i.code}:${i.elementId ?? ''}`),
  );
}

const LOTE = [
  { x: 0, y: 0 },
  { x: 12, y: 0 },
  { x: 12, y: 30 },
  { x: 0, y: 30 },
];

describe('siteActions: catálogo', () => {
  it('expõe as ações headless de implantação', () => {
    expect(siteActions.map((a) => a.id).sort()).toEqual([
      'localizacao.definir',
      'lote.criar',
      'massa.criar',
      'terreno.criar',
      'terreno.regiao.criar',
    ]);
    for (const acao of siteActions) {
      expect(acao.group).toBe('project');
      expect(acao.headless).toBe(true);
      expect(acao.mutates).toBe(true);
      expect(acao.params?.type).toBe('object');
      expect(acao.title.pt.length).toBeGreaterThan(0);
      expect(acao.title.en.length).toBeGreaterThan(0);
    }
  });
});

describe('implantação pelo canal de ações', () => {
  it('cria terreno, região, lote, localização e massa sem aplicar no projeto vivo', async () => {
    const c = cenario();
    const terreno = await c.run('terreno.criar', {
      nome: 'Terreno do lote',
      pontos: [
        { x: 0, y: 0, z: 1 },
        { x: 12, y: 0, z: 2 },
        { x: 12, y: 30, z: 3 },
        { x: 0, y: 30, z: 2.5 },
      ],
      borda: LOTE,
    });
    const regiao = await c.run('terreno.regiao.criar', {
      terrenoId: terreno.id!,
      papel: 'plataforma',
      contorno: [
        { x: 1, y: 1 },
        { x: 5, y: 1 },
        { x: 5, y: 5 },
        { x: 1, y: 5 },
      ],
      cota: 1.4,
    });
    const lote = await c.run('lote.criar', {
      nome: 'Lote 1',
      contorno: LOTE,
      lados: [
        { papel: 'frente', recuo: 5 },
        { papel: 'lateral', recuo: 1.5 },
        { papel: 'fundo', recuo: 3 },
        { papel: 'lateral', recuo: 1.5 },
      ],
      limites: { taxaOcupacaoMax: 0.5, coefAproveitamentoMax: 2, permeabilidadeMin: 0.2 },
    });
    const localizacao = await c.run('localizacao.definir', {
      latitude: -23.5505,
      longitude: -46.6333,
      altitude: 760,
      norte: 0.2,
    });
    const massa = await c.run('massa.criar', {
      nome: 'Torre',
      secoes: [
        { perfil: { forma: 'circulo', raio: 4 } },
        { z: 9, perfil: { forma: 'circulo', raio: 3 } },
      ],
      origem: { x: 2, y: 3 },
    });

    expect([terreno.id, regiao.id, lote.id, localizacao.id, massa.id]).toEqual(['tn_1', 'rg_2', 'lt_3', undefined, 'mass_4']);
    expect(c.comandos.map((x) => x.type)).toEqual([
      'addTerrain',
      'addTerrainRegion',
      'addLot',
      'setLocalizacao',
      'addMass',
    ]);

    // A ação nunca aplicou nada: o projeto de origem continua vazio.
    expect(Object.keys(c.base.elements)).toEqual([]);
    expect(c.base.localizacao).toBeUndefined();

    const antes = erros(c.base);
    const projeto = structuredClone(c.base);
    for (const comando of c.comandos) applyCommand(projeto, comando);
    const depois = erros(projeto);
    expect([...depois].filter((chave) => !antes.has(chave))).toEqual([]);
    expect(Object.values(projeto.elements).map((e) => e.kind).sort()).toEqual(['lot', 'mass', 'terrain', 'terrainRegion']);
    expect(projeto.localizacao?.cotaZero).toBe(760);
    expect(projeto.localizacao?.norteVerdadeiro).toBe(0.2);
  });
});
