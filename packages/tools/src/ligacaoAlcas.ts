import type { Vec2 } from '@hestia/geom';
import { isComponent, type Id, type Project } from '@hestia/model';
import { langOf, t as translate } from './i18n.ts';
import { ehFamiliaDeTrechoDeTubo, ligacoesAbertas, type LigacaoAberta } from './tuboApoio.ts';
import { DOMINIOS_DE_TUBO, origemDaLigacao } from './tuboOrigem.ts';
import { dnDaPortaTexto } from './tuboPortas.ts';
import { registrarAlcasDeElemento, type GripHold, type GripProvider } from './selectGrips.ts';
import type { PreviewItem, ToolEnv } from './types.ts';

/*
 * Alças nos pontos de ligação livres: com UM componente selecionado (aparelho, caixa, ralo, reservatório, dispositivo...), cada ponto livre
 * que aceita tubo ou eletroduto mostra uma alça "+". Clicar ou arrastar a alça começa o traçado naquele ponto, com o DN e o sistema dele; a
 * peça NÃO se move. Trecho de tubo selecionado tem os pegadores próprios (`tuboPegadores.ts`) e fica de fora.
 *
 * O "+" fica alguns pixels para FORA da peça e uma linha curta o liga à porta: numa caixa, a porta de topo projeta no centro do corpo;
 * sem o deslocamento, arrastar o corpo pelo centro começaria um tubo em vez de mover a peça.
 */

/** Raio (px) do desenho da alça "+". */
const DESENHO_PX = 5;
/** Raio (px) do clique na alça. */
const TOL_PX = 6;
/** Afastamento (px) da alça em relação à porta, para fora da peça. */
const AFASTA_PX = 14;
/** Fração para o deslocamento quando a porta coincide com a origem da peça (sem direção radial). */
const DIAGONAL = Math.SQRT1_2;
/** Distância (m) do arrasto que já vale como destino do primeiro trecho; abaixo disso o gesto é um clique. */
const ARRASTO_MIN_M = 0.08;

const anel = (c: Vec2, r: number): Vec2[] => Array.from({ length: 16 }, (_, k) => ({ x: c.x + r * Math.cos((2 * Math.PI * k) / 16), y: c.y + r * Math.sin((2 * Math.PI * k) / 16) }));

/** Porta livre com a posição da alça "+" na planta. */
export interface AlcaDeLigacao {
  aberta: LigacaoAberta;
  /** Ponto da porta (m, planta). */
  porta: Vec2;
  /** Ponto desenhado e clicável da alça (m, planta). */
  at: Vec2;
}

/** Pontos livres de tubo/eletroduto do componente único `selecao` (vazio quando não é um componente do nível ativo ou é trecho de tubo). */
export function ligacoesComAlca(p: Project, selecao: readonly Id[], levelId: Id): LigacaoAberta[] {
  const id = selecao.length === 1 ? selecao[0] : undefined;
  if (id === undefined) return [];
  const c = p.elements[id];
  if (!isComponent(c) || c.levelId !== levelId) return [];
  const fam = p.componentFamilies?.[c.familyId];
  // Trecho de tubo/eletroduto tem os pegadores das pontas e do meio; a alça de ligação é para as outras peças.
  if (fam !== undefined && ehFamiliaDeTrechoDeTubo(fam)) return [];
  return ligacoesAbertas(p).filter((l) => l.componentId === id && DOMINIOS_DE_TUBO.has(l.lig.dominio));
}

const posicao = (l: LigacaoAberta): Vec2 => ({ x: l.lig.posicaoMundo[0], y: l.lig.posicaoMundo[1] });

/** Posição da alça: a porta empurrada para fora da origem da peça, para o "+" ficar longe do corpo. */
export function posicaoDaAlca(porta: Vec2, origemDaPeca: Vec2, mpp: number): Vec2 {
  const dx = porta.x - origemDaPeca.x;
  const dy = porta.y - origemDaPeca.y;
  const h = Math.hypot(dx, dy);
  const ux = h > 1e-9 ? dx / h : DIAGONAL;
  const uy = h > 1e-9 ? dy / h : DIAGONAL;
  return { x: porta.x + ux * AFASTA_PX * mpp, y: porta.y + uy * AFASTA_PX * mpp };
}

/** Alças das portas livres da peça selecionada, já com a posição desenhada. */
export function alcasDeLigacao(p: Project, selecao: readonly Id[], levelId: Id, mpp: number): AlcaDeLigacao[] {
  const id = selecao.length === 1 ? selecao[0] : undefined;
  const c = id === undefined ? undefined : p.elements[id];
  if (!isComponent(c)) return [];
  const centro: Vec2 = { x: c.x, y: c.y };
  return ligacoesComAlca(p, selecao, levelId).map((aberta) => {
    const porta = posicao(aberta);
    return { aberta, porta, at: posicaoDaAlca(porta, centro, mpp) };
  });
}

