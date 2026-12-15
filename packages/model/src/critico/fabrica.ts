import type { Polygon } from '@hestia/geom';
import type { Id } from '../types.ts';
import { medirPoligono } from './geometria.ts';
import { varreduraDaFolha } from './geometriaPortas.ts';
import type { AberturaAnalisavel, Ambiente, CategoriaMovel, ConexaoAmbientes, EscadaResumo, LajeResumo, MovelResumo, ParedeResumo, PavimentoAnalisavel, PlantaAnalisavel, UsoAmbiente } from './tipos.ts';
import { ehPermanencia, ehUmido, zonaDoUso } from './uso.ts';

/**
 * Fábrica de plantas analisáveis à mão, sem projeto nem motor: serve aos testes das regras (e às regras dos próximos lotes).
 * Retângulos em metros: [x0, y0, x1, y1].
 */
export type Retangulo = [number, number, number, number];

export interface OpcoesAmbiente {
  /** Área de janela voltada ao exterior (em metros quadrados); 0 = sem janela. */
  janela?: number;
  peDireito?: number;
  principal?: boolean;
  suite?: boolean;
  nome?: string;
  /** Circulação de uso coletivo (hall comum). */
  comum?: boolean;
}

export function amb(id: Id, uso: UsoAmbiente, r: Retangulo, pavimentoId: Id = 'p0', o: OpcoesAmbiente = {}): Ambiente {
  const poligono: Polygon = [[
    { x: r[0], y: r[1] },
    { x: r[2], y: r[1] },
    { x: r[2], y: r[3] },
    { x: r[0], y: r[3] },
  ]];
  const m = medirPoligono(poligono);
  const janela = o.janela ?? 0;
  return {
    id,
    nome: o.nome ?? id,
    numero: '',
    pavimentoId,
    uso,
    zona: zonaDoUso(uso),
    permanencia: ehPermanencia(uso),
    umido: ehUmido(uso),
    suite: o.suite ?? false,
    principal: o.principal ?? false,
    usoIndefinido: uso === 'outro',
    comum: o.comum ?? false,
    poligono,
    centro: { x: (r[0] + r[2]) / 2, y: (r[1] + r[3]) / 2 },
    area: m.area,
    perimetro: m.perimetro,
    comprimento: m.comprimento,
    largura: m.largura,
    larguraUtil: m.larguraUtil,
    proporcao: m.proporcao,
    peDireito: o.peDireito ?? 2.8,
    aberturaIds: [],
    moveisIds: [],
    areaJanelas: janela,
    areaVentilacao: janela * 0.5,
    temJanelaExterior: janela > 0,
  };
}

export const ligacao = (a: Id, b: Id | 'exterior', via: ConexaoAmbientes['via'] = 'porta', largura = 0.8, pavimentoId: Id = 'p0'): ConexaoAmbientes => ({ a, b, via, largura, pavimentoId });

export function escada(id: Id, base: Id, topo: Id | null, e: { espelho: number; piso: number; largura: number }): EscadaResumo {
  return {
    id,
    pavimentoBaseId: base,
    pavimentoTopoId: topo,
    ambienteBaseId: null,
    ambienteTopoId: null,
    largura: e.largura,
    nEspelhos: Math.round(3 / e.espelho),
    alturaTotal: 3,
    espelho: e.espelho,
    piso: e.piso,
    relacao: 2 * e.espelho + e.piso,
    peDireitoLivre: null,
    caixa: { minX: 0, minY: 0, maxX: e.largura, maxY: 3 },
    contorno: [],
    tipo: 'escada',
  };
}

export interface PavimentoFabrica {
  id?: Id;
  nome?: string;
  elevacao?: number;
  ambientes: Ambiente[];
  conexoes?: ConexaoAmbientes[];
  escadas?: EscadaResumo[];
  aberturas?: AberturaAnalisavel[];
  moveis?: MovelResumo[];
  paredes?: ParedeResumo[];
  lajes?: LajeResumo[];
  vigas?: ParedeResumo[];
}

