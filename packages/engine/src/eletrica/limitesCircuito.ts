import { isComponent, notaDe, type CircuitoEletrico, type Component, type Id, type Project, type TipoCircuito } from '@hestia/model';
import { pointInPolygon, type Vec2 } from '@hestia/geom';
import { resolveRooms } from '../rooms.ts';

/*
 * Limites de circuito (ficha M52): AVISOS, nunca bloqueios, com os limites vindos das notas de projeto (`circuito.*`; valores
 * típicos de mercado, a conferir). Só confere o que a pessoa já atribuiu: o programa não sugere pontos nem circuitos.
 *
 * - `muitos_pontos`: iluminação ou tomadas de uso geral acima do limite de pontos da nota.
 * - `uso_especifico_com_varios_pontos`: tomadas de uso específico acima do limite (padrão 1 ponto).
 * - `molhado_misturado`: circuito de tomadas com ponto em ambiente molhado (cozinha, área de serviço) E em outro ambiente,
 *   quando a nota `circuito.separarMolhados` vale 1. Usa o nome do ambiente (espaço) onde o ponto está; sem espaço
 *   definido sobre o ponto, o ponto não conta.
 */

export type CodigoAvisoLimite = 'muitos_pontos' | 'uso_especifico_com_varios_pontos' | 'molhado_misturado';

export interface AvisoLimite {
  codigo: CodigoAvisoLimite;
  circuitoId: Id;
  /** Elemento a mostrar ao clicar no aviso: o primeiro ponto que passa do limite, ou o primeiro ponto molhado. */
  elementId: Id;
  valor?: number;
  limite?: number;
}

const CHAVE_MAX: Partial<Record<TipoCircuito, string>> = {
  iluminacao: 'circuito.maxPontosIluminacao',
  tomadas_uso_geral: 'circuito.maxPontosTug',
  tomadas_uso_especifico: 'circuito.maxPontosTue',
};

/** Nomes de ambiente tratados como molhados (cozinha, área de serviço, lavanderia), sem acento e sem caixa. */
const MOLHADO = /(cozinha|area de servico|lavanderia|servico)/;

const semAcento = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** O nome do ambiente é de área molhada (cozinha, serviço)? */
export const ambienteMolhado = (nome: string): boolean => MOLHADO.test(semAcento(nome));

function limiteDaNota(p: Project, chave: string): number | undefined {
  const v = notaDe(p, chave);
  return Number.isFinite(v) ? v : undefined;
}

/** Ambiente (nome do espaço) sob o ponto do componente; tenta também um pequeno desvio, porque o dispositivo fica na face da parede. */
export function ambienteDoComponente(p: Project, c: Component, salas = resolveRooms(p, c.levelId)): string | null {
  const desvios: Vec2[] = [{ x: 0, y: 0 }, { x: 0.2, y: 0 }, { x: -0.2, y: 0 }, { x: 0, y: 0.2 }, { x: 0, y: -0.2 }];
  for (const d of desvios) {
    const ponto = { x: c.x + d.x, y: c.y + d.y };
    for (const s of salas) {
      if (s.polygon && pointInPolygon(ponto, s.polygon)) return s.name;
    }
  }
  return null;
}

function avisosDoCircuito(p: Project, c: CircuitoEletrico, salas: Map<Id, ReturnType<typeof resolveRooms>>): AvisoLimite[] {
  const saida: AvisoLimite[] = [];
  const n = c.pontos.length;
  const chave = CHAVE_MAX[c.tipo];
  const max = chave ? limiteDaNota(p, chave) : undefined;
  if (max !== undefined && n > max) {
    const codigo: CodigoAvisoLimite = c.tipo === 'tomadas_uso_especifico' ? 'uso_especifico_com_varios_pontos' : 'muitos_pontos';
    saida.push({ codigo, circuitoId: c.id, elementId: c.pontos[Math.min(max, n - 1)]!.componenteId, valor: n, limite: max });
  }
  if ((c.tipo === 'tomadas_uso_geral' || c.tipo === 'tomadas_uso_especifico') && limiteDaNota(p, 'circuito.separarMolhados') === 1) {
    let primeiroMolhado: Id | undefined;
    let temOutro = false;
    for (const pt of c.pontos) {
      const e = p.elements[pt.componenteId];
      if (!e || !isComponent(e)) continue;
      let lista = salas.get(e.levelId);
      if (!lista) {
        lista = resolveRooms(p, e.levelId);
        salas.set(e.levelId, lista);
      }
      const nome = ambienteDoComponente(p, e, lista);
      if (nome === null) continue;
      if (ambienteMolhado(nome)) primeiroMolhado ??= e.id;
      else temOutro = true;
    }
    if (primeiroMolhado !== undefined && temOutro) saida.push({ codigo: 'molhado_misturado', circuitoId: c.id, elementId: primeiroMolhado });
  }
  return saida;
}

/** Avisos de limite de todos os circuitos, na ordem dos circuitos (por id). Só avisa. */
export function verificarLimitesDeCircuitos(p: Project): AvisoLimite[] {
  const salas = new Map<Id, ReturnType<typeof resolveRooms>>();
  const circuitos = Object.values(p.circuitosEletricos ?? {}).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return circuitos.flatMap((c) => avisosDoCircuito(p, c, salas));
}

/** Avisos de limite de UM circuito (o painel mostra por circuito). */
export function limitesDoCircuito(p: Project, circuitoId: Id): AvisoLimite[] {
  const c = p.circuitosEletricos?.[circuitoId];
  return c ? avisosDoCircuito(p, c, new Map()) : [];
}

/** Texto do aviso para o painel (o limite vem da nota). */
export function textoDoAvisoLimite(a: AvisoLimite): string {
  switch (a.codigo) {
    case 'muitos_pontos':
      return `Mais de ${a.limite} pontos neste circuito (${a.valor}).`;
    case 'uso_especifico_com_varios_pontos':
      return `Uso específico com mais de ${a.limite} ponto${a.limite === 1 ? '' : 's'} (${a.valor}).`;
    case 'molhado_misturado':
      return 'Área molhada (cozinha ou serviço) misturada com outro ambiente no mesmo circuito de tomadas.';
  }
}
