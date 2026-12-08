import { acharPlantaIncendio, isComponent, type Component, type Familia, type Id, type Project } from '@hestia/model';
import { diagnosticarRede, type Diagnostico } from './componentes/diagnosticoRede.ts';
import { classeDoPonto, classeEletrica } from './eletrica/classeEletrica.ts';
import { resolveRooms } from './rooms.ts';
import { verificarAlarme } from './preventivo/alarmeEmergencia.ts';
import { extintoresDoNivel, verificarExtintores } from './preventivo/extintores.ts';
import { verificarHidrantes } from './preventivo/hidrantes.ts';
import { verificarRotasDeFuga } from './preventivo/rotaFuga.ts';
import { verificarDetectores, verificarSprinklers } from './preventivo/sprinklersDetectores.ts';

/*
 * PRÓXIMO PASSO (ficha M62): lista, pelo estado do projeto, o que o usuário pode fazer agora em cada disciplina, na ordem de
 * prioridade. Função pura; não altera o projeto; ignora as chaves de `Project.proximoPassoIgnorados`. NUNCA diz onde colocar um
 * ponto elétrico: só que falta o passo (ex.: "coloque os pontos elétricos"). O texto vem pela chave de tradução (`textoChave`,
 * dicionário `m62_*`); `texto` é o português padrão, para testes e para quem não traduz.
 */

export type TipoAcaoProximoPasso = 'ferramenta' | 'botao' | 'painel';

export interface PassoSugerido {
  chave: string;
  /** Chave do dicionário de interface (sem o prefixo `m62_`); vários passos podem partilhar a mesma. */
  textoChave: string;
  /** Texto padrão em português. */
  texto: string;
  /** Valores do texto (`{n}`, `{sistema}`). */
  args?: Record<string, string | number>;
  /** O que um clique faz: abre uma ferramenta (`ToolId`), roda um botão da faixa (`ActionId`) ou abre um painel (diálogo ou conferência do preventivo). */
  acao: { tipo: TipoAcaoProximoPasso; alvo: string };
  /** Disciplina de trabalho a que a regra pertence (`geral` vale para todas). */
  disciplina: 'hidrossanitario' | 'eletrico' | 'incendio' | 'geral';
}

export interface ContextoProximoPasso {
  /** Disciplina de trabalho ativa: `hidrossanitario`, `eletrico`, `incendio` (planta de incêndio ativa) ou outra (só as regras gerais). */
  disciplina: string;
  nivelId: Id;
}

/** Códigos de diagnóstico que são da elétrica (os demais, de uma instância hidráulica, são da rede de tubos). */
const CODIGOS_ELETRICOS = new Set(['circuito_sem_quadro', 'ponto_sem_eletroduto', 'dispositivo_sem_eletroduto', 'quadro_sem_posicao', 'ponto_potencia_zero']);
const DOMINIOS_APARELHO = ['agua_fria', 'agua_quente', 'esgoto'];
const CATEGORIAS_DE_REDE = ['tubulacao', 'conexao_tubo', 'reservatorio'];

const passo = (chave: string, textoChave: string, texto: string, acao: PassoSugerido['acao'], disciplina: PassoSugerido['disciplina'], args?: PassoSugerido['args']): PassoSugerido =>
  ({ chave, textoChave, texto, acao, disciplina, ...(args ? { args } : {}) });

const familiaDe = (p: Project, c: Component): Familia | undefined => p.componentFamilies?.[c.familyId];
const dominiosDe = (f: Familia | undefined): string[] => (f?.ligacoes ?? []).map((l) => l.dominio);
const ehIncendio = (c: Component): boolean => c.familyId.startsWith('fam_inc_');

/** Aparelho hidráulico: família hidrossanitária com água ou esgoto que não é tubo, conexão, reservatório nem equipamento de incêndio. */
function ehAparelho(p: Project, c: Component): boolean {
  const f = familiaDe(p, c);
  if (!f || ehIncendio(c) || f.disciplina !== 'hidrossanitario' || CATEGORIAS_DE_REDE.includes(f.categoria)) return false;
  return dominiosDe(f).some((d) => DOMINIOS_APARELHO.includes(d));
}

function disciplinaDoDiagnostico(p: Project, d: Diagnostico): 'hidrossanitario' | 'eletrico' | null {
  if (CODIGOS_ELETRICOS.has(d.codigo)) return 'eletrico';
  const e = p.elements[d.elementId];
  const f = isComponent(e) ? familiaDe(p, e) : undefined;
  return f?.disciplina === 'eletrico' ? 'eletrico' : f?.disciplina === 'hidrossanitario' ? 'hidrossanitario' : null;
}

