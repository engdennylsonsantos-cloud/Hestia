/**
 * Prova do exemplo "Assistente de Ambientes" (p2-plugin): o manifesto passa no validador REAL do app e os dois
 * handlers (`criar`, do diálogo, e `ambiente`, da ação contribuída) usam o MESMO construtor de ações do host.
 *
 * O `ctx` falso usa `pluginActionsApi`, o portão real de permissões, em volta de uma porta em memória que registra
 * `(id, params)` e devolve comandos plausíveis (`{ commands, result }`). O teste confere a ordem e a quantidade do lote,
 * o retângulo das paredes, o contorno das superfícies, a porta na parede 1 e a janela na parede 3, a prévia do
 * diálogo, a equivalência da ação contribuída, `PermissionDeniedError` sem a permissão do grupo e a entrada inválida.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  PermissionDeniedError,
  pluginActionsApi,
  validateManifestAny,
  type ActionOutcome,
  type ActionPort,
  type ActionSummary,
  type PluginActionsApi,
  type PluginManifestV2,
} from '@hestia/plugin-api';
import { describe, expect, it } from 'vitest';

const RAIZ = path.resolve(import.meta.dirname, '../..');
const EXEMPLO = path.join(RAIZ, 'plugins-exemplo', 'assistente-ambientes');

interface Comando {
  readonly type: string;
  readonly [k: string]: unknown;
}

interface Chamada {
  readonly id: string;
  readonly params: Readonly<Record<string, unknown>>;
}

interface ProjetoFake {
  readonly levels: Array<{ id: string }>;
  readonly wallTypes: Record<string, unknown>;
  readonly openingTypes: Record<string, { kind: string }>;
  readonly defaults: { wallTypeId: string; doorTypeId: string; windowTypeId: string };
}

interface Contexto {
  readonly pluginId: string;
  readonly log: { info(text: unknown): void; warn(text: unknown): void; error(text: unknown): void };
  readonly model: { read(): Promise<ProjetoFake> };
  readonly actions: PluginActionsApi;
}

interface Proposta {
  readonly label?: string;
  readonly commands?: readonly Comando[];
  readonly note?: string;
}

interface SaidaAmbiente {
  readonly commands?: readonly Comando[];
}

interface Modulo {
  criar(ctx: Contexto, valores?: Readonly<Record<string, unknown>>): Promise<{ proposal?: Proposta }>;
  ambiente(ctx: Contexto, params?: Readonly<Record<string, unknown>>): Promise<SaidaAmbiente & { proposal?: unknown }>;
}

/** Lê e valida o manifesto com o MESMO validador do app (`validateManifestAny` cobre o 2.x). */
function manifesto(): PluginManifestV2 {
  const bruto: unknown = JSON.parse(readFileSync(path.join(EXEMPLO, 'manifest.json'), 'utf8'));
  const r = validateManifestAny(bruto);
  if (!r.ok) throw new Error(`assistente-ambientes: ${JSON.stringify(r.issues)}`);
  return r.manifest;
}

/** Importa o `main.js` do exemplo (o código do suplemento, fora do bundle do app). */
async function importar(): Promise<Modulo> {
  const url = pathToFileURL(path.join(EXEMPLO, 'main.js')).href;
  return (await import(/* @vite-ignore */ url)) as Modulo;
}

const RESUMOS: Readonly<Record<string, ActionSummary>> = {
  'parede.criar': {
    id: 'parede.criar',
    group: 'model',
    permission: 'actions.model',
    title: { pt: 'Criar parede', en: 'Create wall' },
    mutates: true,
  },
  'piso.criar': {
    id: 'piso.criar',
    group: 'model',
    permission: 'actions.model',
    title: { pt: 'Criar piso', en: 'Create floor' },
    mutates: true,
  },
  'laje.criar': {
    id: 'laje.criar',
    group: 'model',
    permission: 'actions.model',
    title: { pt: 'Criar laje', en: 'Create slab' },
    mutates: true,
  },
  'forro.criar': {
    id: 'forro.criar',
    group: 'model',
    permission: 'actions.model',
    title: { pt: 'Criar forro', en: 'Create ceiling' },
    mutates: true,
  },
  'ambiente.criar': {
    id: 'ambiente.criar',
    group: 'model',
    permission: 'actions.model',
    title: { pt: 'Criar ambiente', en: 'Create room' },
    mutates: true,
  },
  'abertura.criar': {
    id: 'abertura.criar',
    group: 'model',
    permission: 'actions.model',
    title: { pt: 'Criar abertura', en: 'Create opening' },
    mutates: true,
  },
  'cotas.automaticas': {
    id: 'cotas.automaticas',
    group: 'docs',
    permission: 'actions.docs',
    title: { pt: 'Gerar cotas automáticas', en: 'Generate automatic dimensions' },
    mutates: true,
  },
};

