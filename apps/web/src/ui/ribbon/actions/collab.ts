import { collabManager, useCollab } from '../../../collab/session.ts';
import { useUi } from '../../../editor/state.ts';
import { t } from '../model.ts';
import type { ActionDef } from './ctx.ts';
import { collabDisabled, openDialog } from './helpers.ts';

/** Colaboração em tempo real: abrir, compartilhar, entrar e acompanhar a sessão. */
export const collabActions = {
  collabSession: {
    label: t('Colaborar', 'Collaborate'),
    icon: 'user',
    hint: t('Abre o painel de colaboração em tempo real para hospedar ou gerenciar a sessão.', 'Opens the live collaboration panel to host or manage the session.'),
    run: openDialog('collab', 'session'),
    pressed: () => useCollab.getState().mode !== 'off',
    disabled: collabDisabled,
  },
  collabShare: {
    label: t('Compartilhar link', 'Share Link'),
    icon: 'copy',
    hint: t('Gera e copia links de acesso para compartilhar o projeto com leitura ou edição.', 'Generates and copies access links to share the project with read or edit access.'),
    run: openDialog('collab', 'session'),
    disabled: collabDisabled,
  },
  collabJoin: {
    label: t('Entrar na sessão', 'Join Session'),
    icon: 'open',
    hint: t('Conecta-se a um projeto compartilhado usando um link de convite ou código.', 'Connects to a shared project using an invite link or code.'),
    run: openDialog('collab', 'join'),
    disabled: collabDisabled,
  },
  collabPeers: {
    label: t('Participantes', 'Participants'),
    icon: 'user',
    hint: t('Exibe os participantes conectados e a fila de solicitações de entrada para aprovação.', 'Displays connected participants and the pending join approval queue.'),
    run: openDialog('collab', 'peers'),
    pressed: () => useCollab.getState().pendingRequests.length > 0,
    disabled: collabDisabled,
  },
  collabSync: {
    label: t('Sincronizar', 'Synchronize'),
    icon: 'nav',
    hint: t('Solicita sincronização imediata com a sessão colaborativa ou abre a configuração.', 'Requests immediate sync with the collaborative session or opens session setup.'),
    run: () => {
      const { mode } = useCollab.getState();
      if (mode === 'guest') {
        collabManager.requestSync();
      } else if (mode === 'host') {
        useUi.setState({ status: { key: 'collab_status_synced' } });
      } else {
        useUi.setState({ dialog: 'collab', dialogArg: 'session' });
      }
    },
    disabled: collabDisabled,
  },
  collabActivity: {
    label: t('Histórico da sessão', 'Session History'),
    icon: 'qundo',
    hint: t('Mostra o registro de alterações e participantes da sessão colaborativa.', 'Shows the change log and participants of the collaborative session.'),
    run: openDialog('collab', 'activity'),
    disabled: collabDisabled,
  },
  collabWorksets: {
    label: t('Conjuntos de trabalho', 'Worksets'),
    icon: 'layers',
    hint: t('Exibe os elementos reservados e bloqueios ativos na colaboração.', 'Displays reserved elements and active collaboration locks.'),
    run: openDialog('collab', 'worksets'),
    disabled: collabDisabled,
  },
} satisfies Record<
  'collabSession' | 'collabShare' | 'collabJoin' | 'collabPeers' | 'collabSync' | 'collabActivity' | 'collabWorksets',
  ActionDef
>;
