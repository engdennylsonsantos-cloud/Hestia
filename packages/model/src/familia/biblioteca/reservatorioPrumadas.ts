import type { Familia, Parametro } from '../tipos.ts';
import type { Corpo, Ponto3 } from '../tiposCorpo.ts';
import type { DominioLigacao, FluxoLigacao, Ligacao } from '../tiposLigacao.ts';
import type { Verificacao } from '../tiposRepresentacao.ts';
import { corposCaixaDaguaEsculpida } from './mepCorposHidro.ts';
import { comprimento, derivado } from './novosApoio.ts';
import { familiaCaixa } from './caixasHidroApoio.ts';
import { dimensao, familiaAgua } from './tuboAguaFriaApoio.ts';

/*
 * Reservatório de água e marcadores de prumada (ficha M42). A caixa d'água é o corpo cilíndrico com a boca de inspeção; as
 * entradas e saídas são só ligações (sem furo no corpo). Os marcadores de prumada são trechos verticais curtos de tubo, com uma
 * ligação na base e outra no topo, e servem de destino do "Ligar todas as portas". Medidas em mm; todas as dimensões e todos os
 * diâmetros são valor típico de mercado (conferir).
 * Eixos: a caixa tem a base em z = 0 e o eixo no centro (L / 2, P / 2); o marcador é um anel de altura A, também centrado.
 */

// ───────────────────────── caixa d'água ─────────────────────────

/** Verificação da caixa circular: a profundidade repete o diâmetro (molde do terminal redondo). */
const VERIFICA_CIRCULAR: Verificacao = { id: 'diametroIgual', severidade: 'erro', condicao: 'L != P', mensagem: 'Caixa circular: P deve ser igual a L.' };

/** Ligação redonda completa da caixa, com o sistema padrão do tubo que chega (e `quando` opcional). */
function ligacaoCaixa(id: string, nome: string, dominio: DominioLigacao, sistema: string, fluxo: FluxoLigacao, diametro: string, posicao: Ponto3, direcao: Ponto3, quando?: string): Ligacao {
  return { id, nome, dominio, sistema, secao: 'redonda', posicao, direcao, diametro, fluxo, ...(quando !== undefined ? { quando } : {}) };
}

/** Reserva técnica de incêndio (L): zero desliga a ligação de incêndio. */
const RESERVA_INCENDIO: Parametro = {
  id: 'reservaIncendioL',
  nome: 'Reserva técnica de incêndio (L), CONFERIR',
  tipo: 'numero',
  escopo: 'instancia',
  padrao: 0, // CONFERIR: valor típico de mercado (conferir)
  min: 0,
  max: 100000, // CONFERIR: valor típico de mercado (conferir)
  passo: 100,
  grupo: 'Incêndio',
};