const PROJETO: ProjetoFake = {
  levels: [{ id: 'lv_0' }],
  wallTypes: { wt_alv14: {} },
  openingTypes: {
    ot_p80: { kind: 'door' },
    ot_j120: { kind: 'window' },
  },
  defaults: { wallTypeId: 'wt_alv14', doorTypeId: 'ot_p80', windowTypeId: 'ot_j120' },
};

function comandoDe(id: string, params: Readonly<Record<string, unknown>>, parede: string): Comando {
  switch (id) {
    case 'parede.criar':
      return { type: 'addWall', wall: { id: parede, a: params['a'], b: params['b'] } };
    case 'piso.criar':
      return { type: 'addFloor', floor: { boundary: params['contorno'] } };
    case 'laje.criar':
      return { type: 'addSlab', slab: { boundary: params['contorno'] } };
    case 'forro.criar':
      return { type: 'addCeiling', ceiling: { boundary: params['contorno'] } };
    case 'ambiente.criar':
      return { type: 'addRoom', room: { name: params['nome'] } };
    case 'abertura.criar':
      return {
        type: 'addOpening',
        opening: {
          hostId: (params['hostWall'] as { id?: string } | undefined)?.id ?? params['hostId'],
          typeId: params['typeId'],
        },
      };
    default:
      return { type: 'addDimension', dimension: { levelId: params['levelId'] } };
  }
}

/** Porta de ações em memória: registra cada chamada, numera as paredes e devolve UM comando por ação. */
function portaDeAcoes(chamadas: Chamada[], falharEm?: string): ActionPort {
  let paredes = 0;
  return {
    list: () => Object.values(RESUMOS),
    describe: (id) => RESUMOS[id],
    run: async (id, params) => {
      chamadas.push({ id, params });
      if (id === falharEm) throw new Error('falha simulada do host');
      const parede = id === 'parede.criar' ? `w${(paredes += 1)}` : 'w0';
      const comando = comandoDe(id, params, parede);
      return {
        commands: [comando],
        ...(id === 'parede.criar' ? { result: { id: parede } } : {}),
      } satisfies ActionOutcome;
    },
  };
}

/** `ctx` falso com o portão REAL de permissões (`pluginActionsApi`) em volta da porta em memória. */
function contexto(
  grants: readonly string[],
  falharEm?: string,
): { ctx: Contexto; chamadas: Chamada[] } {
  const chamadas: Chamada[] = [];
  const ctx: Contexto = {
    pluginId: 'com.hestia.assistente',
    log: { info: () => undefined, warn: () => undefined, error: () => undefined },
    model: { read: async () => PROJETO },
    actions: pluginActionsApi(portaDeAcoes(chamadas, falharEm), 'com.hestia.assistente', () => grants),
  };
  return { ctx, chamadas };
}

const TODAS = ['model.read', 'actions.model', 'actions.docs'];

