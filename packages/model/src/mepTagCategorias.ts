import type { CategoriaFamilia } from './familia/tipos.ts';
import type { Lang } from './i18n.ts';

/*
 * Categorias elétricas e hidráulicas do "Etiquetar todos" (G4 da vistoria de 11/12): o diálogo deixa de listar só as
 * categorias de arquitetura e passa a oferecer tomadas, interruptores, luminárias, quadros, caixas, eletrodutos, tubos e
 * louças. A categoria de uma instância sai da família dela (id, nome e categoria da biblioteca), nunca do desenho: é
 * só uma tabela de leitura, sem campo novo no arquivo.
 */

export type MepTagCategoryId =
  | 'mepTomada'
  | 'mepInterruptor'
  | 'mepLuminaria'
  | 'mepQuadro'
  | 'mepCaixa'
  | 'mepEletroduto'
  | 'mepTubo'
  | 'mepLouca';

export interface MepTagCategory {
  id: MepTagCategoryId;
  labels: Record<Lang, string>;
}

/** Ordem do diálogo: pontos, quadro, caixas e as instalações. */
export const MEP_TAG_CATEGORIES: readonly MepTagCategory[] = [
  {
    id: 'mepTomada',
    labels: { pt: 'Tomadas', en: 'Outlets', es: 'Tomas', de: 'Steckdosen', fr: 'Prises', it: 'Prese', pl: 'Gniazda' },
  },
  {
    id: 'mepInterruptor',
    labels: { pt: 'Interruptores', en: 'Switches', es: 'Interruptores', de: 'Schalter', fr: 'Interrupteurs', it: 'Interruttori', pl: 'Przełączniki' },
  },
  {
    id: 'mepLuminaria',
    labels: { pt: 'Luminárias', en: 'Lighting fixtures', es: 'Luminarias', de: 'Leuchten', fr: 'Luminaires', it: 'Apparecchi illuminanti', pl: 'Oprawy oświetleniowe' },
  },
  {
    id: 'mepQuadro',
    labels: { pt: 'Quadros', en: 'Distribution boards', es: 'Cuadros', de: 'Verteilerschränke', fr: 'Tableaux', it: 'Quadri', pl: 'Rozdzielnice' },
  },
  {
    id: 'mepCaixa',
    labels: { pt: 'Caixas', en: 'Boxes', es: 'Cajas', de: 'Dosen', fr: 'Boîtes', it: 'Scatole', pl: 'Puszki' },
  },
  {
    id: 'mepEletroduto',
    labels: { pt: 'Eletrodutos', en: 'Conduits', es: 'Conductos', de: 'Leitungen', fr: 'Conduits', it: 'Canalizzazioni', pl: 'Kanały kablowe' },
  },
  {
    id: 'mepTubo',
    labels: { pt: 'Tubos', en: 'Pipes', es: 'Tubos', de: 'Rohre', fr: 'Tuyaux', it: 'Tubi', pl: 'Rury' },
  },
  {
    id: 'mepLouca',
    labels: { pt: 'Louças', en: 'Sanitary fixtures', es: 'Aparatos sanitarios', de: 'Sanitärgegenstände', fr: 'Appareils sanitaires', it: 'Apparecchi sanitari', pl: 'Urządzenia sanitarne' },
  },
];

const POR_ID = new Map(MEP_TAG_CATEGORIES.map((c) => [c.id, c]));

export function mepTagCategoryById(id: string): MepTagCategory | undefined {
  return POR_ID.get(id as MepTagCategoryId);
}

/** Texto da categoria no idioma dado (pt quando o idioma não estiver na tabela). */
export function mepTagCategoryLabel(id: MepTagCategoryId, lang: Lang): string {
  return POR_ID.get(id)?.labels[lang] ?? POR_ID.get(id)?.labels.pt ?? id;
}

/** Só o que a classificação usa da família: id, nome e categoria (aceita família parcial de arquivo antigo). */
export interface FamiliaParaTagMep {
  id?: string;
  nome?: string;
  categoria?: CategoriaFamilia;
}

const normalizar = (texto: string): string =>
  texto
    .toLocaleLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

/** Categoria de etiqueta MEP da família, ou null para as categorias de arquitetura e as demais disciplinas. */
export function mepTagCategoryOf(familia: FamiliaParaTagMep | undefined): MepTagCategoryId | null {
  if (!familia) return null;
  const id = normalizar(familia.id ?? '');
  const nome = normalizar(familia.nome ?? '');
  const texto = `${id} ${nome}`;
  const categoria = familia.categoria;

  // O id e o nome vêm antes da categoria: caixa, quadro, tomada e interruptor compartilham `dispositivo_eletrico`
  // na biblioteca, e as famílias antigas de exemplo usam `equipamento`.
  if (texto.includes('caixa')) return 'mepCaixa';
  if (texto.includes('quadro')) return 'mepQuadro';
  if (texto.includes('tomada')) return 'mepTomada';
  if (texto.includes('interruptor')) return 'mepInterruptor';
  if (texto.includes('eletroduto') || texto.includes('eletrocalha') || texto.includes('corrugado')) return 'mepEletroduto';
  if (texto.includes('lumin') || texto.includes('plafon') || texto.includes('spot') || texto.includes('pendente') || texto.includes('arandela') || texto.includes('lustre') || texto.includes('painel led') || texto.includes('fita led')) return 'mepLuminaria';
  if (categoria === 'luminaria' || categoria === 'iluminacao') return 'mepLuminaria';
  if (categoria === 'eletroduto') return 'mepEletroduto';
  if (categoria === 'tubulacao' || categoria === 'conexao_tubo') return 'mepTubo';
  if (texto.includes('tubo') || texto.includes('joelho') || texto.includes('curva') || texto.includes('luva de tubo') || texto.includes('reducao') || texto.includes('prumada') || texto.includes('te ')) return 'mepTubo';
  if (categoria === 'loucas') return 'mepLouca';
  if (categoria === 'terminal_hidraulico' && (texto.includes('vaso') || texto.includes('lavatorio') || texto.includes('pia') || texto.includes('tanque'))) return 'mepLouca';
  return null;
}
