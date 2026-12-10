import { ringArea, type Vec2 } from '@hestia/geom';
import { resolverComponente, type DetalhePlanta, type PrimitivoResolvido, type SimboloResolvido } from '@hestia/engine';
import type { Component, NivelDetalhe, Project } from '@hestia/model';
import { pontoNoMundo } from './planComponentsGeo.ts';
import type { FillOp, LabelOp, StrokeOp } from './types.ts';

/*
 * Símbolos 2D dos componentes na planta (ficha D2, CONTRATO §4). Os primitivos chegam em METROS no plano do símbolo (já
 * resolvidos por `resolverSimbolos`); aqui viram traços e textos no mundo. Arcos e círculos são discretizados com um número
 * fixo de pontos (determinístico). Texto: altura em metros de MODELO, convertida em papel com escala 1 (1 m = 1000 mm), de
 * modo que `paperMmToPx(fontMm, zoom, 1)` = altura × zoom: o texto acompanha o zoom como o resto do modelo.
 */

/** Pontos por círculo inteiro e por passo de arco (π/18 = 10°). Valores fixos: a saída não depende do zoom. */
const PONTOS_CIRCULO = 36;
const PASSO_ARCO_RAD = Math.PI / 18;

const PARA_DETALHE: Record<DetalhePlanta, NivelDetalhe> = { coarse: 'grosso', medium: 'medio', fine: 'fino' };
const DASH_TRACEJADO: [number, number] = [4, 3];

/**
 * O símbolo aparece no nível de detalhe? Sem `detalhe` (ou vazio), vale sempre; caso contrário, apenas nos níveis
 * listados (mesmo critério de `corpoVisivel3d`).
 */
export function simboloNoDetalhe(detalhe: readonly NivelDetalhe[] | null | undefined, nivel: DetalhePlanta): boolean {
  if (detalhe === undefined || detalhe === null || detalhe.length === 0) return true;
  return detalhe.includes(PARA_DETALHE[nivel]);
}

/** `detalhe` do símbolo na família original (ou no resolvido); `undefined` quando ausente. */
export function detalheDoSimbolo(p: Project, c: Component, id: string): NivelDetalhe[] | undefined {
  return p.componentFamilies?.[c.familyId]?.simbolos?.find((s) => s.id === id)?.detalhe;
}

/** Resultado da conversão de um símbolo para o desenho: máscaras, traços e textos em coordenadas do destino. */
export interface GeometriaSimbolo {
  mascaras: Array<{ pts: Vec2[]; cor?: string; borda: boolean; tracejado: boolean }>;
  strokes: Array<{ pts: Vec2[]; closed: boolean; tracejado: boolean }>;
  textos: Array<{ at: Vec2; texto: string; altura: number }>;
}

/** Discretiza um arco entre dois ângulos (rad) em pontos locais; a quantidade depende só do ângulo varrido. */
function pontosDoArco(cx: number, cy: number, raio: number, ini: number, fim: number): Vec2[] {
  const varrido = Math.abs(fim - ini);
  const passos = Math.max(1, Math.ceil(varrido / PASSO_ARCO_RAD));
  const pts: Vec2[] = [];
  for (let i = 0; i <= passos; i++) {
    const a = ini + ((fim - ini) * i) / passos;
    pts.push({ x: cx + raio * Math.cos(a), y: cy + raio * Math.sin(a) });
  }
  return pts;
}

/**
 * Converte os primitivos de um símbolo. `paraDestino(u, v)` leva um ponto LOCAL do símbolo (m, no seu plano) ao destino
 * (planta: mundo do componente; corte: (t, z)). Como a conversão é aplicada ponto a ponto, espelho e rotação valem nos arcos.
 */
export function geometriaDoSimbolo(simbolo: SimboloResolvido, paraDestino: (u: number, v: number) => Vec2): GeometriaSimbolo {
  const saida: GeometriaSimbolo = { mascaras: [], strokes: [], textos: [] };
  const aplicar = (pts: Array<[number, number]>): Vec2[] => pts.map(([u, v]) => paraDestino(u, v));
  for (const prim of simbolo.primitivos) {
    aplicarPrimitivo(prim, saida, aplicar);
  }
  return saida;
}

