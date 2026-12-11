import { comprimentoDoCircuito } from '@hestia/engine';
import { consultarCircuitos, isComponent, ROTULO_TIPO_CIRCUITO, type Component, type Id } from '@hestia/model';
import { gid, type IfcCtx } from './ifcCtx.ts';
import { SISTEMA_IFC } from './ifcPortas.ts';
import { addPropertySet, type PropValue } from './ifcProperties.ts';
import { en, list, OMIT, ref, stepString } from './ifcStep.ts';

/*
 * Sistemas, circuitos e caixas no IFC (ficha M80). Quem abre o arquivo em outro programa vê os sistemas (Água fria, Esgoto...), os
 * circuitos elétricos e a caixa de cada dispositivo. Tudo agrupa produtos que `addComponents` já escreveu, na ordem estável do id; o
 * mesmo projeto dá o mesmo texto. Sem sistema, sem circuito e sem dispositivo em caixa nada é escrito aqui (o arquivo fica idêntico).
 *
 * - Sistema (`SistemaMep` com pelo menos um componente conectado nele): `IFCDISTRIBUTIONSYSTEM` com `PredefinedType` pelo domínio (a
 *   mesma tabela das portas, `SISTEMA_IFC`, para o sistema e as suas portas dizerem o mesmo) e UM `IFCRELASSIGNSTOGROUP` com todos os produtos.
 * - Circuito: `IFCDISTRIBUTIONCIRCUIT` (`Name` = nome, `Description` = rótulo do tipo, `ObjectType` = nome do quadro), um
 *   `IFCRELASSIGNSTOGROUP` com os produtos dos pontos e o `Pset_Hestia_Circuito` (potência total, tensão, comprimento e quadro).
 * - Dispositivo com `caixaId`: `IFCRELCONNECTSELEMENTS` entre a caixa (relacionante) e o dispositivo (relacionado).
 */

const PSET_CIRCUITO = 'Pset_Hestia_Circuito';

const porId = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** `IFCRELASSIGNSTOGROUP` único de um grupo (atributos IFC4: GlobalId, OwnerHistory, Name, Description, RelatedObjects, RelatedObjectsType, RelatingGroup). */
function atribuir(c: IfcCtx, chave: string, grupo: number, produtos: readonly number[]): void {
  c.w.add('IFCRELASSIGNSTOGROUP', [gid(chave), OMIT, OMIT, OMIT, list(produtos.map(ref)), OMIT, ref(grupo)]);
}

/** Produtos IFC dos componentes que participam do sistema (qualquer ligação gravada com o `sistemaId`), sem repetir, em ordem de id. */
function produtosDoSistema(c: IfcCtx, sistemaId: Id, produtos: ReadonlyMap<string, number>): number[] {
  const out = new Set<number>();
  for (const comp of Object.values(c.p.elements).filter(isComponent).sort(porId)) {
    if (!Object.values(comp.ligacoes ?? {}).some((l) => l.sistemaId === sistemaId)) continue;
    const produto = produtos.get(comp.id);
    if (produto !== undefined) out.add(produto);
  }
  return [...out];
}

function addSistemas(c: IfcCtx, produtos: ReadonlyMap<string, number>): void {
  const sistemas = Object.values(c.p.sistemasMep ?? {}).sort(porId);
  for (const s of sistemas) {
    const membros = produtosDoSistema(c, s.id, produtos);
    if (membros.length === 0) continue;
    const grupo = c.w.add('IFCDISTRIBUTIONSYSTEM', [gid(`sistema:${s.id}`), OMIT, stepString(s.nome), OMIT, OMIT, OMIT, en(SISTEMA_IFC[s.dominio] ?? 'NOTDEFINED')]);
    atribuir(c, `sistema:${s.id}:membros`, grupo, membros);
    if (c.buildingId !== undefined) c.w.add('IFCRELSERVICESBUILDINGS', [gid(`sistema:${s.id}:predio`), OMIT, OMIT, OMIT, list([ref(c.buildingId)]), ref(grupo)]);
  }
}

function addCircuitos(c: IfcCtx, produtos: ReadonlyMap<string, number>): void {
  const consulta = consultarCircuitos(c.p);
  const nomesDosQuadros = new Map(consulta.quadros.map((q) => [q.id, q.nome] as const));
  for (const circ of [...consulta.circuitos].sort(porId)) {
    const membros = circ.pontos.flatMap((pt) => { const id = produtos.get(pt.componenteId); return id === undefined ? [] : [id]; });
    if (membros.length === 0) continue;
    const quadro = circ.quadroId !== undefined ? nomesDosQuadros.get(circ.quadroId) ?? circ.quadroId : undefined;
    const grupo = c.w.add('IFCDISTRIBUTIONCIRCUIT', [gid(`circuito:${circ.id}`), OMIT, stepString(circ.nome), stepString(ROTULO_TIPO_CIRCUITO[circ.tipo]), quadro !== undefined ? stepString(quadro) : OMIT, OMIT, en('ELECTRICAL')]);
    atribuir(c, `circuito:${circ.id}:membros`, grupo, [...new Set(membros)]);
    if (c.buildingId !== undefined) c.w.add('IFCRELSERVICESBUILDINGS', [gid(`circuito:${circ.id}:predio`), OMIT, OMIT, OMIT, list([ref(c.buildingId)]), ref(grupo)]);
    const props: Array<[string, PropValue]> = [['PotenciaTotalVA', circ.totalVA], ['Tensao', circ.tensao]];
    const comprimento = circ.quadroId !== undefined ? comprimentoDoCircuito(c.p, circ).comprimentoM : null;
    if (comprimento !== null) props.push(['Comprimento', comprimento]);
    if (quadro !== undefined) props.push(['Quadro', quadro]);
    addPropertySet(c, `pset:circuito:${circ.id}`, PSET_CIRCUITO, props, grupo);
  }
}

/** Dispositivo (instância com `caixaId`) dentro de uma caixa: `IFCRELCONNECTSELEMENTS` caixa → dispositivo. */
function addCaixas(c: IfcCtx, produtos: ReadonlyMap<string, number>): void {
  const comCaixa = Object.values(c.p.elements).filter((e): e is Component => isComponent(e) && e.caixaId !== undefined).sort(porId);
  for (const d of comCaixa) {
    const dispositivo = produtos.get(d.id);
    const caixa = d.caixaId !== undefined ? produtos.get(d.caixaId) : undefined;
    if (dispositivo === undefined || caixa === undefined) continue;
    c.w.add('IFCRELCONNECTSELEMENTS', [gid(`caixa:${d.id}`), OMIT, OMIT, OMIT, OMIT, ref(caixa), ref(dispositivo)]);
  }
}

/** Escreve sistemas, circuitos e caixas depois das portas e das conexões. `produtos`: id do componente → id STEP do produto. */
export function addSistemasECircuitos(c: IfcCtx, produtos: ReadonlyMap<string, number>): void {
  addSistemas(c, produtos);
  addCircuitos(c, produtos);
  addCaixas(c, produtos);
}
