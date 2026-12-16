import { isComponent, notaDe, proximoNivelAcima, type Component, type ConexaoComponente, type Familia, type Id, type Project } from '@hestia/model';
import type { Vec2 } from '@hestia/geom';
import { resolverComponente } from '../componentes/instancia.ts';
import { ligacaoNoMundo, type LigacaoNoMundo } from '../componentes/ligacoesEncaixe.ts';
import { lerTuboMov } from '../componentes/movimentoLigadoRede.ts';
import type { PatchComponente } from '../componentes/movimentoLigadoTipos.ts';
import { trechoDeTubo, type PontoSegmento } from '../componentes/orientarSegmento.ts';
import { tipoDoNoEletrico } from './redeEletrica.ts';

/*
 * Eletroduto fácil (ficha M55): DN e cota que as notas de projeto dão ao eletroduto ligado entre dois pontos, e onde os limites
 * (trecho reto longo, curvas demais) pedem caixa de passagem. Valores típicos de mercado, a conferir, vindos de notas editáveis.
 * Tudo puro: a interface decide quando gravar. O programa nunca sugere pontos; a caixa de passagem automática é opcional.
 */

// CONFERIR: valor típico de mercado (conferir)
const DN_LEVE_PADRAO = 20;
// CONFERIR: valor típico de mercado (conferir)
const DN_ALIMENTADOR_PADRAO = 40;
// CONFERIR: valor típico de mercado (conferir)
const DESCONTO_LAJE_PADRAO = 100;

function nota(p: Project, chave: string, padrao: number): number {
  const v = notaDe(p, chave);
  return Number.isFinite(v) ? v : padrao;
}

/** Id do tipo de eletroduto da biblioteca para o DN (convenção `dn20`, `dn25`...). */
export const tipoIdDoDn = (dn: number): string => `dn${dn}`;

/**
 * DN (mm) do eletroduto entre duas pontas: `dn.eletroduto.alimentador` quando uma delas é o quadro ou a eletrocalha;
 * `dn.eletroduto.leve` nos demais casos (dispositivo, luminária, caixa).
 */
export function dnDoEletroduto(p: Project, de: Component | undefined, para: Component | undefined): number {
  const alimentador = [de, para].some((c) => c !== undefined && (tipoDoNoEletrico(p, c) === 'quadro' || tipoDoNoEletrico(p, c) === 'eletrocalha'));
  return alimentador ? nota(p, 'dn.eletroduto.alimentador', DN_ALIMENTADOR_PADRAO) : nota(p, 'dn.eletroduto.leve', DN_LEVE_PADRAO);
}

/**
 * Cota (m, absoluta) do eletroduto horizontal do pavimento: o topo da laje (a cota do pavimento de cima; sem pavimento de cima,
 * o pé-direito padrão sobre o piso) menos `eletroduto.descontoLaje` (mm).
 */
export function cotaHorizontal(p: Project, nivelId: Id): number {
  const nivel = p.levels.find((l) => l.id === nivelId);
  if (!nivel) throw new Error('Nível inexistente: ' + nivelId);
  const acima = proximoNivelAcima(p, nivelId);
  const topo = acima ? (p.levels.find((l) => l.id === acima)?.elevation ?? nivel.elevation + p.defaults.wallHeight) : nivel.elevation + p.defaults.wallHeight;
  return topo - nota(p, 'eletroduto.descontoLaje', DESCONTO_LAJE_PADRAO) / 1000;
}

export type MotivoCaixaPassagem = 'comprimento' | 'curvas';

export interface CaixaDePassagemPlanejada {
  /** Posição no plano (m). */
  at: Vec2;
  /** Distância (mm) do início do trecho, medida pela linha do traçado. */
  distanciaMm: number;
  motivo: MotivoCaixaPassagem;
}

export interface AvisoTrecho {
  codigo: 'trecho_sem_caixa_longo' | 'curvas_entre_caixas';
  valor: number;
  limite: number;
}

export interface PlanoCaixasDePassagem {
  /** Caixas a inserir; vazio quando a inserção automática está desligada ou nada passa dos limites. */
  caixas: CaixaDePassagemPlanejada[];
  /** O que fica acima dos limites SEM as caixas: com a inserção ligada, vem vazio (as caixas resolvem). */
  avisos: AvisoTrecho[];
}

