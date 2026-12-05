import type { Polygon } from '@hestia/geom';
import type { Id } from '../types.ts';
import { medirPoligono } from './geometria.ts';
import type { AberturaAnalisavel, Ambiente, ConexaoAmbientes, EscadaResumo, PavimentoAnalisavel, PlantaAnalisavel, UsoAmbiente } from './tipos.ts';
import { ehPermanencia, ehUmido, zonaDoUso } from './uso.ts';

/**
 * Fábrica de plantas analisáveis à mão, sem projeto nem motor: serve aos testes das regras (e às regras dos próximos lotes).
 * Retângulos em metros: [x0, y0, x1, y1].
 */
export type Retangulo = [number, number, number, number];

export interface OpcoesAmbiente {
  /** Área de janela voltada ao exterior (m²); 0 = sem janela. */
  janela?: number;
  peDireito?: number;
  principal?: boolean;
  suite?: boolean;
  nome?: string;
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
      moveis: [],
      paredes: [],
      areaAmbientes: ambientes.reduce((s, a) => s + a.area, 0),
      areaCirculacao: ambientes.filter((a) => a.zona === 'circulacao').reduce((s, a) => s + a.area, 0),
    };
  });
  return { pavimentos, ligacoes: extra.ligacoes ?? [], norteDefinido: false, entradaPrincipal: extra.entradaPrincipal ?? null, avisos: [] };
}
