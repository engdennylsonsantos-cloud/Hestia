import { boxOf } from '@hestia/geom';
import type { Ambiente, EscadaResumo, PavimentoAnalisavel, ProblemaCritico, Regra } from '../tipos.ts';
import { descreveEscada } from '../descritor.ts';
import { m1, nomeDe, num, problema } from './util.ts';

const escadas = (ctx: { planta: { pavimentos: PavimentoAnalisavel[] } }): Array<{ pav: PavimentoAnalisavel; e: EscadaResumo }> =>
  ctx.planta.pavimentos.flatMap((pav) => pav.escadas.filter((e) => e.tipo === 'escada' && e.nEspelhos > 0 && e.piso > 0).map((e) => ({ pav, e })));

const aplicaEscada = (c: { planta: { pavimentos: PavimentoAnalisavel[] } }): boolean => escadas(c).length > 0;
const rotulo = (pav: PavimentoAnalisavel, e: EscadaResumo, todos: PavimentoAnalisavel[]): string => { const t = descreveEscada(todos, pav, e); return t.charAt(0).toUpperCase() + t.slice(1); };

export const ESCADA_CONFORTO: Regra = {
  id: 'vert.escada_conforto',
  familia: 'verticais',
  titulo: 'Escada fora da faixa de conforto (2·espelho + piso)',
  nivelPadrao: 'importante',
  aplica: aplicaEscada,
  verifica(ctx) {
    const s = ctx.perfil.escada;
    return escadas(ctx).flatMap(({ pav, e }) => {
      const desvio = e.relacao < s.relacaoMin - 0.005 ? s.relacaoMin - e.relacao : e.relacao > s.relacaoMax + 0.005 ? e.relacao - s.relacaoMax : 0;
      if (desvio === 0) return [];
      return [
        problema(ESCADA_CONFORTO, pav, {
          nivel: desvio > s.desvioGraveRelacao ? 'grave' : 'importante',
          ambienteIds: [e.ambienteBaseId, e.ambienteTopoId].filter((x): x is string => !!x),
          elementoIds: [e.id],
          mensagem: `${rotulo(pav, e, ctx.planta.pavimentos)}: 2·espelho + piso = ${num(e.relacao, 3)} m (espelho ${num(e.espelho * 100, 1)} cm, piso ${num(e.piso * 100, 1)} cm); a faixa de conforto do perfil é ${num(s.relacaoMin, 2)} a ${num(s.relacaoMax, 2)} m. Degrau ${e.relacao < s.relacaoMin ? 'curto demais para o espelho (íngreme, cansa e provoca tropeço)' : 'longo demais (passo arrastado)'}.`,
          sugestao: e.relacao < s.relacaoMin ? 'Aumentar o piso ou reduzir o espelho (mais degraus, mais comprimento de escada).' : 'Reduzir o piso ou aumentar o espelho.',
          medido: e.relacao,
          recomendado: e.relacao < s.relacaoMin ? s.relacaoMin : s.relacaoMax,
        }),
      ];
    });
  },
};

export const ESCADA_ESPELHO: Regra = {
  id: 'vert.escada_espelho',
  familia: 'verticais',
  titulo: 'Espelho da escada',
  nivelPadrao: 'importante',
  aplica: aplicaEscada,
  verifica(ctx) {
    const s = ctx.perfil.escada;
    return escadas(ctx).flatMap(({ pav, e }): ProblemaCritico[] => {
      if (e.espelho > s.espelhoMax + 0.001) {
        return [
          problema(ESCADA_ESPELHO, pav, {
            nivel: e.espelho > s.espelhoMax + s.excessoGraveEspelho ? 'grave' : 'importante',
            elementoIds: [e.id],
            ambienteIds: [e.ambienteBaseId].filter((x): x is string => !!x),
            mensagem: `${rotulo(pav, e, ctx.planta.pavimentos)}: espelho de ${num(e.espelho * 100, 1)} cm, acima dos ${num(s.espelhoMax * 100, 1)} cm do perfil (${e.nEspelhos} espelhos para ${m1(e.alturaTotal)} de desnível).`,
            sugestao: 'Acrescentar degraus para baixar o espelho, alongando a escada.',
            medido: e.espelho,
            recomendado: s.espelhoMax,
          }),
        ];
      }
      if (e.espelho < s.espelhoMin - 0.001) {
        return [
          problema(ESCADA_ESPELHO, pav, {
            nivel: 'observacao',
            elementoIds: [e.id],
            ambienteIds: [e.ambienteBaseId].filter((x): x is string => !!x),
            mensagem: `${rotulo(pav, e, ctx.planta.pavimentos)}: espelho de ${num(e.espelho * 100, 1)} cm, abaixo dos ${num(s.espelhoMin * 100, 1)} cm do perfil: degrau muito baixo é fácil de tropeçar e gasta comprimento à toa.`,
            sugestao: 'Reduzir o número de degraus.',
            medido: e.espelho,
            recomendado: s.espelhoMin,
          }),
        ];
      }
      return [];
    });
  },
};