/** Alça sob `at` (planta), dentro do raio de clique, entre os pontos livres do selecionado. */
export function alcaDeLigacaoEm(p: Project, selecao: readonly Id[], levelId: Id, at: Vec2, mpp: number): LigacaoAberta | null {
  const tol = TOL_PX * mpp;
  let melhor: LigacaoAberta | null = null;
  let dMin = Infinity;
  for (const alca of alcasDeLigacao(p, selecao, levelId, mpp)) {
    const d = Math.hypot(alca.at.x - at.x, alca.at.y - at.y);
    if (d <= tol && d < dMin) {
      dMin = d;
      melhor = alca.aberta;
    }
  }
  return melhor;
}

/** Pontos livres de tubulação do componente selecionado (vazio se a seleção não é um único componente que não seja trecho de tubo). */
export function ligacoesLivresDoSelecionado(env: ToolEnv): LigacaoAberta[] {
  if (env.areaPlanId?.() != null) return [];
  return ligacoesComAlca(env.project(), env.selection(), env.levelId());
}

/** Alças das portas livres da peça selecionada, já com a posição desenhada. */
export function alcasDeLigacaoDoSelecionado(env: ToolEnv): AlcaDeLigacao[] {
  if (env.areaPlanId?.() != null) return [];
  return alcasDeLigacao(env.project(), env.selection(), env.levelId(), env.metersPerPixel());
}

const rotuloDaPorta = (l: LigacaoAberta): string => `Puxar: ${l.lig.nome}${dnDaPortaTexto(l.lig)}`;

/** Alça sob `at` entre os pontos livres do selecionado (a mais perto dentro do raio da alça), ou null. */
export const alcaDeLigacao: GripProvider = (env, at) => {
  const mpp = env.metersPerPixel();
  const tol = TOL_PX * mpp;
  let alvo: AlcaDeLigacao | null = null;
  let melhor = Infinity;
  for (const alca of alcasDeLigacaoDoSelecionado(env)) {
    const d = Math.hypot(alca.at.x - at.x, alca.at.y - at.y);
    if (d <= tol && d < melhor) {
      melhor = d;
      alvo = alca;
    }
  }
  if (!alvo) return null;
  const alca = alvo;
  const centro = alca.at;
  const [dx, dy] = alca.aberta.lig.direcaoMundo;
  const h = Math.hypot(dx, dy);
  const hover: PreviewItem[] = [
    { kind: 'polygon', ring: anel(centro, DESENHO_PX * 1.6 * mpp) },
    { kind: 'point', at: alca.porta },
    { kind: 'line', a: alca.porta, b: centro, dashed: true },
    ...(h > 0.5 ? [{ kind: 'line' as const, a: centro, b: { x: centro.x + (dx / h) * 24 * mpp, y: centro.y + (dy / h) * 24 * mpp }, halo: true }] : []),
    { kind: 'label', at: centro, text: rotuloDaPorta(alca.aberta) },
  ];
  const hold: GripHold = {
    at: centro,
    keepsFocus: true,
    hoverItems: hover,
    drag: (p) => [
      { kind: 'line', a: centro, b: p.raw, dashed: true },
      { kind: 'label', at: p.raw, text: rotuloDaPorta(alca.aberta) },
    ],
    release: (p) => {
      const longe = Math.hypot(p.raw.x - centro.x, p.raw.y - centro.y) > ARRASTO_MIN_M;
      const componentId = alca.aberta.componentId;
      const ligacaoId = alca.aberta.lig.id;
      if (env.iniciarTuboDaLigacao) {
        env.iniciarTuboDaLigacao(componentId, ligacaoId, longe ? p : undefined);
        return;
      }
      // Contrato antigo: a alça informa a origem já resolvida (DN, cota e sistema da porta).
      if (env.iniciarTracadoEm) {
        const o = origemDaLigacao(env.project(), componentId, ligacaoId);
        if ('erro' in o) {
          env.say(o.erro);
          return;
        }
        env.iniciarTracadoEm(o);
        return;
      }
      env.say(translate(langOf(env), 'tl_msg_mep_porta_sem_tracado'));
    },
  };
  return hold;
};

/** Alças "+" desenhadas em cada ponto livre do componente selecionado, com a linha até a porta. */
export function previaDasAlcasDeLigacao(env: ToolEnv): PreviewItem[] {
  const mpp = env.metersPerPixel();
  const r = DESENHO_PX * mpp;
  const itens: PreviewItem[] = [];
  for (const { porta, at } of alcasDeLigacaoDoSelecionado(env)) {
    itens.push(
      { kind: 'point', at: porta },
      { kind: 'line', a: porta, b: at, dashed: true },
      { kind: 'line', a: { x: at.x - r, y: at.y }, b: { x: at.x + r, y: at.y } },
      { kind: 'line', a: { x: at.x, y: at.y - r }, b: { x: at.x, y: at.y + r } },
    );
  }
  return itens;
}

let registrada = false;

/** Liga as alças de ligação à ferramenta de seleção (uma vez só; `selectTool` chama ao carregar). */
export function registrarAlcasDeLigacao(): void {
  if (registrada) return;
  registrada = true;
  registrarAlcasDeElemento(alcaDeLigacao, previaDasAlcasDeLigacao);
}
