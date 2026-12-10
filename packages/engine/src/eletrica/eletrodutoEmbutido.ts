import { notaDe, type Id, type Project } from '@hestia/model';
import { faceDaParede, localizarParedeNoPonto, type FaceDaParede, type LadoDaParede } from './paredeEletrica.ts';

/*
 * Eletroduto embutido na parede (ficha fix-embutido). Um ponto elétrico de parede tem portas de ligação que já ficam DENTRO da
 * espessura (a caixa e o dispositivo entram na parede). Entre dois pontos da MESMA parede o eletroduto pode correr todo dentro
 * dela: a rota não sobe até a laje nem força um arranque para fora da face, e usa só a DIREÇÃO das portas para entrar e sair de
 * frente. O recobrimento (distância do eixo à face acabada) é nota de projeto, valor típico de mercado (conferir); o valor nunca
 * torna a rota mais rasa que as próprias portas, para não precisar de um novo arranque.
 *
 * Unidades: metros, como o resto do projeto. Funções puras: nada aqui altera o projeto.
 */

/** Nota (mm) do recobrimento do eletroduto embutido, medido da face acabada da parede até o eixo do eletroduto. */
export const NOTA_RECOBRIMENTO_ELETRODUTO = 'eletroduto.recobrimentoParede';
/** Recobrimento padrão (mm): valor típico de mercado (conferir). */
export const RECOBRIMENTO_ELETRODUTO_PADRAO_MM = 20;

/** Recobrimento (m) da nota de projeto; 0 quando ausente ou inválido. */
export function recobrimentoDoEletroduto(p: Project): number {
  const v = notaDe(p, NOTA_RECOBRIMENTO_ELETRODUTO);
  return Number.isFinite(v) && v >= 0 ? v / 1000 : RECOBRIMENTO_ELETRODUTO_PADRAO_MM / 1000;
}

/** Ponto de ligação no mundo: posição e, quando houver, a direção unitária para fora da porta. */
export interface PontoDeEletroduto {
  xyz: readonly [number, number, number];
  direcao?: readonly [number, number, number];
}

/** Parede reta que contém o ponto e a profundidade dele a partir da face escolhida. */
export interface ParedeDoPontoEletrico {
  paredeId: Id;
  lado: LadoDaParede;
  face: FaceDaParede;
  /** Distância (m) do eixo da parede ao ponto, com sinal da face. */
  v: number;
  /** Distância (m) do ponto à face acabada, para dentro da parede. */
  profundidade: number;
}

/** Parede reta e vertical do nível que contém `ponto` (a até `tol` m de uma face); null se não há. */
export function paredeDoPontoEletrico(p: Project, nivelId: Id, ponto: readonly number[], tol = 0.6): ParedeDoPontoEletrico | null {
  const achada = localizarParedeNoPonto(p, nivelId, { x: ponto[0] ?? 0, y: ponto[1] ?? 0 }, tol);
  if (!achada) return null;
  const rf = faceDaParede(p, achada.paredeId, nivelId, achada.lado);
  if (!rf.ok) return null;
  const face = rf.face;
  const rx = (ponto[0] ?? 0) - face.parede.a.x;
  const ry = (ponto[1] ?? 0) - face.parede.a.y;
  const v = rx * face.nf.x + ry * face.nf.y;
  const profundidade = face.meia - v;
  if (profundidade < -1e-6 || profundidade > 2 * face.meia + 1e-6) return null;
  return { paredeId: achada.paredeId, lado: achada.lado, face, v, profundidade: Math.max(0, profundidade) };
}

/** Rota embutida planejada: pontos no mundo (o primeiro e o último são as portas) e os dados da parede usados. */
export interface CaminhoEmbutidoNaParede {
  pontos: Array<[number, number, number]>;
  paredeId: Id;
  lado: LadoDaParede;
  /** Recobrimento (m) lido da nota de projeto. */
  recobrimentoM: number;
  /** Profundidade (m) usada para o trecho corrido, contada da face acabada. */
  profundidadeM: number;
}

