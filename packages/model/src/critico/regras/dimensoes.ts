import type { Regra } from '../tipos.ts';
import { ehPermanencia } from '../uso.ts';
import { m1, m2, nomeDe, num, porPavimento, problema } from './util.ts';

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
            mensagem: `${nomeDe(a)}: área de ${m2(a.area)}, abaixo dos ${m2(min.area)} recomendados para ${a.principal ? 'quarto principal' : a.uso} no perfil.`,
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
            mensagem: `${nomeDe(a)}: largura útil de ${m1(a.larguraUtil)}, abaixo dos ${m1(min.menorDimensao)} recomendados para ${a.principal ? 'quarto principal' : a.uso}.`,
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

export const REGRAS_DIMENSOES: Regra[] = [AREA_MINIMA, MENOR_DIMENSAO, PROPORCAO, PE_DIREITO, USO_INDEFINIDO];
