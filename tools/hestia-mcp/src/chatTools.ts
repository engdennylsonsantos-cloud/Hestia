/**
 * Ferramentas expostas ao modelo no chat nativo (formato OpenAI `tools`).
 *
 * Enxutas de propósito: o modelo consulta (`hestia_query`), descobre o registro (`hestia_schema`), executa uma ação
 * (`hestia_action`, ensaio por padrão) e pede uma captura (`hestia_capture`). Toda execução passa pelas portas do
 * host (`HostTransport`); nada aqui abre um caminho privilegiado. O resultado é JSON pequeno: captura devolve só
 * metadados e qualquer texto acima do teto é encurtado antes de voltar ao contexto do modelo.
 */

import type { CaptureKind, CaptureRequest, CaptureResult } from '../../../packages/action-api/src/capture.ts';
import { ActionError } from '../../../packages/action-api/src/types.ts';
import type { DescribedAction, JsonValue } from '../../../packages/action-api/src/types.ts';
import type { ActionRunOutput, ApplyOptions, ApplyResult, UndoResult } from './host.ts';
import { diffOf, isRecord, type ProposalDiff } from './support.ts';

/** Teto do texto de um resultado de ferramenta enviado de volta ao modelo. */
export const CHAT_TOOL_RESULT_MAX = 4096;
/** Teto do detalhe curto mostrado no painel (`chat.event` tipo `tool`). */
const DETAIL_MAX = 160;

/** O que o humano vê no cartão "Confirmar antes de aplicar". */
export interface ChatProposta {
  readonly title: string;
  readonly summary: string;
}

/**
 * Contexto de UM pedido do chat: o grupo que junta os lotes num único passo de desfazer, a permissão de gravar
 * (cartão Aplicar/Descartar, quando ligado) e o aviso de lote aplicado.
 */
export interface ChatToolContext {
  readonly group: string;
  readonly permitir: (proposta: ChatProposta) => Promise<boolean>;
  readonly aoAplicar: () => void;
}

/** Executor injetável (o bridge liga nas portas do host; os testes usam um spy). */
export type ChatToolExecutor = (name: string, args: unknown, contexto?: ChatToolContext) => Promise<unknown>;

export interface ChatToolDefinition {
  readonly type: 'function';
  readonly function: {
    readonly name: string;
    readonly description: string;
    readonly parameters: Readonly<Record<string, unknown>>;
  };
}

export interface ChatToolPorts {
  readonly query: (kind: string, params: Readonly<Record<string, JsonValue>>) => Promise<JsonValue | undefined>;
  readonly listActions: () => Promise<readonly DescribedAction[]>;
  readonly describeAction: (id: string) => Promise<DescribedAction | undefined>;
  readonly runAction: (id: string, params: Readonly<Record<string, JsonValue>>) => Promise<ActionRunOutput>;
  readonly apply: (id: string, commands: readonly unknown[], options: ApplyOptions) => Promise<ApplyResult>;
  readonly capture: (request: CaptureRequest) => Promise<CaptureResult>;
  /** Desfaz o último passo desta sessão (o app só desfaz o que o próprio agente gravou). */
  readonly undo?: () => Promise<UndoResult>;
  /** Contexto do pedido: sem ele (testes/MCP), grava direto, depois do ensaio. */
  readonly contexto?: ChatToolContext;
}

/** `detail` alimenta o evento `tool`; `result` é o JSON pequeno devolvido ao modelo. */
export interface ChatToolOutcome {
  readonly detail: string;
  readonly result: JsonValue;
}

const PARAMS: Readonly<Record<string, unknown>> = {
  type: 'object',
  description: 'parâmetros da ação; o registro do host valida os campos',
};

