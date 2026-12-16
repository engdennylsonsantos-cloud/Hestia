/**
 * Reproduções da revisão do canal de IA (2026-12-05): a revisão otimista (D6) não deve mudar sem mudança no projeto.
 * O teste descreve o comportamento CORRETO e FALHA hoje.
 */
import { expect, it } from 'vitest';
import { ProjectStore, createEmptyProject } from '@hestia/model';
import { RevisionHost } from './rev.ts';

// rev.ts:80-83 usa `ProjectStore.version` como revisão, e `markSaved()` (history.ts:96-100, chamado pelo Salvar do
// controller) faz `emit()` e SOBE a versão sem nenhuma alteração do projeto. Um Salvar do humano entre o `action` e o
// `apply` do agente/chat vira `conflict` ("revisão N vencida") sem conflito real.
it('salvar o projeto não invalida a revisão de um lote em preparo', () => {
  const store = new ProjectStore(createEmptyProject());
  const revisao = new RevisionHost(store);
  const lida = revisao.rev();
  store.markSaved();
  expect(() => revisao.check(lida)).not.toThrow();
});
