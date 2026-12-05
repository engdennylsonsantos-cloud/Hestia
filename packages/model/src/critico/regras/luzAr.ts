import { boxOf, pointInPolygon } from '@hestia/geom';
import type { AberturaAnalisavel, Ambiente, PavimentoAnalisavel, Regra } from '../tipos.ts';
import { m1, m2, nomeDe, num, pct, porPavimento, problema, vizinhos } from './util.ts';

export const PERMANENCIA = new Set(['quarto', 'sala', 'jantar', 'escritorio', 'cozinha']);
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
          if (emprestimo(pav, a, ctx.perfil.luzAr.larguraEmprestimo)) return []; // tratado por luz.iluminacao_indireta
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

export const ILUMINACAO_INDIRETA: Regra = {
  id: 'luz.iluminacao_indireta',
  familia: 'luz_ar',
  titulo: 'Ambiente iluminado só por abertura para outro ambiente',
  nivelPadrao: 'importante',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.some((a) => PERMANENCIA.has(a.uso) && !a.temJanelaExterior)),
  verifica(ctx) {
    return porPavimento(ctx, (pav) =>
      pav.ambientes.flatMap((a) => {
        if (!PERMANENCIA.has(a.uso) || a.temJanelaExterior) return [];
        const emp = emprestimo(pav, a, ctx.perfil.luzAr.larguraEmprestimo);
        if (!emp) return [];
        return [
          problema(ILUMINACAO_INDIRETA, pav, {
            ambienteIds: [a.id, emp.id],
            mensagem: `${nomeDe(a)} (${m2(a.area)}) não tem janela para o exterior: a luz e o ar vêm só da abertura para ${nomeDe(emp)}. Iluminação indireta: fica escuro e abafado quando a abertura é fechada ou o vizinho é usado.`,
            sugestao: 'Abrir ao menos uma janela própria para o exterior, ou garantir que a abertura para o ambiente vizinho nunca seja fechada.',
          }),
        ];
      }),
    );
  },
};

/** Janelas (e portas envidraçadas) que dão para o exterior a partir do ambiente. */
const aberturasDeLuz = (pav: PavimentoAnalisavel, a: Ambiente): AberturaAnalisavel[] =>
  pav.aberturas.filter((o) => o.paraExterior && o.ambienteInterno === a.id && o.normalExterior && (o.tipo === 'janela' || o.fatorVentilacao > 0));

export const PROFUNDIDADE_LUZ: Regra = {
  id: 'luz.profundidade',
  familia: 'luz_ar',
  titulo: 'Ambiente profundo demais para a altura das janelas',
  nivelPadrao: 'observacao',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.some((a) => PERMANENCIA.has(a.uso) && a.temJanelaExterior)),
  verifica(ctx) {
    const l = ctx.perfil.luzAr;
    return porPavimento(ctx, (pav) =>
      pav.ambientes.flatMap((a) => {
        if (!PERMANENCIA.has(a.uso) || !a.temJanelaExterior) return [];
        const luzes = aberturasDeLuz(pav, a).map((o) => ({
          o,
          dentro: { x: -o.normalExterior!.x, y: -o.normalExterior!.y },
          // topo da abertura mais alta da mesma fachada
          topo: Math.max(...aberturasDeLuz(pav, a).filter((q) => q.paredeId === o.paredeId).map((q) => q.peitoril + q.altura)),
        })).filter((x) => x.topo > 0);
        if (luzes.length === 0) return [];
        // para cada ponto do piso, a razão entre a distância à janela mais favorável e a altura do seu topo; vale o ponto mais escuro
        const bx = boxOf(a.poligono[0]!);
        const N = 18;
        let melhor: { razao: number; prof: number; topo: number; aberturaId: string } | null = null;
        const candidatos = [...a.poligono[0]!];
        for (let i = 0; i < N; i++) {
          for (let j = 0; j < N; j++) {
            const pt = { x: bx.minX + ((bx.maxX - bx.minX) * (i + 0.5)) / N, y: bx.minY + ((bx.maxY - bx.minY) * (j + 0.5)) / N };
            if (pointInPolygon(pt, a.poligono)) candidatos.push(pt);
          }
        }
        for (const pt of candidatos) {
          let mel: { razao: number; prof: number; topo: number; aberturaId: string } | null = null;
          for (const x of luzes) {
            const d = Math.max(0, (pt.x - x.o.centro.x) * x.dentro.x + (pt.y - x.o.centro.y) * x.dentro.y);
            const r = d / x.topo;
            if (!mel || r < mel.razao) mel = { razao: r, prof: d, topo: x.topo, aberturaId: x.o.id };
          }
          if (mel && (!melhor || mel.razao > melhor.razao)) melhor = mel;
        }
        if (!melhor || melhor.razao <= l.profundidadeMax + 1e-6) return [];
        return [
          problema(PROFUNDIDADE_LUZ, pav, {
            nivel: melhor.razao > l.profundidadeImportante ? 'importante' : 'observacao',
            ambienteIds: [a.id],
            elementoIds: [melhor.aberturaId],
            mensagem: `${nomeDe(a)}: ${m1(melhor.prof)} de profundidade a partir da janela, ${num(melhor.razao, 1)} vezes a altura do topo da janela (${m1(melhor.topo)}); a luz natural não chega ao fundo do ambiente (o perfil recomenda até ${num(l.profundidadeMax, 1)} vezes).`,
            sugestao: 'Aumentar a altura das janelas, abrir janela também numa parede lateral ou oposta, ou reduzir a profundidade do ambiente.',
            medido: melhor.razao,
            recomendado: l.profundidadeMax,
          }),
        ];
      }),
    );
  },
};

export const REGRAS_LUZ_AR: Regra[] = [SEM_JANELA, ILUMINACAO_INDIRETA, RAZAO_JANELA, PROFUNDIDADE_LUZ];
