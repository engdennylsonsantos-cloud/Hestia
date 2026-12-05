import { dist, type Vec2 } from '@hestia/geom';
import {
  comandoRotacaoDaSetaNorte, indicaDaSetaNorte, normalizarGraus360, northArrowFamilyFor, norteVerdadeiroEmGraus,
  rotacaoEfetivaDaSeta, type Command, type DonoSetaNorte, type Id, type Project, type SymbolAnnotation,
} from '@hestia/model';
import { viewAnnotationsOf } from './annotationPick.ts';
import type { PreviewItem } from './types.ts';

/**
 * Ponto da alça de rotação da seta norte: afastado do centro na direção em que a seta está desenhada. O símbolo e o
 * arrasto usam esta mesma função, então a alça cai sempre sobre o desenho, em qualquer escala da vista.
 */
export function symbolRotationHandlePoint(p: Project, levelId: Id, sym: SymbolAnnotation, planId?: Id): Vec2 {
  const a = viewAnnotationsOf(p, levelId, planId);
  const fam = northArrowFamilyFor(p.settings, sym.familyId);
  const d = Math.max((fam.diameterMm / 2) * (a.scale / 1000) * 1.85, 0.22);
  const ang = rotacaoEfetivaDaSeta(p, fam);
  return { x: sym.at.x + Math.sin(ang) * d, y: sym.at.y + Math.cos(ang) * d };
}

/** Alça de rotação da seta norte selecionada (um único símbolo); arrastá-la gira a seta e o norte do projeto. */
export function symbolRotationGripAt(p: Project, levelId: Id, sel: Id[], at: Vec2, mpp: number, planId?: Id): Id | null {
  const sym = sel.length === 1 ? viewAnnotationsOf(p, levelId, planId).symbols.find((x) => x.id === sel[0]) : undefined;
  if (!sym) return null;
  return dist(at, symbolRotationHandlePoint(p, levelId, sym, planId)) <= 12 * mpp ? sym.id : null;
}

/** Alças da seta norte selecionada (centro e rotação) para a camada de prévia da Selecionar. */
export function symbolRotationPreview(p: Project, levelId: Id, sel: Id[], planId?: Id): PreviewItem[] {
  const sym = sel.length === 1 ? viewAnnotationsOf(p, levelId, planId).symbols.find((x) => x.id === sel[0]) : undefined;
  if (!sym) return [];
  const handle = symbolRotationHandlePoint(p, levelId, sym, planId);
  return [{ kind: 'point', at: sym.at }, { kind: 'point', at: handle }, { kind: 'line', a: sym.at, b: handle, dashed: true }];
}

/** Setas de norte da vista ativa dentro da seleção (a seta é anotação; o dono é o nível, a planta ou o corte). */
export function setasNorteDaVista(p: Project, levelId: Id, ids: readonly Id[], planId?: Id): SymbolAnnotation[] {
  const queridas = new Set(ids);
  return viewAnnotationsOf(p, levelId, planId).symbols.filter((s) => queridas.has(s.id));
}

/**
 * Ângulo (graus, horário a partir do +y) do centro da seta até o cursor. É a mesma convenção do desenho e da
 * `Localizacao.norteVerdadeiro`.
 */
export function anguloDaSetaGraus(centro: Vec2, ponto: Vec2): number {
  return normalizarGraus360((Math.atan2(ponto.x - centro.x, ponto.y - centro.y) * 180) / Math.PI);
}

/**
 * Comandos para girar as setas selecionadas por um delta (graus). As setas `'verdadeiro'` giram o norte do projeto
 * UMA vez (todas acompanham a mesma Localização); as `'projeto'` giram só a própria instância. Reaproveita
 * `comandoRotacaoDaSetaNorte`, o mesmo caminho do campo das propriedades.
 */
export function comandosGiroDasSetasNorte(
  p: Pick<Project, 'localizacao' | 'settings'>,
  setas: readonly SymbolAnnotation[],
  deltaGraus: number,
  dono: DonoSetaNorte,
): Command[] {
  if (!setas.length || !Number.isFinite(deltaGraus) || Math.abs(deltaGraus) < 1e-9) return [];
  const out: Command[] = [];
  const verdadeiras = setas.filter((s) => indicaDaSetaNorte(northArrowFamilyFor(p.settings, s.familyId)) === 'verdadeiro');
  if (verdadeiras.length) {
    const seta = verdadeiras[0]!;
    const fam = northArrowFamilyFor(p.settings, seta.familyId);
    out.push(comandoRotacaoDaSetaNorte(p, seta, fam, normalizarGraus360(norteVerdadeiroEmGraus(p) + deltaGraus), dono) as Command);
  }
  for (const seta of setas) {
    const fam = northArrowFamilyFor(p.settings, seta.familyId);
    if (indicaDaSetaNorte(fam) === 'verdadeiro') continue;
    out.push(comandoRotacaoDaSetaNorte(p, seta, fam, normalizarGraus360(seta.rotation + deltaGraus), dono) as Command);
  }
  return out;
}
