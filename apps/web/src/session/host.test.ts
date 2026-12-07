import { describe as suite, expect, it } from 'vitest';
import { ActionError, type SessionInfo, type SessionView } from '@hestia/action-api';
import { createAuditLog } from './audit.ts';
import { createSessionService, TRAIL_MAX, type SessionService } from './host.ts';

function servico(applyView?: (view: SessionView) => void, rev?: () => number): SessionService {
  return createSessionService({
    audit: createAuditLog(500),
    ...(applyView || rev ? { hooks: { ...(applyView ? { applyView } : {}), ...(rev ? { rev } : {}) } } : {}),
  });
}

function sessao(valor: unknown): SessionInfo {
  if (typeof valor !== 'object' || valor === null || !('id' in valor)) throw new Error('esperava uma sessão');
  return valor as SessionInfo;
}

suite('sessões independentes', () => {
  it('cada sessão tem cursor, seleção e vista próprios', () => {
    const s = servico();
    const a = s.open({ name: 'Agente A' });
    const b = s.open({ name: 'Agente B', view: { kind: '3d' } });
    s.setCursor(a.id, { x: 1.5, y: 2.5, label: 'a' });
    s.setSelection(a.id, ['parede_1']);
    s.setView(a.id, { kind: 'plan', levelId: 'lv_1' });
    expect(s.info(a.id)).toMatchObject({
      cursor: { x: 1.5, y: 2.5, label: 'a' },
      selection: ['parede_1'],
      view: { kind: 'plan', levelId: 'lv_1' },
    });
    expect(s.info(b.id)).toMatchObject({ cursor: { x: 0, y: 0 }, selection: [], view: { kind: '3d' } });
    expect(s.list().map((x) => x.id)).toEqual([a.id, b.id]);
  });

  it('fechar uma sessão não mexe nas outras', () => {
    const s = servico();
    const a = s.open({ name: 'A' });
    const b = s.open({ name: 'B' });
    s.setCursor(b.id, { x: 3, y: 4 });
    s.close(a.id);
    expect(s.list().map((x) => x.id)).toEqual([b.id]);
    expect(s.info(b.id).cursor.x).toBe(3);
    expect(() => s.info(a.id)).toThrow(/desconhecida/);
  });
});

suite('trilha do cursor', () => {
  it('guarda os pontos visíveis e limita a trilha', () => {
    const s = servico();
    const a = s.open({ name: 'A' });
    for (let i = 0; i < TRAIL_MAX + 5; i++) s.setCursor(a.id, { x: i, y: i });
    const trilha = s.trail(a.id);
    expect(trilha).toHaveLength(TRAIL_MAX);
    expect(trilha.at(-1)).toEqual({ x: TRAIL_MAX + 4, y: TRAIL_MAX + 4 });
  });

  it('não repete o mesmo ponto e ignora cursor invisível', () => {
    const s = servico();
    const a = s.open({ name: 'A' });
    s.setCursor(a.id, { x: 1, y: 1 });
    s.setCursor(a.id, { x: 1, y: 1 });
    expect(s.trail(a.id)).toHaveLength(1);
    s.setCursor(a.id, { visible: false, x: 9, y: 9 });
    expect(s.trail(a.id)).toHaveLength(1);
  });
});

suite('lock de ferramenta', () => {
  it('uma sessão por vez segura a ferramenta; as outras só por ações', () => {
    const s = servico();
    const a = s.open({ name: 'A' });
    const b = s.open({ name: 'B' });
    s.acquireTool(a.id);
    expect(s.lockHolder()).toBe(a.id);
    s.assertInteractive(a.id);
    expect(() => s.acquireTool(b.id)).toThrow(/ferramenta interativa já é/);
    expect(() => s.assertInteractive(b.id)).toThrow(/use ações/);
    s.releaseTool(a.id);
    expect(s.lockHolder()).toBeNull();
    s.acquireTool(b.id);
    expect(s.lockHolder()).toBe(b.id);
  });

  it('fechar a sessão dona solta o lock', () => {
    const s = servico();
    const a = s.open({ name: 'A' });
    s.acquireTool(a.id);
    s.close(a.id);
    expect(s.lockHolder()).toBeNull();
  });

  it('sessão inexistente não ganha a ferramenta', () => {
    const s = servico();
    expect(() => s.acquireTool('ses_x')).toThrow(/desconhecida/);
  });
});