/** Caixa d'água cilíndrica: corpo, boca de inspeção e as cinco ligações (a de incêndio é condicional). */
export const FAMILIA_CAIXA_DAGUA: Familia = familiaCaixa({
  id: 'fam_caixa_dagua',
  nome: "Caixa d'água cilíndrica",
  descricao:
    "Caixa d'água cilíndrica: corpo de altura H com a base em z = 0 e boca de inspeção no topo (A = H + 40). Entrada de água fria, saída para o barrilete, extravasor e limpeza nas laterais; a saída de incêndio só existe com reserva técnica maior que zero. CONFERIR dimensões e diâmetros.",
  parametros: [
    comprimento('L', 'Diâmetro', 1400, 500, 3000, 10), // CONFERIR: valor típico de mercado (conferir)
    comprimento('P', 'Diâmetro (= L)', 1400, 500, 3000, 10), // CONFERIR: valor típico de mercado (conferir)
    comprimento('H', 'Altura do corpo', 650, 300, 2000, 10), // CONFERIR: valor típico de mercado (conferir)
    comprimento('A', 'Altura total', 690, 340, 2040, 10), // CONFERIR: valor típico de mercado (conferir)
    RESERVA_INCENDIO,
    derivado('Vol', 'Volume (L)', 'PI * (L / 2) * (L / 2) * H / 1000000'),
  ],
  tipos: [
    { id: 'cx310', nome: "Caixa d'água 310 L (Ø900 × 490)", valores: { L: 900, P: 900, H: 490, A: 530 } }, // CONFERIR: valor típico de mercado (conferir)
    { id: 'cx500', nome: "Caixa d'água 500 L (Ø1100 × 530)", valores: { L: 1100, P: 1100, H: 530, A: 570 } }, // CONFERIR: valor típico de mercado (conferir)
    { id: 'cx1000', nome: "Caixa d'água 1000 L (Ø1400 × 650)", valores: { L: 1400, P: 1400, H: 650, A: 690 } }, // CONFERIR: valor típico de mercado (conferir)
    { id: 'cx2000', nome: "Caixa d'água 2000 L (Ø1800 × 790)", valores: { L: 1800, P: 1800, H: 790, A: 830 } }, // CONFERIR: valor típico de mercado (conferir)
  ],
  tipoPadrao: 'cx1000',
  corpos: corposCaixaDaguaEsculpida(),
  ligacoes: [
    ligacaoCaixa('entrada', 'Entrada de água fria', 'agua_fria', 'Água fria', 'entrada', '25', ['L', 'P / 2 + 250', 'H - 120'], ['1', '0', '0']), // CONFERIR: valor típico de mercado (conferir)
    ligacaoCaixa('saida', 'Saída para o barrilete', 'agua_fria', 'Água fria', 'saida', '32', ['L', 'P / 2 - 250', '120'], ['1', '0', '0']), // CONFERIR: valor típico de mercado (conferir)
    ligacaoCaixa('extravasor', 'Extravasor', 'pluvial', 'Extravasor', 'saida', '50', ['L', 'P / 2', 'H - 60'], ['1', '0', '0']), // CONFERIR: valor típico de mercado (conferir)
    ligacaoCaixa('limpeza', 'Limpeza', 'pluvial', 'Limpeza', 'saida', '50', ['L', 'P / 2 - 100', '30'], ['1', '0', '0']), // CONFERIR: valor típico de mercado (conferir)
    ligacaoCaixa('incendio', 'Saída de incêndio', 'incendio', 'Incêndio', 'saida', '65', ['0', 'P / 2', '120'], ['-1', '0', '0'], 'reservaIncendioL > 0'), // CONFERIR: valor típico de mercado (conferir)
    ligacaoCaixa('entrada_topo', 'Entrada de alimentação (topo / boia)', 'agua_fria', 'Água fria', 'entrada', '25', ['L / 2', 'P * 0.8', 'H'], ['0', '0', '1']),
    ligacaoCaixa('entrada_esq', 'Entrada de água fria (esquerda)', 'agua_fria', 'Água fria', 'entrada', '25', ['0', 'P / 2', 'H - 120'], ['-1', '0', '0']),
    ligacaoCaixa('saida_fundo', 'Saída de consumo (fundo)', 'agua_fria', 'Água fria', 'saida', '50', ['L / 2', 'P / 2', '0'], ['0', '0', '-1']),
    ligacaoCaixa('saida_frente', 'Saída de consumo (frontal)', 'agua_fria', 'Água fria', 'saida', '32', ['L / 2', '0', '120'], ['0', '-1', '0']),
    ligacaoCaixa('saida_tras', 'Saída de consumo (traseira)', 'agua_fria', 'Água fria', 'saida', '32', ['L / 2', 'P', '120'], ['0', '1', '0']),
    ligacaoCaixa('limpeza_fundo', 'Limpeza / drenagem (fundo)', 'pluvial', 'Limpeza', 'saida', '50', ['L * 0.35', 'P / 2', '0'], ['0', '0', '-1']),
  ],
  simbolos: [
    {
      id: 'planta',
      nome: 'Planta',
      vistas: ['planta'],
      plano: 'xy',
      substituiGeometria: true,
      primitivos: [
        { tipo: 'circulo', centro: ['L / 2', 'P / 2'], raio: 'L / 2' },
        { tipo: 'circulo', centro: ['L / 2', 'P / 2'], raio: 'L * 0.2' },
      ],
    },
  ],
  verificacoes: [VERIFICA_CIRCULAR],
});

// ───────────────────────── marcadores de prumada ─────────────────────────

interface DadosPrumada {
  id: string;
  nome: string;
  dominio: DominioLigacao;
  sistema: string;
  dns: readonly number[];
  dnPadrao: number;
  material: string;
}

/** DN do marcador: enum com a lista própria do sistema (o padrão é o DN do tipo). */
function parametroDnProprio(dns: readonly number[], padrao: number): Parametro {
  return { id: 'DN', nome: 'Diâmetro nominal (DN)', tipo: 'enum', escopo: 'tipo', padrao, grupo: 'Bitola', opcoes: dns.map((dn) => ({ valor: dn, rotulo: `DN ${dn}` })) };
}

/** Ligações do marcador: base (para baixo) e topo (para cima) no eixo do trecho, com o DN do tipo. */
function ligacoesPrumada(d: DadosPrumada): Ligacao[] {
  const base = (id: string, nome: string, posicao: Ponto3, direcao: Ponto3): Ligacao => ({
    id,
    nome,
    dominio: d.dominio,
    sistema: d.sistema,
    secao: 'redonda',
    posicao,
    direcao,
    diametro: 'DN',
    fluxo: 'ambos',
  });
  return [base('base', 'Base (liga para baixo)', ['L / 2', 'P / 2', '0'], ['0', '0', '-1']), base('topo', 'Topo (liga para cima)', ['L / 2', 'P / 2', 'A'], ['0', '0', '1'])];
}