describe('manifesto do Assistente de Ambientes', () => {
  it('declara o comando, a faixa, o diálogo, a ação contribuída e as permissões do fluxo', () => {
    const m = manifesto();
    expect(m).toMatchObject({
      manifestVersion: 2,
      id: 'com.hestia.assistente',
      name: 'Assistente de Ambientes',
      version: '1.0.0',
      runtime: 'script',
      entry: 'main.js',
      hestiaApi: '1.0',
    });
    expect(m.capabilities).toEqual(
      expect.arrayContaining([
        'model.read',
        'model.write',
        'actions.model',
        'actions.project',
        'actions.docs',
        'actions.contribute',
        'ui.commands',
        'ui.ribbon',
        'ui.dialogs',
      ]),
    );
    expect(m.capabilities).toHaveLength(9);

    const comando = m.contributes.commands?.[0];
    expect(comando?.id).toBe('abrir');
    expect(comando?.run).toEqual({ type: 'dialog', ref: 'ambiente' });
    const painel = m.contributes.ribbon?.panels[0];
    expect(painel?.id).toBe('assistente');
    expect(painel?.items[0]?.command).toBe('abrir');

    const dialogo = m.contributes.dialogs?.[0];
    expect(dialogo?.id).toBe('ambiente');
    expect(dialogo?.fields.map((f) => [f.key, f.type])).toEqual([
      ['tipo', 'choice'],
      ['largura', 'length'],
      ['profundidade', 'length'],
      ['peDireito', 'length'],
      ['piso', 'bool'],
      ['laje', 'bool'],
      ['forro', 'bool'],
      ['porta', 'bool'],
      ['janela', 'bool'],
      ['cotas', 'bool'],
    ]);
    expect(dialogo?.fields[1]).toMatchObject({ min: 0.5, max: 20 });
    expect(dialogo?.fields[3]).toMatchObject({ default: 2.8 });
    expect(dialogo?.actions[0]?.run).toEqual({ type: 'handler', ref: 'criar' });

    const acao = m.contributes.actions?.[0];
    expect(acao).toMatchObject({ id: 'ambiente.criar', group: 'model', mutates: true, handler: 'ambiente' });
    expect(acao?.params).toMatchObject({
      type: 'object',
      required: ['tipo', 'largura', 'profundidade'],
    });
    // O catálogo do host prefixa o id do suplemento; `ctx.actions.run('ambiente.criar')` continua sendo a ação DO HOST.
    expect(`${m.id}:${acao?.id}`).toBe('com.hestia.assistente:ambiente.criar');
  });
});

describe('criar: o diálogo chama as ações do host na ordem do lote', () => {
  it('cria 4 paredes, superfícies, ambiente, porta, janela e cotas, e devolve a prévia', async () => {
    const mod = await importar();
    const { ctx, chamadas } = contexto(TODAS);

    const saida = await mod.criar(ctx, {
      tipo: 'sala',
      largura: 4,
      profundidade: 5,
      peDireito: 2.8,
      piso: true,
      laje: true,
      forro: false,
      porta: true,
      janela: true,
      cotas: true,
    });

    expect(chamadas.map((c) => c.id)).toEqual([
      'parede.criar',
      'parede.criar',
      'parede.criar',
      'parede.criar',
      'piso.criar',
      'laje.criar',
      'ambiente.criar',
      'abertura.criar',
      'abertura.criar',
      'cotas.automaticas',
    ]);

    expect(chamadas.slice(0, 4).map((c) => c.params)).toEqual([
      { a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, levelId: 'lv_0', typeId: 'wt_alv14', height: 2.8 },
      { a: { x: 4, y: 0 }, b: { x: 4, y: 5 }, levelId: 'lv_0', typeId: 'wt_alv14', height: 2.8 },
      { a: { x: 4, y: 5 }, b: { x: 0, y: 5 }, levelId: 'lv_0', typeId: 'wt_alv14', height: 2.8 },
      { a: { x: 0, y: 5 }, b: { x: 0, y: 0 }, levelId: 'lv_0', typeId: 'wt_alv14', height: 2.8 },
    ]);

    const retangulo = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 5 },
      { x: 0, y: 5 },
    ];
    expect(chamadas[4]?.params).toEqual({ levelId: 'lv_0', contorno: retangulo });
    expect(chamadas[5]?.params).toEqual({ levelId: 'lv_0', contorno: retangulo });
    expect(chamadas[6]?.params).toEqual({ levelId: 'lv_0', nome: 'Sala', contorno: retangulo });

    // Porta na parede 1 (w1) e janela na parede 3 (w3), ambas no centro: `offset` ausente.
    expect(chamadas[7]?.params).toMatchObject({ hostWall: { id: 'w1' }, typeId: 'ot_p80' });
    expect(chamadas[8]?.params).toMatchObject({ hostWall: { id: 'w3' }, typeId: 'ot_j120' });
    expect(chamadas[9]?.params).toEqual({ levelId: 'lv_0' });

    expect(saida.proposal?.label).toBe('Sala 4 x 5 m');
    expect(saida.proposal?.note).toContain('10 comando(s)');
    expect(saida.proposal?.commands).toHaveLength(10);
    expect(saida.proposal?.commands?.map((c) => c.type)).toEqual([
      'addWall',
      'addWall',
      'addWall',
      'addWall',
      'addFloor',
      'addSlab',
      'addRoom',
      'addOpening',
      'addOpening',
      'addDimension',
    ]);
  });

  it('respeita os bools: sem superfícies, aberturas ou cotas restam só as paredes e o ambiente', async () => {
    const mod = await importar();
    const { ctx, chamadas } = contexto(TODAS);

    const saida = await mod.criar(ctx, {
      tipo: 'escritorio',
      largura: 3,
      profundidade: 2.5,
      piso: false,
      laje: false,
      forro: false,
      porta: false,
      janela: false,
      cotas: false,
    });

    expect(chamadas.map((c) => c.id)).toEqual([
      'parede.criar',
      'parede.criar',
      'parede.criar',
      'parede.criar',
      'ambiente.criar',
    ]);
    expect(saida.proposal?.commands).toHaveLength(5);
    expect(saida.proposal?.label).toBe('Escritório 3 x 2.5 m');
  });
});

