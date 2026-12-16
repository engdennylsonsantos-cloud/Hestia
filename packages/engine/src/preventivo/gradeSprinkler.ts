import { boxOf, pointInPolygon } from '@hestia/geom';
import type { Id, Project } from '@hestia/model';
import { ambientesDoNivel, type AmbienteDoNivel } from './ambientes.ts';
import { notaPreventivo } from './notas.ts';

/*
 * GRADE DE CHUVEIROS (ficha M96): posições em grade regular dentro de um ambiente, respeitando as distâncias da parede. Só chuveiros
 * automáticos (hidráulica); detectores são pontos elétricos e o programa nunca os coloca. Pura; não lança. Posições em METROS.
 *
 * Método: retângulo envolvente do ambiente (eixos X e Y do desenho); margem = metade do espaçamento limitada entre as notas
 * `afastamentoParedeMin` e `afastamentoParedeMax`; a quantidade em cada eixo é a menor que mantém o passo abaixo do espaçamento
 * máximo; ambiente pequeno cabe numa célula só e o chuveiro vai ao centro. Ambiente não retangular: descarta os pontos fora do
 * contorno e avisa.
 */

export const FAMILIA_SPRINKLER = 'fam_inc_sprinkler_pendente';
/** Altura padrão (mm) do bico da família (parâmetro `A`); só usada quando a família não está no projeto nem na biblioteca. */
export const ALTURA_BICO_PADRAO_MM = 90;

export interface OpcoesGrade {
  /** Espaçamento (mm); ausente = nota `incendio.sprinkler.espacamentoMax`. */
  espacamentoMm?: number;
}

export interface PlanoDeGrade {
  /** Posições (m) dos chuveiros. */
  posicoes: [number, number][];
  /** Códigos de aviso: `espaco_inexistente`, `espacamento_invalido`, `pontos_fora_do_contorno:<n>`, `ambiente_nao_retangular`. */
  avisos: string[];
  /** Espaçamento (mm) efetivamente usado. */
  espacamentoMm: number;
  /** Margem (mm) da parede. */
  margemMm: number;
}

const FOLGA = 1e-9;

/** Pontos `n` igualmente espaçados entre `a` e `b` (m); com `n` = 1 ou intervalo nulo, o ponto do meio. */
function eixo(a: number, b: number, margem: number, espaco: number): number[] {
  const util = b - a - 2 * margem;
  if (util <= FOLGA) return [(a + b) / 2];
  const n = Math.max(1, Math.ceil(util / espaco - FOLGA) + 1);
  if (n === 1) return [(a + b) / 2];
  return Array.from({ length: n }, (_, i) => a + margem + (util * i) / (n - 1));
}

/** Plano de grade para o ambiente `espacoId` (id do ambiente) do nível. */
export function planejarGrade(p: Project, nivelId: Id, espacoId: Id, opcoes: OpcoesGrade = {}): PlanoDeGrade {
  const nota = (c: 'incendio.sprinkler.espacamentoMax' | 'incendio.sprinkler.afastamentoParedeMin' | 'incendio.sprinkler.afastamentoParedeMax'): number => notaPreventivo(p, c);
  const espacamentoMm = opcoes.espacamentoMm ?? nota('incendio.sprinkler.espacamentoMax');
  const vazio: PlanoDeGrade = { posicoes: [], avisos: [], espacamentoMm, margemMm: 0 };
  if (!(espacamentoMm > 0) || !Number.isFinite(espacamentoMm)) return { ...vazio, avisos: ['espacamento_invalido'] };
  const ambiente = ambientesDoNivel(p, nivelId).find((a) => a.id === espacoId);
  if (!ambiente) return { ...vazio, avisos: ['espaco_inexistente'] };
  return planejarGradeDoAmbiente(ambiente, espacamentoMm, nota('incendio.sprinkler.afastamentoParedeMin'), nota('incendio.sprinkler.afastamentoParedeMax'));
}

/** Núcleo puro: o mesmo plano a partir do ambiente já resolvido (usado pela ferramenta na prévia ao vivo). */
export function planejarGradeDoAmbiente(a: AmbienteDoNivel, espacamentoMm: number, margemMinMm: number, margemMaxMm: number): PlanoDeGrade {
  const margemMm = Math.min(margemMaxMm, Math.max(margemMinMm, espacamentoMm / 2));
  const b = boxOf(a.polygon[0] ?? []);
  const xs = eixo(b.minX, b.maxX, margemMm / 1000, espacamentoMm / 1000);
  const ys = eixo(b.minY, b.maxY, margemMm / 1000, espacamentoMm / 1000);
  const todas: [number, number][] = ys.flatMap((y) => xs.map((x): [number, number] => [x, y]));
  const dentro = todas.filter(([x, y]) => pointInPolygon({ x, y }, a.polygon));
  const avisos: string[] = [];
  if (dentro.length < todas.length) avisos.push('ambiente_nao_retangular', `pontos_fora_do_contorno:${todas.length - dentro.length}`);
  return { posicoes: dentro, avisos, espacamentoMm, margemMm };
}

/** Altura (mm) da base do bico: pé-direito menos a distância ao forro menos a altura do bico (A da família). Nunca negativa. */
export function alturaBaseDoBicoMm(p: Project, peDireitoM: number, alturaBicoMm: number = ALTURA_BICO_PADRAO_MM): number {
  return Math.max(0, Math.round(peDireitoM * 1000 - notaPreventivo(p, 'incendio.sprinkler.distanciaForro') - alturaBicoMm));
}
