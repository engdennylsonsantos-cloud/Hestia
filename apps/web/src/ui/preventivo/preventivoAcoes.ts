import { notaPreventivo } from '@hestia/engine';
import { editor } from '../../editor/controller.ts';
import { useUi } from '../../editor/state.ts';
import { iniciarInsercaoBloco, type ExtrasInsercaoBloco } from '../viewport/inserirBloco.ts';
import { abrirPainelPreventivo, alternarCoberturaPreventivo, usePreventivoUi, type CoberturaPreventivo, type EscopoPreventivo } from './preventivoStore.ts';

/*
 * Ações dos botões do painel Incêndio (fichas M94 a M98). Colocar é a colocação normal da Biblioteca (`iniciarInsercaoBloco`) com
 * o tipo e as alturas já escolhidos; nada é sugerido nem posto pelo programa. Funções sem texto de interface além do status.
 */

/** Extintores da M90: família e tipo de cada botão da paleta. */
export const EXTINTORES_PALETA = [
  { id: 'pqs4', familia: 'fam_inc_extintor_pqs' },
  { id: 'pqs6', familia: 'fam_inc_extintor_pqs' },
  { id: 'pqs12', familia: 'fam_inc_extintor_pqs' },
  { id: 'co2_4', familia: 'fam_inc_extintor_co2' },
  { id: 'co2_6', familia: 'fam_inc_extintor_co2' },
  { id: 'agua10', familia: 'fam_inc_extintor_agua' },
] as const;

export type TipoExtintor = (typeof EXTINTORES_PALETA)[number]['id'];

/** Placas da M93: família de cada botão e, quando há, a nota que dá a altura de instalação (`hInst`). */
export const PLACAS_PALETA = [
  { id: 'saida', familia: 'fam_inc_placa_saida', notaAltura: 'incendio.placaSaida.altura' },
  { id: 'extintor', familia: 'fam_inc_placa_extintor' },
  { id: 'hidrante', familia: 'fam_inc_placa_hidrante' },
  { id: 'alarme', familia: 'fam_inc_placa_alarme' },
  { id: 'seta', familia: 'fam_inc_placa_seta', notaAltura: 'incendio.placaSaida.altura' },
] as const;

export type TipoPlaca = (typeof PLACAS_PALETA)[number]['id'];

/** Entra na colocação do extintor do tipo pedido, com a base na altura da nota. `false` se a família não existe. */
export function iniciarExtintor(tipo: TipoExtintor): boolean {
  const item = EXTINTORES_PALETA.find((x) => x.id === tipo);
  if (!item) return false;
  const extras: ExtrasInsercaoBloco = { typeId: tipo, values: { hBase: notaPreventivo(editor.project, 'incendio.extintor.alturaBase') } };
  return iniciarInsercaoBloco(item.familia, 'clique', editor.store, extras);
}

/** Entra na colocação da placa pedida. */
export function iniciarPlaca(tipo: TipoPlaca): boolean {
  const item = PLACAS_PALETA.find((x) => x.id === tipo);
  if (!item) return false;
  const extras: ExtrasInsercaoBloco = 'notaAltura' in item ? { values: { hInst: notaPreventivo(editor.project, item.notaAltura) } } : {};
  return iniciarInsercaoBloco(item.familia, 'clique', editor.store, extras);
}

/** Liga ou desliga a pintura da cobertura (alterna). */
export function mostrarCobertura(c: CoberturaPreventivo): void {
  alternarCoberturaPreventivo(c);
  const ligada = usePreventivoUi.getState().cobertura === c;
  useUi.setState({ status: ligada ? { key: 'm94_cobertura_ligada' } : { key: 'm94_cobertura_desligada' } });
}

/** Abre o painel de conferência do escopo, listando os avisos do nível ativo. */
export function conferirPreventivo(escopo: EscopoPreventivo): void {
  abrirPainelPreventivo(escopo);
}
