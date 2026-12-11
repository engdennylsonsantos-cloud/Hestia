import { eixoDoTrecho, fiacaoDoProjeto, type CondutorNoTrecho } from '@hestia/engine';
import { isComponent, type Id, type PapelCondutor, type Project } from '@hestia/model';
import type { Vec2 } from '@hestia/geom';
import type { PlanTheme, StrokeOp } from './types.ts';

/*
 * Marcas de condutores no eletroduto, na planta (fiação como objeto). É a marcação convencional: um traço oblíquo por condutor,
 * cruzando o eixo do eletroduto, agrupados no meio do trecho. O tipo de condutor muda a forma do traço (fase: só o traço; neutro:
 * com um pé; terra: com uma cruz no meio; retorno: com um anel na ponta; viajante: com pé nas duas pontas) e a cor é a do condutor.
 * As medidas estão em mm de PAPEL (traço de 3 mm, passo de 1 mm) e viram metros pela escala da vista, então o tamanho na impressão
 * é o mesmo em qualquer escala. Trecho curto demais para o grupo não leva marca (o vizinho leva). Só desenha o que a planta mostra
 * (`hidden`) e desliga com `fiacao.marcasNaPlanta = false`.
 */

/** Comprimento do traço (mm de papel). */
export const TRACO_MM = 3;
/** Distância entre traços vizinhos (mm de papel). */
export const PASSO_MM = 1;
const PE_MM = 0.9;
const ANEL_MM = 0.55;
const LARGURA_PX = 1.2;
/** Ângulo do traço com o eixo (graus): 60 lê melhor que 90 quando os traços se juntam. */
const ANGULO_TRACO = (60 * Math.PI) / 180;
const ALFA = 0.95;

const mmParaM = (mm: number, escala: number): number => (mm * escala) / 1000;

function anel(c: Vec2, r: number): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i < 8; i++) pts.push({ x: c.x + r * Math.cos((i * Math.PI) / 4), y: c.y + r * Math.sin((i * Math.PI) / 4) });
  return pts;
}

/** Traços de um condutor, centrados em `c`, com o eixo `u` (unitário) e o desvio de `s` metros ao longo do eixo. */
function tracosDoCondutor(papel: PapelCondutor, c: Vec2, u: Vec2, comp: number, pe: number, rAnel: number): { pts: Vec2[]; closed: boolean }[] {
  const dx = u.x * Math.cos(ANGULO_TRACO) - u.y * Math.sin(ANGULO_TRACO);
  const dy = u.x * Math.sin(ANGULO_TRACO) + u.y * Math.cos(ANGULO_TRACO);
  const a = { x: c.x - (dx * comp) / 2, y: c.y - (dy * comp) / 2 };
  const b = { x: c.x + (dx * comp) / 2, y: c.y + (dy * comp) / 2 };
  const perp = { x: -u.y, y: u.x };
  const pePt = (de: Vec2): { pts: Vec2[]; closed: boolean } => ({ pts: [de, { x: de.x + perp.x * pe, y: de.y + perp.y * pe }], closed: false });
  const out = [{ pts: [a, b], closed: false }];
  if (papel === 'neutro') out.push(pePt(b));
  else if (papel === 'terra') out.push({ pts: [{ x: c.x - perp.x * pe * 0.5, y: c.y - perp.y * pe * 0.5 }, { x: c.x + perp.x * pe * 0.5, y: c.y + perp.y * pe * 0.5 }], closed: false });
  else if (papel === 'retorno') out.push({ pts: anel(b, rAnel), closed: true });
  else if (papel === 'viajante') out.push(pePt(a), pePt(b));
  return out;
}

/** Traços de condutores dos eletrodutos do pavimento. Vazio sem circuitos, sem fiação ou com as marcas desligadas. */
export function marcasDeCondutoresNaPlanta(p: Project, levelId: Id, hidden: ReadonlySet<Id> | undefined, escala: number, theme: Pick<PlanTheme, 'ink'>): StrokeOp[] {
  if (!p.circuitosEletricos || p.dimensionamentoEletrico?.fiacao?.marcasNaPlanta === false || !(escala > 0)) return [];
  const fiacao = fiacaoDoProjeto(p);
  const trechos = Object.values(fiacao.trechos);
  if (trechos.length === 0) return [];
  const comp = mmParaM(TRACO_MM, escala);
  const passo = mmParaM(PASSO_MM, escala);
  const pe = mmParaM(PE_MM, escala);
  const rAnel = mmParaM(ANEL_MM, escala);
  const saida: StrokeOp[] = [];
  for (const t of trechos) {
    const e = p.elements[t.trechoId];
    if (!isComponent(e) || e.levelId !== levelId || hidden?.has(e.id)) continue;
    const eixo = eixoDoTrecho(p, e);
    if (!eixo) continue;
    const [a, b] = eixo;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    const n = t.condutores.length;
    // O grupo (n traços) mais uma folga em cada ponta precisa caber no trecho visto de cima.
    if (len < (n + 1) * passo + comp) continue;
    const u = { x: dx / len, y: dy / len };
    const meio = { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 };
    t.condutores.forEach((cond: CondutorNoTrecho, i) => {
      const s = (i - (n - 1) / 2) * passo;
      const c = { x: meio.x + u.x * s, y: meio.y + u.y * s };
      for (const tr of tracosDoCondutor(cond.papel, c, u, comp, pe, rAnel)) {
        saida.push({ pts: tr.pts, closed: tr.closed, widthPx: LARGURA_PX, color: cond.papel === 'fase' ? theme.ink : cond.cor, alpha: ALFA, role: 'condutor' });
      }
    });
  }
  return saida;
}
