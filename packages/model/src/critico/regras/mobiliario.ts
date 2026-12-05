import type { Vec2 } from '@hestia/geom';
import { retanguloDominante } from '../geometria.ts';
import { arestasDoAnel, distanciaAoSegmento, ladosDoRetangulo, penetracao } from '../geometriaMoveis.ts';
import type { AberturaAnalisavel, Ambiente, MovelResumo, PavimentoAnalisavel, ProblemaCritico, Regra } from '../tipos.ts';
import { m1, nomeDe, porPavimento, problema } from './util.ts';

/**
 * Regras de mobiliário. Leem `pav.moveis` (retângulo em planta, categoria, ambiente) e, nas aberturas, a varredura da folha. As
 * folgas vêm de `perfil.mobiliario`. Móveis aéreos (a mais de 1 m do piso), luminárias e pontos técnicos não obstruem.
 */
const NAO_OBSTRUI = new Set(['luminaria', 'ponto_tecnico']);
/** Distância (m) abaixo da qual o móvel é considerado encostado na parede ou em outro móvel. */
const ENCOSTADO = 0.08;
const PENETRACAO_MIN = 0.05;

const obstrui = (m: MovelResumo): boolean => !NAO_OBSTRUI.has(m.categoria) && m.z < 1 && (m.altura === null || m.altura > 0.15);

const nomeMovel = (m: MovelResumo): string => m.nome;

function descricaoPorta(pav: PavimentoAnalisavel, o: AberturaAnalisavel): string {
  const nome = (l: AberturaAnalisavel['esquerda']): string => (l.tipo === 'ambiente' ? (pav.ambientes.find((a) => a.id === l.ambienteId)?.nome ?? 'ambiente') : l.tipo === 'exterior' ? 'exterior' : 'espaço');
  return `${nome(o.esquerda)} / ${nome(o.direita)}`;
}

/** Retângulo da passagem da porta: vão × 0,5 m para cada lado. */
function passagem(o: AberturaAnalisavel): Vec2[] {
  const h = o.larguraLivre / 2;
  const d = o.espessuraParede / 2 + 0.5;
  const c = o.centro;
  const P = (s: number, t: number): Vec2 => ({ x: c.x + o.u.x * s + o.n.x * t, y: c.y + o.u.y * s + o.n.y * t });
  return [P(-h, -d), P(h, -d), P(h, d), P(-h, d)];
}

export const MOVEL_BLOQUEIA_PORTA: Regra = {
  id: 'mob.bloqueia_porta',
  familia: 'mobiliario',
  titulo: 'Móvel na passagem ou no giro de uma porta',
  nivelPadrao: 'importante',
  aplica: (c) => c.planta.pavimentos.some((p) => p.moveis.some(obstrui) && p.aberturas.some((o) => o.tipo === 'porta')),
  verifica(ctx) {
    return porPavimento(ctx, (pav) => {
      const out: ProblemaCritico[] = [];
      const moveis = pav.moveis.filter(obstrui);
      for (const o of pav.aberturas.filter((x) => x.tipo === 'porta')) {
        const zona = passagem(o);
        for (const m of moveis) {
          const naPassagem = penetracao(m.retangulo, zona) > PENETRACAO_MIN;
          const noGiro = !naPassagem && (o.varredura ?? []).some((s) => s.length >= 3 && penetracao(m.retangulo, s) > PENETRACAO_MIN);
          if (!naPassagem && !noGiro) continue;
          const amb = [o.ambienteQueRecebeFolha, m.ambienteId].filter((x): x is string => !!x);
          out.push(
            problema(MOVEL_BLOQUEIA_PORTA, pav, {
              nivel: naPassagem ? 'grave' : 'importante',
              ambienteIds: [...new Set(amb)],
              elementoIds: [m.id, o.id],
              mensagem: naPassagem
                ? `${nomeMovel(m)} está na passagem da porta (${descricaoPorta(pav, o)}): ela não abre ou não dá passagem livre de ${m1(o.larguraLivre)}.`
                : `${nomeMovel(m)} invade o arco de giro da porta (${descricaoPorta(pav, o)}): a folha bate no móvel ao abrir.`,
              sugestao: naPassagem ? 'Afastar o móvel da porta ou mudar a porta de lugar.' : 'Afastar o móvel do arco da folha, inverter o sentido de giro da porta ou trocá-la por porta de correr.',
            }),
          );
        }
      }
      return out;
    });
  },
};

