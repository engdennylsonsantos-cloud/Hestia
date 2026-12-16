import { pointInPolygon, type Vec2 } from '@hestia/geom';
import { ambientesDaParede, cardinal, descreveParede } from '../descritor.ts';
import { distanciaAoEixo, eixoDaParede, folgaAoLongo, idsDe, linhasDeEixo, paralelas, type ParedeEixo } from '../geometriaParedes.ts';
import type { PavimentoAnalisavel, ProblemaCritico, Regra } from '../tipos.ts';
import { m1, num, porPavimento, problema } from './util.ts';

const arred = (v: number): number => Math.round(v * 100) / 100;
const eixosDe = (pav: PavimentoAnalisavel): ParedeEixo[] => pav.paredes.flatMap((p) => { const e = eixoDaParede(p); return e && e.comprimento >= 0.3 ? [e] : []; });
const temParedes = (pav: PavimentoAnalisavel): boolean => pav.paredes.length >= 3;

export const RAC_EIXOS: Regra = {
  id: 'rac.eixos_excesso',
  familia: 'racionalidade',
  titulo: 'Planta fragmentada: alinhamentos demais',
  nivelPadrao: 'observacao',
  aplica: (c) => c.planta.pavimentos.some((p) => temParedes(p) && p.ambientes.length >= 4),
  verifica(ctx) {
    const { toleranciaEixo, eixosPorAmbienteMax } = ctx.perfil.racionalidade;
    return porPavimento(ctx, (pav) => {
      if (!temParedes(pav) || pav.ambientes.length < 4) return [];
      const linhas = linhasDeEixo(eixosDe(pav), toleranciaEixo);
      const razao = linhas.length / (pav.ambientes.length + 2);
      if (razao <= eixosPorAmbienteMax) return [];
      // as linhas curtas (menos de 1,5 m de parede) são as primeiras candidatas a se juntar à vizinha
      const curtas = linhas.filter((l) => l.comprimento < 1.5);
      return [
        problema(RAC_EIXOS, pav, {
          elementoIds: curtas.flatMap((l) => idsDe(l.paredes)),
          medido: arred(razao),
          recomendado: eixosPorAmbienteMax,
          mensagem: `A planta tem ${linhas.length} alinhamentos de parede distintos para ${pav.ambientes.length} ambientes (${num(razao, 2)} por ambiente + 2; o perfil recomenda até ${num(eixosPorAmbienteMax, 2)}): planta fragmentada, com muitas linhas que não se continuam.`,
          sugestao: `Reduzir os alinhamentos: levar ${curtas.length > 0 ? 'as paredes curtas' : 'as paredes'} para os eixos das principais (veja os dentes e as interrupções apontados).`,
          sugestaoEstruturada: { acao: 'agrupar_eixos', parametros: { linhas: linhas.length, ambientes: pav.ambientes.length, maximo: Math.floor(eixosPorAmbienteMax * (pav.ambientes.length + 2)) } },
        }),
      ];
    });
  },
};

export const RAC_DENTES: Regra = {
  id: 'rac.dentes',
  familia: 'racionalidade',
  titulo: 'Paredes quase alinhadas (dentes)',
  nivelPadrao: 'importante',
  aplica: (c) => c.planta.pavimentos.some(temParedes),
  verifica(ctx) {
    const { denteMin, denteMax } = ctx.perfil.racionalidade;
    return porPavimento(ctx, (pav) => {
      const e = eixosDe(pav);
      const out: ProblemaCritico[] = [];
      for (let i = 0; i < e.length; i++) {
        for (let j = i + 1; j < e.length; j++) {
          const A = e[i]!;
          const B = e[j]!;
          if (!paralelas(A, B)) continue;
          const dd = Math.abs(A.d - B.d) * Math.sign(A.u.x * B.u.x + A.u.y * B.u.y);
          const dif = Math.abs(dd);
          if (dif < denteMin || dif > denteMax) continue;
          // são "o mesmo muro" quando se encontram ou quase: folga ao longo da direção menor que 1 m
          if (folgaAoLongo(A, B) > 1) continue;
          const [mover, ref] = A.comprimento <= B.comprimento ? [A, B] : [B, A];
          const desloc = (ref.d - mover.d) * Math.sign(mover.n.x * ref.n.x + mover.n.y * ref.n.y);
          const dM = descreveParede(pav, mover.parede);
          const dR = descreveParede(pav, ref.parede);
          out.push(
            problema(RAC_DENTES, pav, {
              elementoIds: [mover.parede.id, ref.parede.id],
              medido: arred(dif),
              recomendado: 0,
              mensagem: `A ${dM} e a ${dR} são paralelas e ficam ${m1(dif, 3)} fora de alinhamento: nem formam uma linha só, nem a diferença parece intencional (dente).`,
              sugestao: `Alinhar a ${dM} com o eixo da ${dR} (deslocar ${m1(Math.abs(desloc), 3)}).`,
              sugestaoEstruturada: { acao: 'alinhar_parede', elementoId: mover.parede.id, parametros: { referenciaId: ref.parede.id, deslocamento: arred(Math.abs(desloc) * 1000) / 1000, nx: arred(mover.n.x * Math.sign(desloc || 1)), ny: arred(mover.n.y * Math.sign(desloc || 1)) } },
            }),
          );
        }
      }
      return out;
    });
  },
};