export const CHAT_SYSTEM_PROMPT =
  'Você é o assistente do Hestia e PODE alterar o projeto pelas ferramentas. ' +
  'Seja direto: quando o usuário pedir para criar/aplicar, chame hestia_action com apply:true; o bridge ensaia o lote ' +
  'antes de gravar e, se o usuário ligou "Confirmar antes de aplicar", ele vê um cartão e decide. Se a ferramenta ' +
  'responder discarded:true, o usuário recusou: pare, não tente de outro jeito e pergunte o que prefere. ' +
  'Para desfazer o que você aplicou, use hestia_undo (um passo por vez; o pedido inteiro é um único passo). ' +
  'Cada resposta sua pode trazer VÁRIAS chamadas de ferramenta: faça TODAS as ações independentes de uma etapa na ' +
  'mesma resposta (em paralelo) e não gaste rodada com hestia_schema para as ações abaixo (os parâmetros estão aqui). ' +
  'Para alterar algo que já existe, leia primeiro (hestia_query elementos.listar / elemento.ler) em vez de adivinhar ids. ' +
  'Padrões: nível lv_0 (Térreo), parede wt_alv14 (18,4 cm), porta ot_p80, janela ot_j120, altura 2.8, piso ft_ceram. ' +
  'MODELAGEM (como um arquiteto no Revit): paredes pelo EIXO, circuitos fechados (cantos e T nos mesmos pontos), cada ' +
  'cômodo é um circuito fechado; diga na resposta que L×P são medidas de eixo. PROGRAMA: planeje o layout numa grade ' +
  'simples ANTES de desenhar, em faixas retas (social na frente: sala+cozinha; íntima nos fundos: quartos e banheiro, ' +
  'ligados por um corredor de ~1,1 m) e respeite áreas mínimas: sala ≥ 12 m², cozinha ≥ 7 m², quarto ≥ 9 m² (lado ≥ ' +
  '2,8 m), banheiro ≥ 3,5 m² (lado ≥ 1,5 m); sem cômodos em lasca e sem repartir uma faixa em partes desiguais ' +
  'demais. Divisórias internas em wt_alv9, externas em wt_alv14. ' +
  'ETAPAS para uma casa/sala (6 a 7 rodadas): ' +
  '(1) TODAS as parede.criar juntas {a:{x,y}, b:{x,y}, levelId, typeId, height}: 4 externas + divisórias; ' +
  '(2) juntas: ambiente.criar {levelId, nome, contorno:[{x,y}...]} um por cômodo (contorno aproximado DENTRO do cômodo; ' +
  'devolve o id), laje.criar {levelId, modo:"perimetro"} e, se pedido, cobertura.criar {levelId, modo:"perimetro", ' +
  'beiral:0.5, params:{shape:"gable"}} (duas águas); ' +
  '(3) juntas: piso.criar {levelId, modo:"ambiente", ambienteId, typeId:"ft_acab", sobreLaje:true} por cômodo (o ' +
  'piso fica SOBRE a laje; sem laje use o tipo ft_ceram sem sobreLaje), forro.criar {levelId, modo:"ambiente", ' +
  'ambienteId} idem, e as aberturas ' +
  'abertura.criar {hostId (id da parede), typeId, offset (m desde o ponto a da parede)}; ' +
  '(4) com telhado: parede.editar {id, patch:{attachTopToRoof:true}} em TODAS as paredes do nível, juntas (o topo ' +
  'acompanha o telhado; sem isso as paredes atravessam o telhado e o modelo avisa); ' +
  '(5) cotas.automaticas {levelId}; (6) confira com hestia_query projeto.resumo e responda. ' +
  'REGRA: NUNCA use o eixo das paredes como contorno de piso, laje ou telhado: laje e telhado seguem a face EXTERNA ' +
  '(modo:"perimetro"), piso e forro de cada cômodo seguem a face INTERNA (modo:"ambiente" com ambienteId). Só use ' +
  '"contorno" literal sem paredes. Aberturas: porta entre cômodos que se comunicam e na fachada, janelas nas paredes ' +
  'externas de cada cômodo (banheiro e cozinha também), a mais de ~0,3 m de cantos e de outras aberturas. ' +
  'Responda em português, curto, dizendo o que foi aplicado e as suposições.';

