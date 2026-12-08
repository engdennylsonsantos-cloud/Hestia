import type { NoArvore } from '@hestia/engine';
import { filtroDaVista } from '@hestia/engine';
import { ID_VISTA_3D_PADRAO, type AlvoFiltroSistemas, type FiltroSistema, type FiltroSistemasVista, type Id, type Mep029Command, type Project } from '@hestia/model';
import { editor } from '../../editor/controller.ts';
import { useUi, type UiState } from '../../editor/state.ts';

/*
 * Ações do filtro de sistemas da vista (ficha M60): qual vista está ativa, qual é o alvo do comando e o que cada botão grava.
 * Cada gesto do usuário é UMA transação (um Ctrl+Z desfaz o gesto inteiro). As funções "planejar..." são puras: devolvem a lista de
 * comandos; as de baixo só a aplicam. O filtro vale só na vista ativa; "Copiar para as outras plantas" é a exceção pedida.
 */

/** Cores oferecidas no botão de cor (as mesmas dos circuitos novos, para a planta seguir uma paleta só). */
export const PALETA_FILTRO: readonly string[] = ['#d62828', '#d9480f', '#e8a400', '#2f9e44', '#0b7285', '#1c7ed6', '#9c36b5', '#5c5f66'];

type CamposDaVista = Pick<UiState, 'view' | 'levelId' | 'planKind' | 'planViewId' | 'sectionId' | 'view3dViewId'>;

/** Alvo do comando para a vista ativa; `null` onde o filtro não existe (prancha, planta de área, cobertura, face). */
export function alvoDaVistaAtiva(st: CamposDaVista): AlvoFiltroSistemas | null {
  if (st.view === 'plan') {
    if (st.planKind === 'area' || st.planKind === 'roof') return null;
    return st.planViewId ? { tipo: 'planta', id: st.planViewId } : { tipo: 'nivel', id: st.levelId };
  }
  if (st.view === 'section') return st.sectionId ? { tipo: 'corte', id: st.sectionId } : null;
  if (st.view === '3d') return { tipo: '3d', id: st.view3dViewId ?? ID_VISTA_3D_PADRAO };
  return null;
}

/** Nome da vista ativa para o cabeçalho "Filtro desta vista: planta do Térreo". */
export function nomeDaVistaAtiva(p: Project, st: CamposDaVista): { tipo: 'planta' | 'corte' | '3d'; nome: string } | null {
  const alvo = alvoDaVistaAtiva(st);
  if (!alvo) return null;
  if (alvo.tipo === 'nivel') return { tipo: 'planta', nome: p.levels.find((l) => l.id === alvo.id)?.name ?? '' };
  if (alvo.tipo === 'planta') return { tipo: 'planta', nome: p.planViews?.find((x) => x.id === alvo.id)?.name ?? '' };
  if (alvo.tipo === 'corte') return { tipo: 'corte', nome: p.views.find((x) => x.id === alvo.id)?.name ?? '' };
  return { tipo: '3d', nome: alvo.id === ID_VISTA_3D_PADRAO ? '' : (p.view3dViews?.find((x) => x.id === alvo.id)?.name ?? '') };
}

/** Filtro gravado na vista do alvo. */
export function filtroDoAlvo(p: Project, alvo: AlvoFiltroSistemas): FiltroSistemasVista | undefined {
  switch (alvo.tipo) {
    case 'nivel': return filtroDaVista(p, { tipo: 'planta', nivelId: alvo.id });
    case 'planta': {
      const v = p.planViews?.find((x) => x.id === alvo.id);
      return v ? filtroDaVista(p, { tipo: 'planta', nivelId: v.levelId, plantaId: v.id }) : undefined;
    }
    case 'corte': return filtroDaVista(p, { tipo: 'corte', id: alvo.id });
    case '3d': return filtroDaVista(p, { tipo: '3d', id: alvo.id === ID_VISTA_3D_PADRAO ? null : alvo.id });
  }
}

/** Chave do filtro que a linha da árvore controla: sistema gravado, domínio (grupo sem sistema) ou circuito; `null` nas demais. */
export function chaveDoFiltroDoNo(no: NoArvore): string | null {
  if (no.tipo === 'sistema' && no.chave.startsWith('sis:')) return no.chave.slice('sis:'.length);
  if (no.tipo === 'circuito' && no.chave.startsWith('circ:')) return `circuito:${no.chave.slice('circ:'.length)}`;
  if (no.tipo === 'grupo' && no.dominio !== undefined && no.elementoId === undefined) return `dominio:${no.dominio}`;
  return null;
}

/** Todas as chaves de filtro da árvore (para "Só este sistema" saber quem recebe meio-tom). */
export function chavesDaArvore(nos: readonly NoArvore[]): string[] {
  const out = new Set<string>();
  const visita = (lista: readonly NoArvore[]): void => {
    for (const n of lista) {
      const k = chaveDoFiltroDoNo(n);
      if (k !== null) out.add(k);
      visita(n.filhos);
    }
  };
  visita(nos);
  return [...out];
}

/** Estado de uma chave para desenhar os botões (olho, meio-tom, cor). */
export interface EstadoDaChave {
  oculto: boolean;
  meioTom: boolean;
  cor?: string;
}

export function estadoDaChave(filtro: FiltroSistemasVista | undefined, chave: string): EstadoDaChave {
  const f = filtro?.[chave];
  const out: EstadoDaChave = { oculto: f?.oculto === true, meioTom: f?.oculto !== true && f?.tom === 'halftone' };
  if (f?.cor !== undefined) out.cor = f.cor;
  return out;
}

