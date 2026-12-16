import { isComponent, type Component, type Id, type Project } from '@hestia/model';
import { resolverComponente } from '../componentes/instancia.ts';
import { distanciasAPartirDe, type Grade, type OpcoesCaminhamento } from './caminhamento.ts';
import { notaPreventivo } from './notas.ts';
import type { AvisoPreventivo } from './tipos.ts';

/*
 * HIDRANTES E MANGOTINHOS (ficha M95): o usuário coloca e liga; o programa MOSTRA o alcance da mangueira a pé e CONFERE. Sem
 * dimensionamento hidráulico (vazão, pressão e diâmetro estão fora do escopo). Códigos: `area_fora_do_alcance` (valor = % do piso,
 * limite = alcance em mm, `ambientes`), `hidrante_sem_rede`, `reserva_tecnica_baixa` (valor = reserva em L, limite = nota em L) e
 * `registro_acima_do_limite` (valor = altura do registro em mm; limite = a da nota; vale para diferença acima de 100 mm, para os dois lados).
 */

export const FAMILIA_ABRIGO = 'fam_inc_hidrante_abrigo';
export const FAMILIA_MANGOTINHO = 'fam_inc_hidrante_mangotinho';
export const FAMILIA_CAIXA_DAGUA = 'fam_caixa_dagua';
/** Diferença (mm) tolerada entre a altura do registro e a da nota. */
export const TOLERANCIA_REGISTRO_MM = 100;
/** Parcela mínima descoberta de um ambiente (fração) para listá-lo no aviso. */
const PARCELA_MINIMA = 0.005;

export const ehAbrigo = (c: Component): boolean => c.familyId === FAMILIA_ABRIGO;
export const ehMangotinho = (c: Component): boolean => c.familyId === FAMILIA_MANGOTINHO;
export const ehHidrante = (c: Component): boolean => ehAbrigo(c) || ehMangotinho(c);

/** Abrigos e mangotinhos do nível. */
export function hidrantesDoNivel(p: Project, nivelId: Id): Component[] {
  return Object.values(p.elements).filter((e): e is Component => isComponent(e) && e.levelId === nivelId && ehHidrante(e));
}

const numero = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** Valor numérico de um parâmetro resolvido da instância (mm ou L, conforme o parâmetro); `undefined` se não existe. */
function parametroDaInstancia(p: Project, c: Component, id: string): number | undefined {
  return numero(resolverComponente(p, c).env[id]) ?? numero(c.values?.[id]);
}

export interface CoberturaHidrantes {
  /** Grade a partir dos abrigos (alcance da mangueira) e a dos mangotinhos; `null` quando não há equipamento do tipo. */
  gradeAbrigos: Grade | null;
  gradeMangotinhos: Grade | null;
  /** Grade usada para pintar (a do primeiro tipo existente; as duas têm a mesma geometria). */
  grade: Grade | null;
  alcanceAbrigoMm: number;
  alcanceMangotinhoMm: number;
  /** Célula `i` alcançada por algum abrigo ou mangotinho dentro do respectivo alcance? */
  alcancada: (i: number) => boolean;
  total: number;
  percentualSem: number;
  ambientesSem: Id[];
  hidrantes: number;
}