export const RAC_CONTINUIDADE: Regra = {
  id: 'rac.continuidade',
  familia: 'racionalidade',
  titulo: 'Parede interrompida por um trecho curto, ou fachada com recuos pequenos',
  nivelPadrao: 'observacao',
  aplica: (c) => c.planta.pavimentos.some(temParedes),
  verifica(ctx) {
    const { toleranciaEixo, lacunaContinuidade, recuoPequeno, recuosPequenosMax } = ctx.perfil.racionalidade;
    return porPavimento(ctx, (pav) => {
      const todos = pav.paredes.flatMap((p) => { const e = eixoDaParede(p); return e ? [e] : []; });
      const e = todos.filter((x) => x.comprimento >= 0.3);
      const out: ProblemaCritico[] = [];
      // 1. mesma linha, interrompida por menos que a largura de uma passagem
      for (let i = 0; i < e.length; i++) {
        for (let j = i + 1; j < e.length; j++) {
          const A = e[i]!;
          const B = e[j]!;
          if (!paralelas(A, B) || Math.abs(A.d - B.d) > toleranciaEixo) continue;
          const lacuna = folgaAoLongo(A, B);
          if (lacuna <= 0.02 || lacuna >= lacunaContinuidade) continue;
          // há uma terceira parede cruzando no vão? então é uma junção, não uma interrupção
          const [ant, pos] = A.t1 <= B.t0 ? [A, B] : [B, A];
          const tm = (ant.t1 + pos.t0) / 2;
          const meio = { x: tm * A.u.x + A.d * A.n.x, y: tm * A.u.y + A.d * A.n.y };
          const cruzam = todos.some((c) => !paralelas(A, c) && distanciaAoEixo(meio, c.parede) < c.parede.espessura);
          if (cruzam) continue;
          const dAnt = descreveParede(pav, ant.parede);
          const dPos = descreveParede(pav, pos.parede);
          out.push(
            problema(RAC_CONTINUIDADE, pav, {
              elementoIds: [ant.parede.id, pos.parede.id],
              medido: arred(lacuna),
              recomendado: 0,
              mensagem: `A ${dAnt} e a ${dPos} estão na mesma linha e se interrompem por ${m1(lacuna)}: um trecho curto demais para ser passagem (o perfil trata como passagem a partir de ${m1(lacunaContinuidade)}).`,
              sugestao: `Prolongar a ${dAnt} por ${m1(lacuna)} até a ${dPos}, formando uma só linha.`,
              sugestaoEstruturada: { acao: 'prolongar_parede', elementoId: ant.parede.id, parametros: { referenciaId: pos.parede.id, comprimento: arred(lacuna) } },
            }),
          );
        }
      }
      // 2. fachada com muitos recuos pequenos: paredes curtas que ligam duas paralelas, no contorno externo
      const dentro = (p: Vec2): boolean => pav.ambientes.some((a) => a.poligono[0] && pointInPolygon(p, a.poligono));
      const jogs = todos.filter((x) => x.comprimento < recuoPequeno && x.comprimento > 0.02).filter((j) => {
        const mid = { x: (j.parede.a.x + j.parede.b.x) / 2, y: (j.parede.a.y + j.parede.b.y) / 2 };
        const r = j.parede.espessura / 2 + 0.12;
        const lado = (s: number): boolean => dentro({ x: mid.x + j.n.x * s * r, y: mid.y + j.n.y * s * r });
        return lado(1) !== lado(-1) && todos.filter((o) => o !== j && !paralelas(o, j)).some((o) => distanciaAoEixo(j.parede.a, o.parede) < 0.06 || distanciaAoEixo(j.parede.b, o.parede) < 0.06);
      });
      if (jogs.length > recuosPequenosMax) {
        out.push(
          problema(RAC_CONTINUIDADE, pav, {
            elementoIds: idsDe(jogs),
            medido: jogs.length,
            recomendado: recuosPequenosMax,
            mensagem: `A fachada tem ${jogs.length} recuos ou avanços menores que ${m1(recuoPequeno)} (o perfil tolera até ${recuosPequenosMax}): saliências sem função, que encarecem a obra e picotam a fachada.`,
            sugestao: 'Eliminar os recuos pequenos: levar as duas paredes ao mesmo alinhamento, ou torná-los um recuo de verdade (acima de 0,30 m) com função.',
            sugestaoEstruturada: { acao: 'alinhar_parede', parametros: { recuos: jogs.length, maximo: recuosPequenosMax } },
          }),
        );
      }
      return out;
    });
  },
};

