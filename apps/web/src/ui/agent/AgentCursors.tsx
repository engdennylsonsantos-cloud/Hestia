import { useMemo, type ReactElement } from 'react';
import { worldToScreen } from '@hestia/render';
import { editor } from '../../editor/controller.ts';
import { useUi } from '../../editor/state.ts';
import { ghostCursors } from '../../session/cursorOverlay.ts';
import { sessions } from '../../session/host.ts';
import { useAgentUi } from '../../session/store.ts';

/**
 * Cursores ghost das sessões sobre a vista ativa (D3). Só planta de piso: o cursor da sessão é um ponto (x, y) de
 * planta. O SVG não captura o mouse — clique, seleção e ferramenta continuam sendo do humano.
 */
export function AgentCursors(): ReactElement | null {
  const lista = useAgentUi((s) => s.sessions);
  // Sem sessão de agente não há cursor fantasma a reprojetar: não assina o `previewTick` (um por movimento do mouse).
  const tick = useUi((s) => (lista.length > 0 ? s.previewTick : 0));
  const levelId = useUi((s) => s.levelId);
  const view = useUi((s) => s.view);
  const planKind = useUi((s) => s.planKind);
  // `tick` muda a cada pan/zoom (previewTick): a leitura do viewport acompanha, como no overlay dos móveis.
  void tick;
  const viewport = editor.viewport();
  const fantasmas = useMemo(() => {
    if (view !== 'plan' || planKind !== 'floor' || !viewport || lista.length === 0) return [];
    return ghostCursors(
      lista.map((session) => ({
        session,
        trail: sessions.trail(session.id),
        toScreen: (ponto) => worldToScreen(viewport, ponto),
      })),
      { view: 'plan', levelId, width: viewport.width, height: viewport.height },
    );
  }, [lista, view, planKind, viewport, levelId]);
  if (fantasmas.length === 0) return null;
  return (
    <svg
      data-testid="agent-cursors"
      aria-hidden="true"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', overflow: 'hidden' }}
    >
      {fantasmas.map((ghost) => (
        <g key={ghost.id} opacity={ghost.inside ? 1 : 0.35}>
          {ghost.trail.length > 1 ? (
            <polyline
              points={ghost.trail.map((p) => `${p.x},${p.y}`).join(' ')}
              fill="none"
              stroke={ghost.color}
              strokeWidth={1.5}
              strokeDasharray="3 4"
              opacity={0.55}
            />
          ) : null}
          <circle cx={ghost.screen.x} cy={ghost.screen.y} r={7} fill={ghost.color} fillOpacity={0.22} stroke={ghost.color} strokeWidth={2} />
          <text
            x={ghost.screen.x + 11}
            y={ghost.screen.y - 9}
            fill={ghost.color}
            fontSize={11}
            fontWeight={600}
            style={{ paintOrder: 'stroke', stroke: 'var(--sheet)', strokeWidth: 3 }}
          >
            {ghost.label}
          </text>
        </g>
      ))}
    </svg>
  );
}