/** Porta entre dois ambientes (ou um ambiente e o exterior) com a largura dada. */
export function porta(id: Id, esquerda: Id | 'exterior', direita: Id | 'exterior', largura: number): AberturaAnalisavel {
  const lado = (x: Id | 'exterior') => (x === 'exterior' ? ({ tipo: 'exterior' } as const) : ({ tipo: 'ambiente', ambienteId: x } as const));
  const ext = esquerda === 'exterior' || direita === 'exterior';
  return {
    id,
    tipo: 'porta',
    tipoId: 'ot',
    paredeId: 'w',
    pavimentoId: 'p0',
    centro: { x: 0, y: 0 },
    u: { x: 1, y: 0 },
    n: { x: 0, y: 1 },
    espessuraParede: 0.1,
    largura,
    altura: 2.1,
    peitoril: 0,
    larguraLivre: largura,
    areaVao: largura * 2.1,
    fatorIluminacao: 0,
    fatorVentilacao: 0,
    folhas: 1,
    vaoLivre: false,
    plano: 'swing',
    esquerda: lado(esquerda),
    direita: lado(direita),
    paraExterior: ext,
    ambienteInterno: ext ? (esquerda === 'exterior' ? (direita as Id) : (esquerda as Id)) : undefined,
    giraPara: 'esquerda',
    dobradica: 'a',
  };
}

/**
 * Porta apoiada numa parede da fábrica: centro a `s` metros do início (a), esquerda/direita de a→b, folha para um lado
 * (`giraPara`; nulo = correr), dobradiça (`flipHand`: perto de b) e varredura calculada como no motor.
 */
export function portaNaParede(id: Id, w: ParedeResumo, s: number, esquerda: Id | 'exterior', direita: Id | 'exterior', o: { largura?: number; giraPara?: 'esquerda' | 'direita' | null; flipHand?: boolean; folhas?: number } = {}): AberturaAnalisavel {
  const largura = o.largura ?? 0.8;
  const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
  const u = { x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L };
  const n = { x: -u.y, y: u.x };
  const c = { x: w.a.x + u.x * s, y: w.a.y + u.y * s };
  const giraPara = o.giraPara === undefined ? 'esquerda' : o.giraPara;
  const folhas = o.folhas ?? 1;
  const base = porta(id, esquerda, direita, largura);
  const lado = giraPara === 'esquerda' ? base.esquerda : giraPara === 'direita' ? base.direita : null;
  return {
    ...base,
    paredeId: w.id,
    centro: c,
    u,
    n,
    espessuraParede: w.espessura,
    folhas,
    plano: giraPara ? 'swing' : 'sliding',
    giraPara,
    ambienteQueRecebeFolha: lado?.tipo === 'ambiente' ? lado.ambienteId : undefined,
    dobradica: giraPara && folhas === 1 ? (o.flipHand ? 'b' : 'a') : null,
    varredura: giraPara ? varreduraDaFolha({ c, u, n, espessura: w.espessura, largura, giraPara, folhas, flipHand: !!o.flipHand }) : undefined,
    offset: s,
    flipHand: !!o.flipHand,
    flipFacing: giraPara === 'direita',
  };
}

/** Janela para o exterior: `normalExterior` sai do ambiente; `peitoril` e `altura` em metros. */
export function janelaExt(id: Id, ambienteId: Id, centro: { x: number; y: number }, normalExterior: { x: number; y: number }, o: { largura?: number; peitoril?: number; altura?: number } = {}): AberturaAnalisavel {
  const largura = o.largura ?? 1.2;
  const altura = o.altura ?? 1.2;
  const n = { x: -normalExterior.x, y: -normalExterior.y };
  return {
    ...porta(id, ambienteId, 'exterior', largura),
    tipo: 'janela',
    centro,
    u: { x: -normalExterior.y, y: normalExterior.x },
    n,
    peitoril: o.peitoril ?? 1,
    altura,
    areaVao: largura * altura,
    fatorIluminacao: 1,
    fatorVentilacao: 0.5,
    giraPara: null,
    dobradica: null,
    normalExterior,
    ambienteInterno: ambienteId,
    paraExterior: true,
  };
}

