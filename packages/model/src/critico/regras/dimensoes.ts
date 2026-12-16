import type { Ambiente, PavimentoAnalisavel, ProblemaCritico, Regra } from '../tipos.ts';
import { ehPermanencia } from '../uso.ts';
import { m1, m2, nomeDe, num, porPavimento, problema, rotuloUso, unidadesDoPavimento, vizinhos } from './util.ts';

const chaveMinimo = (a: { uso: string; principal: boolean }): string => (a.uso === 'quarto' && a.principal ? 'quartoPrincipal' : a.uso);

export const AREA_MINIMA: Regra = {
  id: 'dim.area_minima',
  familia: 'dimensoes',
  titulo: 'Área mínima por uso',
  nivelPadrao: 'importante',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.length > 0),
  verifica(ctx) {
    return porPavimento(ctx, (pav) =>
      pav.ambientes.flatMap((a) => {
        const min = ctx.perfil.dimensoes.minimos[chaveMinimo(a) as keyof typeof ctx.perfil.dimensoes.minimos];
        if (!min || a.area >= min.area - 0.005) return [];
        const falta = 1 - a.area / min.area;
        return [
          problema(AREA_MINIMA, pav, {
            nivel: falta > ctx.perfil.dimensoes.toleranciaGrave ? 'grave' : falta <= ctx.perfil.dimensoes.toleranciaLeve ? 'observacao' : 'importante',
            ambienteIds: [a.id],
            mensagem: `${nomeDe(a)}: área de ${m2(a.area)}, abaixo dos ${m2(min.area)} recomendados para ${a.principal ? 'quarto principal' : rotuloUso(a.uso)} no perfil.`,
            sugestao: `Ampliar o ambiente em ao menos ${m2(min.area - a.area)} ou reduzir o programa.`,
            medido: a.area,
            recomendado: min.area,
          }),
        ];
      }),
    );
  },
};

export const MENOR_DIMENSAO: Regra = {
  id: 'dim.menor_dimensao',
  familia: 'dimensoes',
  titulo: 'Menor dimensão útil por uso',
  nivelPadrao: 'importante',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.length > 0),
  verifica(ctx) {
    return porPavimento(ctx, (pav) =>
      pav.ambientes.flatMap((a) => {
        const min = ctx.perfil.dimensoes.minimos[chaveMinimo(a) as keyof typeof ctx.perfil.dimensoes.minimos];
        if (!min || a.larguraUtil >= min.menorDimensao - 0.01) return [];
        const falta = 1 - a.larguraUtil / min.menorDimensao;
        return [
          problema(MENOR_DIMENSAO, pav, {
            nivel: falta > ctx.perfil.dimensoes.toleranciaGrave ? 'grave' : falta <= ctx.perfil.dimensoes.toleranciaLeve ? 'observacao' : 'importante',
            ambienteIds: [a.id],
            mensagem: `${nomeDe(a)}: largura útil de ${m1(a.larguraUtil)}, abaixo dos ${m1(min.menorDimensao)} recomendados para ${a.principal ? 'quarto principal' : rotuloUso(a.uso)}.`,
            sugestao: `Alargar o ambiente em ao menos ${m1(min.menorDimensao - a.larguraUtil)} na menor direção.`,
            medido: a.larguraUtil,
            recomendado: min.menorDimensao,
          }),
        ];
      }),
    );
  },
};

const USOS_PROPORCAO = new Set(['quarto', 'sala', 'jantar', 'escritorio']);

