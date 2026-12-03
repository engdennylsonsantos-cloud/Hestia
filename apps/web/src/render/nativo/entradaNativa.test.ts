import { describe, expect, it } from 'vitest';
import { normalizarPontoNaArea } from './entradaNativa.ts';
import {
  COMANDO_PONTEIRO_NA_AREA,
  criarConsultaPonteiro,
  ligarSoltarMaterialNativo,
  materialDoArrasto,
  TIPO_MATERIAL_ARRASTADO,
  type EventoArrasto,
} from './ponteiroNaArea.ts';

describe('normalizarPontoNaArea (conta-gotas e soltar material no palco nativo)', () => {
  const area = { width: 800, height: 600 };

  it('divide pelo tamanho da área e fica em 0..1', () => {
    expect(normalizarPontoNaArea({ x: 400, y: 150 }, area)).toEqual({ nx: 0.5, ny: 0.25 });
    expect(normalizarPontoNaArea({ x: 0, y: 0 }, area)).toEqual({ nx: 0, ny: 0 });
  });

  it('prende nas bordas como o canvas (ponteiro um pouco além da imagem)', () => {
    expect(normalizarPontoNaArea({ x: 900, y: -5 }, area)).toEqual({ nx: 1, ny: 0 });
  });

  it('área sem tamanho ou ponto não finito não vira coordenada', () => {
    expect(normalizarPontoNaArea({ x: 1, y: 1 }, { width: 0, height: 600 })).toBeNull();
    expect(normalizarPontoNaArea({ x: Number.NaN, y: 1 }, area)).toBeNull();
    expect(normalizarPontoNaArea({ x: 1, y: Number.POSITIVE_INFINITY }, area)).toBeNull();
  });
});

describe('criarConsultaPonteiro (comando render_ponteiro_na_area)', () => {
  it('devolve o ponto do host; fora do Tauri, resposta lixo ou erro viram null', async () => {
    const chamadas: string[] = [];
    const ok = criarConsultaPonteiro(() => async (comando) => {
      chamadas.push(comando);
      return { x: 120.5, y: 40 };
    });
    expect(await ok()).toEqual({ x: 120.5, y: 40 });
    expect(chamadas).toEqual([COMANDO_PONTEIRO_NA_AREA]);
    expect(await criarConsultaPonteiro(() => null)()).toBeNull();
    expect(await criarConsultaPonteiro(() => async () => null)()).toBeNull();
    expect(await criarConsultaPonteiro(() => async () => ({ x: 'a', y: 1 }))()).toBeNull();
    expect(await criarConsultaPonteiro(() => async () => ({ x: Number.NaN, y: 1 }))()).toBeNull();
    expect(
      await criarConsultaPonteiro(() => async () => {
        throw new Error('janela fechando');
      })(),
    ).toBeNull();
  });
});

describe('ligarSoltarMaterialNativo (arrastar do painel sobre a imagem nativa)', () => {
  function documentoFalso() {
    const ouvintes = new Map<string, (e: EventoArrasto) => void>();
    return {
      ouvintes,
      doc: {
        addEventListener: (tipo: string, fn: (e: EventoArrasto) => void) => void ouvintes.set(tipo, fn),
        removeEventListener: (tipo: string) => void ouvintes.delete(tipo),
      },
    };
  }
  const arrasto = (id: string): EventoArrasto => ({
    dataTransfer: { getData: (tipo) => (tipo === TIPO_MATERIAL_ARRASTADO ? id : id) },
  });
  const esperar = () => new Promise((r) => setTimeout(r, 0));

  it('só o tipo do Hestia conta como material arrastado', () => {
    expect(materialDoArrasto(arrasto('mat-1'))).toBe('mat-1');
    expect(materialDoArrasto({ dataTransfer: { getData: (t) => (t === 'text/plain' ? 'qualquer' : '') } })).toBe('');
    expect(materialDoArrasto({})).toBe('');
  });

  it('dragend com o ponteiro sobre a imagem solta o material nas coordenadas normalizadas', async () => {
    const { ouvintes, doc } = documentoFalso();
    const soltos: Array<[string, number, number]> = [];
    ligarSoltarMaterialNativo({
      documento: doc,
      consultar: async () => ({ x: 200, y: 450 }),
      area: () => ({ width: 800, height: 600 }),
      aoSoltar: (id, p) => soltos.push([id, p.nx, p.ny]),
    });
    ouvintes.get('dragstart')?.(arrasto('mat-7'));
    ouvintes.get('dragend')?.({});
    await esperar();
    expect(soltos).toEqual([['mat-7', 0.25, 0.75]]);
    // Um dragend sem novo dragstart não repete a soltura.
    ouvintes.get('dragend')?.({});
    await esperar();
    expect(soltos).toHaveLength(1);
  });

  it('ponteiro fora da imagem, arrasto sem material ou área desmontada não soltam nada', async () => {
    const { ouvintes, doc } = documentoFalso();
    const soltos: string[] = [];
    let ponto: { x: number; y: number } | null = null;
    let area: { width: number; height: number } | null = { width: 800, height: 600 };
    ligarSoltarMaterialNativo({
      documento: doc,
      consultar: async () => ponto,
      area: () => area,
      aoSoltar: (id) => soltos.push(id),
    });
    ouvintes.get('dragstart')?.(arrasto('mat-1'));
    ouvintes.get('dragend')?.({});
    await esperar();
    ponto = { x: 10, y: 10 };
    area = null;
    ouvintes.get('dragstart')?.(arrasto('mat-1'));
    ouvintes.get('dragend')?.({});
    await esperar();
    area = { width: 800, height: 600 };
    ouvintes.get('dragstart')?.(arrasto(''));
    ouvintes.get('dragend')?.({});
    await esperar();
    expect(soltos).toEqual([]);
  });

  it('o cancelamento remove os ouvintes', () => {
    const { ouvintes, doc } = documentoFalso();
    const cancelar = ligarSoltarMaterialNativo({
      documento: doc,
      consultar: async () => null,
      area: () => null,
      aoSoltar: () => undefined,
    });
    expect([...ouvintes.keys()].sort()).toEqual(['dragend', 'dragstart']);
    cancelar();
    expect(ouvintes.size).toBe(0);
  });
});
