import type { Vec2 } from '@hestia/geom';
import { distanciaAoSegmento, penetracaoContorno, penetracao } from '../geometriaMoveis.ts';
import type { PerfilCritico } from '../perfis.ts';
import type { AberturaAnalisavel, Ambiente, EscadaResumo, PavimentoAnalisavel, PlantaAnalisavel, PontaEscada, ProblemaCritico, Regra } from '../tipos.ts';
import { m1, nomeDe, problema } from './util.ts';

/**
 * Chegada e saída de escada. Em cada extremidade (pé, no pavimento de base; chegada, no pavimento de topo) a escada precisa de
 * um patamar plano, livre de parede, de degrau e de arco de porta; as portas vizinhas não podem abrir sobre os degraus nem
 * sair direto no primeiro ou no último degrau. O perfil traz `escada.patamarMin`, `portaDistanciaMin` e `portaFrente`.
 */
export type NomePonta = 'pe' | 'chegada';

export interface ExtremoEscada {
  escada: EscadaResumo;
  nome: NomePonta;
  ponta: PontaEscada;
  pavimento: PavimentoAnalisavel;
  /** Ambiente que contém o extremo (quando identificado). */
  ambienteId: string | null;
}

/** Extremidades de todas as escadas (não rampas), cada uma no seu pavimento. */
export function extremosDasEscadas(planta: PlantaAnalisavel): ExtremoEscada[] {
  const out: ExtremoEscada[] = [];
  for (const pv of planta.pavimentos) {
    for (const e of pv.escadas) {
      if (e.tipo !== 'escada') continue;
      if (e.pe) out.push({ escada: e, nome: 'pe', ponta: e.pe, pavimento: pv, ambienteId: e.ambienteBaseId });
      const topo = e.pavimentoTopoId ? planta.pavimentos.find((p) => p.id === e.pavimentoTopoId) : undefined;
      if (e.chegada && topo) out.push({ escada: e, nome: 'chegada', ponta: e.chegada, pavimento: topo, ambienteId: e.ambienteTopoId });
    }
  }
  return out;
}

/** Profundidade do patamar exigida: ao menos a largura da escada e o mínimo do perfil. */
export const patamarExigido = (e: EscadaResumo, perfil: PerfilCritico): number => Math.max(e.largura, perfil.escada.patamarMin);

/** Retângulo do patamar: a largura da escada, `prof` metros a partir da linha do espelho extremo, para fora da escada. */
export function retanguloPatamar(p: PontaEscada, largura: number, prof: number): [Vec2, Vec2, Vec2, Vec2] {
  const perp = { x: -p.fora.y, y: p.fora.x };
  const h = largura / 2;
  const P = (s: number, t: number): Vec2 => ({ x: p.ponto.x + perp.x * s + p.fora.x * t, y: p.ponto.y + perp.y * s + p.fora.y * t });
  return [P(-h, 0), P(h, 0), P(h, prof), P(-h, prof)];
}

const PROFUNDIDADE_MAX = 3;

/** Distância plana livre (m) a partir do extremo até a primeira parede que não seja vão de porta; a menor de três amostras ao longo da largura. */
export function profundidadeLivre(pav: PavimentoAnalisavel, p: PontaEscada): number {
  const [a, b] = p.risca;
  let menor = PROFUNDIDADE_MAX;
  for (const t of [0.15, 0.5, 0.85]) {
    const o = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    let melhor = PROFUNDIDADE_MAX;
    for (const w of pav.paredes) {
      const d = distanciaAoSegmento(o, p.fora, [[w.a, w.b]]);
      if (!Number.isFinite(d)) continue;
      const h = { x: o.x + p.fora.x * d, y: o.y + p.fora.y * d };
      const porta = pav.aberturas.some((q) => q.paredeId === w.id && q.tipo === 'porta' && Math.abs((h.x - q.centro.x) * q.u.x + (h.y - q.centro.y) * q.u.y) <= q.larguraLivre / 2 + 0.02);
      if (porta) continue;
      melhor = Math.min(melhor, Math.max(0, d - w.espessura / 2));
    }
    menor = Math.min(menor, melhor);
  }
  return menor;
}

