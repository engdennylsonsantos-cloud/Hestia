import { familiaDaBiblioteca, isComponent, newId, peDireitoDoNivel, type Command, type Component, type Familia, type Id, type Project } from '@hestia/model';
import { resolverComponente } from '../componentes/instancia.ts';
import { classeDoPonto } from './classeEletrica.ts';

/*
 * Caixa octogonal no forro (0.2.9): a luminária de teto liga em CAIXA, não direto em outra luminária. Ao colocar uma luminária de
 * teto, a caixa entra sozinha acima dela, na cota do forro do nível, e a luminária passa a morar nela (`Component.caixaId`), como a
 * tomada mora na caixa 4x2. A caixa acompanha o ponto que o USUÁRIO colocou: o programa nunca sugere ponto elétrico. A ferramenta
 * pode desligar o automático (opção "Caixa octogonal no forro"). Puro: devolve os comandos, quem grava é a ferramenta/painel.
 */

export const FAMILIA_CAIXA_OCTOGONAL = 'fam_caixa_octogonal';

/** Metade da altura da caixa (m) enterrada no forro: o centro da caixa fica na cota do forro menos isto, como o projetista faz à mão. */
const RECUO_NO_FORRO_M = 0.05;

export interface PlanoCaixaDeTeto {
  /** Comandos na ordem que o modelo aceita: família da caixa (se faltar), caixa, vínculo luminária → caixa. */
  comandos: Command[];
  caixaId: Id;
  /** Posição e cota (m) da caixa criada. */
  x: number;
  y: number;
  z: number;
}

const medida = (env: Readonly<Record<string, unknown>>, nome: string, padrao: number): number => (typeof env[nome] === 'number' && Number.isFinite(env[nome]) ? (env[nome] as number) : padrao);

/** A luminária é de teto (a família diz como se prende ao forro) e é um ponto de luz? */
export function ehLuminariaDeTeto(p: Project, c: Component): boolean {
  const familia = p.componentFamilies?.[c.familyId];
  return familia?.montagemTeto !== undefined && classeDoPonto(p, c) === 'luminaria';
}

/**
 * Plano da caixa de forro para a luminária, ou `null` quando não se aplica: não é luminária de teto, já mora numa caixa que existe,
 * ou a caixa octogonal não está na biblioteca. O centro da caixa fica sobre o centro da luminária (a família tem origem no canto) e a
 * caixa gira junto.
 */
export function planejarCaixaDeTeto(p: Project, luminaria: Component, novoId: (prefixo: string) => Id = newId): PlanoCaixaDeTeto | null {
  if (!ehLuminariaDeTeto(p, luminaria)) return null;
  if (luminaria.caixaId !== undefined && isComponent(p.elements[luminaria.caixaId])) return null;
  const familia: Familia | undefined = p.componentFamilies?.[FAMILIA_CAIXA_OCTOGONAL] ?? familiaDaBiblioteca(FAMILIA_CAIXA_OCTOGONAL);
  if (!familia) return null;
  const env = resolverComponente(p, luminaria).env;
  const cx = medida(env, 'L', 0) / 2000;
  const cy = medida(env, 'P', 0) / 2000;
  const cos = Math.cos(luminaria.rotation);
  const sen = Math.sin(luminaria.rotation);
  const sx = luminaria.mirrored ? -cx : cx;
  const centro = { x: luminaria.x + sx * cos - cy * sen, y: luminaria.y + sx * sen + cy * cos };
  // A caixa tem origem no canto (L × P): metade do corpo para cada lado do centro, girando com a luminária.
  const tipo = familia.tipos.find((t) => t.id === familia.tipoPadrao);
  const L = (typeof tipo?.valores.L === 'number' ? tipo.valores.L : 100) / 2000;
  const P = (typeof tipo?.valores.P === 'number' ? tipo.valores.P : 50) / 2000;
  const caixa: Component = {
    id: novoId('cm'),
    kind: 'component',
    familyId: familia.id,
    typeId: null,
    levelId: luminaria.levelId,
    order: 0,
    x: centro.x - (L * cos - P * sen),
    y: centro.y - (L * sen + P * cos),
    z: Math.round((peDireitoDoNivel(p, luminaria.levelId) - RECUO_NO_FORRO_M) * 1e6) / 1e6,
    rotation: luminaria.rotation,
    mirrored: false,
    mark: '',
  };
  const { order: _ordem, ...semOrdem } = caixa;
  void _ordem;
  const comandos: Command[] = [];
  if (p.componentFamilies?.[familia.id] === undefined) comandos.push({ type: 'upsertFamily', family: structuredClone(familia) });
  comandos.push({ type: 'addComponent', component: semOrdem }, { type: 'setCaixaDoDispositivo', dispositivoId: luminaria.id, caixaId: caixa.id });
  return { comandos, caixaId: caixa.id, x: caixa.x, y: caixa.y, z: caixa.z };
}