export const CHAT_TOOLS: readonly ChatToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'hestia_query',
      description:
        'Consulta de leitura do projeto (sem alterar nada): resumo, níveis, elementos, tipos, seleção. ' +
        'Exemplos de kind: "projeto.resumo", "niveis.listar", "elementos.listar", "elemento.ler", ' +
        '"tipos.listar", "selecao.ler".',
      parameters: {
        type: 'object',
        properties: {
          kind: { type: 'string', description: 'id da consulta no registro do host' },
          params: PARAMS,
        },
        required: ['kind'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'hestia_schema',
      description:
        'Lista o catálogo de ações do host (id, grupo, mutates) ou descreve uma ação com "id", incluindo os ' +
        'parâmetros aceitos. Use antes de "hestia_action" para não adivinhar campos.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'id da ação; omitido devolve o catálogo' },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'hestia_action',
      description:
        'Executa uma ação headless do registro do host. apply=false (padrão) só ensaia: devolve o diff e NÃO grava. ' +
        'apply=true grava o lote atômico (um único desfazer). Use "hestia_schema" para descobrir id e parâmetros.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'id da ação, ex.: "nivel.criar"' },
          params: PARAMS,
          apply: {
            type: 'boolean',
            description: 'false (padrão) ensaia e devolve o diff; true aplica o lote de verdade',
          },
        },
        required: ['id'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'hestia_undo',
      description:
        'Desfaz o último passo que VOCÊ aplicou (todo o pedido anterior é um único passo). Recusa se o usuário ' +
        'alterou o projeto depois; nesse caso aplique um lote corretivo em vez de desfazer.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'hestia_capture',
      description:
        'Captura determinística da vista e devolve metadados (kind, mime, largura, altura). A imagem não entra no ' +
        'contexto do chat no MVP. Em "plan" informe levelId; em "section", sectionId; em "sheet", sheetId.',
      parameters: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['plan', '3d', 'section', 'sheet'] },
          levelId: { type: 'string', description: 'nível (plan)' },
          sectionId: { type: 'string', description: 'seção (section)' },
          sheetId: { type: 'string', description: 'prancha (sheet)' },
          width: { type: 'integer', minimum: 64, maximum: 4096 },
          height: { type: 'integer', minimum: 64, maximum: 4096 },
        },
        required: ['kind'],
        additionalProperties: false,
      },
    },
  },
];

type Args = Readonly<Record<string, JsonValue>>;

function argsDe(valor: unknown): Args {
  if (valor === undefined) return {};
  if (!isRecord(valor)) throw new ActionError('invalid_params', 'argumentos da ferramenta devem ser objeto');
  return valor as Args;
}

function textoObrigatorio(args: Args, chave: string, max: number): string {
  const valor = args[chave];
  if (typeof valor !== 'string' || valor.trim().length === 0) {
    throw new ActionError('invalid_params', `"${chave}" deve ser texto não vazio`);
  }
  const texto = valor.trim();
  if (texto.length > max) throw new ActionError('invalid_params', `"${chave}" deve ter no máximo ${max} caracteres`);
  return texto;
}

function textoOpcional(args: Args, chave: string, max: number): string | undefined {
  const valor = args[chave];
  if (valor === undefined || valor === null) return undefined;
  if (typeof valor !== 'string' || valor.trim().length === 0) {
    throw new ActionError('invalid_params', `"${chave}" deve ser texto não vazio`);
  }
  const texto = valor.trim();
  if (texto.length > max) throw new ActionError('invalid_params', `"${chave}" deve ter no máximo ${max} caracteres`);
  return texto;
}

function parametros(args: Args): Readonly<Record<string, JsonValue>> {
  const valor = args.params;
  if (valor === undefined || valor === null) return {};
  if (!isRecord(valor)) throw new ActionError('invalid_params', '"params" deve ser objeto');
  return valor as Readonly<Record<string, JsonValue>>;
}

function booleanoOpcional(args: Args, chave: string, padrao: boolean): boolean {
  const valor = args[chave];
  if (valor === undefined || valor === null) return padrao;
  if (typeof valor !== 'boolean') throw new ActionError('invalid_params', `"${chave}" deve ser booleano`);
  return valor;
}

function lado(args: Args, chave: string): number | undefined {
  const valor = args[chave];
  if (valor === undefined || valor === null) return undefined;
  if (typeof valor !== 'number' || !Number.isInteger(valor) || valor < 64 || valor > 4096) {
    throw new ActionError('invalid_params', `"${chave}" deve ser inteiro entre 64 e 4096`);
  }
  return valor;
}