export interface TrechoParaCaixas {
  /** Linha do traçado em metros (planta); cada vértice interno é uma curva. */
  pontos: readonly Vec2[];
}

const dist = (a: Vec2, b: Vec2): number => Math.hypot(b.x - a.x, b.y - a.y);
const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/**
 * Onde entram caixas de passagem num traçado: a cada `eletroduto.maxTrechoSemCaixa` (mm) de trecho reto (espaçadas por igual) e
 * quando as curvas desde a última caixa passam de `eletroduto.maxCurvasEntreCaixas` (a caixa entra NO vértice, no lugar da curva).
 * Com `inserir` falso (padrão da interface), não cria nada e devolve só os avisos do que passa dos limites.
 */
export function planejarCaixasDePassagem(p: Project, trecho: TrechoParaCaixas, inserir = false): PlanoCaixasDePassagem {
  const maxReto = nota(p, 'eletroduto.maxTrechoSemCaixa', 15000);
  const maxCurvas = nota(p, 'eletroduto.maxCurvasEntreCaixas', 3);
  const pts = trecho.pontos;
  const pernas: number[] = [];
  for (let i = 0; i + 1 < pts.length; i++) pernas.push(dist(pts[i]!, pts[i + 1]!) * 1000);

  if (!inserir) {
    const avisos: AvisoTrecho[] = [];
    const maiorReto = Math.max(0, ...pernas);
    const curvas = Math.max(0, pernas.length - 1);
    if (maiorReto > maxReto) avisos.push({ codigo: 'trecho_sem_caixa_longo', valor: Math.round(maiorReto), limite: maxReto });
    if (curvas > maxCurvas) avisos.push({ codigo: 'curvas_entre_caixas', valor: curvas, limite: maxCurvas });
    return { caixas: [], avisos };
  }

  const caixas: CaixaDePassagemPlanejada[] = [];
  let acumulado = 0;
  let curvasDesde = 0;
  for (let i = 0; i < pernas.length; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const L = pernas[i]!;
    if (i > 0) {
      curvasDesde += 1;
      if (curvasDesde > maxCurvas) {
        caixas.push({ at: { ...a }, distanciaMm: acumulado, motivo: 'curvas' });
        curvasDesde = 0;
      }
    }
    const k = L > maxReto ? Math.ceil(L / maxReto) - 1 : 0;
    for (let j = 1; j <= k; j++) {
      const d = (j * L) / (k + 1);
      caixas.push({ at: lerp(a, b, d / L), distanciaMm: acumulado + d, motivo: 'comprimento' });
      curvasDesde = 0;
    }
    acumulado += L;
  }
  return { caixas, avisos: [] };
}

/* --- Troca da caixa com eletrodutos ligados (M51/M55) -------------------------------------------------------------- */

/**
 * A caixa como está no projeto e como fica depois da troca (família, tipo, pose e tamanho), mais a família nova. A família nova
 * pode ainda não estar no projeto: o plano a usa para resolver as portas, e quem aplica a grava antes (é o que a M51 já faz).
 */
export interface TrocaDeCaixa {
  atual: Component;
  nova: Component;
  familia: Familia;
}

/** Plano de religação dos eletrodutos ligados à caixa: patches ou o motivo para NÃO trocar a caixa. */
export interface PlanoReconexaoEletrodutos {
  ok: boolean;
  /** Recusa: algum eletroduto ligado não tem como acompanhar as portas novas. */
  motivo?: string;
  /** Novas poses e comprimentos dos eletrodutos (mesma forma do `updateComponent`). */
  patches: { id: Id; patch: PatchComponente }[];
  avisos: string[];
}

const falhaDeReconexao = (motivo: string): PlanoReconexaoEletrodutos => ({ ok: false, motivo, patches: [], avisos: [] });

const produtoEscalar = (u: readonly number[], v: readonly number[]): number => (u[0] ?? 0) * (v[0] ?? 0) + (u[1] ?? 0) * (v[1] ?? 0) + (u[2] ?? 0) * (v[2] ?? 0);
const mesmoSentido = (u: readonly number[], v: readonly number[]): boolean => produtoEscalar(u, v) > 0.999;
const sentidosOpostos = (u: readonly number[], v: readonly number[]): boolean => produtoEscalar(u, v) < -0.999;