function hidrossanitario(p: Project, ctx: ContextoProximoPasso, todos: Component[], aviso: Diagnostico[]): PassoSugerido[] {
  const out: PassoSugerido[] = [];
  const aparelhos = todos.filter((c) => ehAparelho(p, c));
  const temAmbiente = (() => { try { return resolveRooms(p, ctx.nivelId).some((r) => r.problem === null); } catch { return false; } })();
  if (aparelhos.length === 0) {
    if (temAmbiente) out.push(passo('hidro.sem_aparelho', 'hidro_sem_aparelho', 'Coloque os aparelhos sanitários.', { tipo: 'botao', alvo: 'familiasHidro' }, 'hidrossanitario'));
    return out;
  }
  const ids = new Set(aparelhos.map((c) => c.id));
  const portasAbertas = aviso.filter((d) => d.codigo === 'ligacao_aberta' && ids.has(d.elementId));
  if (portasAbertas.length > 0) out.push(passo('hidro.portas_abertas', 'hidro_portas_abertas', 'Ligue as portas dos aparelhos.', { tipo: 'botao', alvo: 'verificarRede' }, 'hidrossanitario', { n: portasAbertas.length }));
  for (const [dominio, nome] of [['agua_fria', 'água fria'], ['esgoto', 'esgoto']] as const) {
    if (!aparelhos.some((c) => dominiosDe(familiaDe(p, c)).includes(dominio))) continue;
    const temRede = todos.some((c) => { const f = familiaDe(p, c); return f !== undefined && CATEGORIAS_DE_REDE.includes(f.categoria) && dominiosDe(f).includes(dominio); });
    if (!temRede) out.push(passo(`hidro.sem_prumada_${dominio}`, 'hidro_sem_prumada', `Coloque a prumada de ${nome}.`, { tipo: 'botao', alvo: 'familiasHidro' }, 'hidrossanitario', { sistema: nome }));
  }
  const temVentilacao = todos.some((c) => c.familyId.startsWith('fam_vent') || dominiosDe(familiaDe(p, c)).includes('ventilacao'));
  if (aparelhos.some((c) => dominiosDe(familiaDe(p, c)).includes('esgoto')) && !temVentilacao) out.push(passo('hidro.sem_ventilacao', 'hidro_sem_ventilacao', 'Falta ventilação do esgoto.', { tipo: 'botao', alvo: 'familiasHidro' }, 'hidrossanitario'));
  const temCobertura = Object.values(p.elements).some((e) => e.kind === 'roof');
  const temPluvial = todos.some((c) => dominiosDe(familiaDe(p, c)).includes('pluvial'));
  if (temCobertura && !temPluvial) out.push(passo('hidro.sem_pluvial', 'hidro_sem_pluvial', 'Coloque calhas e prumadas pluviais.', { tipo: 'botao', alvo: 'familiasHidro' }, 'hidrossanitario'));
  const restantes = aviso.filter((d) => disciplinaDoDiagnostico(p, d) === 'hidrossanitario' && !(d.codigo === 'ligacao_aberta' && ids.has(d.elementId)));
  if (restantes.length > 0) out.push(passo('hidro.rede_com_avisos', 'hidro_rede_avisos', `Corrija ${restantes.length} aviso(s) da rede.`, { tipo: 'painel', alvo: 'redeDiagnostico' }, 'hidrossanitario', { n: restantes.length }));
  return out;
}

function eletrico(p: Project, ctx: ContextoProximoPasso, todos: Component[], aviso: Diagnostico[]): PassoSugerido[] {
  const out: PassoSugerido[] = [];
  const doNivel = todos.filter((c) => c.levelId === ctx.nivelId);
  const pontos = doNivel.filter((c) => { const k = classeDoPonto(p, c); return k === 'tomada' || k === 'interruptor' || k === 'luminaria'; });
  const circuitos = Object.values(p.circuitosEletricos ?? {});
  if (pontos.length === 0) {
    out.push(passo('ele.sem_pontos', 'ele_sem_pontos', 'Coloque os pontos elétricos (tomadas, interruptores e luminárias).', { tipo: 'botao', alvo: 'familiasEletrico' }, 'eletrico'));
    return out;
  }
  if (!todos.some((c) => classeEletrica(p, c) === 'quadro')) out.push(passo('ele.sem_quadro', 'ele_sem_quadro', 'Coloque o quadro de distribuição.', { tipo: 'botao', alvo: 'familiasEletrico' }, 'eletrico'));
  const emCircuito = new Set(circuitos.flatMap((c) => c.pontos.map((q) => q.componenteId)));
  const foraDeCircuito = pontos.filter((c) => { const k = classeDoPonto(p, c); return (k === 'tomada' || k === 'luminaria') && !emCircuito.has(c.id); });
  if (foraDeCircuito.length > 0) out.push(passo('ele.sem_circuito', 'ele_sem_circuito', 'Crie os circuitos.', { tipo: 'painel', alvo: 'circuitos' }, 'eletrico', { n: foraDeCircuito.length }));
  const eletricos = aviso.filter((d) => disciplinaDoDiagnostico(p, d) === 'eletrico');
  const semLigacao = eletricos.filter((d) => d.codigo === 'ponto_sem_eletroduto' || d.codigo === 'dispositivo_sem_eletroduto');
  if (semLigacao.length > 0) out.push(passo('ele.sem_ligacao', 'ele_sem_ligacao', 'Ligue os pontos ao quadro.', { tipo: 'ferramenta', alvo: 'eletroduto' }, 'eletrico', { n: semLigacao.length }));
  const outros = eletricos.filter((d) => !semLigacao.includes(d));
  if (outros.length > 0) out.push(passo('ele.avisos', 'ele_avisos', `Confira ${outros.length} aviso(s) da elétrica.`, { tipo: 'painel', alvo: 'redeDiagnostico' }, 'eletrico', { n: outros.length }));
  if (out.length === 0 && circuitos.length > 0) out.push(passo('ele.conferir_carga', 'ele_conferir_carga', 'Confira o quadro de cargas e as notas de projeto.', { tipo: 'painel', alvo: 'quadroDeCargas' }, 'eletrico'));
  return out;
}