describe('ambiente: a ação contribuída devolve o MESMO lote, sem proposta', () => {
  it('usa o mesmo construtor e não embrulha em `proposal`', async () => {
    const mod = await importar();

    const pelaFaixa = contexto(TODAS);
    const comProposta = await mod.criar(pelaFaixa.ctx, { tipo: 'cozinha', largura: 3.2, profundidade: 4.1 });

    const pelaAcao = contexto(TODAS);
    const direto = await mod.ambiente(pelaAcao.ctx, { tipo: 'cozinha', largura: 3.2, profundidade: 4.1 });

    expect(pelaAcao.chamadas.map((c) => c.id)).toEqual(pelaFaixa.chamadas.map((c) => c.id));
    expect(direto.commands).toEqual(comProposta.proposal?.commands);
    expect('proposal' in direto).toBe(false);
  });
});

describe('erros: permissão, entrada inválida e ação que falha', () => {
  it('sem a permissão do grupo, o portão real recusa com PermissionDeniedError', async () => {
    const mod = await importar();
    const { ctx, chamadas } = contexto(['model.read']); // falta actions.model e actions.docs
    await expect(mod.criar(ctx, { tipo: 'sala', largura: 4, profundidade: 5 })).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
    await expect(mod.ambiente(ctx, { tipo: 'sala', largura: 4, profundidade: 5 })).rejects.toMatchObject({
      name: 'PermissionDeniedError',
      capability: 'actions.model',
    });
    expect(chamadas).toEqual([]);
  });

  it('largura fora da faixa falha antes de chamar o host, com mensagem clara', async () => {
    const mod = await importar();
    const { ctx, chamadas } = contexto(TODAS);
    await expect(mod.criar(ctx, { tipo: 'sala', largura: 0.1, profundidade: 5 })).rejects.toThrow(
      /"largura" deve ficar entre 0.5 e 20 m/,
    );
    await expect(mod.ambiente(ctx, { tipo: 'piscina', largura: 4, profundidade: 5 })).rejects.toThrow(/"tipo" inválido/);
    expect(chamadas).toEqual([]);
  });

  it('uma ação que falha aborta o lote com o id da ação', async () => {
    const mod = await importar();
    const { ctx, chamadas } = contexto(TODAS, 'cotas.automaticas');
    await expect(mod.criar(ctx, { tipo: 'sala', largura: 4, profundidade: 5 })).rejects.toThrow(
      /a ação "cotas\.automaticas" falhou: falha simulada do host/,
    );
    expect(chamadas).toHaveLength(10);
  });
});