/** Marcador de prumada: trecho vertical de tubo entre duas ligações opostas; o material é o do sistema. */
function prumada(d: DadosPrumada): Familia {
  const tubo: Corpo = {
    id: 'tubo',
    nome: 'Tubo',
    papel: 'tubo',
    forma: { tipo: 'extrusao', perfil: { tipo: 'anel', diametroExterno: 'DN', diametroInterno: 'DN - 3' }, comprimento: 'A' },
    quadro: { origem: ['L / 2', 'P / 2', '0'] },
    material: d.material,
  };
  return familiaAgua({
    id: d.id,
    nome: d.nome,
    categoria: 'conexao_tubo',
    descricao: `${d.nome}: trecho vertical de tubo do sistema ${d.sistema}, com uma ligação na base e outra no topo, para receber os ramais do pavimento. CONFERIR o diâmetro e a altura do trecho.`,
    parametros: [parametroDnProprio(d.dns, d.dnPadrao), dimensao('L', 'Largura'), dimensao('P', 'Profundidade'), comprimento('A', 'Altura do trecho', 1000, 100, 6000, 10)], // CONFERIR: valor típico de mercado (conferir)
    corpos: [tubo],
    ligacoes: ligacoesPrumada(d),
    ifc: { classe: 'IFCPIPEFITTING' },
    tipos: d.dns.map((dn) => ({ id: `dn${dn}`, nome: `DN ${dn}`, valores: { DN: dn, L: dn, P: dn } })),
    tipoPadrao: `dn${d.dnPadrao}`,
  });
}

export const FAMILIA_PRUMADA_AF: Familia = prumada({ id: 'fam_prumada_af', nome: 'Prumada de água fria (marcador)', dominio: 'agua_fria', sistema: 'Água fria', dns: [20, 25, 32, 40, 50], dnPadrao: 25, material: 'mat_pvc' });
export const FAMILIA_PRUMADA_AQ: Familia = prumada({ id: 'fam_prumada_aq', nome: 'Prumada de água quente (marcador)', dominio: 'agua_quente', sistema: 'Água quente', dns: [15, 22, 28, 35, 42], dnPadrao: 22, material: 'mat_pvc' });
export const FAMILIA_PRUMADA_ESGOTO: Familia = prumada({ id: 'fam_prumada_esgoto', nome: 'Prumada de esgoto (marcador)', dominio: 'esgoto', sistema: 'Esgoto primário', dns: [50, 75, 100, 150], dnPadrao: 100, material: 'mat_pvc' });
export const FAMILIA_PRUMADA_VENT: Familia = prumada({ id: 'fam_prumada_vent', nome: 'Coluna de ventilação (marcador)', dominio: 'ventilacao', sistema: 'Ventilação', dns: [40, 50, 75], dnPadrao: 50, material: 'mat_pvc' });
export const FAMILIA_PRUMADA_PLUVIAL: Familia = prumada({ id: 'fam_prumada_pluvial', nome: 'Prumada pluvial (marcador)', dominio: 'pluvial', sistema: 'Pluvial', dns: [75, 100, 150], dnPadrao: 100, material: 'mat_pvc' });
export const FAMILIA_PRUMADA_GAS: Familia = prumada({ id: 'fam_prumada_gas', nome: 'Prumada de gás (marcador)', dominio: 'gas', sistema: 'Gás', dns: [16, 20, 25], dnPadrao: 20, material: 'mat_metal' });
export const FAMILIA_PRUMADA_INC: Familia = prumada({ id: 'fam_prumada_inc', nome: 'Prumada de incêndio (marcador)', dominio: 'incendio', sistema: 'Incêndio', dns: [25, 50, 65, 75, 100], dnPadrao: 65, material: 'mat_metal' });

/** Reservatório e marcadores de prumada (ficha M42), na ordem da ficha. */
export const RESERVATORIO_PRUMADAS: Familia[] = [
  FAMILIA_CAIXA_DAGUA,
  FAMILIA_PRUMADA_AF,
  FAMILIA_PRUMADA_AQ,
  FAMILIA_PRUMADA_ESGOTO,
  FAMILIA_PRUMADA_VENT,
  FAMILIA_PRUMADA_PLUVIAL,
  FAMILIA_PRUMADA_GAS,
  FAMILIA_PRUMADA_INC,
];
