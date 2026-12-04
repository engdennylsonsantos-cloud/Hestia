/**
 * Seleção da esquadria (porta ou janela) hospedada em parede cortina (ADR 0056, §7.7), parte pura: sem kernel, sem Three e sem estado do editor.
 *
 * A esquadria da cortina NÃO é um elemento do projeto (é a sobrescrita de uma célula), então os testes de clique que só conhecem `project.elements`
 * (planta: `pickAt`; caixa de seleção: `idsInBox`) enxergam apenas a parede. Aqui a esquadria é achada pela grade da cortina (`ParedeSubelementos`):
 * o vão de cada região com porta ou janela vira um retângulo (s ao longo da parede, z a partir da base) e o clique ou a caixa o escolhem como o
 * subelemento `opening` da parede. No 3D o raio já acha a malha da esquadria pelo id virtual (`idEsquadriaCortina`); `alvoDoPickDaMalha` traduz esse id.
 */
import type { Id, SubelementoCortina } from '@hestia/model';
import { lerIdEsquadriaCortina } from './cortinaEsquadrias.ts';
import { pontoPlano, type ParedeSubelementos, type PontoCortina } from './cortinaSubelementos.ts';

/** Vão de uma esquadria da cortina (a região inteira da esquadria, que pode juntar várias células): `s` ao longo da parede, `z` a partir da base (m). */
export interface VaoEsquadriaCortina {
  sub: SubelementoCortina;
  s0: number;
  s1: number;
  z0: number;
  z1: number;
}

/** Vãos das esquadrias da parede, um por esquadria (a região fundida conta uma vez, com o retângulo de todas as células dela). */
export function vaosDasEsquadrias(parede: ParedeSubelementos): VaoEsquadriaCortina[] {
  const out: VaoEsquadriaCortina[] = [];
  for (const it of parede.itens) {
    if (it.sub.kind !== 'opening') continue;
    const { i, j } = it.sub.cell;
    const membros = new Set<string>(parede.esquadrias.filter((e) => e.canon.i === i && e.canon.j === j).map((e) => `${e.i},${e.j}`));
    if (membros.size === 0) membros.add(`${i},${j}`);
    let v: { s0: number; s1: number; z0: number; z1: number } | null = null;
    for (const c of parede.itens) {
      if (c.sub.kind !== 'cell' || c.geo.kind !== 'cell' || !membros.has(`${c.sub.cell.i},${c.sub.cell.j}`)) continue;
      v = v
        ? { s0: Math.min(v.s0, c.geo.s0), s1: Math.max(v.s1, c.geo.s1), z0: Math.min(v.z0, c.geo.z0), z1: Math.max(v.z1, c.geo.z1) }
        : { s0: c.geo.s0, s1: c.geo.s1, z0: c.geo.z0, z1: c.geo.z1 };
    }
    if (!v && it.geo.kind === 'cell') v = { s0: it.geo.s0, s1: it.geo.s1, z0: it.geo.z0, z1: it.geo.z1 };
    if (v) out.push({ sub: it.sub, ...v });
  }
  return out;
}

/**
 * Esquadria sob um ponto da PLANTA: `s` é a posição ao longo da parede e `zRel` a altura do corte a partir da base. O clique perto da borda do vão
 * (até `tol` m) não conta: ali está o montante, que continua sendo a linha da grade. Com vãos empilhados (janela sobre porta), vence o que o plano de
 * corte atravessa; senão o mais próximo dele. `null` se o ponto não está no vão de nenhuma esquadria.
 */
export function esquadriaNoPontoDaPlanta(parede: ParedeSubelementos, s: number, zRel: number, tol: number): SubelementoCortina | null {
  let melhor: SubelementoCortina | null = null;
  let dm = Number.POSITIVE_INFINITY;
  for (const v of vaosDasEsquadrias(parede)) {
    const folga = Math.min(tol, (v.s1 - v.s0) / 4);
    if (s < v.s0 + folga || s > v.s1 - folga) continue;
    const d = zRel < v.z0 ? v.z0 - zRel : zRel > v.z1 ? zRel - v.z1 : 0;
    if (d < dm) {
      dm = d;
      melhor = v.sub;
    }
  }
  return melhor;
}

/** Contorno do vão da esquadria na planta (faixa da profundidade do sistema), para o realce do cursor e o teste da caixa. */
export function contornoDoVaoNaPlanta(parede: ParedeSubelementos, v: VaoEsquadriaCortina): PontoCortina[] {
  const h = parede.profundidade / 2;
  return [pontoPlano(parede, v.s0, -h), pontoPlano(parede, v.s1, -h), pontoPlano(parede, v.s1, h), pontoPlano(parede, v.s0, h)];
}

/** Vão da esquadria `sub` (mesma célula canônica), ou `undefined` se a parede já não a tem. */
export function vaoDaEsquadria(parede: ParedeSubelementos, sub: SubelementoCortina): VaoEsquadriaCortina | undefined {
  if (sub.kind !== 'opening') return undefined;
  return vaosDasEsquadrias(parede).find((v) => v.sub.kind === 'opening' && v.sub.cell.i === sub.cell.i && v.sub.cell.j === sub.cell.j);
}

/**
 * Esquadrias da parede que cabem inteiras numa caixa da planta (seleção por janela): todos os cantos do contorno do vão têm de estar dentro dela.
 */
export function esquadriasDentroDaCaixa(parede: ParedeSubelementos, caixa: { minX: number; minY: number; maxX: number; maxY: number }): SubelementoCortina[] {
  const dentro = (q: PontoCortina): boolean => q.x >= caixa.minX && q.x <= caixa.maxX && q.y >= caixa.minY && q.y <= caixa.maxY;
  return vaosDasEsquadrias(parede)
    .filter((v) => contornoDoVaoNaPlanta(parede, v).every(dentro))
    .map((v) => v.sub);
}

/** O que um clique no 3D escolhe: o elemento do projeto (a parede, para a esquadria virtual) e o subelemento `opening`, quando a malha é de uma esquadria. */
export interface AlvoDoPick3d {
  elementId: Id;
  sub: SubelementoCortina | null;
}

/**
 * Traduz o id da malha atingida pelo raio (ou lido do ID buffer) no alvo da seleção. Id de esquadria virtual de cortina vira a parede com o subelemento
 * `opening` (o que `subDaEsquadria` devolve; `null` se a esquadria já não existe, e então só a parede); qualquer outro id passa sem mudar.
 */
export function alvoDoPickDaMalha(idDaMalha: Id, subDaEsquadria: (idVirtual: Id) => SubelementoCortina | null): AlvoDoPick3d {
  const ref = lerIdEsquadriaCortina(idDaMalha);
  if (!ref) return { elementId: idDaMalha, sub: null };
  return { elementId: ref.wallId, sub: subDaEsquadria(idDaMalha) };
}
