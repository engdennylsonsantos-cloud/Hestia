import type { CategoriaMovel, UsoAmbiente, ZonaAmbiente } from './tipos.ts';

/** Minúsculas sem acento, para comparar nomes. */
export const normalizarTexto = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** Palavras-chave por uso (pt, en, es). A ordem importa: o mais específico vem antes. */
const PALAVRAS: Array<[UsoAmbiente, RegExp]> = [
  ['lavabo', /lavabo|powder|half.?bath|aseo|guest.?toilet/],
  ['banho', /banh|wc\b|bath|toilet|sanit|ducha|shower|restroom|bano/],
  ['closet', /closet|vestiario|walk.?in|dressing/],
  ['escada', /escada|stair|caixa de escada|escalera/],
  ['despensa', /despensa|pantry|deposito|storage|almoxarif|dispensa|bodega/],
  ['servico', /servico|lavanderia|laundry|utility|area de servico|lavadero/],
  ['cozinha', /cozinha|kitchen|copa\b|cocina/],
  ['varanda', /varanda|sacada|terraco|balcon|gourmet|patio|porch|deck/],
  ['garagem', /garagem|garage|vaga|estacionamento|carport/],
  ['circulacao', /circula|corredor|hall|vestibulo|corridor|passage|passagem|entrada|foyer|nucleo|lobby|antecamara|pasillo/],
  ['escritorio', /escritorio|home.?office|office|estudo|study|biblioteca|library|despacho/],
  ['jantar', /jantar|dining|comedor/],
  ['quarto', /quarto|dorm|suite|bedroom|master|cama\b|habitacion|recamara/],
  ['sala', /sala|estar|living|tv\b|lounge|home.?theater|cinema|lareira|salon/],
];

/** Uso por id de categoria de ambiente (as categorias padrão do app). */
const CATEGORIAS: Record<string, UsoAmbiente> = {
  rc_sala: 'sala',
  rc_cozinha: 'cozinha',
  rc_quarto: 'quarto',
  rc_banho: 'banho',
  rc_circulacao: 'circulacao',
  rc_servico: 'servico',
  rc_garagem: 'garagem',
  rc_varanda: 'varanda',
};

export interface UsoDerivado {
  uso: UsoAmbiente;
  /** Nome ou categoria reconhecidos? */
  reconhecido: boolean;
  /** O nome indica suíte / quarto principal. */
  principalPeloNome: boolean;
}

export function usoDoAmbiente(nome: string, categoriaId: string | undefined): UsoDerivado {
  const n = normalizarTexto(nome);
  const principalPeloNome = /master|principal|casal|main bedroom/.test(n);
  for (const [uso, re] of PALAVRAS) if (re.test(n)) return { uso, reconhecido: true, principalPeloNome };
  const porCategoria = categoriaId ? CATEGORIAS[categoriaId] : undefined;
  if (porCategoria) return { uso: porCategoria, reconhecido: true, principalPeloNome };
  return { uso: 'outro', reconhecido: false, principalPeloNome };
}

export function zonaDoUso(uso: UsoAmbiente): ZonaAmbiente {
  switch (uso) {
    case 'sala':
    case 'jantar':
    case 'varanda':
      return 'social';
    case 'quarto':
    case 'closet':
    case 'escritorio':
      return 'intima';
    case 'cozinha':
    case 'servico':
    case 'despensa':
    case 'garagem':
      return 'servico';
    case 'circulacao':
    case 'escada':
      return 'circulacao';
    case 'banho':
    case 'lavabo':
      return 'molhada';
    default:
      return 'indefinida';
  }
}

/** O nome indica circulação de uso coletivo da edificação (hall comum, lobby, núcleo, circulação condominial). */
export const ehNomeComum = (nome: string): boolean => /\bcomum\b|\bcomuns\b|common|lobby|coletiv|condomin|nucleo|hall social|hall dos? elevador|hall de elevador/.test(normalizarTexto(nome));

export const ehPermanencia = (uso: UsoAmbiente): boolean => uso === 'quarto' || uso === 'sala' || uso === 'jantar' || uso === 'escritorio' || uso === 'cozinha';

export const ehUmido = (uso: UsoAmbiente): boolean => uso === 'banho' || uso === 'lavabo' || uso === 'cozinha' || uso === 'servico';

/** Categoria de móvel pelo id/nome da família (ou nome do arquivo importado). */
const MOVEIS: Array<[CategoriaMovel, RegExp]> = [
  ['beliche', /beliche|bunk/],
  ['cama', /\bcama\b|cama_|_cama|\bbed\b|colchao|berco/],
  ['criado_mudo', /criado|nightstand|bedside|mesa de cabeceira/],
  ['guarda_roupa', /guarda.?roupa|roupeiro|wardrobe|closet_aberto|closet aberto/],
  ['comoda', /comoda|dresser|sapateira/],
  ['sofa', /sofa|couch|chaise/],
  ['poltrona', /poltrona|armchair|puff/],
  ['mesa_jantar', /mesa.?jantar|mesa_cadeiras|mesa com cadeiras|dining.?table|mesa de jantar/],
  ['mesa_centro', /mesa.?centro|coffee.?table|conjunto de mesas/],
  ['mesa_apoio', /mesa.?lateral|aparador|side.?table|console/],
  ['escrivaninha', /escrivaninha|mesa.?escritorio|mesa de escritorio|desk|home.?office|mesa_gaveteiro|mesa com gaveteiro/],
  ['cadeira', /cadeira|chair|banqueta|stool/],
  ['banco', /banco|bench/],
  ['rack_tv', /rack|painel.?tv|tv_painel|painel_ripado_rack|media/],
  ['tv', /\btv\b|televis/],
  ['estante', /estante|bookcase|shelf|cristaleira/],
  ['pia', /pia|sink|cuba/],
  ['fogao_cooktop', /fogao|cooktop|forno|stove|oven/],
  ['geladeira', /geladeira|refriger|fridge/],
  ['maquina_lavar', /maquina.?lavar|lava.?loucas|washer|dishwasher|lavadora/],
  ['vaso_sanitario', /vaso|sanitari|toilet|bacia/],
  ['lavatorio', /lavatorio|bancada.?banh|gabinete.?banh|bancada_cuba|washbasin|bancada banho|bancada de banheiro/],
  ['box', /\bbox\b|shower|chuveiro/],
  ['bancada', /bancada|balcao|base_|base de|ilha|countertop|paneleiro|torre|canto_l|canto em l|aereo/],
  ['armario', /armario|modulo|nicho|gaveta|cabinet|closet|lavanderia/],
  ['luminaria', /luz_|luminaria|spot|plafon|pendente|lustre|arandela|lamp/],
  ['ponto_tecnico', /tomada|interruptor|ralo|quadro|difusor|ar_split|split/],
];

export function categoriaDoMovel(id: string, nome: string): CategoriaMovel {
  const s = normalizarTexto(`${id} ${nome}`);
  for (const [cat, re] of MOVEIS) if (re.test(s)) return cat;
  return 'outro';
}
