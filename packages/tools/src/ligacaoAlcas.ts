import type { Vec2 } from '@hestia/geom';
import { isComponent, type Id, type Project } from '@hestia/model';
import { ehFamiliaDeTrechoDeTubo, ligacoesAbertas, type LigacaoAberta } from './tuboApoio.ts';
import { DOMINIOS_DE_TUBO } from './tuboOrigem.ts';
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

/** Componente único selecionado no nível ativo que não é trecho de tubo, ou null. */
function componenteSelecionado(env: ToolEnv): { p: Project; id: Id; centro: Vec2 } | null {
  if (env.areaPlanId?.() != null) return null;
  const sel = env.selection();
  if (sel.length !== 1) return null;
  const p = env.project();
  const c = p.elements[sel[0]!];
  if (!isComponent(c) || c.levelId !== env.levelId()) return null;
  const fam = p.componentFamilies?.[c.familyId];
  if (fam !== undefined && ehFamiliaDeTrechoDeTubo(fam)) return null;
  return { p, id: c.id, centro: { x: c.x, y: c.y } };
}

/** Pontos livres de tubulação do componente selecionado (vazio se a seleção não é um único componente que não seja trecho de tubo). */
export function ligacoesLivresDoSelecionado(env: ToolEnv): LigacaoAberta[] {
  const escolhido = componenteSelecionado(env);
  if (!escolhido) return [];
  return ligacoesAbertas(escolhido.p).filter((l) => l.componentId === escolhido.id && DOMINIOS_DE_TUBO.has(l.lig.dominio));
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
export function alcasDeLigacaoDoSelecionado(env: ToolEnv): AlcaDeLigacao[] {
  const escolhido = componenteSelecionado(env);
  if (!escolhido) return [];
  const mpp = env.metersPerPixel();
  return ligacoesAbertas(escolhido.p)
    .filter((l) => l.componentId === escolhido.id && DOMINIOS_DE_TUBO.has(l.lig.dominio))
    .map((aberta) => {
      const porta = posicao(aberta);
      return { aberta, porta, at: posicaoDaAlca(porta, escolhido.centro, mpp) };
    });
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
      env.iniciarTuboDaLigacao?.(alca.aberta.componentId, alca.aberta.lig.id, longe ? p : undefined);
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