export const RAC_APOIO: Regra = {
  id: 'rac.apoio_pavimentos',
  familia: 'racionalidade',
  titulo: 'Parede de cima sem apoio embaixo',
  nivelPadrao: 'observacao',
  aplica: (c) => c.planta.pavimentos.some((p, i) => i > 0 && temParedes(p) && c.planta.pavimentos[i - 1]!.paredes.length >= 3),
  verifica(ctx) {
    const { apoioTolerancia, apoioTrechoImportante, apoioBalancoMax } = ctx.perfil.racionalidade;
    const ps = ctx.planta.pavimentos;
    return porPavimento(ctx, (pav) => {
      const abaixo = ps[ps.indexOf(pav) - 1];
      if (!abaixo || abaixo.paredes.length < 3) return [];
      const inf = abaixo.paredes.filter((p) => Math.abs(p.sag) < 1e-3);
      const vigasApoio = [...abaixo.vigas, ...pav.vigas];
      const lajes = pav.lajes;
      const apoioSob = (p: Vec2): boolean => {
        if (inf.some((l) => distanciaAoEixo(p, l) <= apoioTolerancia)) return true;
        if (vigasApoio.some((v) => distanciaAoEixo(p, v) <= apoioTolerancia + v.espessura / 2)) return true;
        if (!lajes.some((l) => pointInPolygon(p, l.poligono))) return false;
        // A laje do pavimento recebe a parede; fora da projeção dos ambientes de baixo, só conta o balanço dentro do limite.
        if (abaixo.ambientes.some((a) => pointInPolygon(p, a.poligono))) return true;
        return inf.some((l) => distanciaAoEixo(p, l) <= apoioBalancoMax + apoioTolerancia) || vigasApoio.some((v) => distanciaAoEixo(p, v) <= apoioBalancoMax + apoioTolerancia + v.espessura / 2);
      };
      const out: ProblemaCritico[] = [];
      for (const w of eixosDe(pav)) {
        if (w.comprimento < 0.6) continue;
        const passo = 0.1;
        const n = Math.max(2, Math.ceil(w.comprimento / passo));
        let sem = 0;
        for (let k = 0; k <= n; k++) {
          const t = k / n;
          const p = { x: w.parede.a.x + (w.parede.b.x - w.parede.a.x) * t, y: w.parede.a.y + (w.parede.b.y - w.parede.a.y) * t };
          if (!apoioSob(p)) sem++;
        }
        const semComp = (sem / (n + 1)) * w.comprimento;
        if (semComp < 0.6) continue;
        // parede de baixo paralela mais próxima (com trecho em comum) para dizer quanto mover
        const cand = inf.flatMap((l) => { const e = eixoDaParede(l); return e && paralelas(e, w) && folgaAoLongo(e, w) === 0 && Math.abs(e.d - w.d) <= 1 ? [e] : []; }).sort((a, b) => Math.abs(a.d - w.d) - Math.abs(b.d - w.d))[0];
        // parede de baixo na mesma linha mas que não cobre o trecho: não há o que deslocar, o trecho precisa de viga
        const desloc = cand ? (Math.abs(cand.d - w.d) < 0.005 ? 0 : cand.d - w.d) : 0;
        const cobre = !!cand && desloc !== 0;
        const dW = descreveParede(pav, w.parede);
        const lados = ambientesDaParede(pav, w.parede);
        const externa = !(lados.esquerda && lados.direita);
        // sem leitura de vigas, o trecho sem apoio é só um aviso de verificação; passa a importante se for longo ou de fachada
        const nivel = semComp > apoioTrechoImportante || externa ? 'importante' : 'observacao';
        const sentido = cardinal({ x: w.n.x * Math.sign(desloc || 1), y: w.n.y * Math.sign(desloc || 1) });
        out.push(
          problema(RAC_APOIO, pav, {
            nivel,
            elementoIds: [w.parede.id, ...(cand ? [cand.parede.id] : [])],
            medido: arred(semComp),
            recomendado: externa ? 0 : apoioTrechoImportante,
            mensagem: `A ${dW} (${pav.nome}) tem ${m1(semComp)} de ${m1(w.comprimento)} sem parede, viga ou laje de apoio a menos de ${m1(apoioTolerancia)} embaixo, em ${abaixo.nome}${externa ? ', e é parede externa' : ''}: verifique viga de transição.`,
            sugestao: cobre ? `Verifique viga de transição ou mover a ${dW} ${m1(Math.abs(desloc), 3)} para o ${sentido}, para cair sobre a ${descreveParede(abaixo, cand!.parede)} do pavimento de baixo.` : `Verifique viga de transição para os ${m1(semComp)} sem apoio, ou leve a parede para cima de uma parede, viga ou laje do pavimento de baixo.`,
            sugestaoEstruturada: cobre ? { acao: 'apoiar_parede', elementoId: w.parede.id, parametros: { referenciaId: cand!.parede.id, deslocamento: arred(Math.abs(desloc) * 1000) / 1000, nx: arred(w.n.x * Math.sign(desloc || 1)), ny: arred(w.n.y * Math.sign(desloc || 1)) } } : { acao: 'apoiar_parede', elementoId: w.parede.id, parametros: { viga: true, trecho: arred(semComp) } },
          }),
        );
      }
      return out;
    });
  },
};