const ambDe = (pav: PavimentoAnalisavel, id: string | null): string => {
  const a = id ? pav.ambientes.find((q) => q.id === id) : undefined;
  return a ? `${nomeDe(a)}, ${pav.nome}` : pav.nome;
};

const onde = (x: ExtremoEscada): string => (x.nome === 'pe' ? `No pé da escada (${ambDe(x.pavimento, x.ambienteId)})` : `Na chegada da escada (${ambDe(x.pavimento, x.ambienteId)})`);

export const ESCADA_PATAMAR: Regra = {
  id: 'vert.escada_patamar',
  familia: 'verticais',
  titulo: 'Patamar plano na chegada e na saída da escada',
  nivelPadrao: 'grave',
  aplica: (c) => extremosDasEscadas(c.planta).length > 0,
  verifica(ctx) {
    const out: ProblemaCritico[] = [];
    for (const x of extremosDasEscadas(ctx.planta)) {
      const exigido = patamarExigido(x.escada, ctx.perfil);
      const livre = profundidadeLivre(x.pavimento, x.ponta);
      if (livre >= exigido - 0.02) continue;
      const contraParede = livre < 0.75 * exigido;
      out.push(
        problema(ESCADA_PATAMAR, x.pavimento, {
          nivel: contraParede ? 'grave' : 'importante',
          ambienteIds: x.ambienteId ? [x.ambienteId] : [],
          elementoIds: [x.escada.id],
          mensagem: `${onde(x)}, o patamar plano livre é de ${m1(livre)}, menor que os ${m1(exigido)} recomendados (a largura da escada, no mínimo ${m1(ctx.perfil.escada.patamarMin)}): ${contraParede ? (x.nome === 'pe' ? 'a escada nasce quase contra a parede' : 'a escada chega quase contra a parede') : 'falta espaço plano para entrar ou sair da escada'}.`,
          sugestao: x.nome === 'pe' ? 'Recuar o primeiro degrau ou a parede, ou girar o início da escada, de modo a ter patamar plano antes do primeiro degrau.' : 'Recuar a parede ou a porta à frente do último degrau, ou girar a chegada, de modo a ter patamar plano depois do último degrau.',
          medido: livre,
          recomendado: exigido,
          sugestaoEstruturada: { acao: 'afastar_obstaculo', elementoId: x.escada.id, parametros: { extremo: x.nome, falta: Math.round((exigido - livre) * 100) / 100, nx: Math.round(x.ponta.fora.x * 100) / 100, ny: Math.round(x.ponta.fora.y * 100) / 100 } },
        }),
      );
    }
    return out;
  },
};

type TipoAchado = 'frente' | 'arco' | 'soleira';
interface Achado {
  tipo: TipoAchado;
  porta: AberturaAnalisavel;
  pavimento: PavimentoAnalisavel;
  escada: EscadaResumo;
  extremo?: ExtremoEscada;
  /** `frente`/`arco`: sobre degraus (ou furo) ou dentro do patamar. */
  sobre?: 'degraus' | 'patamar';
  distancia?: number;
}

/** Faixa plana em frente à porta, de um dos lados. */
function faixaDaPorta(o: AberturaAnalisavel, lado: 1 | -1, prof: number): Vec2[] {
  const h = o.larguraLivre / 2;
  const d0 = o.espessuraParede / 2;
  const P = (s: number, t: number): Vec2 => ({ x: o.centro.x + o.u.x * s + o.n.x * lado * t, y: o.centro.y + o.u.y * s + o.n.y * lado * t });
  return [P(-h, d0), P(h, d0), P(h, d0 + prof), P(-h, d0 + prof)];
}

