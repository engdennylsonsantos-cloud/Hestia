import type { MaterialAparencia } from './materialBlocks.ts';
import type { Material } from './types.ts';

/** Aparência da água da piscina (`mat_agua`): IOR 1,33, absorção turquesa por profundidade e ondulação leve. */
export const APARENCIA_AGUA_PADRAO: Pick<MaterialAparencia, 'ior' | 'absorcao' | 'ondas'> = {
  ior: 1.33,
  absorcao: { cor: '#89e1ed', distanciaM: 3 },
  ondas: { amplitudeM: 0.002, comprimentoM: 0.45, fase: 0 },
};

/** Voil: transmissão difusa 0,6 e folha de dois lados. */
const APARENCIA_VOIL_PADRAO: Pick<MaterialAparencia, 'transmissao' | 'duplaFace'> = { transmissao: 0.6, duplaFace: true };
/** Blackout: opaco, mas folha de dois lados. */
const APARENCIA_BLACKOUT_PADRAO: Pick<MaterialAparencia, 'duplaFace'> = { duplaFace: true };

const IDS_VOIL = new Set(['mat_voil', 'comp_tecido_voil']);
const IDS_BLACKOUT = new Set(['mat_blackout', 'comp_tecido_blackout']);

/**
 * Completa só o que está ausente: qualquer valor que o usuário tenha escolhido (inclusive 0 ou false) é mantido.
 * As chaves do padrão saem sempre na ordem do catálogo (depois as demais), para que salvar → abrir → salvar dê os
 * mesmos bytes em qualquer ordem de entrada.
 */
function completar<T extends object>(ap: MaterialAparencia | undefined, padrao: T): MaterialAparencia | undefined {
  const atual = (ap ?? {}) as Record<string, unknown>;
  const novo: Record<string, unknown> = {};
  for (const k of Object.keys(padrao)) novo[k] = atual[k] !== undefined ? atual[k] : (padrao as Record<string, unknown>)[k];
  for (const k of Object.keys(atual)) if (!(k in novo)) novo[k] = atual[k];
  if (JSON.stringify(novo) === JSON.stringify(atual)) return undefined;
  return novo as MaterialAparencia;
}

/**
 * Projetos antigos: `mat_agua`, voil e blackout do catálogo ganham a óptica nova ao abrir (sem bump de esquema).
 * Idempotente; só preenche campos ausentes, então a escolha do usuário sobrevive; devolve o mesmo objeto se nada muda.
 */
export function migrarOpticaDoCatalogo(m: Material): Material {
  let padrao: object | undefined;
  if (m.id === 'mat_agua') padrao = APARENCIA_AGUA_PADRAO;
  else if (IDS_VOIL.has(m.id)) padrao = APARENCIA_VOIL_PADRAO;
  else if (IDS_BLACKOUT.has(m.id)) padrao = APARENCIA_BLACKOUT_PADRAO;
  if (!padrao) return m;
  const ap = completar(m.aparencia, padrao);
  return ap ? { ...m, aparencia: ap } : m;
}