function aplicarPrimitivo(prim: PrimitivoResolvido, saida: GeometriaSimbolo, aplicar: (pts: Array<[number, number]>) => Vec2[]): void {
  switch (prim.tipo) {
    case 'linha':
      saida.strokes.push({ pts: aplicar([prim.de, prim.ate]), closed: false, tracejado: prim.tracejado === true });
      return;
    case 'polilinha':
      saida.strokes.push({ pts: aplicar(prim.pontos), closed: prim.fechada, tracejado: prim.tracejado === true });
      return;
    case 'circulo': {
      const pts: Array<[number, number]> = [];
      for (let i = 0; i < PONTOS_CIRCULO; i++) {
        const a = (2 * Math.PI * i) / PONTOS_CIRCULO;
        pts.push([prim.centro[0] + prim.raio * Math.cos(a), prim.centro[1] + prim.raio * Math.sin(a)]);
      }
      saida.strokes.push({ pts: aplicar(pts), closed: true, tracejado: prim.tracejado === true });
      return;
    }
    case 'arco': {
      const locais = pontosDoArco(prim.centro[0], prim.centro[1], prim.raio, prim.inicioRad, prim.fimRad);
      saida.strokes.push({ pts: aplicar(locais.map((q) => [q.x, q.y])), closed: false, tracejado: prim.tracejado === true });
      return;
    }
    case 'mascara': {
      const pts = aplicar(prim.pontos);
      if (pts.length >= 3 && ringArea(pts) < 0) pts.reverse();
      saida.mascaras.push({ pts, ...(prim.cor ? { cor: prim.cor } : {}), borda: prim.borda, tracejado: prim.tracejado === true });
      return;
    }
    case 'texto': {
      const [at] = aplicar([prim.posicao]);
      if (at) saida.textos.push({ at, texto: prim.texto, altura: prim.altura });
      return;
    }
  }
}

/** Altura mínima legível em prancha (mm no papel) para textos de símbolos 2D nas escalas de projeto (1:50, 1:100). */
export const ALTURA_MINIMA_TEXTO_SIMBOLO_MM = 2.0;

/**
 * Rótulo de planta de um texto de símbolo: sem escala de vista, usa `escala: 1` e corpo em mm = altura (m) × 1000.
 * Com `escala > 1` (ex.: 50 ou 100), garante o piso mínimo de `ALTURA_MINIMA_TEXTO_SIMBOLO_MM` na prancha impressa.
 */
export function rotuloDeTexto(
  at: Vec2,
  texto: string,
  altura: number,
  cor: string,
  rotacao: number,
  escala?: number,
): LabelOp {
  const modeloMm = Math.max(altura, 0) * 1000;
  if (escala !== undefined && escala > 1 && modeloMm > 0) {
    const papelMm = modeloMm / escala;
    if (papelMm < ALTURA_MINIMA_TEXTO_SIMBOLO_MM) {
      return { at, text: texto, color: cor, rotation: rotacao, center: true, papel: { escala, fontMm: ALTURA_MINIMA_TEXTO_SIMBOLO_MM } };
    }
  }
  return { at, text: texto, color: cor, rotation: rotacao, papel: { escala: 1, fontMm: modeloMm } };
}

/** Símbolos da planta de um componente: máscaras, traços e textos já no mundo, e se algum deles substitui a geometria automática. */
export interface SimbolosDePlanta {
  fills: FillOp[];
  strokes: StrokeOp[];
  labels: LabelOp[];
  substituiGeometria: boolean;
}

/**
 * Símbolos de planta (`vistas` com `planta` e `plano: xy`) que valem para este detalhe. Acompanham a instância: rotação Z e
 * espelho entram por `pontoNoMundo`. Sem símbolos, devolve listas vazias e `substituiGeometria: false`.
 */
export function simbolosDePlanta(p: Project, c: Component, cor: string, detalhe: DetalhePlanta, corFundo = '#ffffff', escala?: number): SimbolosDePlanta {
  const res = resolverComponente(p, c);
  const visiveis = (res.simbolos ?? []).filter(
    (s) => s.vistas.includes('planta') && s.plano === 'xy' && simboloNoDetalhe(s.detalhe ?? detalheDoSimbolo(p, c, s.id), detalhe),
  );
  const fills: FillOp[] = [];
  const strokes: StrokeOp[] = [];
  const labels: LabelOp[] = [];
  const rotacaoGraus = (c.rotation * 180) / Math.PI;
  for (const s of visiveis) {
    const g = geometriaDoSimbolo(s, (u, v) => pontoNoMundo(c, u, v));
    for (const m of g.mascaras) {
      if (m.pts.length >= 3) fills.push({ polygons: [[m.pts]], color: m.cor ?? corFundo, alpha: 1, simbolo: true });
      if (m.borda) {
        strokes.push({ pts: m.pts, closed: true, widthPx: 1, color: cor, alpha: 1, ...(m.tracejado ? { dash: DASH_TRACEJADO } : {}) });
      }
    }
    for (const traco of g.strokes) {
      strokes.push({ pts: traco.pts, closed: traco.closed, widthPx: 1, color: cor, alpha: 1, ...(traco.tracejado ? { dash: DASH_TRACEJADO } : {}) });
    }
    for (const t of g.textos) labels.push(rotuloDeTexto(t.at, t.texto, t.altura, cor, rotacaoGraus, escala));
  }
  return { fills, strokes, labels, substituiGeometria: visiveis.some((s) => s.substituiGeometria) };
}
