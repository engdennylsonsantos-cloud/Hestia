import { KITS, roomsOnLevel, type Id, type Kit, type Project, type ProjectStore, type Room } from '@hestia/model';
import { aplicarKit, planejarKit, type AvisoKit, type OpcoesKit, type PlanoKit } from '@hestia/engine';

/*
 * Kits de ambiente na paleta de aparelhos (ficha M45), parte pura: quais kits e ambientes a paleta oferece, o resumo do plano
 * (quantos itens couberam, avisos) e a aplicação. Kit não cria ponto elétrico. A pergunta "Ligar à rede?" chama o ligador da M13 quando
 * ele está registrado (`definirLigadorDeRede`); sem ele a caixa nem aparece.
 */

export type AmbienteDoKit = Kit['ambiente'];

/** Opções da ferramenta Componente no modo "clicar no ambiente" (os mesmos campos de `ToolOptions`). */
export interface OpcoesFerramentaKit {
  kitAmbienteId: string;
  kitGiros: number;
  kitLigarAoAplicar: boolean;
}

/**
 * Opções para colocar o kit clicando no ambiente (ficha M45): a ferramenta Componente passa a aplicar o kit inteiro no ambiente
 * sob o cursor, com a prévia girando por R. O giro é normalizado em quartos de volta.
 */
export function opcoesDaFerramentaKit(kit: Kit, opcoes: { giros?: number; ligar?: boolean } = {}): OpcoesFerramentaKit {
  return { kitAmbienteId: kit.id, kitGiros: ((opcoes.giros ?? 0) % 4 + 4) % 4, kitLigarAoAplicar: Boolean(opcoes.ligar) };
}

/** Kits da paleta, na ordem dos dados. */
export const kitsDaPaleta = (): readonly Kit[] => KITS;

/** Ambientes (espaços) do nível, por número e nome. */
export function ambientesDoNivel(p: Project, levelId: Id): Room[] {
  return [...roomsOnLevel(p, levelId)].sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }) || a.name.localeCompare(b.name));
}

/** O ambiente que a paleta traz marcado: o primeiro ambiente da seleção, senão o primeiro do nível. */
export function ambientePreferido(p: Project, levelId: Id, selecao: readonly Id[]): Id | null {
  const noNivel = ambientesDoNivel(p, levelId);
  return noNivel.find((r) => selecao.includes(r.id))?.id ?? noNivel[0]?.id ?? null;
}

export interface ResumoKit {
  /** Itens que couberam e itens do kit. */
  couberam: number;
  total: number;
  avisos: AvisoKit[];
  ok: boolean;
}

/** Resumo do plano de `kit` no ambiente (sem gravar nada): a paleta mostra antes de aplicar. */
export function resumoDoKit(p: Project, kit: Kit, ambienteId: Id, opcoes: OpcoesKit = {}): ResumoKit {
  const plano: PlanoKit = planejarKit(p, kit, ambienteId, opcoes);
  return { couberam: plano.itens.length, total: kit.itens.length, avisos: plano.avisos, ok: plano.ok };
}

type Ligador = (store: ProjectStore, ids: readonly Id[]) => void;
let ligador: Ligador | null = null;

/** A M13 registra aqui "Ligar à rede" em lote; `null` tira. */
export function definirLigadorDeRede(f: Ligador | null): void {
  ligador = f;
}
export const temLigadorDeRede = (): boolean => ligador !== null;

export interface ResultadoAplicarKit {
  criados: Id[];
  avisos: AvisoKit[];
}

/**
 * Aplica o kit no ambiente em UMA transação (1 Ctrl+Z). Com `ligar` e o ligador registrado, liga os aparelhos criados à rede em
 * seguida (a ligação é outra transação própria da M13).
 */
export function aplicarKitNoAmbiente(store: ProjectStore, kit: Kit, ambienteId: Id, opcoes: OpcoesKit = {}, ligar = false): ResultadoAplicarKit {
  const r = aplicarKit(store, kit, ambienteId, opcoes);
  if (ligar && ligador && r.criados.length > 0) ligador(store, r.criados);
  return r;
}
