/**
 * Diff do ensaio (D5/D6, docs/ia/PLANO.md §5.3): o mesmo formato do mock (`MockRehearsal`) para o agente decidir antes
 * de aplicar, com os ids de cada grupo quando o lote é válido.
 *
 * O ensaio NUNCA grava: ações do host passam por `applyCommand` numa cópia (mesmas validações de comando + `validateProject`
 * sem erros novos); lotes de suplemento passam antes por `rehearsePluginBatch` (lista branca, ids emitidos, limites).
 * A ideia de prévia pendente/aplicar depois continua em `plugins/batchPreview.ts`, que usa o mesmo `ModelPort`.
 */

import type { MockRehearsal } from '@hestia/action-api';
import { produce } from 'immer';
import {
  PLUGIN_BATCH_LIMITS,
  applyCommand,
  rehearsePluginBatch,
  validateProject,
  type Command,
  type Id,
  type Project,
  type ProjectStore,
} from '@hestia/model';

/** Resultado do diff: os campos do mock + os ids e o detalhe por índice. */
export interface RehearsalDiff extends MockRehearsal {
  /** O lote seria aceito agora (sem erros). */
  ok: boolean;
  /** Comandos validados (no lote vazio, zero). */
  commands: number;
  /** Ids criados, na ordem `localeCompare`. */
  createdIds: Id[];
  /** Ids existentes alterados. */
  changedIds: Id[];
  /** Ids apagados. */
  deletedIds: Id[];
  /** Erros com índice (`-1` = lote inteiro), para o cliente mostrar a linha. */
  details: Array<{ index: number; message: string }>;
}

export interface PreviewOptions {
  /** Nome do suplemento: quando presente, o lote passa pelo ensaio de plugin. */
  readonly pluginId?: string;
  /** Ids emitidos pelo host para este plugin (`PluginIdIssuer.has`). Obrigatório no modo plugin. */
  readonly isIssuedId?: (id: Id) => boolean;
  /** `dataSchema` do manifesto instalado (padrão 1). */
  readonly dataSchema?: number;
  /** Versão do plugin para os comandos de dados. */
  readonly version?: string;
  /** Teto de comandos do manifesto (nunca amplia o do host). */
  readonly maxCommands?: number;
}

const VAZIO: RehearsalDiff = {
  ok: false,
  commands: 0,
  created: 0,
  changed: 0,
  deleted: 0,
  errors: [],
  createdIds: [],
  changedIds: [],
  deletedIds: [],
  details: [],
};

const erro = (index: number, message: string): string => (index < 0 ? message : `[${index}] ${message}`);

const chaveDoErro = (i: { code: string; elementId?: string; message: string }): string =>
  `${i.code}|${i.elementId ?? ''}|${i.message}`;

/** Erros de `validateProject` que não existiam antes do lote (mesma regra do ensaio de plugin). */
function errosNovos(antes: Project, depois: Project): string[] {
  const velhos = new Set(
    validateProject(antes)
      .filter((i) => i.severity === 'error')
      .map(chaveDoErro),
  );
  return validateProject(depois)
    .filter((i) => i.severity === 'error' && !velhos.has(chaveDoErro(i)))
    .map((i) => i.message);
}

class LoteInvalido extends Error {
  constructor(
    readonly indice: number,
    message: string,
  ) {
    super(message);
  }
}

interface Contagem {
  depois: Project;
  createdIds: Id[];
  changedIds: Id[];
  deletedIds: Id[];
}

/** Aplica o lote numa cópia (immer) e compara `elements`; lança `LoteInvalido` no primeiro comando que falhar. */
function contarNaCopia(antes: Project, commands: readonly unknown[]): Contagem {
  let i = 0;
  const depois = produce(antes, (draft) => {
    for (; i < commands.length; i++) {
      try {
        applyCommand(draft as Project, commands[i] as Command);
      } catch (e) {
        throw new LoteInvalido(i, e instanceof Error ? e.message : String(e));
      }
    }
  });
  const createdIds: Id[] = [];
  const changedIds: Id[] = [];
  const deletedIds: Id[] = [];
  const b = antes.elements;
  const a = depois.elements;
  for (const id of Object.keys(a)) {
    if (!(id in b)) createdIds.push(id);
    else if (a[id] !== b[id]) changedIds.push(id);
  }
  for (const id of Object.keys(b)) if (!(id in a)) deletedIds.push(id);
  const ordenar = (ids: Id[]): Id[] => ids.sort((x, y) => x.localeCompare(y));
  return { depois, createdIds: ordenar(createdIds), changedIds: ordenar(changedIds), deletedIds: ordenar(deletedIds) };
}