export const ESCADA_PISO: Regra = {
  id: 'vert.escada_piso',
  familia: 'verticais',
  titulo: 'Piso do degrau',
  nivelPadrao: 'importante',
  aplica: aplicaEscada,
  verifica(ctx) {
    const s = ctx.perfil.escada;
    return escadas(ctx).flatMap(({ pav, e }) => {
      if (e.piso >= s.pisoMin - 0.001) return [];
      return [
        problema(ESCADA_PISO, pav, {
          nivel: e.piso < s.pisoMin - s.faltaGravePiso ? 'grave' : 'importante',
          elementoIds: [e.id],
          ambienteIds: [e.ambienteBaseId].filter((x): x is string => !!x),
          mensagem: `${rotulo(pav, e, ctx.planta.pavimentos)}: piso de ${num(e.piso * 100, 1)} cm, abaixo dos ${num(s.pisoMin * 100, 1)} cm do perfil: o pé não apoia inteiro.`,
          sugestao: 'Alongar o lance ou usar mais lances/patamar para ganhar piso.',
          medido: e.piso,
          recomendado: s.pisoMin,
        }),
      ];
    });
  },
};

export const ESCADA_LARGURA: Regra = {
  id: 'vert.escada_largura',
  familia: 'verticais',
  titulo: 'Largura da escada',
  nivelPadrao: 'importante',
  aplica: aplicaEscada,
  verifica(ctx) {
    const s = ctx.perfil.escada;
    return escadas(ctx).flatMap(({ pav, e }) => {
      if (e.largura <= 0 || e.largura >= s.larguraMin - 0.005) return [];
      return [
        problema(ESCADA_LARGURA, pav, {
          nivel: e.largura < s.larguraGrave ? 'grave' : 'importante',
          elementoIds: [e.id],
          ambienteIds: [e.ambienteBaseId].filter((x): x is string => !!x),
          mensagem: `${rotulo(pav, e, ctx.planta.pavimentos)}: largura de ${m1(e.largura)}, abaixo dos ${m1(s.larguraMin)} do perfil: dois adultos não se cruzam e a mobília não sobe.`,
          sugestao: `Alargar o lance em ao menos ${m1(s.larguraMin - e.largura)}.`,
          medido: e.largura,
          recomendado: s.larguraMin,
        }),
      ];
    });
  },
};

const temAmbientes = (p: PavimentoAnalisavel): boolean => p.ambientes.length > 0;

/** Pares de pavimentos consecutivos (com ambientes) de baixo para cima. */
function pares(pavs: PavimentoAnalisavel[]): Array<[PavimentoAnalisavel, PavimentoAnalisavel]> {
  const com = pavs.filter(temAmbientes);
  return com.slice(1).map((c, i) => [com[i]!, c]);
}

const SOB_EXTERNO = new Set(['garagem', 'varanda']);
const SOB_HABITAVEL = new Set(['quarto', 'sala', 'jantar', 'escritorio', 'closet']);

/** Maior ambiente do pavimento de baixo sob o retângulo envolvente do ambiente de cima. */
function ambienteEmbaixo(baixo: PavimentoAnalisavel, u: Ambiente): Ambiente | undefined {
  const bu = boxOf(u.poligono[0]!);
  let melhor: { a: Ambiente; area: number } | undefined;
  for (const a of baixo.ambientes) {
    const b = boxOf(a.poligono[0]!);
    const w = Math.min(bu.maxX, b.maxX) - Math.max(bu.minX, b.minX);
    const h = Math.min(bu.maxY, b.maxY) - Math.max(bu.minY, b.minY);
    if (w > 0 && h > 0 && (!melhor || w * h > melhor.area)) melhor = { a, area: w * h };
  }
  return melhor?.a;
}

