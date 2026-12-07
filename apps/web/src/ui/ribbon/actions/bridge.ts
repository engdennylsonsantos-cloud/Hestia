import type { ActionResult } from '@hestia/action-api';
import type { Command } from '@hestia/model';
import { run } from '../../../actions/registry.ts';
import { editor } from '../../../editor/controller.ts';

/** Executa uma ação no registro único: valida os parâmetros e devolve comandos + resultado, sem aplicar nada. */
export function callAction(id: string, params: unknown = {}): Promise<ActionResult> {
  return run(id, params);
}

/**
 * Aplica os comandos devolvidos por uma ação pelo caminho de escrita do editor. Um comando vira o passo de desfazer
 * de sempre (rótulo padrão do comando); vários entram num passo só, com o rótulo informado.
 */
export function applyAction(result: ActionResult, label?: string): void {
  const commands = result.commands ?? [];
  if (commands.length === 0) return;
  if (commands.length === 1 && label === undefined) {
    editor.store.exec(commands[0] as Command);
    return;
  }
  const executar = (): void => {
    for (const command of commands) editor.store.exec(command as Command);
  };
  if (label === undefined) executar();
  else editor.store.transaction(label, executar);
}

/** Aplica os comandos de várias chamadas num passo de desfazer só (ex.: uma etiqueta por ambiente). */
export function applyActions(results: readonly ActionResult[], label: string): void {
  const commands = results.flatMap((result) => result.commands ?? []);
  if (commands.length === 0) return;
  editor.store.transaction(label, () => {
    for (const command of commands) editor.store.exec(command as Command);
  });
}