/** Portas da instância já no mundo (posição e direção em metros), lidas do motor do Tubo. */
function portasNoMundo(p: Project, c: Component): LigacaoNoMundo[] {
  return (resolverComponente(p, c).ligacoes ?? []).map((l) => ligacaoNoMundo(l, c));
}

function nomeDaPeca(p: Project, c: Component): string {
  return p.componentFamilies?.[c.familyId]?.nome ?? (c.mark.trim() || c.id);
}

/** Uma ponta de eletroduto ligada a uma porta da caixa que mudou de posição. */
interface PontaReligada {
  /** Porta da caixa (id da ligação na família da caixa). */
  portaDaCaixa: string;
  /** Porta do eletroduto ligada a ela. */
  portaDoTubo: string;
  ponta: 'a' | 'b';
  /** Porta nova da caixa, já no mundo. */
  destino: LigacaoNoMundo;
  /** Sistema da conexão da caixa (para completar a outra ponta, quando falta). */
  sistemaId?: Id;
}

/**
 * Planeja a religação dos eletrodutos ligados à caixa quando ela troca de família, de tipo, de pose ou de tamanho (ficha
 * M51, com o motor do Tubo): cada ponta ligada a uma porta da caixa vai para a porta NOVA de mesma direção, e o resto do
 * trecho fica onde está (o comprimento é recalculado). Função PURA: devolve os patches dos eletrodutos sem tocar o projeto.
 * Recusa (`ok` falso) quando a porta do eletroduto já está ligada a outro componente, quando o vizinho não é um trecho
 * reto de tubo (uma curva, por exemplo), quando a caixa nova não tem a porta na mesma direção ou quando o trecho ficaria
 * de costas para a porta. Quem chama NÃO troca a caixa nesse caso. Sem eletroduto ligado, devolve `ok` sem patches.
 */
