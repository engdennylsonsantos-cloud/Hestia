import { notaDe, proximoNivelAcima, type Component, type Id, type Project } from '@hestia/model';
import type { Vec2 } from '@hestia/geom';
import { tipoDoNoEletrico } from './redeEletrica.ts';

/*
 * Eletroduto fácil (ficha M55): DN e cota que as notas de projeto dão ao eletroduto ligado entre dois pontos, e onde os limites
 * (trecho reto longo, curvas demais) pedem caixa de passagem. Valores típicos de mercado, a conferir, vindos de notas editáveis.
 * Tudo puro: a interface decide quando gravar. O programa nunca sugere pontos; a caixa de passagem automática é opcional.
 */

// CONFERIR: valor típico de mercado (conferir)
const DN_LEVE_PADRAO = 20;
// CONFERIR: valor típico de mercado (conferir)
const DN_ALIMENTADOR_PADRAO = 40;
// CONFERIR: valor típico de mercado (conferir)
const DESCONTO_LAJE_PADRAO = 100;

function nota(p: Project, chave: string, padrao: number): number {
  const v = notaDe(p, chave);
  return Number.isFinite(v) ? v : padrao;
}

/** Id do tipo de eletroduto da biblioteca para o DN (convenção `dn20`, `dn25`...). */
export const tipoIdDoDn = (dn: number): string => `dn${dn}`;

/**
 * DN (mm) do eletroduto entre duas pontas: `dn.eletroduto.alimentador` quando uma delas é o quadro ou a eletrocalha;
 * `dn.eletroduto.leve` nos demais casos (dispositivo, luminária, caixa).
 */
export function dnDoEletroduto(p: Project, de: Component | undefined, para: Component | undefined): number {
  const alimentador = [de, para].some((c) => c !== undefined && (tipoDoNoEletrico(p, c) === 'quadro' || tipoDoNoEletrico(p, c) === 'eletrocalha'));
  return alimentador ? nota(p, 'dn.eletroduto.alimentador', DN_ALIMENTADOR_PADRAO) : nota(p, 'dn.eletroduto.leve', DN_LEVE_PADRAO);
}

/**
 * Cota (m, absoluta) do eletroduto horizontal do pavimento: o topo da laje (a cota do pavimento de cima; sem pavimento de cima,
 * o pé-direito padrão sobre o piso) menos `eletroduto.descontoLaje` (mm).
 */
export function cotaHorizontal(p: Project, nivelId: Id): number {
  const nivel = p.levels.find((l) => l.id === nivelId);
  if (!nivel) throw new Error('Nível inexistente: ' + nivelId);
  const acima = proximoNivelAcima(p, nivelId);
  const topo = acima ? (p.levels.find((l) => l.id === acima)?.elevation ?? nivel.elevation + p.defaults.wallHeight) : nivel.elevation + p.defaults.wallHeight;
  return topo - nota(p, 'eletroduto.descontoLaje', DESCONTO_LAJE_PADRAO) / 1000;
}

export type MotivoCaixaPassagem = 'comprimento' | 'curvas';

export interface CaixaDePassagemPlanejada {
  /** Posição no plano (m). */
  at: Vec2;
  /** Distância (mm) do início do trecho, medida pela linha do traçado. */
  distanciaMm: number;
  motivo: MotivoCaixaPassagem;
}

export interface AvisoTrecho {
  codigo: 'trecho_sem_caixa_longo' | 'curvas_entre_caixas';
  valor: number;
  limite: number;
}

export interface PlanoCaixasDePassagem {
  /** Caixas a inserir; vazio quando a inserção automática está desligada ou nada passa dos limites. */
  caixas: CaixaDePassagemPlanejada[];
  /** O que fica acima dos limites SEM as caixas: com a inserção ligada, vem vazio (as caixas resolvem). */
  avisos: AvisoTrecho[];
}

export interface TrechoParaCaixas {
  /** Linha do traçado em metros (planta); cada vértice interno é uma curva. */
  pontos: readonly Vec2[];
}

const dist = (a: Vec2, b: Vec2): number => Math.hypot(b.x - a.x, b.y - a.y);
const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/**
 * Onde entram caixas de passagem num traçado: a cada `eletroduto.maxTrechoSemCaixa` (mm) de trecho reto (espaçadas por igual) e
 * quando as curvas desde a última caixa passam de `eletroduto.maxCurvasEntreCaixas` (a caixa entra NO vértice, no lugar da curva).
 * Com `inserir` falso (padrão da interface), não cria nada e devolve só os avisos do que passa dos limites.
 */
export function planejarCaixasDePassagem(p: Project, trecho: TrechoParaCaixas, inserir = false): PlanoCaixasDePassagem {
  const maxReto = nota(p, 'eletroduto.maxTrechoSemCaixa', 15000);
  const maxCurvas = nota(p, 'eletroduto.maxCurvasEntreCaixas', 3);
  const pts = trecho.pontos;
  const pernas: number[] = [];
  for (let i = 0; i + 1 < pts.length; i++) pernas.push(dist(pts[i]!, pts[i + 1]!) * 1000);

  if (!inserir) {
    const avisos: AvisoTrecho[] = [];
    const maiorReto = Math.max(0, ...pernas);
    const curvas = Math.max(0, pernas.length - 1);
    if (maiorReto > maxReto) avisos.push({ codigo: 'trecho_sem_caixa_longo', valor: Math.round(maiorReto), limite: maxReto });
    if (curvas > maxCurvas) avisos.push({ codigo: 'curvas_entre_caixas', valor: curvas, limite: maxCurvas });
    return { caixas: [], avisos };
  }

  const caixas: CaixaDePassagemPlanejada[] = [];
  let acumulado = 0;
  let curvasDesde = 0;
  for (let i = 0; i < pernas.length; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const L = pernas[i]!;
    if (i > 0) {
      curvasDesde += 1;
      if (curvasDesde > maxCurvas) {
        caixas.push({ at: { ...a }, distanciaMm: acumulado, motivo: 'curvas' });
        curvasDesde = 0;
      }
    }
    const k = L > maxReto ? Math.ceil(L / maxReto) - 1 : 0;
    for (let j = 1; j <= k; j++) {
      const d = (j * L) / (k + 1);
      caixas.push({ at: lerp(a, b, d / L), distanciaMm: acumulado + d, motivo: 'comprimento' });
      curvasDesde = 0;
    }
    acumulado += L;
  }
  return { caixas, avisos: [] };
}