function limitarTexto(texto: string, max: number): string {
  return texto.length > max ? `${texto.slice(0, max - 1)}…` : texto;
}

/** Mantém o JSON abaixo do teto sem devolver base64/lista gigante ao contexto do modelo. */
function saida(detail: string, result: JsonValue): ChatToolOutcome {
  const limpo = limitarTexto(detail, DETAIL_MAX);
  const completo: ChatToolOutcome = { detail: limpo, result };
  if ((JSON.stringify(completo) ?? '').length <= CHAT_TOOL_RESULT_MAX) return completo;
  const texto = JSON.stringify(result) ?? 'null';
  const base = JSON.stringify({ detail: limpo, result: { truncated: true, preview: '' } }).length;
  let corte = Math.max(0, Math.floor((CHAT_TOOL_RESULT_MAX - base - 8) / 2));
  while (corte > 0) {
    const candidato: ChatToolOutcome = { detail: limpo, result: { truncated: true, preview: texto.slice(0, corte) } };
    if ((JSON.stringify(candidato) ?? '').length <= CHAT_TOOL_RESULT_MAX) return candidato;
    corte = Math.floor(corte * 0.9);
  }
  return { detail: limpo, result: { truncated: true, preview: '' } };
}

function resumoDiff(diff: ProposalDiff): string {
  const partes = [`${diff.commands} comandos`];
  if (diff.created > 0) partes.push(`+${diff.created}`);
  if (diff.changed > 0) partes.push(`~${diff.changed}`);
  if (diff.deleted > 0) partes.push(`-${diff.deleted}`);
  return partes.join(' ');
}

function resumoConsulta(kind: string, valor: JsonValue | undefined): string {
  if (isRecord(valor)) {
    if (typeof valor.total === 'number') return `${valor.total} itens`;
    if (Array.isArray(valor.levels)) return `${valor.levels.length} níveis`;
    if (Array.isArray(valor.items)) return `${valor.items.length} itens`;
    if (typeof valor.elements === 'number') return `${valor.elements} elementos`;
    if (typeof valor.rev === 'number') return `rev ${valor.rev}`;
    if (typeof valor.name === 'string') return valor.name;
  }
  return kind;
}

function erroDeApply(resultado: Extract<ApplyResult, { ok: false }>): ActionError {
  const codigo =
    resultado.code === 'conflict' ? 'conflict' : resultado.code === 'forbidden' ? 'forbidden' : 'invalid_params';
  return new ActionError(codigo, resultado.message, { hostCode: resultado.code, rev: resultado.rev });
}

async function consultar(args: Args, portas: ChatToolPorts): Promise<ChatToolOutcome> {
  const kind = textoObrigatorio(args, 'kind', 120);
  const resultado = (await portas.query(kind, parametros(args))) ?? null;
  return saida(resumoConsulta(kind, resultado), { kind, result: resultado });
}

async function descrever(args: Args, portas: ChatToolPorts): Promise<ChatToolOutcome> {
  const id = textoOpcional(args, 'id', 160);
  if (id !== undefined) {
    const descrita = await portas.describeAction(id);
    if (!descrita) throw new ActionError('not_found', `ação desconhecida: "${id}"`);
    return saida(id, descrita as unknown as JsonValue);
  }
  const acoes = await portas.listActions();
  const resumo = acoes.map((acao) => ({ id: acao.id, group: acao.group, mutates: acao.mutates }));
  return saida(`${resumo.length} ações`, { count: resumo.length, actions: resumo });
}

