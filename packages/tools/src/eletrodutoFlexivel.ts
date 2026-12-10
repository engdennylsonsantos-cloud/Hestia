import { COMPRIMENTO_MINIMO_TRECHO, FOLGA_CURVATURA, desvioEntre, direcaoDaLigacao, raioMinimoMm, tangenteDoCanto, tangenteGravada, tipoSemConexoes, trechoFlexivel, trechoDeTubo, type LigacaoNoMundo, type PontoSegmento } from '@hestia/engine';
import { isComponent, newId, type Component, type Familia, type Project } from '@hestia/model';
import { eixoDaDirecao, eixoOposto, EIXOS, listarCaminhosOrtogonais, type CaminhoOrtogonal, type Eixo } from './tuboCaminho.ts';
import type { PontoTubo } from './tuboGeometria.ts';
import type { ModoCota } from './tuboPrumada.ts';
import { motivoTrechoLongo } from './tuboViabilidade.ts';

/*
 * Traçado do eletroduto CORRUGADO (fase 4, ficha F2). O trecho flexível não tem curva nem luva: o canto entre dois trechos retos é um
 * arco de raio R (o raio mínimo de curvatura do tipo, CONFERIR) tangente aos dois. A flexibilidade NÃO é diagonal livre: o traçado
 * segue os eixos do mundo (horizontal/vertical, no plano e em altura), como o do rígido, e cada mudança de direção é um canto de
 * 90° que consome `R · tan(45°) = R` de CADA trecho (a tangente). Os dois cantos de um mesmo trecho não podem se sobrepor, então
 * tangente do início + tangente do fim ≤ comprimento do trecho. Esta é a única regra: não há ângulo máximo escolhido, só a geometria
 * (o desvio perto de 180° pede tangente enorme e por isso nunca cabe). Unidades: mm, graus; vetores de direção unitários.
 */

/** Margem (m) somada ao raio na largura mínima pedida à busca de caminhos; a conferência real é feita trecho a trecho. */
const MARGEM_CANTOS = 0.02;
/** Desvio (m) de um caminho em U ou Z quando as direções fixadas pelas pontas o exigem. */
const DESVIO_MINIMO = 0.1;

/** Resultado no formato de `TuboTool.verificar`: a cadeia (um ou mais trechos) ou o bloqueio com motivo e sugestão. */
export interface PlanoFlexivel {
  bloqueio: { motivo: string; sugestao: string | null; naFala: boolean } | null;
  pts: PontoTubo[];
  cadeia: Array<Component | null>;
}

// units-ok: mensagem em mm por contrato do motor (as tangentes saem em mm); não é exibição de quantidade do projeto
const mm = (v: number): string => String(Math.round(v)).replace('.', ',');

/** Direção do trecho `a`→`b` (unitária); `null` se coincidem. */
function direcaoDoTrecho(a: PontoSegmento, b: PontoSegmento): [number, number, number] | null {
  const d: [number, number, number] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const n = Math.hypot(...d);
  return n < 1e-9 ? null : [d[0] / n, d[1] / n, d[2] / n];
}

/** Eixos permitidos no primeiro trecho: a direção da entrada ou a continuação do trecho anterior (sem voltar por ele). */
function eixosDeSaida(a: PontoTubo, alvoA: LigacaoNoMundo | null): readonly Eixo[] | null {
  const dir = a.direcao ?? alvoA?.direcaoMundo;
  if (!dir) return null;
  const e = eixoDaDirecao(dir);
  if (!e) return null;
  return a.direcao ? [e] : EIXOS.filter((x) => x !== eixoOposto(e));
}

/** Eixos permitidos no último trecho: chegar de frente para a entrada ou ao longo do tubo de destino (sem voltar por ele). */
function eixosDeChegada(b: PontoTubo): readonly Eixo[] | null {
  const dir = b.direcao ?? b.saidaDeTubo;
  if (!dir) return null;
  const e = eixoDaDirecao(dir);
  if (!e) return null;
  return b.direcao ? [eixoOposto(e)] : EIXOS.filter((x) => x !== e);
}

/** Chave dos pontos intermediários, para não avaliar o mesmo caminho duas vezes. */
const chaveDoCaminho = (c: CaminhoOrtogonal): string =>
  c.intermediarios.map((q) => `${Math.round(q[0] * 1000)},${Math.round(q[1] * 1000)},${Math.round(q[2] * 1000)}`).join('|');

