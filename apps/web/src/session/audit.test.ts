import { describe as suite, expect, it } from 'vitest';
import { AUDIT_LIMIT, createAuditLog, type AuditEntry } from './audit.ts';

const entrada = (sessionId: string, action: string, ok = true): Omit<AuditEntry, 'at'> => ({
  sessionId,
  pluginId: null,
  action,
  ok,
});

suite('auditoria de sessões', () => {
  it('tem teto de 200 entradas', () => {
    expect(AUDIT_LIMIT).toBe(200);
  });

  it('descarta a entrada mais antiga quando passa do teto', () => {
    let relogio = 0;
    const log = createAuditLog(3, () => ++relogio);
    for (const acao of ['a', 'b', 'c', 'd']) log.record(entrada('s1', acao));
    expect(log.list().map((e) => e.action)).toEqual(['b', 'c', 'd']);
    expect(log.list()[0]?.at).toBe(2);
  });

  it('filtra por sessão e limpa uma sessão sem tocar nas outras', () => {
    const log = createAuditLog(10);
    log.record(entrada('s1', 'session.open'));
    log.record(entrada('s2', 'session.open'));
    log.record(entrada('s1', 'cursor', false));
    expect(log.list('s1').map((e) => e.action)).toEqual(['session.open', 'cursor']);
    log.clear('s1');
    expect(log.list('s1')).toEqual([]);
    expect(log.list('s2')).toHaveLength(1);
    log.clear();
    expect(log.list()).toEqual([]);
  });

  it('avisa os ouvintes com uma cópia da lista', () => {
    const log = createAuditLog(5);
    const vistas: AuditEntry[][] = [];
    const parar = log.subscribe((entradas) => vistas.push([...entradas]));
    log.record(entrada('s1', 'session.open'));
    log.record(entrada('s1', 'cursor'));
    parar();
    log.record(entrada('s1', 'depois'));
    expect(vistas).toHaveLength(2);
    expect(vistas[1]?.map((e) => e.action)).toEqual(['session.open', 'cursor']);
  });

  it('guarda o plugin e o detalhe de quem agiu', () => {
    const log = createAuditLog(5);
    const e = log.record({ sessionId: 'ses_1', pluginId: 'com.exemplo', action: 'action.run', ok: false, detail: 'rev vencida' });
    expect(e).toMatchObject({ sessionId: 'ses_1', pluginId: 'com.exemplo', action: 'action.run', ok: false, detail: 'rev vencida' });
    expect(Number.isInteger(e.at)).toBe(true);
  });

  it('recusa teto inválido', () => {
    expect(() => createAuditLog(0)).toThrow(/limite/);
    expect(() => createAuditLog(1.5)).toThrow(/limite/);
  });
});
