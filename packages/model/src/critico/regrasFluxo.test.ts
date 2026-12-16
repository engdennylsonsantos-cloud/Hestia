import { describe, expect, it } from 'vitest';
import { PERFIL_PADRAO } from './perfis.ts';
import { amb, ligacao, planta } from './fabrica.ts';
import type { ContextoRegra, PlantaAnalisavel } from './tipos.ts';
import { PASSAGEM_INDEVIDA } from './regras/index.ts';

const roda = (p: PlantaAnalisavel, lang?: ContextoRegra['lang']) => {
  const ctx: ContextoRegra = { planta: p, perfil: PERFIL_PADRAO, ...(lang ? { lang } : {}) };
  return PASSAGEM_INDEVIDA.aplica(ctx) ? PASSAGEM_INDEVIDA.verifica(ctx) : [];
};

describe('circ.passagem_indevida', () => {
  it('quarto acessado passando por closet é grave; com acesso próprio pela circulação passa', () => {
    const ruim = planta([
      {
        ambientes: [amb('h', 'circulacao', [0, 0, 4, 1]), amb('c', 'closet', [0, 1, 2, 3]), amb('q', 'quarto', [0, 3, 3, 6])],
        conexoes: [ligacao('h', 'c', 'aberta', 2), ligacao('c', 'q')],
      },
    ]);
    const r = roda(ruim);
    const grave = r.find((x) => x.nivel === 'grave');
    expect(grave?.regraId).toBe('circ.passagem_indevida');
    expect(grave?.ambienteIds[0]).toBe('q');
    expect(grave?.ambienteIds).toContain('c');
    expect(grave?.mensagem).toContain('só é acessado passando por');
    const bom = planta([
      {
        ambientes: [amb('h', 'circulacao', [0, 0, 4, 1]), amb('c', 'closet', [0, 1, 2, 3]), amb('q', 'quarto', [0, 3, 3, 6])],
        conexoes: [ligacao('h', 'q'), ligacao('q', 'c')],
      },
    ]);
    expect(roda(bom).filter((x) => x.nivel === 'grave')).toEqual([]);
  });

  it('quarto acessado passando por banho é grave; banho terminal da suíte não é passagem', () => {
    const ruim = planta([
      {
        ambientes: [amb('h', 'circulacao', [0, 0, 4, 1]), amb('b', 'banho', [0, 1, 2, 3]), amb('q', 'quarto', [0, 3, 3, 6])],
        conexoes: [ligacao('h', 'b'), ligacao('b', 'q')],
      },
    ]);
    const r = roda(ruim);
    expect(r.some((x) => x.nivel === 'grave' && x.ambienteIds[0] === 'q' && x.ambienteIds.includes('b'))).toBe(true);
    const suite = planta([
      {
        ambientes: [amb('h', 'circulacao', [0, 0, 4, 1]), amb('q', 'quarto', [0, 1, 4, 4], 'p0', { suite: true }), amb('c', 'closet', [4, 1, 6, 3]), amb('b', 'banho', [6, 1, 8, 3])],
        conexoes: [ligacao('h', 'q'), ligacao('q', 'c'), ligacao('c', 'b')],
      },
    ]);
    expect(roda(suite)).toEqual([]);
  });

  it('banho como passagem para outro ambiente é apontado; lavabo como passagem também', () => {
    const banhoPassagem = planta([
      {
        ambientes: [amb('h', 'circulacao', [0, 0, 4, 1]), amb('b', 'banho', [0, 1, 2, 3]), amb('s', 'sala', [0, 3, 4, 6])],
        conexoes: [ligacao('h', 'b'), ligacao('b', 's')],
      },
    ]);
    const rb = roda(banhoPassagem).filter((x) => x.ambienteIds[0] === 'b');
    expect(rb.length).toBeGreaterThanOrEqual(1);
    expect(rb[0]!.mensagem).toContain('é passagem para');
    expect(rb[0]!.ambienteIds).toContain('s');
    const banhoTerminal = planta([
      {
        ambientes: [amb('h', 'circulacao', [0, 0, 4, 1]), amb('b', 'banho', [0, 1, 2, 3]), amb('s', 'sala', [0, 3, 4, 6])],
        conexoes: [ligacao('h', 'b'), ligacao('h', 's')],
      },
    ]);
    expect(roda(banhoTerminal).filter((x) => x.ambienteIds[0] === 'b')).toEqual([]);

    const lavaboPassagem = planta([
      {
        ambientes: [amb('h', 'circulacao', [0, 0, 4, 1]), amb('l', 'lavabo', [0, 1, 2, 3]), amb('q', 'quarto', [0, 3, 3, 6])],
        conexoes: [ligacao('h', 'l'), ligacao('l', 'q')],
      },
    ]);
    const rl = roda(lavaboPassagem).filter((x) => x.ambienteIds[0] === 'l');
    expect(rl).toHaveLength(1);
    expect(rl[0]!.mensagem).toContain('usado como passagem');
    const lavaboFolha = planta([
      {
        ambientes: [amb('h', 'circulacao', [0, 0, 4, 1]), amb('l', 'lavabo', [0, 1, 2, 3]), amb('q', 'quarto', [0, 3, 3, 6])],
        conexoes: [ligacao('h', 'l'), ligacao('h', 'q')],
      },
    ]);
    expect(roda(lavaboFolha).filter((x) => x.ambienteIds[0] === 'l')).toEqual([]);
  });

  it('área de serviço alcançada só atravessando a zona social é apontada; com ligação à cozinha passa', () => {
    const pelaSocial = planta([
      {
        ambientes: [amb('h', 'circulacao', [0, 0, 4, 1]), amb('s', 'sala', [0, 1, 4, 4]), amb('v', 'servico', [4, 1, 6, 3])],
        conexoes: [ligacao('h', 's'), ligacao('s', 'v')],
      },
    ]);
    const r = roda(pelaSocial).filter((x) => x.ambienteIds[0] === 'v');
    expect(r).toHaveLength(1);
    expect(r[0]!.mensagem).toContain('atravessando a zona social');
    const pelaCozinha = planta([
      {
        ambientes: [amb('h', 'circulacao', [0, 0, 4, 1]), amb('s', 'sala', [0, 1, 4, 4]), amb('c', 'cozinha', [4, 1, 6, 3]), amb('v', 'servico', [6, 1, 8, 3])],
        conexoes: [ligacao('h', 's'), ligacao('s', 'c'), ligacao('c', 'v')],
      },
    ]);
    expect(roda(pelaCozinha).filter((x) => x.ambienteIds[0] === 'v')).toEqual([]);
    const comSaida = planta([
      {
        ambientes: [amb('h', 'circulacao', [0, 0, 4, 1]), amb('s', 'sala', [0, 1, 4, 4]), amb('v', 'servico', [4, 1, 6, 3])],
        conexoes: [ligacao('h', 's'), ligacao('s', 'v'), ligacao('v', 'exterior')],
      },
    ]);
    expect(roda(comSaida).filter((x) => x.ambienteIds[0] === 'v')).toEqual([]);
  });

  it('banho de suíte acessível direto da circulação é apontado; acesso só pelo quarto passa', () => {
    const ruim = planta([
      {
        ambientes: [amb('h', 'circulacao', [0, 0, 4, 1]), amb('q', 'quarto', [0, 1, 4, 4], 'p0', { suite: true }), amb('b', 'banho', [4, 1, 6, 3])],
        conexoes: [ligacao('h', 'q'), ligacao('q', 'b'), ligacao('h', 'b')],
      },
    ]);
    const r = roda(ruim).filter((x) => x.ambienteIds[0] === 'b' && x.mensagem.includes('banheiro da suíte'));
    expect(r).toHaveLength(1);
    expect(r[0]!.ambienteIds).toContain('h');
    const bom = planta([
      {
        ambientes: [amb('h', 'circulacao', [0, 0, 4, 1]), amb('q', 'quarto', [0, 1, 4, 4], 'p0', { suite: true }), amb('b', 'banho', [4, 1, 6, 3])],
        conexoes: [ligacao('h', 'q'), ligacao('q', 'b')],
      },
    ]);
    expect(roda(bom).filter((x) => x.mensagem.includes('banheiro da suíte'))).toEqual([]);
  });

  it('usa portas, passagens abertas e escada no grafo entre pavimentos', () => {
    const comEscada = planta(
      [
        { ambientes: [amb('h0', 'circulacao', [0, 0, 4, 2], 'p0')], conexoes: [ligacao('h0', 'exterior', 'porta', 0.9, 'p0')] },
        {
          ambientes: [amb('c1', 'closet', [0, 0, 2, 2], 'p1'), amb('q1', 'quarto', [2, 0, 5, 3], 'p1')],
          conexoes: [ligacao('c1', 'q1', 'porta', 0.8, 'p1')],
        },
      ],
      { ligacoes: [{ escadaId: 'e', deId: 'p0', paraId: 'p1', ambienteDe: 'h0', ambientePara: 'c1' }] },
    );
    const r = roda(comEscada);
    expect(r.some((x) => x.nivel === 'grave' && x.ambienteIds[0] === 'q1' && x.ambienteIds.includes('c1'))).toBe(true);
    const semPassagem = planta(
      [
        { ambientes: [amb('h0', 'circulacao', [0, 0, 4, 2], 'p0')], conexoes: [ligacao('h0', 'exterior', 'porta', 0.9, 'p0')] },
        { ambientes: [amb('h1', 'circulacao', [0, 0, 4, 2], 'p1'), amb('q1', 'quarto', [4, 0, 7, 3], 'p1')], conexoes: [ligacao('h1', 'q1', 'porta', 0.8, 'p1')] },
      ],
      { ligacoes: [{ escadaId: 'e', deId: 'p0', paraId: 'p1', ambienteDe: 'h0', ambientePara: 'h1' }] },
    );
    expect(roda(semPassagem)).toEqual([]);
  });

  it('mensagens novas têm pt, en e es e não citam norma', () => {
    const p = planta([
      {
        ambientes: [amb('h', 'circulacao', [0, 0, 4, 1]), amb('c', 'closet', [0, 1, 2, 3]), amb('q', 'quarto', [0, 3, 3, 6])],
        conexoes: [ligacao('h', 'c'), ligacao('c', 'q')],
      },
    ]);
    const pt = roda(p, 'pt').find((x) => x.nivel === 'grave')!;
    const en = roda(p, 'en').find((x) => x.nivel === 'grave')!;
    const es = roda(p, 'es').find((x) => x.nivel === 'grave')!;
    expect(pt.mensagem).toContain('só é acessado passando por');
    expect(en.mensagem).toContain('is only reached through');
    expect(es.mensagem).toContain('solo se accede pasando por');
    for (const x of [pt, en, es]) expect(`${x.mensagem} ${x.sugestao}`).not.toMatch(/\b(norma|nbr|lei|código|artigo)\b/i);
  });
});
