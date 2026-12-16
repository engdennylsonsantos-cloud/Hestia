import type { Id } from '../../types.ts';
import type { Ambiente, ContextoRegra, PavimentoAnalisavel, ProblemaCritico, Regra, Severidade, SugestaoEstruturada } from '../tipos.ts';

/** Número em pt com `d` casas e vírgula decimal. */
// units-ok: texto do crítico em pt, sem acesso às unidades do projeto (não é formatação de campo)
export const num = (v: number, d = 2): string => v.toFixed(d).replace('.', ',');
// units-ok: texto do crítico em pt, sem acesso às unidades do projeto (não é formatação de campo)
export const m2 = (v: number, d = 2): string => `${num(v, d)} m²`;
export const m1 = (v: number, d = 2): string => `${num(v, d)} m`;
export const pct = (v: number): string => `${num(v * 100, 1)} %`;

/** Nome legível do uso, para os textos ("serviço", "escritório"). */
export const ROTULO_USO: Record<string, string> = {
  quarto: 'quarto', sala: 'sala', jantar: 'sala de jantar', cozinha: 'cozinha', banho: 'banheiro', lavabo: 'lavabo', servico: 'serviço',
  despensa: 'despensa', closet: 'closet', escritorio: 'escritório', circulacao: 'circulação', escada: 'escada', garagem: 'garagem', varanda: 'varanda', outro: 'outro uso',
};
export const rotuloUso = (uso: string): string => ROTULO_USO[uso] ?? uso;

export const nomeDe = (a: Ambiente): string => (a.numero ? `${a.nome} (${a.numero})` : a.nome);

export interface CamposProblema {
  nivel?: Severidade;
  ambienteIds?: Id[];
  elementoIds?: Id[];
  mensagem: string;
  sugestao: string;
  sugestaoEstruturada?: SugestaoEstruturada;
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
    sugestaoEstruturada: c.sugestaoEstruturada,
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

/** Unidades: grupos de ambientes ligados entre si sem passar pela circulação comum nem pelo exterior. */
export function unidadesDoPavimento(pav: PavimentoAnalisavel): Ambiente[][] {
  const privados = pav.ambientes.filter((a) => !a.comum);
  const pai = new Map<string, string>(privados.map((a) => [a.id, a.id]));
  const raiz = (x: string): string => {
    let r = x;
    while (pai.get(r) !== r) r = pai.get(r)!;
    return r;
  };
  for (const c of pav.conexoes) {
    if (c.b === 'exterior' || c.via === 'escada' || !pai.has(c.a) || !pai.has(c.b)) continue;
    pai.set(raiz(c.a), raiz(c.b));
  }
  const grupos = new Map<string, Ambiente[]>();
  for (const a of privados) grupos.set(raiz(a.id), [...(grupos.get(raiz(a.id)) ?? []), a]);
  // unidade = moradia completa: o grupo tem cozinha e quarto ou sala (um quarto solto não é unidade)
  return [...grupos.values()].filter((g) => g.some((a) => a.uso === 'cozinha') && g.some((a) => a.uso === 'quarto' || a.uso === 'sala'));
}

/** Menor percurso (soma das distâncias entre centros) por portas e vãos entre dois conjuntos de ambientes do pavimento. */
export function menorPercurso(pav: PavimentoAnalisavel, origens: Id[], destinos: Set<Id>): { distancia: number; caminho: Id[] } | null {
  const centro = new Map(pav.ambientes.map((a) => [a.id, a.centro]));
  const dist = new Map<Id, number>();
  const veio = new Map<Id, Id>();
  const fila: Id[] = [];
  for (const o of origens) {
    dist.set(o, 0);
    fila.push(o);
  }
  const feito = new Set<Id>();
  while (fila.length > 0) {
    fila.sort((a, b) => dist.get(a)! - dist.get(b)!);
    const u = fila.shift()!;
    if (feito.has(u)) continue;
    feito.add(u);
    if (destinos.has(u)) {
      const caminho = [u];
      while (veio.has(caminho[0]!)) caminho.unshift(veio.get(caminho[0]!)!);
      return { distancia: dist.get(u)!, caminho };
    }
    for (const v of vizinhos(pav, u)) {
      if (v.outro === 'exterior' || v.via === 'escada' || !centro.has(v.outro)) continue;
      const cu = centro.get(u)!;
      const cv = centro.get(v.outro)!;
      const nd = dist.get(u)! + Math.hypot(cu.x - cv.x, cu.y - cv.y);
      if (nd < (dist.get(v.outro) ?? Infinity)) {
        dist.set(v.outro, nd);
        veio.set(v.outro, u);
        fila.push(v.outro);
      }
    }
  }
  return null;
}
