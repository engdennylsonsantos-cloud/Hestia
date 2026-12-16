import { isComponent, type Component, type Id, type Project } from '@hestia/model';
import { ambienteDoPonto, ambientesDoNivel } from './ambientes.ts';
import { distanciaAPe, distanciasAPartirDe } from './caminhamento.ts';
import { notaPreventivo } from './notas.ts';
import { portasDoNivel } from './portas.ts';
import { rotasDoNivel, pontosDaRotaEmMetros } from './rotaFuga.ts';
import { FAMILIAS_DETECTOR } from './sprinklersDetectores.ts';
import type { AvisoPreventivo } from './tipos.ts';

/*
 * ALARME DE INCÊNDIO E ILUMINAÇÃO DE EMERGÊNCIA (ficha M97). Detector, acionador, avisador, central e bloco de emergência são pontos
 * elétricos que o USUÁRIO coloca; o programa NUNCA sugere posição, só confere distâncias e lista o que falta. Códigos: `sem_central`,
 * `sem_saida_marcada` (informativo), `acionador_longe_da_saida` (valor = distância a pé em mm, ausente quando não há caminho),
 * `bloco_emergencia_afastado`, `ambiente_sem_emergencia` e `alarme_sem_circuito`. Funções puras; nunca lançam.
 */

export const FAMILIA_ACIONADOR = 'fam_inc_acionador_manual';
export const FAMILIA_AVISADOR = 'fam_inc_avisador_sonoro';
export const FAMILIA_CENTRAL = 'fam_inc_central_alarme';
export const FAMILIA_BLOCO_EMERGENCIA = 'fam_inc_bloco_emergencia';
/** Todas as famílias elétricas do preventivo (detectores, acionador, avisador, central e bloco). */
export const FAMILIAS_ALARME_EMERGENCIA: readonly string[] = [...FAMILIAS_DETECTOR, FAMILIA_ACIONADOR, FAMILIA_AVISADOR, FAMILIA_CENTRAL, FAMILIA_BLOCO_EMERGENCIA];
/** Passo (m) da amostragem da rota para achar os ambientes por onde ela passa. */
const PASSO_ROTA = 0.5;

/** Portas de saída: as marcadas nas rotas de fuga do nível (`RotaFuga.saidaId`). */
function saidasDoNivel(p: Project, nivelId: Id): { id: Id; x: number; y: number }[] {
  const ids = new Set(rotasDoNivel(p, nivelId).flatMap((r) => (r.saidaId !== undefined ? [r.saidaId] : [])));
  return portasDoNivel(p, nivelId).filter((x) => ids.has(x.id)).map((x) => ({ id: x.id, x: x.centro.x, y: x.centro.y }));
}

/** Ids de componentes que estão em algum circuito de alarme ou de emergência. */
function idsEmCircuitoDePreventivo(p: Project): Set<Id> {
  const out = new Set<Id>();
  for (const c of Object.values(p.circuitosEletricos ?? {})) {
    if (c.tipo === 'alarme' || c.tipo === 'emergencia') for (const pt of c.pontos) out.add(pt.componenteId);
  }
  return out;
}

export function verificarAlarme(p: Project, nivelId: Id): AvisoPreventivo[] {
  const out: AvisoPreventivo[] = [];
  try {
    const nivel = (e: Component): boolean => e.levelId === nivelId;
    const todos = Object.values(p.elements).filter((e): e is Component => isComponent(e) && FAMILIAS_ALARME_EMERGENCIA.includes(e.familyId));
    const doNivel = todos.filter(nivel);
    if (doNivel.length === 0) return out;
    const acionadores = doNivel.filter((c) => c.familyId === FAMILIA_ACIONADOR);
    const blocos = doNivel.filter((c) => c.familyId === FAMILIA_BLOCO_EMERGENCIA);
    const detectores = doNivel.filter((c) => (FAMILIAS_DETECTOR as readonly string[]).includes(c.familyId));

    if ((detectores.length > 0 || acionadores.length > 0) && !todos.some((c) => c.familyId === FAMILIA_CENTRAL)) out.push({ codigo: 'sem_central', nivelId });

    if (acionadores.length > 0) {
      const saidas = saidasDoNivel(p, nivelId);
      if (saidas.length === 0) {
        out.push({ codigo: 'sem_saida_marcada', nivelId });
      } else {
        const limite = notaPreventivo(p, 'incendio.acionador.distanciaSaida');
        const g = distanciasAPartirDe(p, nivelId, saidas.map((s) => [s.x, s.y] as [number, number]));
        for (const a of acionadores) {
          const d = distanciaAPe(g, a.x, a.y);
          if (!(d <= limite)) out.push({ codigo: 'acionador_longe_da_saida', nivelId, elementId: a.id, limite, ...(Number.isFinite(d) ? { valor: Math.round(d) } : {}) });
        }
      }
    }

    // Blocos vizinhos: o mais próximo de cada um; o par aparece uma vez só.
    const maxEntreBlocos = notaPreventivo(p, 'incendio.emergencia.distanciaMax');
    const pares = new Set<string>();
    for (const a of blocos) {
      let viz: Component | null = null;
      let melhor = Infinity;
      for (const b of blocos) {
        if (b.id === a.id) continue;
        const d = Math.hypot(a.x - b.x, a.y - b.y) * 1000;
        if (d < melhor) { melhor = d; viz = b; }
      }
      if (!viz || melhor <= maxEntreBlocos) continue;
      const chave = [a.id, viz.id].sort().join('|');
      if (pares.has(chave)) continue;
      pares.add(chave);
      out.push({ codigo: 'bloco_emergencia_afastado', nivelId, elementId: a.id, valor: Math.round(melhor), limite: maxEntreBlocos });
    }

    // Ambientes por onde passa uma rota de fuga e que não têm bloco de emergência.
    const rotas = rotasDoNivel(p, nivelId);
    if (rotas.length > 0) {
      const ambientes = ambientesDoNivel(p, nivelId);
      const comBloco = new Set(blocos.flatMap((b) => { const a = ambienteDoPonto(ambientes, { x: b.x, y: b.y }); return a ? [a.id] : []; }));
      const passa = new Set<Id>();
      for (const r of rotas) {
        const pts = pontosDaRotaEmMetros(r);
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i]!;
          const b = pts[i + 1] ?? a;
          const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / PASSO_ROTA));
          for (let k = 0; k <= n; k++) {
            const amb = ambienteDoPonto(ambientes, { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
            if (amb) passa.add(amb.id);
          }
        }
      }
      const sem = [...passa].filter((id) => !comBloco.has(id));
      if (sem.length > 0) out.push({ codigo: 'ambiente_sem_emergencia', nivelId, ambientes: sem });
    }

    // Dispositivo elétrico do preventivo fora de circuito de alarme ou de emergência: o usuário cria o circuito, o programa só lembra.
    const emCircuito = idsEmCircuitoDePreventivo(p);
    for (const c of doNivel) if (!emCircuito.has(c.id)) out.push({ codigo: 'alarme_sem_circuito', nivelId, elementId: c.id });
  } catch {
    return out;
  }
  return out;
}
