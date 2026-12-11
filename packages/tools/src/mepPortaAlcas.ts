import { dist, type Vec2 } from '@hestia/geom';
import { isComponent, type Id, type Project } from '@hestia/model';
import { langOf, t as translate } from './i18n.ts';
import { registrarAlcasDeElemento, type GripHold, type GripProvider } from './selectGrips.ts';
import { DOMINIOS_DE_TUBO, origemDaPorta } from './tuboOrigem.ts';
import { ehFamiliaDeTrechoDeTubo, ligacoesAbertas, type LigacaoAberta } from './tuboApoio.ts';
import type { PreviewItem, ToolEnv } from './types.ts';

/*
 * Alça "+" nas portas livres da peça MEP selecionada (vistoria elétrica 11/12, G5): clicar ou arrastar a alça começa o Tubo ou o
 * Eletroduto NAQUELE ponto, com o DN e a cota da porta (menu "Criar tubo a partir daqui" sem precisar do botão direito). A peça
 * NÃO se move: a alça entra na ferramenta Selecionar antes do arrasto do corpo (`selectGrips`). O traçado de trecho de tubo já
 * tem os pegadores próprios (`tuboPegadores.ts`), então aqui só entram as outras peças (caixas, dispositivos, quadro, aparelhos).
 *
 * O "+" fica deslocado alguns pixels para FORA da peça e uma linha curta o liga à porta: numa caixa, a porta de topo projeta no
 * centro do corpo; sem o deslocamento, arrastar o corpo pelo centro começaria um tubo em vez de mover a peça.
 */

/** Raio (px) do desenho da alça "+". */
const DESENHO_PX = 5;
/** Raio (px) do clique na alça. */
const TOL_PX = 5;
/** Afastamento (px) da alça em relação à porta, para fora da peça. */
const AFASTA_PX = 14;
/** Fração para o deslocamento quando a porta coincide com a origem da peça (sem direção radial). */
const DIAGONAL = Math.SQRT1_2;

/** Porta livre com a posição da alça "+" na planta. */
export interface AlcaDePorta {
  aberta: LigacaoAberta;
  /** Ponto da porta (m, planta). */
  porta: Vec2;
  /** Ponto desenhado e clicável da alça (m, planta). */
  at: Vec2;
}

/** A peça selecionada (uma só) e as portas livres de tubulação/eletroduto dela. */
export function portasComAlca(p: Project, selecao: readonly Id[], levelId: Id): LigacaoAberta[] {
  const id = selecao.length === 1 ? selecao[0] : undefined;
  if (id === undefined) return [];
  const c = p.elements[id];
  if (!isComponent(c) || c.levelId !== levelId) return [];
  const fam = p.componentFamilies?.[c.familyId];
  // Trecho de tubo/eletroduto tem os pegadores das pontas e do meio; a alça de porta é para as outras peças.
  if (fam !== undefined && ehFamiliaDeTrechoDeTubo(fam)) return [];
  return ligacoesAbertas(p).filter((l) => l.componentId === id && DOMINIOS_DE_TUBO.has(l.lig.dominio));
}

/** Posição da alça: a porta empurrada para fora da origem da peça, com o "+" legível longe do corpo. */
export function posicaoDaAlca(porta: Vec2, origemDaPeca: Vec2, mpp: number): Vec2 {
  const dx = porta.x - origemDaPeca.x;
  const dy = porta.y - origemDaPeca.y;
  const h = Math.hypot(dx, dy);
  const ux = h > 1e-9 ? dx / h : DIAGONAL;
  const uy = h > 1e-9 ? dy / h : DIAGONAL;
  return { x: porta.x + ux * AFASTA_PX * mpp, y: porta.y + uy * AFASTA_PX * mpp };
}