/** Comprimento (m) de um caminho (soma dos trechos). */
function comprimentoDoCaminho(a: PontoSegmento, b: PontoSegmento, c: CaminhoOrtogonal): number {
  let total = 0;
  let antigo: PontoSegmento = a;
  for (const p of [...c.intermediarios, b]) {
    total += Math.hypot(p[0] - antigo[0], p[1] - antigo[1], p[2] - antigo[2]);
    antigo = p;
  }
  return total;
}

/**
 * Caminhos ortogonais candidatos de `a` a `b`: a busca pede o caminho mais curto; sem caminho com a largura mínima, tenta trechos
 * curtos e a conferência real (raio mínimo) decide. U ou Z só entram quando não há caminho reto (as pontas podem exigi-lo).
 */
function caminhosCandidatos(a: PontoTubo, b: PontoTubo, saidas: readonly Eixo[] | null, chegadas: readonly Eixo[] | null, modo: ModoCota, raio: number): CaminhoOrtogonal[] {
  const minimo = Math.max(0.001, raio / 1000 + MARGEM_CANTOS);
  const desvio = Math.max(DESVIO_MINIMO, (3 * raio) / 1000);
  const todos = [
    ...listarCaminhosOrtogonais(a.xyz, b.xyz, saidas, chegadas, modo, minimo, desvio, 40),
    ...listarCaminhosOrtogonais(a.xyz, b.xyz, saidas, chegadas, modo, 0.001, desvio, 40),
  ];
  const unicos: CaminhoOrtogonal[] = [];
  const vistos = new Set<string>();
  for (const c of todos) {
    const k = chaveDoCaminho(c);
    if (vistos.has(k)) continue;
    vistos.add(k);
    unicos.push(c);
  }
  const retos = unicos.filter((c) => !c.desvio);
  const escolhidos = retos.length > 0 ? retos : unicos;
  return escolhidos.sort((x, y) => x.trechos - y.trechos || comprimentoDoCaminho(a.xyz, b.xyz, x) - comprimentoDoCaminho(a.xyz, b.xyz, y));
}

/**
 * Plano do trecho flexível `a`→`b` de `familia` (DN em mm), em trechos ortogonais com curva de raio mínimo nas mudanças de direção.
 * Bloqueia: trecho menor que o mínimo de B2; trecho que não cabe a tangente dos cantos (sugestão: o comprimento que cabe); canto do
 * início que não cabe no trecho ANTERIOR (que já está gravado).
 */
