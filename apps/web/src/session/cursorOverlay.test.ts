import { describe as suite, expect, it } from 'vitest';
import type { Cursor, SessionInfo, SessionView } from '@hestia/action-api';
import { ghostCursors, type GhostInput, type WorldPoint } from './cursorOverlay.ts';

const cursor = (patch: Partial<Cursor> = {}): Cursor => ({ x: 0, y: 0, visible: true, ...patch });
const vista = (patch: Partial<SessionView> = {}): SessionView => ({ kind: 'plan', ...patch });

function sessao(id: string, patch: Partial<SessionInfo> = {}): SessionInfo {
  return { id, name: `Sessão ${id}`, color: '#2f6f9f', agent: 'teste', cursor: cursor(), selection: [], view: vista(), ...patch };
}

const mundo = (ponto: WorldPoint): WorldPoint => ({ x: ponto.x * 10, y: ponto.y * 10 });

function entrada(session: SessionInfo, trail: readonly WorldPoint[] = []): GhostInput {
  return { session, trail, toScreen: mundo };
}

const base = { view: 'plan' as const, levelId: 'lv_0', width: 800, height: 600 };

suite('cursores ghost', () => {
  it('não desenha fora da planta', () => {
    expect(ghostCursors([entrada(sessao('s1'))], { ...base, view: '3d' })).toEqual([]);
    expect(ghostCursors([entrada(sessao('s1'))], { ...base, view: 'section' })).toEqual([]);
  });

  it('esconde cursor invisível e sessão que não está na planta', () => {
    const a = sessao('s1', { cursor: cursor({ visible: false }) });
    const b = sessao('s2', { view: vista({ kind: '3d' }) });
    expect(ghostCursors([entrada(a), entrada(b)], base)).toEqual([]);
  });

  it('filtra pelo nível da vista, aceitando sessão sem nível', () => {
    const outro = sessao('s1', { view: vista({ levelId: 'lv_9' }) });
    const semNivel = sessao('s2');
    const mesmoNivel = sessao('s3', { view: vista({ levelId: 'lv_0' }) });
    const ids = ghostCursors([entrada(outro), entrada(semNivel), entrada(mesmoNivel)], base).map((g) => g.id);
    expect(ids).toEqual(['s2', 's3']);
  });

  it('converte a posição e a trilha com o mesmo mapeamento da vista', () => {
    const s = sessao('s1', { cursor: cursor({ x: 2, y: 3 }) });
    const [g] = ghostCursors([entrada(s, [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 3 }])], base);
    expect(g?.screen).toEqual({ x: 20, y: 30 });
    expect(g?.trail).toEqual([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 30 }]);
  });

  it('mostra só os últimos pontos da trilha', () => {
    const s = sessao('s1');
    const trilha = Array.from({ length: 12 }, (_, i) => ({ x: i, y: i }));
    const [g] = ghostCursors([entrada(s, trilha)], { ...base, maxTrail: 3 });
    expect(g?.trail).toHaveLength(3);
    expect(g?.trail.at(-1)).toEqual({ x: 110, y: 110 });
  });

  it('marca cursor fora da vista e ordena por id', () => {
    const longe = sessao('s2', { cursor: cursor({ x: 500, y: 0 }) });
    const perto = sessao('s1', { cursor: cursor({ x: 1, y: 1 }) });
    const fantasmas = ghostCursors([entrada(longe), entrada(perto)], { ...base, width: 100, height: 100, margin: 5 });
    expect(fantasmas.map((g) => g.id)).toEqual(['s1', 's2']);
    expect(fantasmas[0]?.inside).toBe(true);
    expect(fantasmas[1]?.inside).toBe(false);
  });

  it('usa o rótulo do cursor e cai no nome da sessão', () => {
    const comRotulo = sessao('s1', { cursor: cursor({ label: '  mão  ' }) });
    const semRotulo = sessao('s2', { cursor: cursor({ label: '   ' }) });
    const fantasmas = ghostCursors([entrada(comRotulo), entrada(semRotulo)], base);
    expect(fantasmas.map((g) => g.label)).toEqual(['mão', 'Sessão s2']);
  });

  it('recusa trilha/margem inválidas', () => {
    expect(() => ghostCursors([], { ...base, maxTrail: -1 })).toThrow(/inválido/);
    expect(() => ghostCursors([], { ...base, margin: 1.5 })).toThrow(/inválido/);
  });
});