async function executar(args: Args, portas: ChatToolPorts): Promise<ChatToolOutcome> {
  const id = textoObrigatorio(args, 'id', 160);
  const aplicar = booleanoOpcional(args, 'apply', false);
  const saidaAcao = await portas.runAction(id, parametros(args));
  const commands = [...saidaAcao.commands];
  const base = {
    id,
    rev: saidaAcao.rev,
    commands: commands.length,
    ...(saidaAcao.result !== undefined ? { result: saidaAcao.result } : {}),
  };
  if (commands.length === 0) {
    return saida('sem alterações', { ...base, applied: false } as unknown as JsonValue);
  }
  // Toda gravação passa antes por um ensaio do MESMO lote (valida e dá o diff); só então grava.
  const ensaio = await portas.apply(id, commands, { baseRev: saidaAcao.rev, dryRun: true });
  if (!ensaio.ok) throw erroDeApply(ensaio);
  const diff = diffOf(commands, ensaio.rehearsal);
  if (!aplicar) {
    return saida(`ensaio: ${resumoDiff(diff)}`, {
      ...base,
      dryRun: true,
      applied: false,
      diff,
    } as unknown as JsonValue);
  }
  const contexto = portas.contexto;
  if (contexto && !(await contexto.permitir({ title: id, summary: resumoDiff(diff) }))) {
    return saida('descartado pelo usuário', {
      ...base,
      dryRun: false,
      applied: false,
      discarded: true,
      message: 'o usuário não autorizou a gravação; pare e pergunte o que ele prefere',
    } as unknown as JsonValue);
  }
  const aplicado = await portas.apply(id, commands, {
    baseRev: saidaAcao.rev,
    ...(contexto ? { group: contexto.group } : {}),
  });
  if (!aplicado.ok) throw erroDeApply(aplicado);
  contexto?.aoAplicar();
  return saida(`aplicado: ${aplicado.applied} (rev ${aplicado.rev})`, {
    ...base,
    dryRun: false,
    applied: true,
    appliedCommands: aplicado.applied,
    rev: aplicado.rev,
    diff,
  } as unknown as JsonValue);
}

async function desfazer(portas: ChatToolPorts): Promise<ChatToolOutcome> {
  if (!portas.undo) throw new ActionError('internal', 'este host não oferece desfazer ao chat');
  const resultado = await portas.undo();
  if (resultado.ok) return saida(`desfeito (rev ${resultado.rev})`, { undone: true, rev: resultado.rev });
  return saida(resultado.message, { undone: false, code: resultado.code, message: resultado.message });
}

async function capturar(args: Args, portas: ChatToolPorts): Promise<ChatToolOutcome> {
  const kind = textoObrigatorio(args, 'kind', 20);
  if (kind !== 'plan' && kind !== '3d' && kind !== 'section' && kind !== 'sheet') {
    throw new ActionError('invalid_params', `captura inválida: "${kind}"`);
  }
  const levelId = textoOpcional(args, 'levelId', 160);
  const sectionId = textoOpcional(args, 'sectionId', 160);
  const sheetId = textoOpcional(args, 'sheetId', 160);
  const width = lado(args, 'width');
  const height = lado(args, 'height');
  const request: CaptureRequest = {
    kind: kind as CaptureKind,
    ...(levelId === undefined ? {} : { levelId }),
    ...(sectionId === undefined ? {} : { sectionId }),
    ...(sheetId === undefined ? {} : { sheetId }),
    ...(width === undefined ? {} : { width }),
    ...(height === undefined ? {} : { height }),
  };
  const png = await portas.capture(request);
  return saida(`png ${png.width}x${png.height}`, {
    kind: png.kind,
    mime: png.mime,
    width: png.width,
    height: png.height,
  });
}

/**
 * Executa uma ferramenta do chat. Erros de validação/host sobem como `ActionError`; o serviço os devolve ao modelo
 * como mensagem `tool` de erro, para ele corrigir o pedido. Nome desconhecido nunca vira ação no host.
 */
export async function executeChatTool(
  name: string,
  args: unknown,
  portas: ChatToolPorts,
): Promise<ChatToolOutcome> {
  const reg = argsDe(args);
  if (name === 'hestia_query') return consultar(reg, portas);
  if (name === 'hestia_schema') return descrever(reg, portas);
  if (name === 'hestia_action') return executar(reg, portas);
  if (name === 'hestia_capture') return capturar(reg, portas);
  if (name === 'hestia_undo') return desfazer(portas);
  throw new ActionError('invalid_params', `ferramenta de chat desconhecida: "${name}"`);
}
