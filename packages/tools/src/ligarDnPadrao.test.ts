import { describe, expect, it } from 'vitest';
import { diagnosticarRede, trechoDeTubo } from '@hestia/engine';
import { familiaDaBiblioteca, isComponent, makeRoom, makeWall, type Component } from '@hestia/model';
import { planejarLigacao } from './ligarRota.ts';
import { ligarTodasAsPortas } from './ligarTodas.ts';
import { ligacoesAbertas } from './tuboApoio.ts';
import { extremosDoTubo } from './tuboGeometria.ts';
import { meioDeTubo } from './tuboMeio.ts';
import { clickAt, P, makeEnv, tool } from './testEnv.ts';

/*
 * Kit Banheiro social ligado com os valores padrão da biblioteca (auditoria P1-2): a prumada nasce no DN do mercado
 * (AF 25, esgoto 100) e o aparelho tem porta menor (lavatório AF 20, esgoto 40). O encaixe por redução tem de entrar
 * sozinho, sem bloquear por DN e sem as mensagens "não tem as duas pontas" / "não há rota viável".
 */

const PAREDES = (ctx: ReturnType<typeof makeEnv>, w: number, h: number): void => {
  const pts = [{ x: 0, y: 0 }, { x: 0, y: h }, { x: w, y: h }, { x: w, y: 0 }];
  pts.forEach((a, i) =>
    ctx.store.exec({ type: 'addWall', wall: makeWall({ id: `w${i}`, typeId: 'wt_alv14', levelId: 'lv_0', a, b: pts[(i + 1) % 4]!, locationLine: 'finishInterior' }) }),
  );
  ctx.store.exec({ type: 'addRoom', room: makeRoom({ id: 'r', levelId: 'lv_0', name: 'Banho', number: '1', point: { x: w / 2, y: h / 2 } }) });
};

/** Banheiro social pelo fluxo real da ferramenta Componente (4 cliques da auditoria), sem tocar nos valores padrão. */
function banheiroSocial(): ReturnType<typeof makeEnv> {
  const ctx = makeEnv();
  PAREDES(ctx, 2.4, 2.4);
  ctx.options.kitAmbienteId = 'kit_banho_social';
  ctx.options.kitGiros = 0;
  const t = tool('component', ctx.env);
  t.click(P(1.2, 1.2));
  t.cancel();
  return ctx;
}

function prumada(ctx: ReturnType<typeof makeEnv>, familyId: string, typeId: string, dn: number, x: number, y: number, id = familyId): void {
  const fam = familiaDaBiblioteca(familyId)!;
  ctx.store.exec({ type: 'upsertFamily', family: structuredClone(fam) });
  ctx.store.exec({
    type: 'addComponent',
    component: {
      id: `pr_${id}`,
      kind: 'component',
      familyId,
      typeId,
      levelId: 'lv_0',
      x,
      y,
      z: 0,
      rotation: 0,
      mirrored: false,
      values: { DN: dn, L: dn, P: dn, A: 1000 },
      mark: '',
    },
  });
}

const componentes = (ctx: ReturnType<typeof makeEnv>): Component[] => Object.values(ctx.store.project.elements).filter(isComponent);

const errosDeRede = (ctx: ReturnType<typeof makeEnv>): string[] =>
  diagnosticarRede(ctx.store.project)
    .filter((d) => ['conexao_afastada', 'incompativel', 'conexao_invalida', 'conexoes_coladas', 'ligacao_incompativel'].includes(d.codigo))
    .map((d) => `${d.codigo}:${d.motivo ?? ''}`);

