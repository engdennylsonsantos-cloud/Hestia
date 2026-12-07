import { describe, expect, it } from 'vitest';
import { createSessionHost, SESSION_LIMITS, type SessionHost } from './session.ts';
import { ActionError } from './types.ts';

const codigo = (fn: () => unknown): string => {
  try {
    fn();
  } catch (erro) {
    if (erro instanceof ActionError) return erro.code;
    throw erro;
  }
  throw new Error('não lançou');
};

describe('session host', () => {
  it('abre, lista, informa e fecha', () => {
    const h = createSessionHost();
    const s = h.open({ name: 'projeto', agent: 'opencode' });
    expect(s.id).toBe('ses_1');
    expect(s.cursor).toMatchObject({ x: 0, y: 0, visible: true });
    expect(s.view.kind).toBe('plan');
    expect(h.list()).toHaveLength(1);
    expect(h.info(s.id).agent).toBe('opencode');
    h.close(s.id);
    expect(h.list()).toHaveLength(0);
    expect(codigo(() => h.info(s.id))).toBe('not_found');
  });

  it('mantém cursor, seleção e vista independentes por sessão', () => {
    const h = createSessionHost();
    const a = h.open({ name: 'A', color: '#112233' });
    const b = h.open({ name: 'B', color: '#445566' });
    h.setCursor(a.id, { x: 1.5, y: -2, label: 'A' });
    h.setSelection(a.id, ['w1', 'w2', 'w1']);
    h.setView(a.id, { kind: 'section', sectionId: 'sec_1' });
    expect(h.info(a.id).cursor).toMatchObject({ x: 1.5, y: -2, label: 'A' });
    expect(h.info(a.id).selection).toEqual(['w1', 'w2']);
    expect(h.info(a.id).view).toMatchObject({ kind: 'section', sectionId: 'sec_1' });
    expect(h.info(b.id).cursor).toMatchObject({ x: 0, y: 0 });
    expect(h.info(b.id).selection).toEqual([]);
    expect(h.info(b.id).view.kind).toBe('plan');
  });

  it('recusa nome, cor, vista e coordenada inválidos', () => {
    const h = createSessionHost();
    expect(codigo(() => h.open({ name: '   ' }))).toBe('invalid_params');
    expect(codigo(() => h.open({ name: 'x'.repeat(SESSION_LIMITS.maxNameLength + 1) }))).toBe('invalid_params');
    expect(codigo(() => h.open({ name: 'a', color: 'vermelho' }))).toBe('invalid_params');
    const s = h.open({ name: 'a' });
    expect(codigo(() => h.setView(s.id, { kind: 'planta' as unknown as 'plan' }))).toBe('invalid_params');
    expect(codigo(() => h.setCursor(s.id, { x: Number.POSITIVE_INFINITY }))).toBe('invalid_params');
    expect(codigo(() => h.setSelection(s.id, ['']))).toBe('invalid_params');
  });

  it('respeita o teto de sessões', () => {
    const h: SessionHost = createSessionHost();
    for (let i = 0; i < SESSION_LIMITS.maxSessions; i++) h.open({ name: `s${i}` });
    expect(codigo(() => h.open({ name: 'excedente' }))).toBe('forbidden');
  });

  it('rotula o cursor e esconde quando pedido', () => {
    const h = createSessionHost();
    const s = h.open({ name: 'a', cursor: { x: 3, y: 4, label: 'sub-1' } });
    expect(s.cursor).toMatchObject({ x: 3, y: 4, label: 'sub-1', visible: true });
    expect(h.setCursor(s.id, { visible: false }).cursor.visible).toBe(false);
    expect(h.setCursor(s.id, { label: 'sub-2' }).cursor.label).toBe('sub-2');
  });
});