/** Móvel retangular em planta ([x0, y0, x1, y1]); a "frente" é o lado de menor y. */
export function movel(id: Id, categoria: CategoriaMovel, r: Retangulo, ambienteId: Id | null, o: { nome?: string; z?: number; altura?: number } = {}): MovelResumo {
  const ret: MovelResumo['retangulo'] = [{ x: r[0], y: r[1] }, { x: r[2], y: r[1] }, { x: r[2], y: r[3] }, { x: r[0], y: r[3] }];
  return {
    id,
    origem: 'componente',
    nome: o.nome ?? id,
    familiaId: id,
    categoriaFamilia: '',
    categoria,
    pavimentoId: 'p0',
    ambienteId,
    retangulo: ret,
    centro: { x: (r[0] + r[2]) / 2, y: (r[1] + r[3]) / 2 },
    largura: r[2] - r[0],
    profundidade: r[3] - r[1],
    rotacao: 0,
    espelhado: false,
    z: o.z ?? 0,
    altura: o.altura ?? 0.5,
    frente: { x: 0, y: -1 },
    naParede: false,
    fonteCaixa: 'parametros',
  };
}

/** Parede reta de a até b, com espessura. */
export const paredeReta = (id: Id, a: [number, number], b: [number, number], espessura = 0.1): ParedeResumo => ({ id, a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] }, sag: 0, espessura });

/** Laje retangular em planta (fábrica de testes). */
export const laje = (id: Id, r: Retangulo): LajeResumo => ({
  id,
  poligono: [[{ x: r[0], y: r[1] }, { x: r[2], y: r[1] }, { x: r[2], y: r[3] }, { x: r[0], y: r[3] }]],
});

/** Escada reta subindo para +y: pé em (x, y0), chegada em (x, yFim); o contorno é o retângulo dos degraus. */
export function escadaReta(id: Id, base: Id, topo: Id, o: { x: number; y0: number; yFim: number; largura?: number; ambienteBaseId?: Id; ambienteTopoId?: Id; abertura?: EscadaResumo['abertura']; guardaCorpo?: EscadaResumo['guardaCorpo'] }): EscadaResumo {
  const w = o.largura ?? 1;
  const h = w / 2;
  const e = escada(id, base, topo, { espelho: 0.175, piso: 0.28, largura: w });
  return {
    ...e,
    ambienteBaseId: o.ambienteBaseId ?? null,
    ambienteTopoId: o.ambienteTopoId ?? null,
    caixa: { minX: o.x - h, minY: o.y0, maxX: o.x + h, maxY: o.yFim },
    contorno: [[{ x: o.x - h, y: o.y0 }, { x: o.x + h, y: o.y0 }, { x: o.x + h, y: o.yFim }, { x: o.x - h, y: o.yFim }]],
    pe: { ponto: { x: o.x, y: o.y0 }, fora: { x: 0, y: -1 }, risca: [{ x: o.x - h, y: o.y0 }, { x: o.x + h, y: o.y0 }] },
    chegada: { ponto: { x: o.x, y: o.yFim }, fora: { x: 0, y: 1 }, risca: [{ x: o.x - h, y: o.yFim }, { x: o.x + h, y: o.yFim }] },
    abertura: o.abertura,
    guardaCorpo: o.guardaCorpo,
  };
}

export function planta(pavs: PavimentoFabrica[], extra: Partial<Pick<PlantaAnalisavel, 'ligacoes' | 'entradaPrincipal'>> = {}): PlantaAnalisavel {
  const pavimentos: PavimentoAnalisavel[] = pavs.map((p, i) => {
    const id = p.id ?? `p${i}`;
    const ambientes = p.ambientes.map((a) => ({ ...a, pavimentoId: id }));
    return {
      id,
      nome: p.nome ?? `Pavimento ${i + 1}`,
      elevacao: p.elevacao ?? i * 3,
      indice: i,
      ambientes,
      aberturas: (p.aberturas ?? []).map((a) => ({ ...a, pavimentoId: id })),
      conexoes: (p.conexoes ?? []).map((c) => ({ ...c, pavimentoId: id })),
      adjacencias: [],
      escadas: p.escadas ?? [],
      moveis: (p.moveis ?? []).map((m) => ({ ...m, pavimentoId: id })),
      paredes: p.paredes ?? [],
      lajes: p.lajes ?? [],
      vigas: p.vigas ?? [],
      areaAmbientes: ambientes.reduce((s, a) => s + a.area, 0),
      areaCirculacao: ambientes.filter((a) => a.zona === 'circulacao').reduce((s, a) => s + a.area, 0),
    };
  });
  return { pavimentos, ligacoes: extra.ligacoes ?? [], norteDefinido: false, entradaPrincipal: extra.entradaPrincipal ?? null, avisos: [] };
}