/** Distância livre (m) saindo de cada lado do móvel: até a parede do ambiente ou outro móvel. Menor das três amostras. */
function folgasDoMovel(pav: PavimentoAnalisavel, amb: Ambiente, m: MovelResumo): Array<{ lado: string; gap: number }> {
  const segs: Array<[Vec2, Vec2]> = [...arestasDoAnel(amb.poligono[0]!)];
  for (const o of pav.moveis) {
    if (o.id === m.id || o.ambienteId !== amb.id || !obstrui(o)) continue;
    segs.push(...arestasDoAnel(o.retangulo));
  }
  return ladosDoRetangulo(m.retangulo).map((l) => ({
    lado: l.nome,
    gap: Math.min(...l.amostras.map((p) => distanciaAoSegmento(p, l.normal, segs))),
  }));
}

const ehCasal = (m: MovelResumo, minimo: number): boolean => m.categoria === 'cama' && Math.min(m.largura, m.profundidade) >= minimo;

export const CIRCULACAO_AO_REDOR: Regra = {
  id: 'mob.circulacao_livre',
  familia: 'mobiliario',
  titulo: 'Circulação livre estreita ao redor de cama ou mesa',
  nivelPadrao: 'observacao',
  aplica: (c) => c.planta.pavimentos.some((p) => p.moveis.some((m) => m.categoria === 'cama' || m.categoria === 'mesa_jantar')),
  verifica(ctx) {
    const minimo = ctx.perfil.mobiliario.passagemMinima;
    return porPavimento(ctx, (pav) => {
      const out: ProblemaCritico[] = [];
      for (const m of pav.moveis) {
        if (m.categoria !== 'cama' && m.categoria !== 'mesa_jantar') continue;
        const amb = pav.ambientes.find((a) => a.id === m.ambienteId);
        if (!amb) continue;
        // cama: a cabeceira (fundo) fica na parede e os lados são tratados em mob.cama_casal_acesso; aqui o pé
        const todos = folgasDoMovel(pav, amb, m);
        let lados = todos;
        if (m.categoria === 'cama') {
          // as pontas da cama: a que encosta na parede é a cabeceira; sem nenhuma encostada, vale a mais apertada
          const pontas = todos.filter((f) => f.lado === 'frente' || f.lado === 'fundo');
          const livres = pontas.filter((f) => f.gap > ENCOSTADO);
          lados = livres.length === pontas.length ? pontas : livres;
        }
        const estreitos = lados.filter((f) => f.gap > ENCOSTADO && f.gap < minimo - 0.005);
        if (estreitos.length === 0) continue;
        const pior = estreitos.reduce((a, b) => (b.gap < a.gap ? b : a));
        out.push(
          problema(CIRCULACAO_AO_REDOR, pav, {
            nivel: pior.gap < minimo * 0.75 ? 'importante' : 'observacao',
            ambienteIds: [amb.id],
            elementoIds: [m.id],
            mensagem: `${nomeMovel(m)} em ${nomeDe(amb)}: sobra só ${m1(pior.gap)} de passagem livre ${m.categoria === 'cama' ? 'ao pé da cama' : 'ao redor da mesa'}, abaixo dos ${m1(minimo)} do perfil.`,
            sugestao: 'Deslocar o móvel ou os vizinhos para abrir ao menos a passagem recomendada, ou escolher um móvel menor.',
            medido: pior.gap,
            recomendado: minimo,
          }),
        );
      }
      return out;
    });
  },
};

