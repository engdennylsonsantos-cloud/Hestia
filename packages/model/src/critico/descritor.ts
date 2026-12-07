import { pointInPolygon, type Vec2 } from '@hestia/geom';
import type { AberturaAnalisavel, Ambiente, EscadaResumo, PavimentoAnalisavel, ParedeResumo } from './tipos.ts';

/**
 * Descritor único de elementos para os textos do crítico: ninguém lê "AT-S1" numa mensagem. Descreve pelo que a pessoa vê:
 * os ambientes dos dois lados e a orientação cardeal relativa à planta (norte = +y da planta, leste = +x). Os ids ficam só no
 * campo `sugestaoEstruturada` (elementoId/referenciaId).
 */

const OITO = ['leste', 'nordeste', 'norte', 'noroeste', 'oeste', 'sudoeste', 'sul', 'sudeste'] as const;

/** Orientação cardeal (8 sentidos) do vetor, com o norte da planta em +y. */
export function cardinal(v: Vec2): string {
  const graus = ((Math.atan2(v.y, v.x) * 180) / Math.PI + 360) % 360;
  return OITO[Math.round(graus / 45) % 8]!;
}

const FEMININOS = new Set(['sala', 'cozinha', 'suite', 'varanda', 'garagem', 'area', 'circulacao', 'entrada', 'despensa', 'lavanderia', 'escada', 'copa', 'recepcao', 'loja', 'cobertura', 'rampa']);
const semAcento = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** "da Cozinha", "do Quarto 1": preposição com artigo concordando com o nome (heurística: palavras femininas comuns ou terminadas em "a"). */
export function deNome(a: Pick<Ambiente, 'nome' | 'numero'>): string {
  const nome = a.numero && !a.nome.includes(a.numero) ? `${a.nome} (${a.numero})` : a.nome;
  const primeira = semAcento(a.nome.trim().split(/\s+/)[0] ?? '');
  const fem = FEMININOS.has(primeira) || (primeira.endsWith('a') && !['corredor', 'hall', 'closet', 'lavabo'].includes(primeira));
  return `${fem ? 'da' : 'do'} ${nome}`;
}

const nomeCurto = (a: Pick<Ambiente, 'nome' | 'numero'>): string => (a.numero && !a.nome.includes(a.numero) ? `${a.nome} (${a.numero})` : a.nome);

function ambienteEm(pav: PavimentoAnalisavel, p: Vec2): Ambiente | undefined {
  return pav.ambientes.find((a) => a.poligono[0] && pointInPolygon(p, a.poligono));
}

/** Ambientes dos dois lados da parede (esquerda e direita de a→b), amostrando ao longo dela. */
export function ambientesDaParede(pav: PavimentoAnalisavel, w: ParedeResumo): { esquerda?: Ambiente; direita?: Ambiente; n: Vec2; meio: Vec2 } {
  const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
  const u = { x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L };
  const n = { x: -u.y, y: u.x };
  const d = w.espessura / 2 + 0.12;
  let esquerda: Ambiente | undefined;
  let direita: Ambiente | undefined;
  for (const t of [0.5, 0.35, 0.65, 0.2, 0.8]) {
    const c = { x: w.a.x + (w.b.x - w.a.x) * t, y: w.a.y + (w.b.y - w.a.y) * t };
    esquerda ??= ambienteEm(pav, { x: c.x + n.x * d, y: c.y + n.y * d });
    direita ??= ambienteEm(pav, { x: c.x - n.x * d, y: c.y - n.y * d });
  }
  return { esquerda, direita, n, meio: { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 } };
}