type EixoLocal = readonly [number, number, number];
const EIXOS_LOCAIS: readonly EixoLocal[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const TOLERANCIA = 1e-9;
const MAXIMO_TRECHOS = 4;
const EIXO_MINIMO = 0.999;

const eixoDe = (e: EixoLocal): number => (e[0] !== 0 ? 0 : e[1] !== 0 ? 1 : 2);
const sinalDe = (e: EixoLocal): number => e[eixoDe(e)] ?? 0;

/** Eixo local mais próximo de uma direção do mundo (unitária) no quadro da parede, ou null se não for axial. */
function eixoNoQuadro(d: readonly number[], face: FaceDaParede): EixoLocal | null {
  const cs = [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0];
  const locais = [
    cs[0]! * face.d.x + cs[1]! * face.d.y,
    cs[0]! * face.nf.x + cs[1]! * face.nf.y,
    cs[2]!,
  ];
  let melhor = 0;
  for (let i = 1; i < 3; i++) if (Math.abs(locais[i]!) > Math.abs(locais[melhor]!)) melhor = i;
  if (Math.abs(locais[melhor]!) < EIXO_MINIMO) return null;
  return EIXOS_LOCAIS.find((e) => eixoDe(e) === melhor && sinalDe(e) === Math.sign(locais[melhor]!)) ?? null;
}

/**
 * Comprimentos (m) de cada trecho de uma sequência de eixos locais que leva `delta` de `a` a `b`, ou null se a sequência
 * não serve. Mesma conta do caminho ortogonal do Tubo: cada eixo leva o desvio, vários no mesmo sentido dividem por igual e
 * um desvio em U usa `desvio` para voltar. Todo trecho tem de ser positivo (não há mínimo fixo).
 */
function comprimentos(seq: readonly EixoLocal[], delta: readonly number[], desvio: number): number[] | null {
  const out = new Array<number>(seq.length).fill(0);
  for (let eixo = 0; eixo < 3; eixo++) {
    const idx = seq.flatMap((e, i) => (eixoDe(e) === eixo ? [i] : []));
    const d = delta[eixo] ?? 0;
    if (idx.length === 0) {
      if (Math.abs(d) > TOLERANCIA) return null;
      continue;
    }
    const pos = idx.filter((i) => sinalDe(seq[i] as EixoLocal) > 0);
    const neg = idx.filter((i) => sinalDe(seq[i] as EixoLocal) < 0);
    if (pos.length === 0 || neg.length === 0) {
      const sinal = pos.length > 0 ? 1 : -1;
      const parte = (d * sinal) / idx.length;
      if (parte <= TOLERANCIA) return null;
      for (const i of idx) out[i] = parte;
    } else {
      const extraNeg = d >= 0 ? desvio : (-d + pos.length * desvio) / neg.length;
      const extraPos = d >= 0 ? (d + neg.length * desvio) / pos.length : desvio;
      if (extraNeg <= TOLERANCIA || extraPos <= TOLERANCIA) return null;
      for (const i of pos) out[i] = extraPos;
      for (const i of neg) out[i] = extraNeg;
    }
  }
  return out;
}

interface CaminhoLocal {
  intermediarios: Array<[number, number, number]>;
  comprimento: number;
  trechos: number;
}

/** Caminhos locais em 90° entre `a` e `b`, com a saída e a chegada fixadas pelas portas (null = livre). */
function caminhosLocais(a: readonly [number, number, number], b: readonly [number, number, number], saidas: readonly EixoLocal[] | null, chegadas: readonly EixoLocal[] | null): CaminhoLocal[] {
  const delta = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  // Desvio pequeno: um U no eixo da espessura não pode furar a face da parede.
  const desvio = Math.max(0.005, Math.min(0.02, Math.hypot(...delta) / 10));
  const todos: CaminhoLocal[] = [];
  const avaliar = (seq: readonly EixoLocal[]): void => {
    if (chegadas && !chegadas.includes(seq[seq.length - 1] as EixoLocal)) return;
    const ls = comprimentos(seq, delta, desvio);
    if (!ls) return;
    const pontos: Array<[number, number, number]> = [];
    let p: [number, number, number] = [a[0], a[1], a[2]];
    seq.slice(0, -1).forEach((e, i) => {
      const l = ls[i] as number;
      p = [p[0] + e[0] * l, p[1] + e[1] * l, p[2] + e[2] * l];
      pontos.push(p);
    });
    todos.push({ intermediarios: pontos, comprimento: ls.reduce((s, l) => s + l, 0), trechos: seq.length });
  };
  const gerar = (seq: EixoLocal[]): void => {
    if (seq.length > 0) avaliar(seq);
    if (seq.length >= MAXIMO_TRECHOS) return;
    for (const e of EIXOS_LOCAIS) {
      const ultimo = seq[seq.length - 1];
      if (ultimo ? eixoDe(ultimo) === eixoDe(e) : saidas !== null && !saidas.includes(e)) continue;
      gerar([...seq, e]);
    }
  };
  gerar([]);
  todos.sort((x, y) => x.trechos - y.trechos || (Math.abs(x.comprimento - y.comprimento) > 1e-9 ? x.comprimento - y.comprimento : 0));
  return todos;
}

/**
 * Planeja o eletroduto entre duas portas da MESMA parede para correr dentro da espessura. Devolve `null` quando os pontos não
 * estão na mesma parede/lado ou quando não há caminho local em 90° que respeite a direção das portas. A saída e a chegada são
 * exatamente as portas (sem trecho mínimo para fora da face): o primeiro trecho segue a direção da porta de origem e o último
 * chega de frente para a porta de destino. O recobrimento da nota é reportado como profundidade efetiva mínima; as portas já
 * ficam dentro da espessura e nunca são puxadas para fora para "melhorar" a capa.
 */
export function planejarCaminhoEmbutido(p: Project, nivelId: Id, de: PontoDeEletroduto, para: PontoDeEletroduto): CaminhoEmbutidoNaParede | null {
  const pa = paredeDoPontoEletrico(p, nivelId, de.xyz);
  const pb = paredeDoPontoEletrico(p, nivelId, para.xyz);
  if (!pa || !pb || pa.paredeId !== pb.paredeId || pa.lado !== pb.lado) return null;
  const face = pa.face;
  const recobrimentoM = recobrimentoDoEletroduto(p);
  if (pa.face.meia <= 0 || pb.face.meia <= 0) return null;

  // Coordenadas locais da parede: u corre no eixo, v entra na parede a partir da face e z é a cota do mundo.
  const local = (q: readonly number[]): [number, number, number] => {
    const rx = (q[0] ?? 0) - face.parede.a.x;
    const ry = (q[1] ?? 0) - face.parede.a.y;
    return [rx * face.d.x + ry * face.d.y, rx * face.nf.x + ry * face.nf.y, q[2] ?? 0];
  };
  const a = local(de.xyz);
  const b = local(para.xyz);
  const meia = face.meia;

  const saida = de.direcao ? eixoNoQuadro(de.direcao, face) : null;
  const chegadaBruta = para.direcao ? eixoNoQuadro(para.direcao, face) : null;
  if ((de.direcao && !saida) || (para.direcao && !chegadaBruta)) return null;
  const chegada = chegadaBruta ? (EIXOS_LOCAIS.find((e) => e[0] === -chegadaBruta[0] && e[1] === -chegadaBruta[1] && e[2] === -chegadaBruta[2]) ?? null) : null;
  const caminho = caminhosLocais(a, b, saida ? [saida] : null, chegada ? [chegada] : null)[0];
  if (!caminho) return null;
  const locais = [a, ...caminho.intermediarios, b];
  // A faixa da parede é convexa: se todos os vértices estão dentro da espessura, todos os trechos também estão.
  if (locais.some((q) => q[1] < -meia + 1e-6 || q[1] > meia - 1e-6)) return null;

  const mundo = (q: readonly [number, number, number]): [number, number, number] => [
    face.parede.a.x + face.d.x * q[0] + face.nf.x * q[1],
    face.parede.a.y + face.d.y * q[0] + face.nf.y * q[1],
    q[2],
  ];
  const pontos = locais.map(mundo);
  // Profundidade efetiva do trecho: a das portas, nunca menor que o recobrimento pedido (as portas já ficam dentro da parede).
  const profundidadeM = Math.max(recobrimentoM, Math.min(pa.profundidade, pb.profundidade));
  return { pontos, paredeId: pa.paredeId, lado: pa.lado, recobrimentoM, profundidadeM };
}