function achadosDePortas(planta: PlantaAnalisavel, perfil: PerfilCritico): Achado[] {
  const out: Achado[] = [];
  const extremos = extremosDasEscadas(planta);
  for (const pv of planta.pavimentos) {
    const escadas = planta.pavimentos.flatMap((q) => q.escadas.filter((e) => e.tipo === 'escada' && (e.pavimentoBaseId === pv.id || e.pavimentoTopoId === pv.id)));
    if (escadas.length === 0) continue;
    for (const o of pv.aberturas) {
      if (o.tipo !== 'porta') continue;
      for (const e of escadas) {
        const contornos = e.contorno.filter((c) => c.length >= 3);
        const meus = extremos.filter((x) => x.escada.id === e.id && x.pavimento.id === pv.id);
        let achada = false;
        // 1. soleira a menos de `portaDistanciaMin` do degrau extremo, à frente da escada (explica também a frente e o arco)
        for (const x of meus) {
          const dx = o.centro.x - x.ponta.ponto.x;
          const dy = o.centro.y - x.ponta.ponto.y;
          const frente = dx * x.ponta.fora.x + dy * x.ponta.fora.y;
          const lateral = Math.abs(-dx * x.ponta.fora.y + dy * x.ponta.fora.x);
          const dist = frente - o.espessuraParede / 2;
          if (frente > 0 && dist < perfil.escada.portaDistanciaMin && lateral <= e.largura / 2 + o.larguraLivre / 2) {
            out.push({ tipo: 'soleira', porta: o, pavimento: pv, escada: e, extremo: x, distancia: Math.max(0, dist) });
            achada = true;
            break;
          }
        }
        if (achada) continue;
        // 2. a frente da porta cai sobre os degraus (ou sobre o furo da escada no pavimento de cima)
        const frenteSobre = [1, -1].some((lado) => contornos.some((c) => penetracaoContorno(faixaDaPorta(o, lado as 1 | -1, perfil.escada.portaFrente), c) > 0.1));
        if (frenteSobre) {
          out.push({ tipo: 'frente', porta: o, pavimento: pv, escada: e, sobre: 'degraus' });
          continue;
        }
        // 3. o arco da folha cai sobre os degraus ou dentro do patamar
        let arco: 'degraus' | 'patamar' | null = null;
        let ext: ExtremoEscada | undefined;
        for (const s of o.varredura ?? []) {
          if (s.length < 3) continue;
          if (contornos.some((c) => penetracaoContorno(s, c) > 0.05)) arco = 'degraus';
          for (const x of meus) {
            if (penetracao(s, retanguloPatamar(x.ponta, e.largura, patamarExigido(e, perfil))) > 0.05) {
              ext = x;
              arco ??= 'patamar';
            }
          }
        }
        if (arco) {
          out.push({ tipo: 'arco', porta: o, pavimento: pv, escada: e, extremo: ext, sobre: arco });
          continue;
        }
      }
    }
  }
  return out;
}

const descPorta = (pv: PavimentoAnalisavel, o: AberturaAnalisavel): string => {
  const lados = [o.esquerda, o.direita].map((l) => (l.tipo === 'ambiente' ? (pv.ambientes.find((a) => a.id === l.ambienteId)?.nome ?? 'ambiente') : l.tipo === 'exterior' ? 'exterior' : 'espaço'));
  return `${lados[0]} / ${lados[1]}`;
};

const ambientesDaPorta = (o: AberturaAnalisavel): string[] => [o.esquerda, o.direita].flatMap((l) => (l.tipo === 'ambiente' && l.ambienteId ? [l.ambienteId] : []));