export const PROPORCAO: Regra = {
  id: 'dim.proporcao',
  familia: 'dimensoes',
  titulo: 'Proporção do ambiente de permanência',
  nivelPadrao: 'importante',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.some((a) => USOS_PROPORCAO.has(a.uso))),
  verifica(ctx) {
    const d = ctx.perfil.dimensoes;
    return porPavimento(ctx, (pav) =>
      pav.ambientes.flatMap((a) => {
        if (!USOS_PROPORCAO.has(a.uso) || a.proporcao <= d.proporcaoMax) return [];
        return [
          problema(PROPORCAO, pav, {
            nivel: a.proporcao > d.proporcaoGrave ? 'grave' : 'importante',
            ambienteIds: [a.id],
            mensagem: `${nomeDe(a)}: proporção de ${num(a.proporcao, 1)}:1 (${m1(a.comprimento)} × ${m1(a.largura)}), acima de ${num(d.proporcaoMax, 1)}:1. Ambiente alongado, de mobiliário e uso difíceis.`,
            sugestao: 'Redividir o ambiente ou deslocar paredes para aproximar o formato de um retângulo mais compacto.',
            medido: a.proporcao,
            recomendado: d.proporcaoMax,
          }),
        ];
      }),
    );
  },
};

export const PE_DIREITO: Regra = {
  id: 'dim.pe_direito',
  familia: 'dimensoes',
  titulo: 'Pé-direito',
  nivelPadrao: 'importante',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.length > 0),
  verifica(ctx) {
    const d = ctx.perfil.dimensoes;
    return porPavimento(ctx, (pav) =>
      pav.ambientes.flatMap((a) => {
        if (a.uso === 'garagem' || a.uso === 'escada') return [];
        const perm = ehPermanencia(a.uso);
        const min = perm ? d.peDireitoPermanencia : d.peDireitoTransitorio;
        if (a.peDireito >= min - 0.005) return [];
        return [
          problema(PE_DIREITO, pav, {
            nivel: perm ? 'importante' : 'observacao',
            ambienteIds: [a.id],
            mensagem: `${nomeDe(a)}: pé-direito de ${m1(a.peDireito)}, abaixo dos ${m1(min)} do perfil.`,
            sugestao: 'Aumentar o pé-direito (altura da laje ou do forro) ou rever o rebaixo.',
            medido: a.peDireito,
            recomendado: min,
          }),
        ];
      }),
    );
  },
};

export const USO_INDEFINIDO: Regra = {
  id: 'dim.uso_indefinido',
  familia: 'dimensoes',
  titulo: 'Ambiente sem uso reconhecível',
  nivelPadrao: 'observacao',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.some((a) => a.usoIndefinido)),
  verifica(ctx) {
    return porPavimento(ctx, (pav) =>
      pav.ambientes
        .filter((a) => a.usoIndefinido)
        .map((a) =>
          problema(USO_INDEFINIDO, pav, {
            ambienteIds: [a.id],
            mensagem: `${nomeDe(a)} (${m2(a.area)}): uso não identificado pelo nome nem pela categoria; as regras de uso não foram aplicadas a ele.`,
            sugestao: 'Nomear o ambiente (ex.: Quarto, Sala, Banho) ou atribuir uma categoria.',
          }),
        ),
    );
  },
};

