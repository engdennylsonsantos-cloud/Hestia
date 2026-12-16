import type { CategoriaMovel, UsoAmbiente, ZonaAmbiente } from './tipos.ts';

/** Minúsculas sem acento, para comparar nomes. */
export const normalizarTexto = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** Termos exatos (um token = uma palavra normalizada) por uso. A ordem decide só o empate de termos no mesmo nome. */
const EXATO: Record<string, UsoAmbiente> = {
  lavabo: 'lavabo', lavabos: 'lavabo', aseo: 'lavabo', aseos: 'lavabo', toilette: 'lavabo',
  banho: 'banho', banhos: 'banho', banheiro: 'banho', banheiros: 'banho',
  bath: 'banho', baths: 'banho', bathroom: 'banho', bathrooms: 'banho', wc: 'banho', toilet: 'banho', toilets: 'banho',
  sanitario: 'banho', sanitarios: 'banho', ducha: 'banho', shower: 'banho', showers: 'banho', restroom: 'banho',
  restrooms: 'banho', bano: 'banho', banos: 'banho',
  closet: 'closet', closets: 'closet', vestiario: 'closet', vestiarios: 'closet', dressing: 'closet',
  escada: 'escada', escadas: 'escada', stair: 'escada', stairs: 'escada', staircase: 'escada', escalera: 'escada', escaleras: 'escada',
  despensa: 'despensa', despensas: 'despensa', pantry: 'despensa', pantries: 'despensa', deposito: 'despensa',
  depositos: 'despensa', storage: 'despensa', almoxarifado: 'despensa', dispensa: 'despensa', bodega: 'despensa',
  servico: 'servico', servicos: 'servico', lavanderia: 'servico', lavanderias: 'servico', laundry: 'servico',
  utility: 'servico', lavadero: 'servico', lavaderos: 'servico',
  cozinha: 'cozinha', cozinhas: 'cozinha', kitchen: 'cozinha', kitchens: 'cozinha', cocina: 'cozinha', cocinas: 'cozinha',
  copa: 'cozinha', copas: 'cozinha',
  varanda: 'varanda', varandas: 'varanda', sacada: 'varanda', sacadas: 'varanda', terraco: 'varanda', terracos: 'varanda',
  balcon: 'varanda', balcones: 'varanda', balcony: 'varanda', balconies: 'varanda', gourmet: 'varanda', patio: 'varanda',
  patios: 'varanda', porch: 'varanda', porches: 'varanda', deck: 'varanda', decks: 'varanda', terrace: 'varanda',
  garagem: 'garagem', garagens: 'garagem', garage: 'garagem', garages: 'garagem', vaga: 'garagem', vagas: 'garagem',
  estacionamento: 'garagem', carport: 'garagem',
  circulacao: 'circulacao', circulacoes: 'circulacao', corredor: 'circulacao', corredores: 'circulacao', hall: 'circulacao',
  halls: 'circulacao', vestibulo: 'circulacao', vestibulos: 'circulacao', corridor: 'circulacao', corridors: 'circulacao',
  passage: 'circulacao', passages: 'circulacao', passagem: 'circulacao', passagens: 'circulacao', entrada: 'circulacao',
  entradas: 'circulacao', foyer: 'circulacao', foyers: 'circulacao', nucleo: 'circulacao', lobby: 'circulacao',
  antecamara: 'circulacao', antecamaras: 'circulacao', acesso: 'circulacao', pasillo: 'circulacao', pasillos: 'circulacao',
  escritorio: 'escritorio', escritorios: 'escritorio', estudio: 'escritorio', estudios: 'escritorio', studio: 'escritorio',
  studios: 'escritorio', office: 'escritorio', offices: 'escritorio', study: 'escritorio', studies: 'escritorio',
  biblioteca: 'escritorio', bibliotecas: 'escritorio', library: 'escritorio', despacho: 'escritorio', despachos: 'escritorio',
  jantar: 'jantar', jantares: 'jantar', dining: 'jantar', comedor: 'jantar', comedores: 'jantar',
  quarto: 'quarto', quartos: 'quarto', dorm: 'quarto', dorms: 'quarto', dormitorio: 'quarto', dormitorios: 'quarto',
  suite: 'quarto', suites: 'quarto', bedroom: 'quarto', bedrooms: 'quarto', master: 'quarto', habitacion: 'quarto',
  habitaciones: 'quarto', recamara: 'quarto', recamaras: 'quarto',
  sala: 'sala', salas: 'sala', estar: 'sala', living: 'sala', lounge: 'sala', cinema: 'sala', lareira: 'sala',
  salon: 'sala', salones: 'sala', tv: 'sala',
};

