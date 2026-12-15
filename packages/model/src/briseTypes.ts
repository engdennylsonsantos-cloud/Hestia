import type { Vec2 } from '@hestia/geom';
import type { Id } from './types.ts';

// Brise / painel de ripas (fachada). Só tipos e constantes, no molde de guardaCorpoTypes.ts / poolTypes.ts.
// Metros em todo o modelo. O discriminante do elemento é 'brise'.

/** Direção das ripas no painel: verticais (repetem ao longo do comprimento) ou horizontais (repetem na altura). */
export type SentidoRipasBrise = 'vertical' | 'horizontal';

/** Como as folhas/módulos se comportam: contínuo/fixo ou painéis móveis (correr ou camarão). */
export type TipoModuloBrise = 'fixo' | 'correr' | 'camarao';

/** Seção da ripa (m): largura na face e espessura perpendicular ao plano da fachada. */
export interface SecaoRipaBrise {
  largura: number;
  espessura: number;
}

/** Montantes/estrutura de fixação opcional, atrás das ripas. */
export interface EstruturaBrise {
  /** Largura na face dos montantes (m). */
  secaoLargura: number;
  /** Espessura dos montantes (m). */
  secaoEspessura: number;
  /** Distância máxima entre montantes (m). */
  espacamentoMaximo: number;
  /** Material da biblioteca única do projeto. */
  materialId: Id;
}

/** Divisão do painel em módulos/folhas. */
export interface ModulosBrise {
  tipo: TipoModuloBrise;
  /** Largura alvo de cada módulo (m); a distribuição cobre o comprimento inteiro. */
  larguraModulo: number;
}

/** Tipo (família) do brise: parâmetros repetíveis e materiais por parte. */
export interface TipoBrise {
  id: Id;
  name: string;
  code: string;
  description: string;
  direcaoRipas: SentidoRipasBrise;
  secaoRipas: SecaoRipaBrise;
  /** Folga livre entre ripas (m). */
  espacamento: number;
  /** Afastamento da linha da fachada até o plano das ripas (m). */
  afastamento: number;
  /** Altura nominal do painel (m), quando a instância não sobrescreve. */
  altura: number;
  materialRipasId: Id;
  materialEstruturaId: Id;
  estrutura: EstruturaBrise | null;
  modulos: ModulosBrise | null;
  /** Custo informativo por metro quadrado, na moeda do projeto. */
  cost: number;
}

/** Instância do brise: traçado por uma linha a→b no plano do nível. */
export interface Brise {
  id: Id;
  kind: 'brise';
  levelId: Id;
  typeId: Id;
  /** Extremidades do traçado em planta (m). O painel fica à esquerda de a→b quando `afastamento` é positivo. */
  a: Vec2;
  b: Vec2;
  /** Cota da base sobre o nível (m). */
  cotaBase: number;
  /** Altura da instância (m); null = a do tipo. */
  altura: number | null;
  /** Afastamento da fachada (m); null = o do tipo. */
  afastamento: number | null;
  mark: string;
  comments: string;
  order: number;
}

/** Limites de defesa e determinismo. */
export const LIMITES_BRISE = {
  ripas: 10_000,
  montantes: 2_000,
  modulos: 2_000,
  comprimentoMin: 0.001,
} as const;