export const HIERARQUIA_AREAS: Regra = {
  id: 'dim.hierarquia_areas',
  familia: 'dimensoes',
  titulo: 'Hierarquia de áreas do programa',
  nivelPadrao: 'observacao',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.some((a) => a.uso === 'quarto' && a.principal)),
  verifica(ctx) {
    const folga = 1 + ctx.perfil.dimensoes.hierarquiaFolga;
    const out: ProblemaCritico[] = [];
    // grupo = unidade de cada pavimento quando há circulação comum; senão, a casa inteira
    const temComum = ctx.planta.pavimentos.some((p) => p.ambientes.some((a) => a.comum));
    const grupos: Array<{ pav: PavimentoAnalisavel; ambientes: Ambiente[] }> = [];
    if (temComum) {
      for (const pav of ctx.planta.pavimentos) for (const u of unidadesDoPavimento(pav)) grupos.push({ pav, ambientes: u });
    } else {
      const pavs = ctx.planta.pavimentos.filter((p) => p.ambientes.length > 0);
      if (pavs.length > 0) grupos.push({ pav: pavs[pavs.length - 1]!, ambientes: pavs.flatMap((p) => p.ambientes) });
    }
    for (const g of grupos) {
      const principais = g.ambientes.filter((a) => a.uso === 'quarto' && a.principal);
      if (principais.length === 0) continue;
      const master = principais.reduce((m, a) => (a.area > m.area ? a : m));
      const pavDe = (a: Ambiente): PavimentoAnalisavel => ctx.planta.pavimentos.find((p) => p.id === a.pavimentoId) ?? g.pav;
      for (const o of g.ambientes) {
        if (o.id === master.id || o.principal) continue;
        const ehQuarto = o.uso === 'quarto';
        if (!ehQuarto && o.uso !== 'escritorio') continue;
        if (o.area <= master.area * folga) continue;
        out.push(
          problema(HIERARQUIA_AREAS, pavDe(o), {
            ambienteIds: [o.id, master.id],
            mensagem: ehQuarto
              ? `${nomeDe(o)} (${m2(o.area)}) é maior que a suíte principal, ${nomeDe(master)} (${m2(master.area)}): a hierarquia do programa fica invertida.`
              : `${nomeDe(o)} (${m2(o.area)}) é maior que a suíte principal, ${nomeDe(master)} (${m2(master.area)}): o programa dá mais área ao trabalho que ao repouso principal.`,
            sugestao: `Ampliar a suíte principal para ao menos ${m2(o.area)} ou reduzir ${nomeDe(o)}, de modo que a suíte principal seja o maior ambiente íntimo.`,
            medido: master.area,
            recomendado: o.area,
          }),
        );
      }
    }
    return out;
  },
};

const TRANSITORIOS = new Set(['banho', 'lavabo', 'servico', 'despensa', 'closet']);
const arred2 = (v: number): number => Math.round(v * 100) / 100;
/** Só aponta excesso que um arquiteto apontaria: ao menos 20 % acima do limite e ao menos 2 metros quadrados a mais. */
const EXCESSO_RELATIVO = 1.2;
const EXCESSO_ABSOLUTO = 2;
const excede = (area: number, limite: number): boolean => area >= limite * EXCESSO_RELATIVO && area - limite >= EXCESSO_ABSOLUTO;

/** Para cada ambiente, quantos ambientes de permanência há no conjunto que se liga a ele por portas e vãos (sem contar o exterior nem a escada). */
function grupoLigado(pav: PavimentoAnalisavel): Map<string, number> {
  const pai = new Map<string, string>(pav.ambientes.map((a) => [a.id, a.id]));
  const raiz = (x: string): string => {
    let r = x;
    while (pai.get(r) !== r) r = pai.get(r)!;
    return r;
  };
  for (const c of pav.conexoes) {
    if (c.b === 'exterior' || c.via === 'escada' || !pai.has(c.a) || !pai.has(c.b)) continue;
    pai.set(raiz(c.a), raiz(c.b));
  }
  const n = new Map<string, number>();
  for (const a of pav.ambientes) if (ehPermanencia(a.uso)) n.set(raiz(a.id), (n.get(raiz(a.id)) ?? 0) + 1);
  return new Map(pav.ambientes.map((a) => [a.id, n.get(raiz(a.id)) ?? 0]));
}

