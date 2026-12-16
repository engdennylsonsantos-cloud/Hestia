import type { Familia, Parametro, Tipo } from '../tipos.ts';
import type { ClasseIfc, Primitivo2D, Simbolo2D } from '../tiposRepresentacao.ts';
import { bloco, comprimento, nova } from './novosApoio.ts';

/*
 * Sinalização de emergência (ficha M93): placas de saída, extintor, hidrante, acionador de alarme e seta de rota de fuga.
 * São peças de parede, de chapa preta fina, que o usuário coloca: nenhuma função as posiciona sozinha e nenhuma tem ligação
 * de rede (o prefixo `fam_inc_placa` é aceito sem ligações pelo teste da biblioteca). O símbolo de planta substitui a
 * projeção das peças e mostra o texto da placa.
 * Eixos locais: X = largura (L), Y = profundidade/espessura (P) com a face em y = 0 e Z = altura (A). A altura da base vai em
 * `hInst`: a peça nasce em z = hInst, então a instância colocada em z = 0 já fica na altura de instalação.
 * Medidas em mm; dimensões e alturas são valor típico de mercado (conferir).
 */

/** Espessura padrão da chapa da placa (mm). CONFERIR: valor típico de mercado (conferir). */
const ESPESSURA = 15;

/** Símbolo 2D de planta que substitui a projeção automática das peças. */
function simboloPlanta(primitivos: Primitivo2D[]): Simbolo2D {
  return { id: 'planta', nome: 'Planta', vistas: ['planta'], plano: 'xy', substituiGeometria: true, primitivos };
}

/** Quadrilátero fechado de planta, dos cantos (x0, y0) a (x1, y1). */
function retangulo(x0: string, y0: string, x1: string, y1: string): Primitivo2D {
  return { tipo: 'polilinha', pontos: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], fechada: true };
}

/** Símbolo da placa: retângulo L × P com o texto no centro. */
function simboloPlaca(texto: string): Simbolo2D {
  return simboloPlanta([
    retangulo('0', '0', 'L', 'P'),
    { tipo: 'texto', posicao: ['L / 2', 'P / 2'], texto: `"${texto}"`, altura: 'P * 0.6' },
  ]);
}

/** Acrescenta o símbolo, a lista vazia de ligações e a classe IFC a uma família de `nova`. */
function comSinalizacao(f: Familia, simbolos: Simbolo2D[]): Familia {
  const ifc: ClasseIfc = 'IFCBUILDINGELEMENTPROXY';
  return { ...f, ligacoes: [], simbolos, ifc: { classe: ifc } };
}

/** Parâmetros comuns das placas: largura, altura, espessura e altura de instalação. CONFERIR: valor típico de mercado (conferir). */
function parametrosPlaca(L: number, A: number, hInst: number): Parametro[] {
  return [
    comprimento('L', 'Largura', L, 1, 6000, 1),
    comprimento('A', 'Altura', A, 1, 6000, 1),
    comprimento('P', 'Espessura', ESPESSURA, 5, 50, 1), // CONFERIR: valor típico de mercado (conferir)
    comprimento('hInst', 'Altura da base (piso → base)', hInst, 0, 3000, 10), // CONFERIR: valor típico de mercado (conferir)
  ];
}

interface DadosPlaca {
  id: string;
  nome: string;
  descricao: string;
  /** Largura e altura da placa do primeiro tipo (mm). */
  L: number;
  A: number;
  /** Altura da base (mm); 2300 na saída e na seta, 1800 nas demais. */
  hInst: number;
  /** Texto que sai no símbolo de planta (sem as aspas da fórmula). */
  texto: string;
  tipos: Tipo[];
  tipoPadrao: string;
}

/** Família de placa de parede: chapa L × A de espessura P, símbolo com o texto e nenhuma ligação. */
function familiaPlaca(d: DadosPlaca): Familia {
  return comSinalizacao(
    nova({
      id: d.id,
      nome: d.nome,
      categoria: 'equipamento',
      disciplina: 'hidrossanitario',
      descricao: d.descricao,
      hospedagem: 'parede',
      etiqueta: 'equipamento',
      parametros: parametrosPlaca(d.L, d.A, d.hInst),
      pecas: [bloco('placa', 'Placa', '0', '0', 'hInst', 'L', 'P', 'A', 'mat_preto')],
      tipos: d.tipos,
      tipoPadrao: d.tipoPadrao,
    }),
    [simboloPlaca(d.texto)],
  );
}