/** Alcance dos hidrantes e mangotinhos do nível pelo caminhamento (a pé, sem atravessar parede). Não lança. */
export function coberturaDeHidrantes(p: Project, nivelId: Id, opcoes?: OpcoesCaminhamento): CoberturaHidrantes {
  const alcanceAbrigoMm = notaPreventivo(p, 'incendio.hidrante.alcanceMangueira');
  const alcanceMangotinhoMm = notaPreventivo(p, 'incendio.mangotinho.alcance');
  const todos = hidrantesDoNivel(p, nivelId);
  const pontos = (lista: Component[]): [number, number][] => lista.map((c) => [c.x, c.y]);
  const abrigos = todos.filter(ehAbrigo);
  const mangotinhos = todos.filter(ehMangotinho);
  const gradeAbrigos = abrigos.length > 0 ? distanciasAPartirDe(p, nivelId, pontos(abrigos), opcoes) : null;
  const gradeMangotinhos = mangotinhos.length > 0 ? distanciasAPartirDe(p, nivelId, pontos(mangotinhos), opcoes) : null;
  const grade = gradeAbrigos ?? gradeMangotinhos ?? distanciasAPartirDe(p, nivelId, [], opcoes);
  const alcancada = (i: number): boolean => (gradeAbrigos?.dist[i] ?? Infinity) <= alcanceAbrigoMm || (gradeMangotinhos?.dist[i] ?? Infinity) <= alcanceMangotinhoMm;
  const porSala = grade.ambientes.map(() => ({ total: 0, sem: 0 }));
  let total = 0;
  let sem = 0;
  for (let i = 0; i < grade.dist.length; i++) {
    const k = grade.sala[i]!;
    if (grade.andavel[i] === 0 || k < 0) continue;
    total++;
    porSala[k]!.total++;
    if (!alcancada(i)) { sem++; porSala[k]!.sem++; }
  }
  const ambientesSem = grade.ambientes.flatMap((a, k) => (porSala[k]!.total > 0 && porSala[k]!.sem / porSala[k]!.total >= PARCELA_MINIMA ? [a.id] : []));
  return { gradeAbrigos, gradeMangotinhos, grade: grade.nx > 0 ? grade : null, alcanceAbrigoMm, alcanceMangotinhoMm, alcancada, total, percentualSem: total === 0 ? 0 : (sem / total) * 100, ambientesSem, hidrantes: todos.length };
}

/** A instância tem a ligação `entrada` na família e ela está sem conexão? */
export function entradaAberta(p: Project, c: Component): boolean {
  const f = p.componentFamilies?.[c.familyId];
  const temEntrada = (f?.ligacoes ?? []).some((l) => l.id === 'entrada');
  return temEntrada && c.ligacoes?.entrada === undefined;
}

/** Confere hidrantes e mangotinhos do nível, mais a reserva técnica do reservatório (quando há hidrante). Pura; nunca lança. */
export function verificarHidrantes(p: Project, nivelId: Id): AvisoPreventivo[] {
  const out: AvisoPreventivo[] = [];
  try {
    const todos = hidrantesDoNivel(p, nivelId);
    if (todos.length === 0) return out;
    const cob = coberturaDeHidrantes(p, nivelId);
    if (cob.total > 0 && cob.ambientesSem.length > 0) {
      out.push({ codigo: 'area_fora_do_alcance', nivelId, valor: Math.round(cob.percentualSem * 10) / 10, limite: Math.max(cob.alcanceAbrigoMm, cob.alcanceMangotinhoMm), ambientes: cob.ambientesSem });
    }
    const alturaNota = notaPreventivo(p, 'incendio.hidrante.alturaRegistro');
    for (const c of todos) {
      if (entradaAberta(p, c)) out.push({ codigo: 'hidrante_sem_rede', nivelId, elementId: c.id });
      // O registro do mangotinho segue o próprio padrão da família: só o abrigo é comparado com a nota.
      const hReg = ehAbrigo(c) ? parametroDaInstancia(p, c, 'hReg') : undefined;
      if (hReg !== undefined && Math.abs(hReg - alturaNota) > TOLERANCIA_REGISTRO_MM) out.push({ codigo: 'registro_acima_do_limite', nivelId, elementId: c.id, valor: hReg, limite: alturaNota });
    }
    const reservaNota = notaPreventivo(p, 'incendio.reservaTecnicaL');
    if (reservaNota > 0) {
      const caixas = Object.values(p.elements).filter((e): e is Component => isComponent(e) && e.familyId === FAMILIA_CAIXA_DAGUA);
      const reserva = caixas.reduce((s, c) => s + (parametroDaInstancia(p, c, 'reservaIncendioL') ?? 0), 0);
      if (reserva < reservaNota) out.push({ codigo: 'reserva_tecnica_baixa', nivelId, ...(caixas[0] ? { elementId: caixas[0].id } : {}), valor: reserva, limite: reservaNota });
    }
  } catch {
    return out;
  }
  return out;
}
