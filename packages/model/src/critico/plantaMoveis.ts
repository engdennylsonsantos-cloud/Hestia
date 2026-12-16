import type { Vec2 } from '@hestia/geom';
import type { Component, Project } from '../types.ts';
import type { Furniture } from '../furniture/types.ts';
import { centroDoRetangulo, retanguloNoMundo } from './geometria.ts';
import type { Ambiente, MovelResumo } from './tipos.ts';
import type { EntradaGeometria } from './plantaAnalisavel.ts';
import { categoriaDoMovel } from './uso.ts';

function numeroParam(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function movelDeComponente(p: Project, c: Component, geo: EntradaGeometria, ambienteEm: (pt: Vec2) => Ambiente | null): MovelResumo | null {
  const fam = p.componentFamilies?.[c.familyId];
  if (!fam) return null;
  const tipo = fam.tipos.find((t) => t.id === (c.typeId ?? fam.tipoPadrao)) ?? fam.tipos[0];
  const valor = (id: string, padrao: number): number => {
    const par = fam.parametros.find((q) => q.id === id);
    const v = c.values?.[id] ?? tipo?.valores?.[id] ?? par?.padrao;
    return numeroParam(v, padrao);
  };
  const L = valor('L', 600) / 1000;
  const P = valor('P', 600) / 1000;
  const A = valor('A', 0) / 1000;
  const caixa = geo.caixasComponentes?.[c.id];
  let min: [number, number];
  let max: [number, number];
  let fonte: MovelResumo['fonteCaixa'];
  if (caixa) {
    min = [caixa.min[0], caixa.min[1]];
    max = [caixa.max[0], caixa.max[1]];
    fonte = 'caixa';
  } else if (fam.origem === 'centro') {
    min = [-L / 2, -P / 2];
    max = [L / 2, P / 2];
    fonte = 'parametros';
  } else {
    min = [0, 0];
    max = [L, P];
    fonte = 'parametros';
  }
  const ret = retanguloNoMundo({ x: c.x, y: c.y, rotation: c.rotation, mirrored: c.mirrored }, min, max);
  const centro = centroDoRetangulo(ret);
  const amb = ambienteEm(centro);
  return {
    id: c.id,
    origem: 'componente',
    nome: fam.nome,
    familiaId: c.familyId,
    categoriaFamilia: fam.categoria,
    categoria: categoriaDoMovel(c.familyId, fam.nome),
    pavimentoId: c.levelId,
    ambienteId: amb?.id ?? null,
    retangulo: ret,
    centro,
    largura: max[0] - min[0],
    profundidade: max[1] - min[1],
    rotacao: c.rotation,
    espelhado: c.mirrored,
    z: c.z,
    altura: caixa ? caixa.max[2] - caixa.min[2] : A > 0 ? A : null,
    frente: { x: Math.sin(c.rotation), y: -Math.cos(c.rotation) },
    naParede: fam.hospedagem === 'parede',
    fonteCaixa: fonte,
  };
}

export function movelImportado(p: Project, f: Furniture, ambienteEm: (pt: Vec2) => Ambiente | null): MovelResumo | null {
  const asset = p.furniture?.assets[f.assetId];
  if (!asset) return null;
  const s = f.scale || 1;
  const min: [number, number] = [asset.bbox.min[0] * s, asset.bbox.min[1] * s];
  const max: [number, number] = [asset.bbox.max[0] * s, asset.bbox.max[1] * s];
  const ret = retanguloNoMundo({ x: f.x, y: f.y, rotation: f.rotation, mirrored: f.mirrored }, min, max);
  const centro = centroDoRetangulo(ret);
  return {
    id: f.id,
    origem: 'importado',
    nome: f.name || asset.name,
    familiaId: f.assetId,
    categoriaFamilia: '',
    categoria: categoriaDoMovel(asset.sourceFileName, f.name || asset.name),
    pavimentoId: f.levelId,
    ambienteId: ambienteEm(centro)?.id ?? null,
    retangulo: ret,
    centro,
    largura: max[0] - min[0],
    profundidade: max[1] - min[1],
    rotacao: f.rotation,
    espelhado: f.mirrored,
    z: f.z,
    altura: (asset.bbox.max[2] - asset.bbox.min[2]) * s,
    frente: null,
    naParede: false,
    fonteCaixa: 'asset',
  };
}
