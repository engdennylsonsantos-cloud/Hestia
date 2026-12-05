import type { Id } from '../../types.ts';
import type { Ambiente, ContextoRegra, PavimentoAnalisavel, ProblemaCritico, Regra, Severidade } from '../tipos.ts';

/** Número em pt com `d` casas e vírgula decimal. */
export const num = (v: number, d = 2): string => v.toFixed(d).replace('.', ',');
export const m2 = (v: number): string => `${num(v, 2)} m²`;
export const m1 = (v: number, d = 2): string => `${num(v, d)} m`;
export const pct = (v: number): string => `${num(v * 100, 1)} %`;

export const nomeDe = (a: Ambiente): string => (a.numero ? `${a.nome} (${a.numero})` : a.nome);

export interface CamposProblema {
  nivel?: Severidade;
  ambienteIds?: Id[];
  elementoIds?: Id[];
  mensagem: string;
  sugestao: string;
  medido?: number;
  recomendado?: number;
}

export function problema(regra: Pick<Regra, 'id' | 'familia' | 'nivelPadrao'>, pav: PavimentoAnalisavel, c: CamposProblema): ProblemaCritico {
  return {
    regraId: regra.id,
    familia: regra.familia,
    nivel: c.nivel ?? regra.nivelPadrao,
    ambienteIds: c.ambienteIds ?? [],
    elementoIds: c.elementoIds ?? [],
    pavimentoId: pav.id,
    pavimentoNome: pav.nome,
    mensagem: c.mensagem,
    sugestao: c.sugestao,
    medido: c.medido,
    recomendado: c.recomendado,
  };
}

export const ambientePorId = (pav: PavimentoAnalisavel, id: Id): Ambiente | undefined => pav.ambientes.find((a) => a.id === id);

/** Vizinhos de um ambiente pelo grafo de conexões do pavimento (exterior incluído como `exterior`). */
export function vizinhos(pav: PavimentoAnalisavel, id: Id): Array<{ outro: Id | 'exterior'; via: 'porta' | 'vao' | 'aberta' | 'escada'; aberturaId?: Id; largura: number }> {
  const out: Array<{ outro: Id | 'exterior'; via: 'porta' | 'vao' | 'aberta' | 'escada'; aberturaId?: Id; largura: number }> = [];
  for (const c of pav.conexoes) {
    if (c.a === id) out.push({ outro: c.b, via: c.via, aberturaId: c.aberturaId, largura: c.largura });
    else if (c.b === id) out.push({ outro: c.a, via: c.via, aberturaId: c.aberturaId, largura: c.largura });
  }
  return out;
}

/** Móveis do ambiente (para as regras de mobiliário do próximo lote). */
export const moveisDoAmbiente = (pav: PavimentoAnalisavel, amb: Ambiente) => pav.moveis.filter((m) => m.ambienteId === amb.id);

export const porPavimento = (ctx: ContextoRegra, fn: (pav: PavimentoAnalisavel) => ProblemaCritico[]): ProblemaCritico[] => ctx.planta.pavimentos.flatMap(fn);