export const CAMA_CASAL_ACESSO: Regra = {
  id: 'mob.cama_casal_acesso',
  familia: 'mobiliario',
  titulo: 'Cama de casal sem acesso pelos dois lados',
  nivelPadrao: 'observacao',
  aplica: (c) => c.planta.pavimentos.some((p) => p.moveis.some((m) => ehCasal(m, 1.2))),
  verifica(ctx) {
    const folga = ctx.perfil.mobiliario.folgaLateralCama;
    return porPavimento(ctx, (pav) => {
      const out: ProblemaCritico[] = [];
      for (const m of pav.moveis) {
        if (!ehCasal(m, 1.2)) continue;
        const amb = pav.ambientes.find((a) => a.id === m.ambienteId);
        if (!amb) continue;
        const lat = folgasDoMovel(pav, amb, m).filter((f) => f.lado === 'direita' || f.lado === 'esquerda');
        const sem = lat.filter((f) => f.gap < folga - 0.005);
        if (sem.length === 0) continue;
        const ambos = sem.length === lat.length;
        out.push(
          problema(CAMA_CASAL_ACESSO, pav, {
            nivel: ambos ? 'importante' : 'observacao',
            ambienteIds: [amb.id],
            elementoIds: [m.id],
            mensagem: ambos
              ? `${nomeMovel(m)} em ${nomeDe(amb)} não tem acesso livre por nenhum dos lados (${sem.map((f) => m1(f.gap)).join(' e ')}; o perfil recomenda ${m1(folga)}): só se deita passando por cima.`
              : `${nomeMovel(m)} em ${nomeDe(amb)} tem um dos lados sem acesso (${m1(Math.min(...sem.map((f) => f.gap)))}; o perfil recomenda ${m1(folga)} nos dois): quem dorme desse lado precisa passar pelo pé ou pelo outro.`,
            sugestao: 'Afastar a cama da parede, deixando passagem pelos dois lados, ou usar cama de solteiro/menor se o quarto for pequeno.',
            medido: Math.min(...sem.map((f) => f.gap)),
            recomendado: folga,
          }),
        );
      }
      return out;
    });
  },
};

export const MOBILIABILIDADE_QUARTO: Regra = {
  id: 'mob.mobiliabilidade_quarto',
  familia: 'mobiliario',
  titulo: 'Quarto sem espaço para a cama de casal e a circulação',
  nivelPadrao: 'importante',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.some((a) => a.uso === 'quarto')),
  verifica(ctx) {
    const { camaCasal: cama, passagemMinima: p } = ctx.perfil.mobiliario;
    return porPavimento(ctx, (pav) =>
      pav.ambientes
        .filter((a) => a.uso === 'quarto')
        .flatMap((a) => {
          const r = retanguloDominante(a.poligono[0]!);
          const lado = r.largura;
          const comp = r.comprimento;
          // cama + passagem por um lado e ao pé (a cabeceira e o outro lado encostam)
          const a1 = cama.largura + p;
          const a2 = cama.comprimento + p;
          if ((lado >= a1 - 0.005 && comp >= a2 - 0.005) || (lado >= a2 - 0.005 && comp >= a1 - 0.005)) return [];
          return [
            problema(MOBILIABILIDADE_QUARTO, pav, {
              ambienteIds: [a.id],
              mensagem: `${nomeDe(a)} tem ${m1(comp)} × ${m1(lado)} úteis: não cabe uma cama de casal de ${m1(cama.largura)} × ${m1(cama.comprimento)} com ${m1(p)} de passagem (precisa de ${m1(a1)} × ${m1(a2)}).`,
              sugestao: 'Ampliar o quarto até acomodar a cama e a passagem, ou assumi-lo como quarto de solteiro e dimensioná-lo para isso.',
              medido: Math.min(lado, comp),
              recomendado: Math.min(a1, a2),
            }),
          ];
        }),
    );
  },
};

export const REGRAS_MOBILIARIO: Regra[] = [MOVEL_BLOQUEIA_PORTA, CIRCULACAO_AO_REDOR, CAMA_CASAL_ACESSO, MOBILIABILIDADE_QUARTO];