function falha(commands: number, details: RehearsalDiff['details']): RehearsalDiff {
  return {
    ...VAZIO,
    commands,
    details,
    errors: details.map((d) => erro(d.index, d.message)),
  };
}

/** Diff de um lote de comandos do HOST (sem lista branca de plugin; a validação é a do modelo). Nunca lança. */
function diffDoHost(store: ProjectStore, commands: readonly unknown[]): RehearsalDiff {
  const max = PLUGIN_BATCH_LIMITS.maxCommands;
  if (commands.length > max) {
    return falha(commands.length, [{ index: -1, message: `Lote com ${commands.length} comandos; o máximo é ${max}.` }]);
  }
  let bytes = 0;
  try {
    bytes = new TextEncoder().encode(JSON.stringify(commands)).length;
  } catch (e) {
    return falha(commands.length, [{ index: -1, message: `Lote não serializável: ${e instanceof Error ? e.message : String(e)}` }]);
  }
  if (bytes > PLUGIN_BATCH_LIMITS.maxBytes) {
    return falha(commands.length, [
      { index: -1, message: `Lote com ${bytes} bytes; o máximo é ${PLUGIN_BATCH_LIMITS.maxBytes} (8 MiB).` },
    ]);
  }
  const antes = store.project;
  let contagem: Contagem;
  try {
    contagem = contarNaCopia(antes, commands);
  } catch (e) {
    if (e instanceof LoteInvalido) return falha(commands.length, [{ index: e.indice, message: e.message }]);
    return falha(commands.length, [{ index: -1, message: e instanceof Error ? e.message : String(e) }]);
  }
  const invalido = errosNovos(antes, contagem.depois);
  if (invalido.length > 0) {
    return falha(
      commands.length,
      invalido.slice(0, 20).map((message) => ({ index: -1, message: `O lote deixaria o projeto inválido: ${message}` })),
    );
  }
  return {
    ok: true,
    commands: commands.length,
    created: contagem.createdIds.length,
    changed: contagem.changedIds.length,
    deleted: contagem.deletedIds.length,
    errors: [],
    createdIds: contagem.createdIds,
    changedIds: contagem.changedIds,
    deletedIds: contagem.deletedIds,
    details: [],
  };
}

/**
 * Ensaio do lote no formato do mock. Com `pluginId`, usa `rehearsePluginBatch` (o caminho do suplemento); sem ele, é o
 * lote de uma ação do host. Nada é gravado, nenhum evento sai e o histórico não é tocado.
 */
export function previewCommands(
  store: ProjectStore,
  commands: readonly unknown[],
  options: PreviewOptions = {},
): RehearsalDiff {
  if (!Array.isArray(commands)) {
    return falha(0, [{ index: -1, message: 'O lote precisa ser uma lista de comandos.' }]);
  }
  if (commands.length === 0) {
    return { ...VAZIO, ok: true };
  }
  const pluginId = options.pluginId;
  if (!pluginId) return diffDoHost(store, commands);
  const ensaio = rehearsePluginBatch(store, {
    pluginId,
    label: 'Prévia de ações',
    commands,
    isIssuedId: options.isIssuedId ?? (() => false),
    ...(options.dataSchema === undefined ? {} : { dataSchema: options.dataSchema }),
    ...(options.version === undefined ? {} : { version: options.version }),
    ...(options.maxCommands === undefined ? {} : { maxCommands: options.maxCommands }),
  });
  if (!ensaio.ok) return falha(ensaio.commands, ensaio.errors);
  // O ensaio de plugin já validou forma, ids e limites; a cópia só serve para os ids de cada grupo.
  try {
    const contagem = contarNaCopia(store.project, commands);
    return {
      ok: true,
      commands: ensaio.commands,
      created: contagem.createdIds.length,
      changed: contagem.changedIds.length,
      deleted: contagem.deletedIds.length,
      errors: [],
      createdIds: contagem.createdIds,
      changedIds: contagem.changedIds,
      deletedIds: contagem.deletedIds,
      details: [],
    };
  } catch (e) {
    return falha(ensaio.commands, [{ index: -1, message: e instanceof Error ? e.message : String(e) }]);
  }
}

/** Só o resumo do mock (contadores + erros), quando o cliente não precisa dos ids. */
export function resumoDoDiff(diff: RehearsalDiff): MockRehearsal {
  return { created: diff.created, changed: diff.changed, deleted: diff.deleted, errors: diff.errors };
}