export const PORTA_FRENTE_ESCADA: Regra = {
  id: 'vert.porta_frente_escada',
  familia: 'verticais',
  titulo: 'Porta cuja frente cai sobre os degraus ou o vão da escada',
  nivelPadrao: 'grave',
  aplica: (c) => extremosDasEscadas(c.planta).length > 0,
  verifica(ctx) {
    return achadosDePortas(ctx.planta, ctx.perfil)
      .filter((a) => a.tipo === 'frente')
      .map((a) =>
        problema(PORTA_FRENTE_ESCADA, a.pavimento, {
          ambienteIds: ambientesDaPorta(a.porta),
          elementoIds: [a.porta.id, a.escada.id],
          mensagem: `A porta (${descPorta(a.pavimento, a.porta)}) tem a frente sobre ${a.pavimento.id === a.escada.pavimentoBaseId ? 'os degraus' : 'o vão'} da escada: não há área plana de ${m1(ctx.perfil.escada.portaFrente)} para chegar a ela; fica inacessível ou a pessoa cai no degrau.`,
          sugestao: 'Deslocar a porta ou a escada de modo que a frente da porta tenha piso plano, sem degrau nem vão.',
        }),
      );
  },
};

export const PORTA_ARCO_ESCADA: Regra = {
  id: 'vert.porta_arco_escada',
  familia: 'verticais',
  titulo: 'Porta abrindo sobre os degraus ou dentro do patamar da escada',
  nivelPadrao: 'grave',
  aplica: (c) => extremosDasEscadas(c.planta).length > 0,
  verifica(ctx) {
    return achadosDePortas(ctx.planta, ctx.perfil)
      .filter((a) => a.tipo === 'arco')
      .map((a) =>
        problema(PORTA_ARCO_ESCADA, a.pavimento, {
          ambienteIds: ambientesDaPorta(a.porta),
          elementoIds: [a.porta.id, a.escada.id],
          mensagem: `O arco de giro da porta (${descPorta(a.pavimento, a.porta)}) cai ${a.sobre === 'degraus' ? 'sobre os degraus' : `dentro do patamar de ${a.extremo?.nome === 'pe' ? 'saída' : 'chegada'} da escada`}: quem abre a porta fica sem apoio plano e a folha invade o caminho da escada.`,
          sugestao: 'Fazer a porta abrir para o lado oposto, trocá-la por porta de correr, ou afastá-la até o arco ficar fora dos degraus e do patamar.',
          sugestaoEstruturada: { acao: 'inverter_sentido', elementoId: a.porta.id, parametros: { alternativa: 'trocar_por_porta_de_correr' } },
        }),
      );
  },
};

export const PORTA_JUNTO_ESCADA: Regra = {
  id: 'vert.porta_junto_escada',
  familia: 'verticais',
  titulo: 'Porta logo à saída da escada, sem patamar',
  nivelPadrao: 'grave',
  aplica: (c) => extremosDasEscadas(c.planta).length > 0,
  verifica(ctx) {
    return achadosDePortas(ctx.planta, ctx.perfil)
      .filter((a) => a.tipo === 'soleira')
      .map((a) =>
        problema(PORTA_JUNTO_ESCADA, a.pavimento, {
          ambienteIds: ambientesDaPorta(a.porta),
          elementoIds: [a.porta.id, a.escada.id],
          mensagem: `A soleira da porta (${descPorta(a.pavimento, a.porta)}) fica a ${m1(a.distancia ?? 0)} ${a.extremo?.nome === 'pe' ? 'do primeiro' : 'do último'} degrau, abaixo dos ${m1(ctx.perfil.escada.portaDistanciaMin)} do perfil e sem patamar entre os dois: ${a.extremo?.nome === 'pe' ? 'entra-se na escada direto da porta' : 'sai-se da escada direto na porta'}.`,
          sugestao: 'Prever patamar plano entre o degrau extremo e a porta, afastando a porta ou recuando a escada.',
          medido: a.distancia,
          recomendado: ctx.perfil.escada.portaDistanciaMin,
          sugestaoEstruturada: { acao: 'afastar_obstaculo', elementoId: a.porta.id, parametros: { falta: Math.round((ctx.perfil.escada.portaDistanciaMin - (a.distancia ?? 0)) * 100) / 100, referenciaId: a.escada.id } },
        }),
      );
  },
};