export const PRUMADA: Regra = {
  id: 'vert.prumada',
  familia: 'verticais',
  titulo: 'Áreas molhadas desalinhadas entre pavimentos',
  nivelPadrao: 'observacao',
  aplica: (c) => pares(c.planta.pavimentos).length > 0 && c.planta.pavimentos.some((p) => p.ambientes.some((a) => a.umido)),
  verifica(ctx) {
    const out: ProblemaCritico[] = [];
    // o pavimento mais baixo não entra como "de cima": só os que têm outro pavimento embaixo
    for (const [baixo, alto] of pares(ctx.planta.pavimentos)) {
      const molhadasBaixo = baixo.ambientes.filter((a) => a.umido);
      for (const u of alto.ambientes.filter((a) => a.umido)) {
        const bu = boxOf(u.poligono[0]!);
        const areaBox = (bu.maxX - bu.minX) * (bu.maxY - bu.minY);
        let cobre = 0;
        for (const m of molhadasBaixo) {
          const bm = boxOf(m.poligono[0]!);
          const w = Math.min(bu.maxX, bm.maxX) - Math.max(bu.minX, bm.minX);
          const h = Math.min(bu.maxY, bm.maxY) - Math.max(bu.minY, bm.minY);
          if (w > 0 && h > 0) cobre += w * h;
        }
        const cobertura = areaBox > 0 ? Math.min(1, cobre / areaBox) : 1;
        if (cobertura >= ctx.perfil.prumada.coberturaMin) continue;
        const sob = ambienteEmbaixo(baixo, u);
        const ext = !sob || SOB_EXTERNO.has(sob.uso);
        const cruza = !!sob && SOB_HABITAVEL.has(sob.uso);
        const onde = sob ? `embaixo: ${nomeDe(sob)}` : 'embaixo não há ambiente fechado';
        const quanto = cobertura < 0.05 ? 'não fica sobre área molhada' : `fica só ${num(cobertura * 100, 0)} % sobre área molhada`;
        const fim = ext
          ? 'a tubulação pode correr aparente sob a laje; confirmar o caminho'
          : cruza
            ? 'exige desvio de tubulação pelo forro de um ambiente de permanência, com risco de vazamento e ruído'
            : 'exige desvio de tubulação';
        out.push(
          problema(PRUMADA, alto, {
            nivel: cruza ? 'importante' : 'observacao',
            ambienteIds: [u.id, ...(sob ? [sob.id] : [])],
            mensagem: `${nomeDe(u)} ${quanto} do pavimento de baixo (${onde}); ${fim}.`,
            sugestao: ext ? 'Prever o caminho da tubulação (forro rebaixado, shaft ou trecho aparente) e a manutenção.' : 'Alinhar as áreas molhadas entre pavimentos, ou prever shaft/forro rebaixado para as tubulações.',
            medido: cobertura,
            recomendado: ctx.perfil.prumada.coberturaMin,
          }),
        );
      }
    }
    return out;
  },
};

export const BANHO_NO_PAVIMENTO: Regra = {
  id: 'vert.banho_pavimento',
  familia: 'verticais',
  titulo: 'Pavimento com quartos e sem banho',
  nivelPadrao: 'importante',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.some((a) => a.uso === 'quarto')),
  verifica(ctx) {
    const com = ctx.planta.pavimentos.filter(temAmbientes);
    return com.flatMap((pav, i) => {
      const quartos = pav.ambientes.filter((a) => a.uso === 'quarto');
      if (quartos.length === 0 || pav.ambientes.some((a) => a.uso === 'banho' || a.uso === 'lavabo')) return [];
      const unico = com.length === 1;
      return [
        problema(BANHO_NO_PAVIMENTO, pav, {
          nivel: unico || i === 0 ? 'grave' : 'importante',
          ambienteIds: quartos.map((q) => q.id),
          mensagem: `${pav.nome} tem ${quartos.length} quarto(s) e nenhum banho: ${unico ? 'a casa não tem sanitário' : 'é preciso mudar de pavimento para usar o banho'}.`,
          sugestao: 'Prever ao menos um banho no pavimento dos quartos, de preferência alinhado à prumada de baixo.',
        }),
      ];
    });
  },
};

export const SEM_ESCADA: Regra = {
  id: 'vert.sem_ligacao',
  familia: 'verticais',
  titulo: 'Pavimentos sem ligação vertical',
  nivelPadrao: 'grave',
  aplica: (c) => pares(c.planta.pavimentos).length > 0,
  verifica(ctx) {
    const out: ProblemaCritico[] = [];
    for (const [baixo, alto] of pares(ctx.planta.pavimentos)) {
      const liga = ctx.planta.ligacoes.some((l) => {
        const de = ctx.planta.pavimentos.find((p) => p.id === l.deId);
        const para = ctx.planta.pavimentos.find((p) => p.id === l.paraId);
        return !!de && !!para && de.elevacao <= baixo.elevacao + 1e-6 && para.elevacao >= alto.elevacao - 1e-6;
      });
      if (liga) continue;
      out.push(
        problema(SEM_ESCADA, alto, {
          ambienteIds: [],
          mensagem: `${alto.nome} tem ambientes e não há escada ou rampa ligando-o a ${baixo.nome}.`,
          sugestao: 'Incluir escada (ou rampa) entre os dois pavimentos.',
        }),
      );
    }
    return out;
  },
};

export const REGRAS_VERTICAIS: Regra[] = [ESCADA_CONFORTO, ESCADA_ESPELHO, ESCADA_PISO, ESCADA_LARGURA, PRUMADA, BANHO_NO_PAVIMENTO, SEM_ESCADA];