/** Placa de saída de emergência (símbolo SAÍDA), com os tipos 300 × 150 e 400 × 200. */
export const FAMILIA_INC_PLACA_SAIDA: Familia = familiaPlaca({
  id: 'fam_inc_placa_saida',
  nome: 'Placa de saída de emergência',
  descricao: 'Placa de parede de saída de emergência em chapa preta de espessura P, com o texto SAÍDA no símbolo de planta. A altura de instalação (piso → base) vai em hInst; 2,30 m é o padrão da nota incendio.placaSaida.altura. Não tem ligação de rede.',
  L: 300,
  A: 150,
  hInst: 2300, // CONFERIR: valor típico de mercado (conferir) — nota incendio.placaSaida.altura
  texto: 'SAÍDA',
  tipos: [
    { id: 'p300', nome: 'Placa 300 × 150', valores: { L: 300, A: 150 } },
    { id: 'p400', nome: 'Placa 400 × 200', valores: { L: 400, A: 200 } },
  ],
  tipoPadrao: 'p300',
});

/** Placa de extintor (símbolo EXT). */
export const FAMILIA_INC_PLACA_EXTINTOR: Familia = familiaPlaca({
  id: 'fam_inc_placa_extintor',
  nome: 'Placa de extintor',
  descricao: 'Placa de parede de extintor em chapa preta de espessura P, com o texto EXT no símbolo de planta. A altura de instalação (piso → base) vai em hInst; 1,80 m é o padrão. Não tem ligação de rede.',
  L: 200,
  A: 200,
  hInst: 1800, // CONFERIR: valor típico de mercado (conferir)
  texto: 'EXT',
  tipos: [{ id: 'padrao', nome: 'Placa 200 × 200', valores: { L: 200, A: 200 } }],
  tipoPadrao: 'padrao',
});

/** Placa de hidrante (símbolo HID). */
export const FAMILIA_INC_PLACA_HIDRANTE: Familia = familiaPlaca({
  id: 'fam_inc_placa_hidrante',
  nome: 'Placa de hidrante',
  descricao: 'Placa de parede de hidrante em chapa preta de espessura P, com o texto HID no símbolo de planta. A altura de instalação (piso → base) vai em hInst; 1,80 m é o padrão. Não tem ligação de rede.',
  L: 200,
  A: 200,
  hInst: 1800, // CONFERIR: valor típico de mercado (conferir)
  texto: 'HID',
  tipos: [{ id: 'padrao', nome: 'Placa 200 × 200', valores: { L: 200, A: 200 } }],
  tipoPadrao: 'padrao',
});

/** Placa de acionador de alarme (símbolo ALM). */
export const FAMILIA_INC_PLACA_ALARME: Familia = familiaPlaca({
  id: 'fam_inc_placa_alarme',
  nome: 'Placa de acionador de alarme',
  descricao: 'Placa de parede de acionador manual de alarme em chapa preta de espessura P, com o texto ALM no símbolo de planta. A altura de instalação (piso → base) vai em hInst; 1,80 m é o padrão. Não tem ligação de rede.',
  L: 200,
  A: 200,
  hInst: 1800, // CONFERIR: valor típico de mercado (conferir)
  texto: 'ALM',
  tipos: [{ id: 'padrao', nome: 'Placa 200 × 200', valores: { L: 200, A: 200 } }],
  tipoPadrao: 'padrao',
});

/** Placa de seta de rota de fuga (símbolo →). */
export const FAMILIA_INC_PLACA_SETA: Familia = familiaPlaca({
  id: 'fam_inc_placa_seta',
  nome: 'Placa de seta de rota de fuga',
  descricao: 'Placa de parede de seta de rota de fuga em chapa preta de espessura P, com a seta no símbolo de planta. A altura de instalação (piso → base) vai em hInst; 2,30 m é o padrão. Não tem ligação de rede.',
  L: 300,
  A: 150,
  hInst: 2300, // CONFERIR: valor típico de mercado (conferir)
  texto: '→',
  tipos: [{ id: 'p300', nome: 'Placa 300 × 150', valores: { L: 300, A: 150 } }],
  tipoPadrao: 'p300',
});

/** Sinalização de emergência: cinco placas de parede, sem ligações (ficha M93). */
export const INCENDIO_SINALIZACAO: Familia[] = [
  FAMILIA_INC_PLACA_SAIDA,
  FAMILIA_INC_PLACA_EXTINTOR,
  FAMILIA_INC_PLACA_HIDRANTE,
  FAMILIA_INC_PLACA_ALARME,
  FAMILIA_INC_PLACA_SETA,
];
