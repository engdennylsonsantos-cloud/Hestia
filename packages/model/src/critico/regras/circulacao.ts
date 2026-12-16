import type { Ambiente, Regra } from '../tipos.ts';
import { m1, m2, nomeDe, pct, porPavimento, problema } from './util.ts';

export const RAZAO_CIRCULACAO: Regra = {
  id: 'circ.razao',
  familia: 'circulacao',
  titulo: 'Proporção de área de circulação',
  nivelPadrao: 'observacao',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.length >= 3),
  verifica(ctx) {
    const c = ctx.perfil.circulacao;
    return porPavimento(ctx, (pav) => {
      // o hall e a circulação comuns do edifício não entram na conta das unidades
      const comum = pav.ambientes.filter((a) => a.comum).reduce((t, a) => t + a.area, 0);
      const comumCirc = pav.ambientes.filter((a) => a.comum && a.zona === 'circulacao').reduce((t, a) => t + a.area, 0);
      const total = pav.areaAmbientes - comum;
      const circ = pav.areaCirculacao - comumCirc;
      if (pav.ambientes.length < 3 || total <= 0) return [];
      const r = circ / total;
      if (r <= c.razaoMax) return [];
      return [
        problema(RAZAO_CIRCULACAO, pav, {
          nivel: r > c.razaoMax * c.excessoImportante ? 'importante' : 'observacao',
          ambienteIds: pav.ambientes.filter((a) => a.zona === 'circulacao' && !a.comum).map((a) => a.id),
          mensagem: `A circulação ocupa ${m2(circ)} de ${m2(total)} (${pct(r)}), acima dos ${pct(c.razaoMax)} do perfil: área que não rende uso.`,
          sugestao: 'Encurtar corredores, integrar o hall a um ambiente ou reorganizar as portas para acessar os ambientes por menos percurso.',
          medido: r,
          recomendado: c.razaoMax,
        }),
      ];
    });
  },
};

export const CORREDOR_ESTREITO: Regra = {
  id: 'circ.corredor_estreito',
  familia: 'circulacao',
  titulo: 'Corredor mais estreito que o recomendado',
  nivelPadrao: 'importante',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.some((a) => a.uso === 'circulacao')),
  verifica(ctx) {
    const c = ctx.perfil.circulacao;
    return porPavimento(ctx, (pav) =>
      pav.ambientes.flatMap((a: Ambiente) => {
        if (a.uso !== 'circulacao' || a.larguraUtil <= 0) return [];
        if (a.comprimento / Math.max(a.larguraUtil, 0.01) < c.corredorProporcao) return []; // hall/vestíbulo, não corredor
        if (a.larguraUtil >= c.corredorMin - 0.01) return [];
        return [
          problema(CORREDOR_ESTREITO, pav, {
            nivel: a.larguraUtil < c.corredorGrave ? 'grave' : 'importante',
            ambienteIds: [a.id],
            mensagem: `${nomeDe(a)}: corredor com ${m1(a.larguraUtil)} de largura útil e ${m1(a.comprimento)} de extensão; o perfil recomenda ao menos ${m1(c.corredorMin)}.`,
            sugestao: 'Alargar o corredor, recuar as paredes ou encurtá-lo; porta e móvel não passam bem em corredor apertado.',
            medido: a.larguraUtil,
            recomendado: c.corredorMin,
          }),
        ];
      }),
    );
  },
};

const USOS_LEVES = new Set(['banho', 'lavabo', 'closet', 'servico', 'despensa']);

export const PORTA_ESTREITA: Regra = {
  id: 'circ.porta_estreita',
  familia: 'circulacao',
  titulo: 'Porta com vão menor que o recomendado',
  nivelPadrao: 'observacao',
  aplica: (c) => c.planta.pavimentos.some((p) => p.aberturas.some((a) => a.tipo === 'porta')),
  verifica(ctx) {
    const c = ctx.perfil.circulacao;
    const entrada = ctx.planta.entradaPrincipal?.aberturaId;
    return porPavimento(ctx, (pav) => {
      const out = [];
      for (const ab of pav.aberturas) {
        if (ab.tipo !== 'porta' || ab.plano === 'garage') continue;
        const ids = [ab.esquerda, ab.direita].flatMap((l) => (l.tipo === 'ambiente' ? [l.ambienteId!] : []));
        if (ids.length === 0) continue;
        const ambs = ids.map((id) => pav.ambientes.find((a) => a.id === id)).filter((a): a is Ambiente => !!a);
        if (ambs.some((a) => a.uso === 'garagem') && ab.paraExterior) continue;
        let min = c.portaInterna;
        let papel = 'porta interna';
        if (ab.id === entrada) {
          min = c.portaEntrada;
          papel = 'porta de entrada';
        } else if (ambs.some((a) => USOS_LEVES.has(a.uso))) {
          min = c.portaUmida;
          papel = 'porta de banho/serviço';
        }
        if (ab.larguraLivre >= min - 0.005) continue;
        const falta = min - ab.larguraLivre;
        out.push(
          problema(PORTA_ESTREITA, pav, {
            nivel: falta >= c.portaFaltaImportante - 1e-6 ? 'importante' : 'observacao',
            ambienteIds: ids,
            elementoIds: [ab.id],
            mensagem: `${papel} (${ambs.map(nomeDe).join(' / ')}) com vão de ${m1(ab.larguraLivre)}; o perfil recomenda ${m1(min)}.`,
            sugestao: `Trocar por porta de ao menos ${m1(min)} de vão.`,
            medido: ab.larguraLivre,
            recomendado: min,
          }),
        );
      }
      return out;
    });
  },
};

export const REGRAS_CIRCULACAO: Regra[] = [RAZAO_CIRCULACAO, CORREDOR_ESTREITO, PORTA_ESTREITA];