export const AREA_EXCESSIVA: Regra = {
  id: 'dim.area_excessiva',
  familia: 'dimensoes',
  titulo: 'Ambiente com área muito acima do usual para o uso',
  nivelPadrao: 'observacao',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.length > 0),
  verifica(ctx) {
    const { transitorio, permanencia, circulacaoFracao, circulacaoMinima } = ctx.perfil.dimensoes.excesso;
    return porPavimento(ctx, (pav) => {
      const out: ProblemaCritico[] = [];
      // casa de um cômodo só ou sala única: não há "outro ambiente" para comparar, a área não é desproporcional
      if (pav.ambientes.filter((x) => ehPermanencia(x.uso)).length <= 2) return out;
      const grupo = grupoLigado(pav);
      for (const a of pav.ambientes) {
        if ((grupo.get(a.id) ?? 3) <= 2) continue;
        const min = ctx.perfil.dimensoes.minimos[chaveMinimo(a) as keyof typeof ctx.perfil.dimensoes.minimos];
        const fator = TRANSITORIOS.has(a.uso) ? transitorio : permanencia;
        const limite = min ? min.area * fator : Infinity;
        // banho ou lavabo maior que o quarto que ele atende
        const quarto = TRANSITORIOS.has(a.uso) && (a.uso === 'banho' || a.uso === 'lavabo')
          ? vizinhos(pav, a.id).flatMap((v) => (v.outro === 'exterior' || v.via === 'escada' ? [] : [pav.ambientes.find((x) => x.id === v.outro)])).filter((x): x is Ambiente => !!x && x.uso === 'quarto' && x.area < a.area).sort((x, y) => x.area - y.area)[0]
          : undefined;
        if (min && excede(a.area, limite)) {
          const alvo = arred2(limite);
          out.push(
            problema(AREA_EXCESSIVA, pav, {
              ambienteIds: quarto ? [a.id, quarto.id] : [a.id],
              medido: a.area,
              recomendado: alvo,
              mensagem: `${nomeDe(a)} tem ${m2(a.area)}, ${num(a.area / min.area, 1)} vezes os ${m2(min.area)} recomendados para ${rotuloUso(a.uso)} no perfil (o perfil estranha acima de ${num(fator, 1)} vezes, ${m2(limite)})${quarto ? `, e é maior que ${nomeDe(quarto)}, que ele atende (${m2(quarto.area)})` : ''}: área desproporcional ao uso.`,
              sugestao: `Redistribuir: reduzir ${nomeDe(a)} para cerca de ${m2(alvo)} e passar os ${m2(a.area - alvo)} restantes a ambientes de permanência que estão no mínimo, ou subdividir em ambientes com uso próprio.`,
              sugestaoEstruturada: { acao: 'redistribuir_area', elementoId: a.id, parametros: { excesso: arred2(a.area - alvo), alvo } },
            }),
          );
        } else if (quarto && excede(a.area, quarto.area)) {
          out.push(
            problema(AREA_EXCESSIVA, pav, {
              ambienteIds: [a.id, quarto.id],
              medido: a.area,
              recomendado: quarto.area,
              mensagem: `${nomeDe(a)} (${m2(a.area)}) é maior que ${nomeDe(quarto)} (${m2(quarto.area)}), o quarto que ele atende: o programa dá mais área ao banho que ao repouso.`,
              sugestao: `Redistribuir: reduzir ${nomeDe(a)} para menos que ${m2(quarto.area)} e passar a diferença ao quarto.`,
              sugestaoEstruturada: { acao: 'redistribuir_area', elementoId: a.id, parametros: { excesso: arred2(a.area - quarto.area), alvo: arred2(quarto.area) } },
            }),
          );
        }
        if (a.zona === 'circulacao' && !a.comum && a.uso !== 'escada') {
          const lim = Math.max(circulacaoMinima, circulacaoFracao * pav.areaAmbientes);
          if (excede(a.area, lim)) {
            out.push(
              problema(AREA_EXCESSIVA, pav, {
                ambienteIds: [a.id],
                medido: a.area,
                recomendado: arred2(lim),
                mensagem: `${nomeDe(a)} (circulação) tem ${m2(a.area)}, mais que ${m2(lim)} (${num(circulacaoFracao * 100, 0)} % da área do pavimento, no mínimo ${m2(circulacaoMinima)}): área de passagem desproporcional, que não rende uso.`,
                sugestao: `Redistribuir: reduzir ${nomeDe(a)} para cerca de ${m2(lim)} e ceder a diferença aos ambientes que dão para ele, ou dar a ele um uso (estar, escritório).`,
                sugestaoEstruturada: { acao: 'redistribuir_area', elementoId: a.id, parametros: { excesso: arred2(a.area - lim), alvo: arred2(lim) } },
              }),
            );
          }
        }
      }
      return out;
    });
  },
};

export const REGRAS_DIMENSOES: Regra[] = [AREA_MINIMA, MENOR_DIMENSAO, PROPORCAO, PE_DIREITO, USO_INDEFINIDO, HIERARQUIA_AREAS, AREA_EXCESSIVA];