export const RAC_MODULO: Regra = {
  id: 'rac.modulo',
  familia: 'racionalidade',
  titulo: 'Eixos fora do módulo do perfil',
  nivelPadrao: 'observacao',
  aplica: (c) => c.perfil.racionalidade.modulo > 0 && c.planta.pavimentos.some(temParedes),
  verifica(ctx) {
    const { modulo, moduloTolerancia, toleranciaEixo } = ctx.perfil.racionalidade;
    return porPavimento(ctx, (pav) => {
      const out: ProblemaCritico[] = [];
      for (const l of linhasDeEixo(eixosDe(pav), toleranciaEixo)) {
        if (Math.abs(l.u.x) > 0.01 && Math.abs(l.u.y) > 0.01) continue;
        const alvo = Math.round(l.d / modulo) * modulo;
        const dif = alvo - l.d;
        if (Math.abs(dif) <= moduloTolerancia) continue;
        out.push(
          problema(RAC_MODULO, pav, {
            elementoIds: idsDe(l.paredes),
            medido: arred(Math.abs(dif) * 1000) / 1000,
            recomendado: 0,
            mensagem: `O eixo d${l.paredes.length > 1 ? 'as' : 'a'} ${l.paredes.slice(0, 3).map((q) => descreveParede(pav, q.parede)).join(', ')}${l.paredes.length > 3 ? ' e outras' : ''} cai a ${m1(Math.abs(dif), 3)} do módulo de ${m1(modulo)} do perfil.`,
            sugestao: `Deslocar o eixo ${m1(Math.abs(dif), 3)} para a posição modular ${m1(alvo, 3)}.`,
            sugestaoEstruturada: { acao: 'ajustar_ao_modulo', elementoId: l.paredes[0]!.parede.id, parametros: { deslocamento: arred(dif * 1000) / 1000, nx: arred(l.n.x), ny: arred(l.n.y) } },
          }),
        );
      }
      return out;
    });
  },
};

export const REGRAS_RACIONALIDADE: Regra[] = [RAC_EIXOS, RAC_DENTES, RAC_CONTINUIDADE, RAC_APOIO, RAC_MODULO];