suite('seguir a vista', () => {
  it('aplica a vista da sessão ao seguir e nas mudanças seguintes', () => {
    const vistas: SessionView[] = [];
    const s = servico((v) => vistas.push(v));
    const a = s.open({ name: 'A', view: { kind: '3d' } });
    s.follow(a.id);
    expect(s.following()).toBe(a.id);
    expect(vistas[0]).toEqual({ kind: '3d' });
    s.setView(a.id, { kind: 'section', sectionId: 'sec_1' });
    expect(vistas.at(-1)).toMatchObject({ kind: 'section', sectionId: 'sec_1' });
  });

  it('parar de seguir não copia mais nada, nem ao fechar a sessão', () => {
    const vistas: SessionView[] = [];
    const s = servico((v) => vistas.push(v));
    const a = s.open({ name: 'A', view: { kind: 'plan', levelId: 'lv_0' } });
    s.follow(a.id);
    const antes = vistas.length;
    s.follow(null);
    expect(s.following()).toBeNull();
    s.setView(a.id, { kind: '3d' });
    s.close(a.id);
    expect(vistas).toHaveLength(antes);
  });
});

suite('kill switch', () => {
  it('fecha só as sessões de agente, solta o lock e deixa de seguir', () => {
    const s = servico();
    const humano = s.open({ name: 'Humano' });
    const agente = s.open({ name: 'Agente', agent: 'opencode' });
    s.acquireTool(agente.id);
    s.follow(agente.id);
    expect(s.killSwitch()).toEqual([agente.id]);
    expect(s.list().map((x) => x.id)).toEqual([humano.id]);
    expect(s.lockHolder()).toBeNull();
    expect(s.following()).toBeNull();
  });
});

suite('RPC 1.2 do bridge', () => {
  it('abre, lê, move cursor/seleção/vista e fecha por método', async () => {
    const rev = 42;
    const s = servico(undefined, () => rev);
    const aberta = sessao(await s.rpc('session.open', { name: 'Bridge', agent: 't1', view: { kind: 'plan', levelId: 'lv_0' } }));
    expect(aberta.agent).toBe('t1');
    expect(s.list()).toHaveLength(1);

    const info = (await s.rpc('session.info', { sessionId: aberta.id })) as { session: SessionInfo; rev: number };
    expect(info.rev).toBe(42);
    expect(info.session.id).toBe(aberta.id);

    const cursor = sessao(await s.rpc('session.cursor', { sessionId: aberta.id, x: 2, y: 3, label: 'mão' }));
    expect(cursor.cursor).toMatchObject({ x: 2, y: 3, label: 'mão' });

    const selecao = sessao(await s.rpc('session.selection', { sessionId: aberta.id, ids: ['w1', 'w1', 'w2'] }));
    expect(selecao.selection).toEqual(['w1', 'w2']);

    const vista = sessao(await s.rpc('session.view', { sessionId: aberta.id, kind: '3d' }));
    expect(vista.view.kind).toBe('3d');

    expect(await s.rpc('session.list')).toHaveLength(1);
    expect(await s.rpc('session.close', { sessionId: aberta.id })).toEqual({ closed: true });
    expect(s.list()).toEqual([]);
  });

  it('lock e kill switch por método', async () => {
    const s = servico();
    const aberta = sessao(await s.rpc('session.open', { name: 'Bridge' }));
    expect(await s.rpc('session.lock', { sessionId: aberta.id, action: 'acquire' })).toEqual({ holder: aberta.id });
    expect(await s.rpc('session.lock', { sessionId: aberta.id, action: 'release' })).toEqual({ holder: null });
    expect(await s.rpc('session.stop')).toEqual({ closed: [aberta.id] });
  });

  it('recusa método desconhecido e parâmetro inválido com erro tipado', async () => {
    const s = servico();
    await expect(s.rpc('capture.xyz')).rejects.toMatchObject({ code: 'not_found' });
    await expect(s.rpc('session.open', { name: '' })).rejects.toMatchObject({ code: 'invalid_params' });
    await expect(s.rpc('session.info', {})).rejects.toBeInstanceOf(ActionError);
  });

  it('registra métodos de outras frentes (ação, captura) sem editar o host', async () => {
    const s = servico();
    const remover = s.registerRpc('action.run', async (params) => ({ id: params.id, ok: true }));
    expect(await s.rpc('action.run', { id: 'nivel.criar' })).toEqual({ id: 'nivel.criar', ok: true });
    expect(() => s.registerRpc('action.run', async () => null)).toThrow(/já registrado/);
    remover();
    await expect(s.rpc('action.run', {})).rejects.toMatchObject({ code: 'not_found' });
  });

  it('audita sucesso e falha por sessão e plugin', async () => {    const audit = createAuditLog(50);
    const s = createSessionService({ audit });
    const aberta = sessao(await s.rpc('session.open', { name: 'Bridge', pluginId: 'com.exemplo' }));
    const falha = await s.rpc('session.info', { sessionId: 'ses_nao_existe' }).catch((e: unknown) => e);
    expect(falha).toBeInstanceOf(ActionError);
    const abertaAudit = audit.list(aberta.id);
    expect(abertaAudit.some((e) => e.action === 'session.open' && e.pluginId === 'com.exemplo' && e.ok)).toBe(true);
    expect(audit.list('ses_nao_existe').some((e) => e.action === 'session.info' && !e.ok)).toBe(true);
  });
});