describe('Kit Banheiro social com os DN padrão da biblioteca (P1-2)', () => {
  it('liga as portas de AF e esgoto do vaso, lavatório e chuveiro às prumadas padrão, sem pendência de rota', () => {
    const ctx = banheiroSocial();
    // Uma prumada por porta (o marcador tem só duas bocas): todas as ligações ficam diretas, com o DN padrão de cada sistema.
    prumada(ctx, 'fam_prumada_af', 'dn25', 25, 0.7, 0.6, 'af_vaso');
    prumada(ctx, 'fam_prumada_af', 'dn25', 25, 0.8, 1, 'af_lav');
    prumada(ctx, 'fam_prumada_af', 'dn25', 25, 1.77, 0.6, 'af_chu');
    prumada(ctx, 'fam_prumada_aq', 'dn22', 22, 2.1, 0.5, 'aq_chu');
    prumada(ctx, 'fam_prumada_esgoto', 'dn100', 100, 1.1, 0.2, 'esg_vaso');
    prumada(ctx, 'fam_prumada_esgoto', 'dn100', 100, 0.6, 1.8, 'esg_lav');

    const res = ligarTodasAsPortas(ctx.env, {});

    expect(res, JSON.stringify(res)).toMatchObject({ pendentes: 0 });
    expect(res.ligadas).toBe(6);
    expect(res.itens.filter((i) => i.estado === 'pendente').map((i) => i.motivo ?? '')).toEqual([]);

    const aparelhos = componentes(ctx).filter((c) => ['fam_vaso_sanitario', 'fam_lavatorio', 'fam_chuveiro_misturador'].includes(c.familyId));
    const idsAparelhos = new Set(aparelhos.map((c) => c.id));
    expect(ligacoesAbertas(ctx.store.project).filter((l) => idsAparelhos.has(l.componentId))).toEqual([]);
    expect(errosDeRede(ctx)).toEqual([]);

    // As reduções do encaixe entraram como peças do projeto (não há aviso "Modelo sem avisos" com incoerência de DN).
    const reducoes = componentes(ctx).filter((c) => /reducao/i.test(c.familyId));
    expect(reducoes.length).toBeGreaterThan(0);
  });

  it('leva o lavatório (AF DN 20) à prumada AF DN 25 com redução, sem "não tem as duas pontas"', () => {
    const ctx = banheiroSocial();
    prumada(ctx, 'fam_prumada_af', 'dn25', 25, 0.3, 2.1);

    const res = ligarTodasAsPortas(ctx.env, {});
    const lavAf = res.itens.filter((i) => i.dominio === 'agua_fria' && i.nomePeca.startsWith('Lavatório'));
    expect(lavAf, JSON.stringify(res)).toHaveLength(1);
    expect(lavAf[0]!.estado, JSON.stringify(lavAf[0])).toBe('ligada');
    expect(errosDeRede(ctx)).toEqual([]);
  });

  it('leva o esgoto do lavatório (DN 40) à prumada DN 100 num cômodo aberto, sem "não há rota viável"', () => {
    const ctx = banheiroSocial();
    prumada(ctx, 'fam_prumada_esgoto', 'dn100', 100, 2.1, 2.1);

    const res = ligarTodasAsPortas(ctx.env, {});
    const lavEsg = res.itens.filter((i) => i.dominio === 'esgoto' && i.nomePeca.startsWith('Lavatório'));
    expect(lavEsg, JSON.stringify(res)).toHaveLength(1);
    expect(lavEsg[0]!.estado, JSON.stringify(lavEsg[0])).toBe('ligada');
    expect(errosDeRede(ctx)).toEqual([]);
  });

  it('Ligar todas não bloqueia DN diferente quando o destino é o marcador de prumada', () => {
    const ctx = banheiroSocial();
    prumada(ctx, 'fam_prumada_af', 'dn25', 25, 0.3, 2.1);
    const lav = componentes(ctx).find((c) => c.familyId === 'fam_lavatorio')!;
    // Porta de AF aberta do lavatório, e a prumada com as duas portas abertas.
    expect(isComponent(lav)).toBe(true);
    const res = ligarTodasAsPortas(ctx.env, { ids: [lav.id] });
    expect(res.itens.filter((i) => i.dominio === 'agua_fria').every((i) => i.estado === 'ligada'), JSON.stringify(res)).toBe(true);
  });

  it('a ferramenta Ligar aceita a porta do aparelho DN 20 na prumada DN 25 e grava a redução', () => {
    const ctx = banheiroSocial();
    prumada(ctx, 'fam_prumada_af', 'dn25', 25, 1, 0.75);
    const lav = componentes(ctx).find((c) => c.familyId === 'fam_lavatorio')!;
    const orig = ligacoesAbertas(ctx.store.project).find((l) => l.componentId === lav.id && l.lig.dominio === 'agua_fria')!;

    const t = tool('ligar', ctx.env);
    clickAt(t, orig.lig.posicaoMundo[0], orig.lig.posicaoMundo[1]);
    t.move(P(1, 0.75));
    clickAt(t, 1, 0.75);
    t.confirm();

    const abertas = ligacoesAbertas(ctx.store.project).filter((l) => l.componentId === lav.id && l.lig.dominio === 'agua_fria');
    expect(abertas, JSON.stringify(abertas)).toEqual([]);
    expect(componentes(ctx).filter((c) => /reducao/i.test(c.familyId)).length).toBeGreaterThan(0);
    expect(errosDeRede(ctx)).toEqual([]);
  });

  it('explica a família sem as duas pontas no DN pedido, com o nome e a ação possível', () => {
    const ctx = banheiroSocial();
    // Tubo de teste cujas duas pontas só existem no tipo de instância (não no tipo padrão usado para traçar no DN do aparelho).
    const fam = structuredClone(familiaDaBiblioteca('fam_tubo_agua_fria')!);
    fam.id = 'fam_tubo_teste_sem_pontas';
    fam.nome = 'Tubo de teste sem pontas';
    fam.parametros = [...fam.parametros, { id: 'temPontas', nome: 'Tem pontas', tipo: 'booleano', escopo: 'tipo', padrao: false, grupo: 'Teste' }];
    fam.ligacoes = (fam.ligacoes ?? []).map((l) => ({ ...l, quando: 'temPontas' }));
    const tipo110 = fam.tipos.find((t) => t.id === 'dn110')!;
    fam.tipos = [...fam.tipos, { id: 'dn110pontas', nome: 'DN 110 com pontas', valores: { ...tipo110.valores, temPontas: true } }];
    fam.tipoPadrao = 'dn110';
    ctx.store.exec({ type: 'upsertFamily', family: fam });
    ctx.store.exec({
      type: 'addComponent',
      component: trechoDeTubo([0, 0.75, 0.925], [2, 0.75, 0.925], fam, 110, { id: 'tubo_teste', levelId: 'lv_0' })!,
    });
    ctx.store.exec({ type: 'updateComponent', id: 'tubo_teste', patch: { typeId: 'dn110pontas', values: { L: 2000, DN: 110, temPontas: true } } });

    const lav = componentes(ctx).find((c) => c.familyId === 'fam_lavatorio')!;
    const orig = ligacoesAbertas(ctx.store.project).find((l) => l.componentId === lav.id && l.lig.dominio === 'agua_fria')!;
    // premissa atualizada: liberado pelo dono 11/12 — o AF do lavatório ficou a 20 mm da parede (G2) e cai na margem
    // das pontas; o snap é pedido no meio real do tubo de AF do lavatório, que continua longe das duas pontas.
    const tubo = ctx.store.project.elements['tubo_teste'];
    if (!isComponent(tubo)) throw new Error('tubo de teste ausente');
    const ext = extremosDoTubo(ctx.store.project, tubo)!;
    const meio = meioDeTubo(
      ctx.store.project,
      fam.id,
      { x: (ext.a[0] + ext.b[0]) / 2, y: (ext.a[1] + ext.b[1]) / 2 },
      (ext.a[2] + ext.b[2]) / 2,
      30,
      0.15,
      30,
    )!;
    expect(meio).not.toBeNull();

    const alts = planejarLigacao(ctx.store.project, orig, { tipo: 'meio', meio });
    expect(alts[0]!.bloqueado, JSON.stringify(alts[0])).toContain('não tem as duas pontas esperadas no DN 20 mm');
    expect(alts[0]!.bloqueado, JSON.stringify(alts[0])).toContain('Tubo de teste sem pontas');
    expect(String(alts[0]!.sugestao)).toContain('Sugestão');
  });
});
