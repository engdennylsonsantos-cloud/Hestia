import { calcularCaminhoPelaLaje, cotaHorizontal, nivelTemParedeObliqua, planejarRotasDoTubo, raioMinimoMm, tipoDaFamiliaDeTubo } from '@hestia/engine';
import type { Project } from '@hestia/model';
import type { LigacaoAberta } from './tuboApoio.ts';
import type { PontoTubo } from './tuboGeometria.ts';
import type { EntradaRota, PlanoCadeia } from './tuboRota.ts';

/*
 * Ponte da ferramenta Ligar para o planejador por TIPO DE TUBO (engine `planejarRotasDoTubo`): a regra de caminho vem do método de
 * instalação do tubo (rígido × flexível), igual para qualquer par de pontas (luminária, caixa, tomada, interruptor, quadro...).
 */

export interface ContextoDoTubo {
  flexivel: boolean;
  /** Raio mínimo de curvatura (m) do flexível; sem tipo, 0,12 m. */
  raioM: number;
  /** O flexível sempre usa o planejador; o rígido só em pavimento com parede inclinada ou curva (nos ortogonais o caminho já validado continua). */
  usaPlanejador: boolean;
}

export function contextoDoTubo(p: Project, e: EntradaRota): ContextoDoTubo {
  const flexivel = e.ctx.pontas.inicio.flexivel === true;
  const tipo = tipoDaFamiliaDeTubo(e.ctx.familia.id, p);
  const raioM = flexivel && tipo ? (raioMinimoMm(tipo, e.ctx.familia, e.dn) ?? 120) / 1000 : 0.12;
  const doDominio = e.respeitaEntradas && e.embutido !== false && e.ctx.pontas.inicio.dominio === 'eletroduto';
  return { flexivel, raioM, usaPlanejador: doDominio && (flexivel || nivelTemParedeObliqua(p, e.levelId)) };
}

const comoCadeia = (e: EntradaRota, a: PontoTubo, b: PontoTubo, pontos: ReadonlyArray<readonly number[]>): PlanoCadeia => {
  const pts = pontos.map((q): PontoTubo => ({ xyz: [q[0] ?? 0, q[1] ?? 0, q[2] ?? 0], alvo: null }));
  pts[0] = a;
  pts[pts.length - 1] = b;
  return { pts, dns: pts.slice(1).map(() => e.dn) };
};

/** Rotas do planejador (embutido, margeando as faces, atravessando) como cadeias de pontos de tubo; a primeira é a preferida. */
export function cadeiasDoPlanejador(p: Project, e: EntradaRota, a: PontoTubo, b: PontoTubo, ctx: ContextoDoTubo): PlanoCadeia[] {
  const dirA = a.direcao ?? a.saidaDeTubo;
  const dirB = b.direcao ?? b.saidaDeTubo;
  const rotas = planejarRotasDoTubo(
    p,
    e.levelId,
    { xyz: a.xyz, ...(dirA ? { direcao: dirA } : {}) },
    { xyz: b.xyz, ...(dirB ? { direcao: dirB } : {}) },
    { flexivel: ctx.flexivel, raioMinimoM: ctx.raioM, curva45: Boolean(e.regras && e.regras.curva45 !== '') },
  );
  return rotas.map((r) => comoCadeia(e, a, b, r.pontos));
}

/** Sem parede que leve o caminho (luminária no meio do ambiente): por dentro da laje, na cota do forro. Precisa das direções das portas. */
export function cadeiaPelaLaje(p: Project, e: EntradaRota, a: PontoTubo, b: PontoTubo, orig: LigacaoAberta, dest: LigacaoAberta | null): PlanoCadeia | null {
  const dirA = a.direcao ?? a.saidaDeTubo;
  const dirB = b.direcao ?? b.saidaDeTubo;
  if (!dirA || !dirB) return null;
  const pontos = calcularCaminhoPelaLaje(
    p,
    e.levelId,
    { componentId: orig.componentId, ligacaoId: orig.lig.id, xyz: [a.xyz[0], a.xyz[1], a.xyz[2]], direcao: [dirA[0], dirA[1], dirA[2]] },
    { componentId: dest?.componentId ?? '', ligacaoId: dest?.lig.id ?? '', xyz: [b.xyz[0], b.xyz[1], b.xyz[2]], direcao: [dirB[0], dirB[1], dirB[2]] },
    cotaHorizontal(p, e.levelId),
  );
  return pontos.length >= 2 ? comoCadeia(e, a, b, pontos) : null;
}