const INTIMOS = new Set(['quarto', 'closet', 'banho', 'lavabo']);

export const CHEGADA_INTIMA: Regra = {
  id: 'vert.chegada_escada',
  familia: 'verticais',
  titulo: 'Escada chegando em ambiente íntimo ou sem circulação',
  nivelPadrao: 'importante',
  aplica: (c) => extremosDasEscadas(c.planta).length > 0,
  verifica(ctx) {
    const out: ProblemaCritico[] = [];
    for (const x of extremosDasEscadas(ctx.planta)) {
      const a: Ambiente | undefined = x.ambienteId ? x.pavimento.ambientes.find((q) => q.id === x.ambienteId) : undefined;
      if (!a) continue;
      const lugar = x.nome === 'pe' ? 'começa' : 'chega';
      if (INTIMOS.has(a.uso)) {
        out.push(
          problema(CHEGADA_INTIMA, x.pavimento, {
            ambienteIds: [a.id],
            elementoIds: [x.escada.id],
            mensagem: `A escada ${lugar} dentro de ${nomeDe(a)}, ambiente íntimo: ${x.nome === 'pe' ? 'sobe-se' : 'chega-se'} direto à intimidade, sem hall nem circulação.`,
            sugestao: 'Levar a chegada da escada a um hall ou corredor, de onde se acessa o ambiente íntimo por porta.',
          }),
        );
      } else if (!x.pavimento.conexoes.some((c) => c.a === a.id || c.b === a.id)) {
        out.push(
          problema(CHEGADA_INTIMA, x.pavimento, {
            ambienteIds: [a.id],
            elementoIds: [x.escada.id],
            mensagem: `A escada ${lugar} em ${nomeDe(a)}, que não tem porta nem passagem para nenhum outro ambiente: a ${x.nome === 'pe' ? 'saída' : 'chegada'} não leva a circulação.`,
            sugestao: 'Ligar o ambiente da escada a um corredor ou hall por porta ou vão.',
          }),
        );
      }
    }
    return out;
  },
};

export const ESCADA_SEM_GUARDA: Regra = {
  id: 'vert.escada_sem_guarda',
  familia: 'verticais',
  titulo: 'Vão da escada sem guarda-corpo',
  nivelPadrao: 'importante',
  aplica: (c) => c.planta.pavimentos.some((p) => p.escadas.some((e) => e.tipo === 'escada' && e.guardaCorpo && e.abertura !== 'none' && e.pavimentoTopoId)),
  verifica(ctx) {
    const out: ProblemaCritico[] = [];
    for (const pv of ctx.planta.pavimentos) {
      for (const e of pv.escadas) {
        if (e.tipo !== 'escada' || !e.guardaCorpo || e.abertura === 'none' || !e.pavimentoTopoId) continue;
        const g = e.guardaCorpo;
        if ((g.esquerdo && g.direito) || g.avulsoNoTopo) continue;
        const topo = ctx.planta.pavimentos.find((q) => q.id === e.pavimentoTopoId);
        if (!topo) continue;
        out.push(
          problema(ESCADA_SEM_GUARDA, topo, {
            ambienteIds: e.ambienteTopoId ? [e.ambienteTopoId] : [],
            elementoIds: [e.id],
            mensagem: `O vão da escada em ${ambDe(topo, e.ambienteTopoId)} não tem guarda-corpo ${g.esquerdo || g.direito ? 'nos dois lados' : 'cadastrado'}: há desnível livre junto ao furo da laje.`,
            sugestao: 'Cadastrar guarda-corpo nos dois lados da escada ou na borda do furo no pavimento de cima.',
          }),
        );
      }
    }
    return out;
  },
};

export const REGRAS_ESCADA_CHEGADA: Regra[] = [ESCADA_PATAMAR, PORTA_FRENTE_ESCADA, PORTA_ARCO_ESCADA, PORTA_JUNTO_ESCADA, CHEGADA_INTIMA, ESCADA_SEM_GUARDA];
