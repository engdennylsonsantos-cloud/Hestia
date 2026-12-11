import type { Project, ResolvedUnits } from '@hestia/model';
import * as THREE from 'three';
import { t, type Lang } from '../editor/i18n.ts';
import { previewElevationSvg, previewPlanSvg, previewSectionSvg } from './dialogs/openingType/previewViews.ts';
import { previewScene } from './dialogs/openingType/previewScene.ts';
import { descricaoDoTipo, informacoesDoTipo, type LinhaInfo } from './informacoesTipo.ts';
import { MINIATURA_CARTAO } from './miniaturas.ts';
import type { PreviewSubject } from './TypePreview.tsx';

/**
 * Cartão de detalhes do tipo (o "type card" do seletor): monta as informações e as vistas vetoriais do mesmo pipeline
 * do diálogo Editar tipo. O trabalho só acontece quando o cartão abre; o resultado fica num cache pequeno por assinatura
 * do tipo. A lista em si só lê campos (ver `informacoesTipo`), então não fica mais lenta.
 */

/** Atraso da parada do ponteiro antes de abrir o cartão (~1,5 s). */
export const ATRASO_CARTAO_MS = 1500;

export interface VistaCartao {
  id: string;
  titulo: string;
  /** SVG do mesmo gerador usado pelo diálogo (elevação, planta ou corte). */
  svg: string;
}

export interface CartaoTipo {
  linhas: LinhaInfo[];
  descricao: string;
  /** Vistas da família, na ordem: elevação, planta e corte. A primeira é a imagem grande do cartão. */
  vistas: VistaCartao[];
}

const cache = new Map<string, CartaoTipo>();
const CACHE_MAX = 48;
let geracoes = 0;

/** Assinatura do cartão: o conteúdo visual do tipo, o idioma e as unidades das medidas. */
function chaveDoCartao(subject: PreviewSubject, lang: Lang, units: ResolvedUnits): string {
  return `${JSON.stringify(subject)}|${lang}|${units.smallLength.unit}|${units.smallLength.decimals}|${units.decimalSymbol}|${units.slope.unit}`;
}

function svgOuVazio(fn: () => string): string {
  try {
    return fn();
  } catch {
    return '';
  }
}

const numeroSvg = (n: number): string => (Math.round(n * 100) / 100).toString();

/**
 * Vista 3D em SVG (linhas): monta a mesma cena do diálogo (`previewScene`, o `ModelScene` do projeto) e projeta as arestas
 * exportadas pela cena. Não usa WebGL: o cartão pode abrir em qualquer lugar, e o resultado entra no mesmo cache das vistas.
 */
function vista3dSvg(type: Extract<PreviewSubject, { kind: 'door' | 'window' }>['type'], materials: Project['materials'] | undefined, lang: Lang): string {
  const scene = previewScene(type, 'lines', undefined, false, false, false, materials);
  try {
    scene.orbit.setAspect(MINIATURA_CARTAO.largura, MINIATURA_CARTAO.altura);
    const camera = scene.orbit.camera;
    camera.updateMatrixWorld();
    const { edges } = scene.exportarVetores();
    const pontos: Array<[number, number]> = [];
    const v = new THREE.Vector3();
    for (let i = 0; i + 5 < edges.length; i += 6) {
      for (const k of [0, 3]) {
        v.set(edges[i + k] ?? 0, edges[i + k + 1] ?? 0, edges[i + k + 2] ?? 0).project(camera);
        pontos.push([(v.x + 1) / 2, (1 - v.y) / 2]);
      }
    }
    if (pontos.length === 0) return '';
    const margem = 0.06;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [x, y] of pontos) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const largura = Math.max(1e-6, maxX - minX);
    const altura = Math.max(1e-6, maxY - minY);
    const escala = Math.min((1 - 2 * margem) / largura, (1 - 2 * margem) / altura);
    const desloca = (x: number, y: number): [number, number] => [
      (0.5 + (x - (minX + maxX) / 2) * escala) * MINIATURA_CARTAO.largura,
      (0.5 + (y - (minY + maxY) / 2) * escala) * MINIATURA_CARTAO.altura,
    ];
    const segmentos: string[] = [];
    for (let i = 0; i + 1 < pontos.length; i += 2) {
      const [x1, y1] = desloca(...pontos[i]!);
      const [x2, y2] = desloca(...pontos[i + 1]!);
      segmentos.push(`M${numeroSvg(x1)} ${numeroSvg(y1)}L${numeroSvg(x2)} ${numeroSvg(y2)}`);
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MINIATURA_CARTAO.largura} ${MINIATURA_CARTAO.altura}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" role="img"><title>${t(lang, 'dlo_tab_lines3d')}</title><path d="${segmentos.join('')}" fill="none" stroke="var(--fg)" stroke-width="0.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  } finally {
    scene.dispose();
  }
}

function vistasDoSubject(subject: PreviewSubject, lang: Lang): VistaCartao[] {
  if (subject.kind !== 'door' && subject.kind !== 'window') return [];
  const options = {
    width: MINIATURA_CARTAO.largura,
    height: MINIATURA_CARTAO.altura,
    lang,
    visual: 'shaded' as const,
  };
  const vistas: VistaCartao[] = [
    { id: 'elevation', titulo: t(lang, 'dlo_tab_elevation'), svg: svgOuVazio(() => previewElevationSvg(subject.type, options)) },
    { id: 'plan', titulo: t(lang, 'dlo_tab_plan'), svg: svgOuVazio(() => previewPlanSvg(subject.type, options)) },
    { id: 'section', titulo: t(lang, 'dlo_tab_section'), svg: svgOuVazio(() => previewSectionSvg(subject.type, options)) },
    { id: '3d', titulo: t(lang, 'dlo_tab_lines3d'), svg: svgOuVazio(() => vista3dSvg(subject.type, subject.materials, lang)) },
  ];
  return vistas.filter((v) => v.svg !== '');
}

/** Monta (e guarda no cache) o cartão do tipo. Só é chamado quando o cartão abre. */
export function cartaoDoTipo(subject: PreviewSubject, lang: Lang, units: ResolvedUnits): CartaoTipo {
  const chave = chaveDoCartao(subject, lang, units);
  const achado = cache.get(chave);
  if (achado !== undefined) return achado;
  geracoes += 1;
  const cartao: CartaoTipo = {
    linhas: informacoesDoTipo(subject, lang, units),
    descricao: descricaoDoTipo(subject),
    vistas: vistasDoSubject(subject, lang),
  };
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(chave, cartao);
  return cartao;
}

/** Esvazia o cache e zera o contador (testes e troca de projeto). */
export function limparCacheCartao(): void {
  cache.clear();
  geracoes = 0;
}

/** Contadores do cartão: quantas gerações aconteceram e quantos cartões estão guardados. */
export function estatisticasCartao(): { geracoes: number; entradas: number } {
  return { geracoes, entradas: cache.size };
}

/** Controle do atraso do ponteiro: arma, cancela e só abre depois do tempo configurado. */
export interface ControleAtraso<T> {
  agendar(valor: T): void;
  cancelar(): void;
}

export function criarControleAtraso<T>(aoAbrir: (valor: T) => void, atrasoMs: number = ATRASO_CARTAO_MS): ControleAtraso<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendente: T | undefined;
  const cancelar = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    pendente = undefined;
  };
  return {
    agendar(valor: T): void {
      cancelar();
      pendente = valor;
      timer = setTimeout(() => {
        timer = null;
        const aberto = pendente;
        pendente = undefined;
        if (aberto !== undefined) aoAbrir(aberto);
      }, atrasoMs);
    },
    cancelar,
  };
}