type ComandoFiltro = Extract<Mep029Command, { type: 'setFiltroSistemaVista' }>;

const comando = (alvo: AlvoFiltroSistemas, chave: string, filtro: FiltroSistema | null): ComandoFiltro => ({ type: 'setFiltroSistemaVista', alvo, chave, filtro });

/** Junta o que já existe na chave com o que muda; vazio vira `null` (o campo some do arquivo). */
function mudar(atual: FiltroSistema | undefined, patch: Partial<FiltroSistema>): FiltroSistema | null {
  const novo: FiltroSistema = { ...(atual ?? {}) };
  for (const [k, v] of Object.entries(patch) as Array<[keyof FiltroSistema, unknown]>) {
    if (v === undefined) delete novo[k];
    else (novo as Record<string, unknown>)[k] = v;
  }
  return Object.keys(novo).length === 0 ? null : novo;
}

/** Olho: oculta ou volta a mostrar a chave. */
export function planejarOcultar(filtro: FiltroSistemasVista | undefined, alvo: AlvoFiltroSistemas, chave: string): ComandoFiltro[] {
  const oculto = filtro?.[chave]?.oculto === true;
  return [comando(alvo, chave, mudar(filtro?.[chave], oculto ? { oculto: undefined } : { oculto: true }))];
}

/** Meio-tom: alterna o tom da chave (oculto sai do caminho: o meio-tom só vale com a chave visível). */
export function planejarMeioTom(filtro: FiltroSistemasVista | undefined, alvo: AlvoFiltroSistemas, chave: string): ComandoFiltro[] {
  const atual = filtro?.[chave];
  const emMeioTom = atual?.tom === 'halftone' && atual.oculto !== true;
  return [comando(alvo, chave, mudar(atual, emMeioTom ? { tom: undefined } : { tom: 'halftone', oculto: undefined }))];
}

/** Cor: grava a cor da chave; `undefined` tira a cor. */
export function planejarCor(filtro: FiltroSistemasVista | undefined, alvo: AlvoFiltroSistemas, chave: string, cor: string | undefined): ComandoFiltro[] {
  return [comando(alvo, chave, mudar(filtro?.[chave], { cor }))];
}

/** "Só este sistema": todas as outras chaves em meio-tom (cor e oculto delas saem), a escolhida normal. */
export function planejarIsolar(filtro: FiltroSistemasVista | undefined, alvo: AlvoFiltroSistemas, chave: string, todas: readonly string[]): ComandoFiltro[] {
  const cmds: ComandoFiltro[] = [comando(alvo, chave, { tom: 'normal', ...(filtro?.[chave]?.cor !== undefined ? { cor: filtro[chave]!.cor! } : {}) })];
  for (const k of todas) if (k !== chave) cmds.push(comando(alvo, k, { tom: 'halftone', ...(filtro?.[k]?.cor !== undefined ? { cor: filtro[k]!.cor! } : {}) }));
  // Chaves antigas do filtro que a árvore não lista (sistema que sumiu) também saem do caminho.
  for (const k of Object.keys(filtro ?? {})) if (k !== chave && !todas.includes(k)) cmds.push(comando(alvo, k, null));
  return cmds;
}

/** "Mostrar todos": apaga o filtro da vista. */
export function planejarMostrarTodos(filtro: FiltroSistemasVista | undefined, alvo: AlvoFiltroSistemas): ComandoFiltro[] {
  return Object.keys(filtro ?? {}).map((k) => comando(alvo, k, null));
}

/** Alvos das plantas do pavimento (a padrão e as adicionais), exceto `exceto`. */
export function alvosDasPlantasDoNivel(p: Project, nivelId: Id, exceto?: AlvoFiltroSistemas): AlvoFiltroSistemas[] {
  const todos: AlvoFiltroSistemas[] = [{ tipo: 'nivel', id: nivelId }, ...(p.planViews ?? []).filter((v) => v.levelId === nivelId).map((v): AlvoFiltroSistemas => ({ tipo: 'planta', id: v.id }))];
  return todos.filter((a) => !(exceto && a.tipo === exceto.tipo && a.id === exceto.id));
}

/** "Copiar para as outras plantas": o mesmo filtro em todas as plantas do pavimento (substitui o que elas tinham). */
export function planejarCopiarParaPlantas(p: Project, origem: AlvoFiltroSistemas, nivelId: Id): ComandoFiltro[] {
  const filtro = filtroDoAlvo(p, origem) ?? {};
  const cmds: ComandoFiltro[] = [];
  for (const alvo of alvosDasPlantasDoNivel(p, nivelId, origem)) {
    const antigo = filtroDoAlvo(p, alvo) ?? {};
    for (const k of Object.keys(antigo)) if (!(k in filtro)) cmds.push(comando(alvo, k, null));
    for (const [k, v] of Object.entries(filtro)) cmds.push(comando(alvo, k, { ...v }));
  }
  return cmds;
}

/** Aplica os comandos numa transação só; sem comandos não grava nada. */
export function aplicarFiltro(cmds: readonly Mep029Command[], rotulo: string): void {
  if (cmds.length === 0) return;
  editor.store.transaction(rotulo, () => {
    for (const c of cmds) editor.store.exec(c);
  });
  useUi.setState((s) => ({ previewTick: s.previewTick + 1 }));
}