/** Alças das portas livres da peça selecionada, já com a posição desenhada. */
export function alcasDePortas(p: Project, selecao: readonly Id[], levelId: Id, mpp: number): AlcaDePorta[] {
  const id = selecao.length === 1 ? selecao[0] : undefined;
  const c = id === undefined ? undefined : p.elements[id];
  if (!isComponent(c)) return [];
  const centro: Vec2 = { x: c.x, y: c.y };
  return portasComAlca(p, selecao, levelId).map((aberta) => {
    const porta = { x: aberta.lig.posicaoMundo[0], y: aberta.lig.posicaoMundo[1] };
    return { aberta, porta, at: posicaoDaAlca(porta, centro, mpp) };
  });
}

/** Alça de porta sob `at` (planta), dentro do raio de clique. */
export function alcaDePortaEm(p: Project, selecao: readonly Id[], levelId: Id, at: Vec2, mpp: number): LigacaoAberta | null {
  const tol = TOL_PX * mpp;
  let melhor: LigacaoAberta | null = null;
  let dMin = Infinity;
  for (const alca of alcasDePortas(p, selecao, levelId, mpp)) {
    const d = dist(alca.at, at);
    if (d <= tol && d < dMin) {
      dMin = d;
      melhor = alca.aberta;
    }
  }
  return melhor;
}

/** O "+" desenhado fora da peça, a linha até a porta e um ponto no ponto de ligação. */
export function previaDasAlcasDePortas(env: ToolEnv): PreviewItem[] {
  if (env.areaPlanId?.() !== null && env.areaPlanId?.() !== undefined) return [];
  const p = env.project();
  const mpp = env.metersPerPixel();
  const r = DESENHO_PX * mpp;
  const itens: PreviewItem[] = [];
  for (const { porta, at } of alcasDePortas(p, env.selection(), env.levelId(), mpp)) {
    itens.push(
      { kind: 'point', at: porta },
      { kind: 'line', a: porta, b: at, dashed: true },
      { kind: 'line', a: { x: at.x - r, y: at.y }, b: { x: at.x + r, y: at.y } },
      { kind: 'line', a: { x: at.x, y: at.y - r }, b: { x: at.x, y: at.y + r } },
    );
  }
  return itens;
}

/** Alça pressionada: a prévia mostra o traçado até o cursor; ao soltar (ou clicar), a ferramenta começa naquela porta. */
function portaHold(env: ToolEnv, aberta: LigacaoAberta, at: Vec2): GripHold {
  return {
    at,
    keepsFocus: false,
    drag(_p, snap) {
      const pt = snap({});
      const dn = typeof aberta.lig.dnNominal === 'number' ? aberta.lig.dnNominal : Math.round(aberta.lig.diametro * 1000);
      return [
        { kind: 'line', a: at, b: pt, dashed: true },
        { kind: 'label', at: { x: (at.x + pt.x) / 2, y: (at.y + pt.y) / 2 }, text: `DN ${dn}` },
      ];
    },
    release() {
      if (env.iniciarTracadoEm) {
        env.iniciarTracadoEm(origemDaPorta(env.project(), aberta));
        return;
      }
      env.say(translate(langOf(env), 'tl_msg_mep_porta_sem_tracado'));
    },
  };
}

/** Provedor de alças das portas livres da peça MEP selecionada. */
export const alcaDaPorta: GripProvider = (env, at) => {
  if (env.areaPlanId?.() !== null && env.areaPlanId?.() !== undefined) return null;
  const aberta = alcaDePortaEm(env.project(), env.selection(), env.levelId(), at, env.metersPerPixel());
  if (!aberta) return null;
  const alca = alcasDePortas(env.project(), env.selection(), env.levelId(), env.metersPerPixel()).find((a) => a.aberta.lig.id === aberta.lig.id && a.aberta.componentId === aberta.componentId);
  return portaHold(env, aberta, alca?.at ?? { x: aberta.lig.posicaoMundo[0], y: aberta.lig.posicaoMundo[1] });
};

let registrada = false;

/** Liga a alça das portas à ferramenta de seleção (uma vez só; `selectTool` chama ao carregar). */
export function registrarAlcasDasPortasMep(): void {
  if (registrada) return;
  registrada = true;
  registrarAlcasDeElemento(alcaDaPorta, previaDasAlcasDePortas);
}