function incendio(p: Project, ctx: ContextoProximoPasso, todos: Component[]): PassoSugerido[] {
  const out: PassoSugerido[] = [];
  const temPlanta = acharPlantaIncendio(p, ctx.nivelId) !== undefined;
  const equipamentos = todos.filter(ehIncendio);
  if (!temPlanta && equipamentos.length === 0) {
    out.push(passo('inc.preparar', 'inc_preparar', 'Prepare o projeto de incêndio.', { tipo: 'botao', alvo: 'incendioPreparar' }, 'incendio'));
    return out;
  }
  const escopos: [string, () => unknown[]][] = [
    ['extintores', () => (extintoresDoNivel(p, ctx.nivelId).length > 0 ? verificarExtintores(p, ctx.nivelId) : [])],
    ['hidrantes', () => verificarHidrantes(p, ctx.nivelId)],
    ['sprinklers', () => [...verificarSprinklers(p, ctx.nivelId), ...verificarDetectores(p, ctx.nivelId)]],
    ['alarme', () => verificarAlarme(p, ctx.nivelId)],
    ['rotaFuga', () => verificarRotasDeFuga(p, ctx.nivelId)],
  ];
  let total = 0;
  let primeiro: string | null = null;
  for (const [escopo, verificar] of escopos) {
    const n = verificar().length;
    if (n > 0 && primeiro === null) primeiro = escopo;
    total += n;
  }
  if (primeiro !== null) out.push(passo('inc.avisos', 'inc_avisos', `Corrija ${total} aviso(s) do preventivo.`, { tipo: 'painel', alvo: `preventivo:${primeiro}` }, 'incendio', { n: total }));
  return out;
}

/** Passos sugeridos, do mais prioritário ao menos. Lista vazia = nada a sugerir (ou tudo ignorado). Nunca lança. */
export function listarProximosPassos(p: Project, ctx: ContextoProximoPasso): PassoSugerido[] {
  try {
    const todos = Object.values(p.elements).filter((e): e is Component => isComponent(e));
    const ignorados = new Set(p.proximoPassoIgnorados ?? []);
    const passos: PassoSugerido[] = [];
    // Sem paredes nada mais faz sentido (ambientes, aparelhos e pontos dependem delas): é sempre o primeiro passo.
    if (!Object.values(p.elements).some((e) => e.kind === 'wall')) {
      passos.push(passo('geral.sem_paredes', 'geral_sem_paredes', 'Desenhe as paredes primeiro.', { tipo: 'ferramenta', alvo: 'wall' }, 'geral'));
    } else {
      const aviso = ctx.disciplina === 'hidrossanitario' || ctx.disciplina === 'eletrico' ? diagnosticarRede(p) : [];
      if (ctx.disciplina === 'hidrossanitario') passos.push(...hidrossanitario(p, ctx, todos, aviso));
      if (ctx.disciplina === 'eletrico') passos.push(...eletrico(p, ctx, todos, aviso));
      if (ctx.disciplina === 'hidrossanitario' || ctx.disciplina === 'incendio') passos.push(...incendio(p, ctx, todos));
      const temAlgo = todos.some((c) => ehAparelho(p, c)) || Object.keys(p.circuitosEletricos ?? {}).length > 0;
      const conferida = Object.values(p.notasProjeto ?? {}).some((n) => n.conferidoPor !== undefined && n.conferidoPor !== '');
      if (temAlgo && !conferida) passos.push(passo('geral.notas', 'geral_notas', 'Revise as notas de projeto.', { tipo: 'painel', alvo: 'notasProjeto' }, 'geral'));
    }
    return passos.filter((x) => !ignorados.has(x.chave));
  } catch {
    return [];
  }
}