/** Expressões de mais de uma palavra (comparadas em sequência de tokens exatos), do mais específico ao mais genérico. */
const FRASES: Array<[UsoAmbiente, string[]]> = [
  ['jantar', ['sala', 'de', 'jantar']],
  ['jantar', ['sala', 'jantar']],
  ['jantar', ['dining', 'room']],
  ['sala', ['sala', 'de', 'estar']],
  ['sala', ['sala', 'estar']],
  ['sala', ['living', 'room']],
  ['sala', ['home', 'theater']],
  ['servico', ['area', 'de', 'servico']],
  ['servico', ['area', 'servico']],
  ['servico', ['utility', 'room']],
  ['servico', ['laundry', 'room']],
  ['escritorio', ['home', 'office']],
  ['escritorio', ['sala', 'de', 'trabalho']],
  ['closet', ['walk', 'in', 'closet']],
  ['closet', ['dressing', 'room']],
  ['circulacao', ['hall', 'de', 'entrada']],
  ['circulacao', ['hall', 'social']],
  ['circulacao', ['hall', 'dos', 'elevadores']],
  ['circulacao', ['hall', 'de', 'elevador']],
  ['lavabo', ['powder', 'room']],
  ['lavabo', ['half', 'bath']],
  ['lavabo', ['guest', 'toilet']],
  ['banho', ['casa', 'de', 'banho']],
];

/** Ordem de prioridade entre usos quando o nome traz mais de um termo reconhecido (o mais específico primeiro). */
const ORDEM: readonly UsoAmbiente[] = [
  'lavabo', 'banho', 'closet', 'escada', 'despensa', 'servico', 'cozinha', 'varanda', 'garagem', 'circulacao',
  'escritorio', 'jantar', 'quarto', 'sala',
];

/** Uso por id de categoria de ambiente (as categorias padrão do app). A categoria manda antes do nome. */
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

const tokensDe = (nome: string): string[] => normalizarTexto(nome).split(/[^a-z0-9]+/).filter((x) => x.length > 0);

/** Classifica pelo nome com termos/palavras exatas: primeiro expressões, depois o núcleo (primeiro token), depois os demais tokens. */
function usoPeloNome(nome: string): UsoAmbiente | null {
  const tokens = tokensDe(nome);
  if (tokens.length === 0) return null;
  for (const [uso, seq] of FRASES) {
    for (let i = 0; i + seq.length <= tokens.length; i++) {
      if (seq.every((w, k) => tokens[i + k] === w)) return uso;
    }
  }
  const nucleo = tokens[0]!;
  if (EXATO[nucleo]) return EXATO[nucleo]!;
  for (const uso of ORDEM) {
    const achado = tokens.slice(1).map((tok) => EXATO[tok]).find((u) => u === uso);
    if (achado) return achado;
  }
  return null;
}

export function usoDoAmbiente(nome: string, categoriaId: string | undefined, categoriaNome?: string): UsoDerivado {
  const n = normalizarTexto(nome);
  const principalPeloNome = /master|principal|casal|main bedroom/.test(n);
  // A categoria/tipo do ambiente manda; o nome é só o recurso de leitura quando não há categoria reconhecida.
  const porCategoria = categoriaId ? CATEGORIAS[categoriaId] : undefined;
  if (porCategoria) return { uso: porCategoria, reconhecido: true, principalPeloNome };
  if (categoriaNome) {
    const porNomeCategoria = usoPeloNome(categoriaNome);
    if (porNomeCategoria && porNomeCategoria !== 'outro') return { uso: porNomeCategoria, reconhecido: true, principalPeloNome };
  }
  const porNome = usoPeloNome(nome);
  if (porNome) return { uso: porNome, reconhecido: true, principalPeloNome };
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