/** "parede norte da Cozinha", "parede entre Sala e Quarto", "parede externa sul" ou, sem ambiente por perto, "parede solta em (x; y)". */
export function descreveParede(pav: PavimentoAnalisavel, w: ParedeResumo | undefined): string {
  if (!w) return 'parede';
  const { esquerda, direita, n, meio } = ambientesDaParede(pav, w);
  if (esquerda && direita && esquerda.id !== direita.id) {
    const [a, b] = [esquerda, direita].sort((x, y) => nomeCurto(x).localeCompare(nomeCurto(y)));
    return `parede entre ${nomeCurto(a!)} e ${nomeCurto(b!)}`;
  }
  const amb = esquerda ?? direita;
  if (amb) {
    const fora = esquerda ? { x: -n.x, y: -n.y } : n;
    return `parede ${cardinal(fora)} ${deNome(amb)}`;
  }
  return `parede solta em (${meio.x.toFixed(1).replace('.', ',')}; ${meio.y.toFixed(1).replace('.', ',')}) m`;
}

/** Lista de paredes por descrição, "a parede X e a parede Y". */
export const descreveParedes = (pav: PavimentoAnalisavel, ws: Array<ParedeResumo | undefined>): string => ws.map((w) => descreveParede(pav, w)).join(' e a ');

const nomeLado = (pav: PavimentoAnalisavel, l: { tipo: string; ambienteId?: string }): string | null => {
  if (l.tipo === 'exterior') return 'o exterior';
  const a = l.tipo === 'ambiente' ? pav.ambientes.find((x) => x.id === l.ambienteId) : undefined;
  return a ? nomeCurto(a) : null;
};

/** "porta entre Sala e Quarto", "porta de Sala para o exterior (fachada sul)", "janela de Quarto (fachada leste)". */
export function descreveAbertura(pav: PavimentoAnalisavel, ab: AberturaAnalisavel): string {
  const tipo = ab.tipo === 'porta' ? (ab.vaoLivre ? 'passagem' : 'porta') : 'janela';
  const e = nomeLado(pav, ab.esquerda);
  const d = nomeLado(pav, ab.direita);
  if (ab.paraExterior && ab.ambienteInterno) {
    const a = pav.ambientes.find((x) => x.id === ab.ambienteInterno);
    return `${tipo} de ${a ? nomeCurto(a) : 'ambiente'}${ab.normalExterior ? ` para o exterior (fachada ${cardinal(ab.normalExterior)})` : ' para o exterior'}`;
  }
  if (e && d && ab.esquerda.ambienteId !== ab.direita.ambienteId) return `${tipo} entre ${[e, d].sort((x, y) => x.localeCompare(y)).join(' e ')}`;
  return e ?? d ? `${tipo} de ${e ?? d}` : tipo;
}

/**
 * Descreve duas aberturas distinguindo-as quando o descritor sai igual: acrescenta onde cada uma fica em relação ao ambiente
 * ("ao norte de Sala").
 */
export function descrevePar(pav: PavimentoAnalisavel, a: AberturaAnalisavel, b: AberturaAnalisavel): [string, string] {
  const da = descreveAbertura(pav, a);
  const db = descreveAbertura(pav, b);
  if (da !== db) return [da, db];
  const onde = (x: AberturaAnalisavel): string => {
    const amb = pav.ambientes.find((q) => q.id === (x.esquerda.ambienteId ?? x.direita.ambienteId));
    return amb ? `, ao ${cardinal({ x: x.centro.x - amb.centro.x, y: x.centro.y - amb.centro.y })} ${deNome(amb)}` : '';
  };
  return [`${da}${onde(a)}`, `${db}${onde(b)}`];
}

/** "a escada do Térreo (Sala) ao Pavimento 2", "a escada do Térreo (Sala)" (sem topo) ou "a rampa do Térreo (Entrada)". */
export function descreveEscada(pavimentos: PavimentoAnalisavel[], pav: PavimentoAnalisavel, e: EscadaResumo): string {
  const amb = e.ambienteBaseId ? pav.ambientes.find((a) => a.id === e.ambienteBaseId) : undefined;
  const topo = e.pavimentoTopoId ? pavimentos.find((p) => p.id === e.pavimentoTopoId) : undefined;
  const base = `${e.tipo === 'rampa' ? 'rampa' : 'escada'} ${pav.nome ? `do ${pav.nome}` : 'do pavimento'}${amb ? ` (${nomeCurto(amb)})` : ''}`;
  return topo ? `${base} ao ${topo.nome}` : base;
}
