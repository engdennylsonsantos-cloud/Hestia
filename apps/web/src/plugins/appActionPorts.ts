/**
 * Ligação das portas de ação/sessão/captura com o app real (ADR 0060, docs/ia/PLANO.md §5.2): o registro único de
 * ações (`actions/registry.ts`), o serviço de sessões (`session/host.ts`) e a captura PNG. `supApp.ts` entrega estas
 * dependências ao núcleo dos suplementos; os testes injetam dublês em `actionPorts.ts`.
 */
import { capture, describe, list, registerContributedActions, run } from '../actions/registry.ts';
import { sessions } from '../session/host.ts';
import { appIdIssuer } from './appModelPort.ts';
import type { PluginActionDeps } from './actionPorts.ts';

/** Dependências reais das portas de suplemento. */
export const appActionDeps: PluginActionDeps = {
  actions: {
    list,
    describe,
    run: (id, params, options) =>
      run(id, params, {
        pluginId: options.pluginId,
        ...(options.pluginId ? { newId: (prefixo) => appIdIssuer.issue(options.pluginId as string, prefixo) } : {}),
      }),
  },
  sessions,
  capture,
};

/** Registro das ações contribuídas no catálogo do host: devolve a função que as retira. */
export const registerActions = registerContributedActions;