export function planejarReconexaoDosEletrodutos(p: Project, troca: TrocaDeCaixa): PlanoReconexaoEletrodutos {
  const { atual, nova, familia } = troca;
  const conexoes = atual.ligacoes ?? {};
  if (Object.keys(conexoes).length === 0) return { ok: true, patches: [], avisos: [] };

  // A família nova pode não estar no projeto ainda: entra só para resolver as portas da caixa depois da troca.
  const pNovo: Project = { ...p, componentFamilies: { ...(p.componentFamilies ?? {}), [familia.id]: p.componentFamilies?.[familia.id] ?? familia } };
  const portasVelhas = portasNoMundo(p, atual);
  const portasNovas = portasNoMundo(pNovo, nova);
  if (portasVelhas.length === 0 || portasNovas.length === 0) return falhaDeReconexao('A caixa não tem portas para religar os eletrodutos.');

  // Mesma porta (id) e mesma direção: é a "entrada de mesma direção" da ficha.
  const destinoDaPorta = new Map<string, LigacaoNoMundo>();
  for (const portaAntiga of Object.keys(conexoes)) {
    const velha = portasVelhas.find((l) => l.id === portaAntiga);
    if (!velha) return falhaDeReconexao(`A porta "${portaAntiga}" da caixa não existe na família atual.`);
    const novaDaPorta = portasNovas.find((l) => l.id === portaAntiga && mesmoSentido(l.direcaoMundo, velha.direcaoMundo));
    if (!novaDaPorta) return falhaDeReconexao(`A caixa nova não tem a entrada "${portaAntiga}" na mesma direção.`);
    destinoDaPorta.set(portaAntiga, novaDaPorta);
  }

  // Junta as duas pontas do mesmo trecho (um tubo pode estar ligado à caixa nas duas pontas).
  const porTubo = new Map<Id, { comp: Component; tubo: NonNullable<ReturnType<typeof lerTuboMov>>; pontas: PontaReligada[] }>();
  for (const [portaDaCaixa, conexao] of Object.entries(conexoes)) {
    const comp = p.elements[conexao.componenteId];
    if (!isComponent(comp)) return falhaDeReconexao(`O eletroduto ligado à entrada "${portaDaCaixa}" não existe no projeto.`);
    const volta = comp.ligacoes?.[conexao.ligacaoId];
    if (volta && (volta.componenteId !== atual.id || volta.ligacaoId !== portaDaCaixa)) {
      return falhaDeReconexao(`A porta "${conexao.ligacaoId}" de ${nomeDaPeca(p, comp)} já está ligada a outro componente.`);
    }
    if (!volta && conexao.sistemaId !== undefined && p.sistemasMep?.[conexao.sistemaId] === undefined) {
      return falhaDeReconexao(`O sistema da ligação da entrada "${portaDaCaixa}" não existe no projeto.`);
    }
    const tubo = lerTuboMov(p, comp);
    if (!tubo) return falhaDeReconexao(`${nomeDaPeca(p, comp)} não é um trecho reto de eletroduto e não tem como acompanhar a caixa.`);
    const ponta = conexao.ligacaoId === tubo.idA ? 'a' : conexao.ligacaoId === tubo.idB ? 'b' : null;
    if (!ponta) return falhaDeReconexao(`${nomeDaPeca(p, comp)} não tem a porta "${conexao.ligacaoId}" nas pontas do trecho.`);
    const destino = destinoDaPorta.get(portaDaCaixa);
    if (!destino) return falhaDeReconexao(`A caixa nova não tem a entrada "${portaDaCaixa}".`);
    const registro = porTubo.get(comp.id);
    const pontaReligada: PontaReligada = { portaDaCaixa, portaDoTubo: conexao.ligacaoId, ponta, destino, ...(conexao.sistemaId !== undefined ? { sistemaId: conexao.sistemaId } : {}) };
    if (registro) registro.pontas.push(pontaReligada);
    else porTubo.set(comp.id, { comp, tubo, pontas: [pontaReligada] });
  }

  const patches: { id: Id; patch: PatchComponente }[] = [];
  for (const { comp, tubo, pontas } of porTubo.values()) {
    const pontos: Record<'a' | 'b', PontoSegmento> = { a: tubo.a.posicaoMundo, b: tubo.b.posicaoMundo };
    for (const ponta of pontas) pontos[ponta.ponta] = ponta.destino.posicaoMundo;
    const trecho = trechoDeTubo(pontos.a, pontos.b, { id: comp.familyId }, tubo.dn, { id: comp.id, levelId: comp.levelId });
    if (!trecho) return falhaDeReconexao(`${nomeDaPeca(p, comp)} não pôde ser religado: o trecho ficaria sem comprimento ou sem bitola.`);

    const candidato: Component = {
      ...comp,
      x: trecho.x,
      y: trecho.y,
      z: trecho.z,
      rotation: trecho.rotation,
      inclinacao: trecho.inclinacao,
      values: { ...(comp.values ?? {}), L: trecho.values?.L ?? comp.values?.L ?? 0 },
    };
    const portasDoCandidato = portasNoMundo(p, candidato);
    for (const ponta of pontas) {
      const porta = portasDoCandidato.find((l) => l.id === ponta.portaDoTubo);
      if (!porta) return falhaDeReconexao(`${nomeDaPeca(p, comp)} não tem a porta "${ponta.portaDoTubo}" no trecho novo.`);
      if (!sentidosOpostos(porta.direcaoMundo, ponta.destino.direcaoMundo)) {
        return falhaDeReconexao(`${nomeDaPeca(p, comp)} ficaria de costas para a entrada "${ponta.portaDaCaixa}" da caixa nova.`);
      }
    }
    // Projeto antigo com a conexão gravada só na caixa: completa a outra ponta (recíproca) no mesmo passo.
    const faltantes = pontas.filter((ponta) => comp.ligacoes?.[ponta.portaDoTubo] === undefined);
    const ligacoes: Record<string, ConexaoComponente> | undefined = faltantes.length === 0 ? undefined : {
      ...(comp.ligacoes ?? {}),
      ...Object.fromEntries(faltantes.map((ponta): [string, ConexaoComponente] => [ponta.portaDoTubo, { componenteId: atual.id, ligacaoId: ponta.portaDaCaixa, ...(ponta.sistemaId !== undefined ? { sistemaId: ponta.sistemaId } : {}) }])),
    };
    const values = { ...(comp.values ?? {}), L: trecho.values?.L ?? comp.values?.L ?? 0 };
    patches.push({ id: comp.id, patch: { x: trecho.x, y: trecho.y, z: trecho.z, rotation: trecho.rotation, inclinacao: trecho.inclinacao, values, ...(ligacoes ? { ligacoes } : {}) } });
  }
  return { ok: true, patches, avisos: [] };
}
