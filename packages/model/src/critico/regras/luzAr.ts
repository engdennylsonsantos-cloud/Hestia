import type { Ambiente, PavimentoAnalisavel, Regra } from '../tipos.ts';
import { m2, nomeDe, pct, porPavimento, problema, vizinhos } from './util.ts';

const PERMANENCIA = new Set(['quarto', 'sala', 'jantar', 'escritorio', 'cozinha']);
const TRANSITORIO = new Set(['banho', 'lavabo', 'servico']);

/** Ambiente vizinho, aberto em passagem larga, que tem janela para o exterior: luz e ar por empréstimo. */
function emprestimo(pav: PavimentoAnalisavel, a: Ambiente, larguraMin: number): Ambiente | null {
  for (const v of vizinhos(pav, a.id)) {
    if (v.outro === 'exterior' || v.via === 'porta' || v.largura < larguraMin) continue;
    const o = pav.ambientes.find((x) => x.id === v.outro);
    if (o && o.temJanelaExterior && o.uso !== 'circulacao') return o;
  }
  return null;
}

export const SEM_JANELA: Regra = {
  id: 'luz.sem_janela',
  familia: 'luz_ar',
  titulo: 'Ambiente sem janela para o exterior',
  nivelPadrao: 'grave',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.length > 0),
  verifica(ctx) {
    return porPavimento(ctx, (pav) =>
      pav.ambientes.flatMap((a) => {
        if (a.temJanelaExterior) return [];
        if (PERMANENCIA.has(a.uso)) {
          const emp = emprestimo(pav, a, ctx.perfil.luzAr.larguraEmprestimo);
          if (emp) {
            return [
              problema(SEM_JANELA, pav, {
                nivel: 'importante',
                ambienteIds: [a.id, emp.id],
                mensagem: `${nomeDe(a)} não tem janela própria para o exterior; depende da luz e da ventilação de ${nomeDe(emp)}, por abertura larga.`,
                sugestao: 'Abrir uma janela própria ou garantir que a abertura para o ambiente vizinho nunca seja fechada.',
              }),
            ];
          }
          return [
            problema(SEM_JANELA, pav, {
              ambienteIds: [a.id],
              mensagem: `${nomeDe(a)} (${m2(a.area)}) é ambiente de permanência e não tem nenhuma janela para o exterior: sem luz natural nem ventilação.`,
              sugestao: 'Levar o ambiente a uma fachada ou a um poço de luz com janela, ou mudar o uso para ambiente transitório.',
            }),
          ];
        }
        if (a.uso === 'servico') {
          return [
            problema(SEM_JANELA, pav, {
              nivel: 'importante',
              ambienteIds: [a.id],
              mensagem: `${nomeDe(a)} não tem janela para o exterior: umidade e odores sem saída natural.`,
              sugestao: 'Abrir janela para fachada ou poço de ventilação.',
            }),
          ];
        }
        if (a.uso === 'banho' || a.uso === 'lavabo') {
          return [
            problema(SEM_JANELA, pav, {
              nivel: 'observacao',
              ambienteIds: [a.id],
              mensagem: `${nomeDe(a)} não tem janela para o exterior; depende de exaustão mecânica.`,
              sugestao: 'Prever janela alta ou, não sendo possível, exaustão mecânica dimensionada e com duto independente.',
            }),
          ];
        }
        return [];
      }),
    );
  },
};

export const RAZAO_JANELA: Regra = {
  id: 'luz.razao_janela',
  familia: 'luz_ar',
  titulo: 'Área de janela sobre a área de piso',
  nivelPadrao: 'observacao',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.length > 0),
  verifica(ctx) {
    const l = ctx.perfil.luzAr;
    return porPavimento(ctx, (pav) =>
      pav.ambientes.flatMap((a) => {
        const perm = PERMANENCIA.has(a.uso);
        if (!perm && !TRANSITORIO.has(a.uso)) return [];
        if (!a.temJanelaExterior) return []; // já tratado por luz.sem_janela
        const min = perm ? l.razaoPermanencia : l.razaoTransitorio;
        const r = a.areaJanelas / a.area;
        if (r >= min - 0.0005) return [];
        return [
          problema(RAZAO_JANELA, pav, {
            nivel: r < min * l.fracaoImportante ? 'importante' : 'observacao',
            ambienteIds: [a.id],
            mensagem: `${nomeDe(a)}: janelas de ${m2(a.areaJanelas)} para ${m2(a.area)} de piso (${pct(r)}); o perfil recomenda ao menos ${pct(min)} para ${perm ? 'ambiente de permanência' : 'ambiente transitório'}.`,
            sugestao: `Aumentar a área de janela em ao menos ${m2(min * a.area - a.areaJanelas)}.`,
            medido: r,
            recomendado: min,
          }),
        ];
      }),
    );
  },
};

export const REGRAS_LUZ_AR: Regra[] = [SEM_JANELA, RAZAO_JANELA];