export function planejarFlexivel(p: Project, familia: Familia, dn: number, levelId: string, a: PontoTubo, b: PontoTubo, modo: ModoCota = 'subir_primeiro'): PlanoFlexivel {
  const tipo = tipoSemConexoes(familia.id);
  const raio = tipo ? raioMinimoMm(tipo, familia, dn) : null;
  const raioMm = raio ?? 0;
  const alvoA = a.alvo ? direcaoDaLigacao(p, a.alvo.componentId, a.alvo.ligacaoId) : null;
  const alvoB = b.alvo ? direcaoDaLigacao(p, b.alvo.componentId, b.alvo.ligacaoId) : null;
  const saidas = eixosDeSaida(a, alvoA);
  const chegadas = eixosDeChegada(b);
  const distancia = Math.hypot(b.xyz[0] - a.xyz[0], b.xyz[1] - a.xyz[1], b.xyz[2] - a.xyz[2]);
  if (distancia < 1e-9) return { bloqueio: null, pts: [a, b], cadeia: [null] };

  const bloqueia = (motivo: string, sugestao: string | null, pts: PontoTubo[] = [a, b], cadeia: Array<Component | null> = []): PlanoFlexivel => ({ bloqueio: { motivo, sugestao, naFala: true }, pts, cadeia });
  const caminhos = caminhosCandidatos(a, b, saidas, chegadas, modo, raioMm);
  if (caminhos.length === 0) return bloqueia('não há caminho ortogonal entre os dois pontos.', 'Sugestão: clique um ponto intermediário.');
  const anterior = a.alvo ? p.elements[a.alvo.componentId] : undefined;
  const tAnterior = isComponent(anterior) && anterior.familyId === familia.id ? trechoFlexivel(p, anterior) : null;
  let livreDoAnterior: number | null = null;
  if (tAnterior && a.alvo) {
    const outraPonta = a.alvo.ligacaoId === tAnterior.inicio.id ? tAnterior.fim : tAnterior.inicio;
    livreDoAnterior = tAnterior.comprimento - tangenteGravada(p, tAnterior, outraPonta);
  }
  let primeiraFalha: { motivo: string; sugestao: string | null } | null = null;
  let primeiroPlano: PontoTubo[] = [a, b];
  for (const c of caminhos) {
    const pts: PontoTubo[] = [a, ...c.intermediarios.map((q): PontoTubo => ({ xyz: [q[0], q[1], q[2]], alvo: null })), b];
    if (primeiroPlano.length === 2 && pts.length > 2) primeiroPlano = pts;
    const n = pts.length;
    const u0 = direcaoDoTrecho((pts[0] as PontoTubo).xyz, (pts[1] as PontoTubo).xyz);
    const uFim = direcaoDoTrecho((pts[n - 2] as PontoTubo).xyz, (pts[n - 1] as PontoTubo).xyz);
    if (!u0 || !uFim) continue;
    const t0 = alvoA ? tangenteDoCanto(raioMm, desvioEntre(u0, alvoA.direcaoMundo)) : 0;
    const t1 = alvoB ? tangenteDoCanto(raioMm, desvioEntre(uFim, [-alvoB.direcaoMundo[0], -alvoB.direcaoMundo[1], -alvoB.direcaoMundo[2]])) : 0;
    if (livreDoAnterior !== null && t0 > livreDoAnterior + FOLGA_CURVATURA) {
      primeiraFalha ??= {
        motivo: `canto fechado demais: o raio mínimo de curvatura (${mm(raioMm)} mm, provisório) pede ${mm(t0)} mm e o trecho anterior tem ${mm(livreDoAnterior)} mm livres.`,
        sugestao: tAnterior ? `Sugestão: abrir o ângulo do canto ou alongar o trecho anterior para ${mm(t0 + (tAnterior.comprimento - livreDoAnterior))} mm.` : null,
      };
      continue;
    }
    const cadeia: Component[] = [];
    let falha: { motivo: string; sugestao: string | null } | null = null;
    for (let k = 0; k < n - 1; k++) {
      const de = pts[k] as PontoTubo;
      const para = pts[k + 1] as PontoTubo;
      const L = Math.hypot(para.xyz[0] - de.xyz[0], para.xyz[1] - de.xyz[1], para.xyz[2] - de.xyz[2]) * 1000;
      const longo = motivoTrechoLongo(familia, de.xyz, para.xyz);
      if (longo) {
        falha = { motivo: longo, sugestao: null };
        break;
      }
      if (L < COMPRIMENTO_MINIMO_TRECHO) {
        falha = { motivo: `trecho curto demais: ${mm(L)} mm; o mínimo é ${mm(COMPRIMENTO_MINIMO_TRECHO)} mm.`, sugestao: `Sugestão: aumentar o trecho para ${mm(COMPRIMENTO_MINIMO_TRECHO)} mm.` };
        break;
      }
      const necessario = (k === 0 ? t0 : raioMm) + (k === n - 2 ? t1 : raioMm);
      if (necessario > L + FOLGA_CURVATURA) {
        falha = {
          motivo: `canto fechado demais: o raio mínimo de curvatura (${mm(raioMm)} mm, provisório) pede ${mm(necessario)} mm de trecho e há ${mm(L)} mm.`,
          sugestao: n === 2 ? `Sugestão: aumentar o trecho para ${mm(Math.ceil(necessario))} mm.` : `Sugestão: afastar os pontos ou aumentar o trecho para ${mm(Math.ceil(necessario))} mm.`,
        };
        break;
      }
      const trecho = trechoDeTubo(de.xyz, para.xyz, familia, dn, { id: newId('cm'), levelId });
      if (!trecho) {
        falha = { motivo: 'não foi possível criar o trecho.', sugestao: null };
        break;
      }
      cadeia.push(trecho);
    }
    if (!falha) return { bloqueio: null, pts, cadeia };
    primeiraFalha ??= falha;
  }
  return bloqueia(primeiraFalha?.motivo ?? 'não há caminho ortogonal viável entre os dois pontos.', primeiraFalha?.sugestao ?? 'Sugestão: clique um ponto intermediário.', primeiroPlano);
}
