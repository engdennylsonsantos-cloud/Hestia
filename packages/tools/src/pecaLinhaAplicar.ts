import { posicionarConexao, resolverFamiliaEmCache, trechoDeTubo } from '@hestia/engine';
import {
  BIBLIOTECA_MEP,
  isComponent,
  newId,
  type Familia,
  type Id,
  type Project,
} from '@hestia/model';
import { pontasDoTubo } from './tuboApoio.ts';
import { ajustarPonta } from './tuboDividir.ts';
import { garantirFamilias, inserirConexao } from './tuboDerivacao.ts';
import { aplicarPlanoTrecho, comandoDePose, type PassoDoPlano, type PlanoTrecho, type V3 } from './tuboPegadoresPlano.ts';
import { regrasDoTrecho, type TrechoAlvo } from './tuboTrecho.ts';
import type { ToolEnv } from './types.ts';

type M3 = [V3, V3, V3];

const sub = (a: readonly number[], b: readonly number[]): V3 => [
  (a[0] ?? 0) - (b[0] ?? 0),
  (a[1] ?? 0) - (b[1] ?? 0),
  (a[2] ?? 0) - (b[2] ?? 0),
];
const norma = (v: readonly number[]): number => Math.hypot(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0);
const unit = (v: readonly number[]): V3 => {
  const n = norma(v) || 1;
  return [(v[0] ?? 0) / n, (v[1] ?? 0) / n, (v[2] ?? 0) / n];
};
const mulM = (a: M3, b: M3): M3 =>
  [0, 1, 2].map((i) => [0, 1, 2].map((j) => a[i]![0]! * b[0]![j]! + a[i]![1]! * b[1]![j]! + a[i]![2]! * b[2]![j]!)) as M3;

function rotZ(t: number): M3 {
  const c = Math.cos(t);
  const s = Math.sin(t);
  return [[c, -s, 0], [s, c, 0], [0, 0, 1]];
}

function rotY(t: number): M3 {
  const c = Math.cos(t);
  const s = Math.sin(t);
  return [[c, 0, s], [0, 1, 0], [-s, 0, c]];
}

function rotEixo(e: V3, ang: number): M3 {
  const s = Math.sin(ang);
  const c = Math.cos(ang);
  const k = 1 - c;
  return [
    [c + e[0] * e[0] * k, e[0] * e[1] * k - e[2] * s, e[0] * e[2] * k + e[1] * s],
    [e[1] * e[0] * k + e[2] * s, c + e[1] * e[1] * k, e[1] * e[2] * k - e[0] * s],
    [e[2] * e[0] * k - e[1] * s, e[2] * e[1] * k + e[0] * s, c + e[2] * e[2] * k],
  ];
}

/** Calcula recuos efetivos (m): usa `recuosComSinal` e, quando ausente (sem `encaixe`), a distância real do centro até cada boca. */
export function recuosEfetivosDaPeca(fam: Familia, pos: ReturnType<typeof posicionarConexao>): [number, number] {
  if (!pos) return [0, 0];
  const r0 = pos.recuosComSinal[0] ?? 0;
  const r1 = pos.recuosComSinal[1] ?? 0;
  if (Math.abs(r0) > 1e-6 || Math.abs(r1) > 1e-6) return [r0, r1];
  const ligs = resolverFamiliaEmCache(fam, { ...(pos.typeId ? { tipoId: pos.typeId } : {}), valores: { ...pos.values, L: 1000 } }).ligacoes ?? [];
  if (ligs.length !== 2) return [r0, r1];
  const centro: V3 = [0, 1, 2].map((i) => ((ligs[0]!.posicao[i] ?? 0) + (ligs[1]!.posicao[i] ?? 0)) / 2) as V3;
  const distDe = (id: string | undefined): number => {
    const l = ligs.find((x) => x.id === id);
    return l ? norma(sub(l.posicao, centro)) : 0;
  };
  return [distDe(pos.ligacoes[0]), distDe(pos.ligacoes[1])];
}

/** Gira orientação Euler `Rz(rot)·Ry(inc[0])·Rz(inc[1])` em `passos90` × 90° em torno do eixo unitário `u`. */
export function rotacionarNoEixo(rotation: number, inc: [number, number], u: V3, passos90: number): { rotation: number; inclinacao: [number, number] } {
  const q = ((passos90 % 4) + 4) % 4;
  if (q === 0) return { rotation, inclinacao: inc };
  const r0 = mulM(rotZ(rotation), mulM(rotY(inc[0]), rotZ(inc[1])));
  const r = mulM(rotEixo(u, (q * Math.PI) / 2), r0);
  const c = Math.max(-1, Math.min(1, r[2][2]));
  const i0 = Math.acos(c);
  if (Math.sin(i0) > 1e-9) return { rotation: Math.atan2(r[1][2], r[0][2]), inclinacao: [i0, Math.atan2(r[2][1], -r[2][0])] };
  return { rotation: c > 0 ? Math.atan2(r[1][0], r[0][0]) : Math.atan2(-r[1][0], -r[0][0]), inclinacao: [i0, 0] };
}

function familiaDe(p: Project, id: Id): Familia | undefined {
  return p.componentFamilies?.[id] ?? BIBLIOTECA_MEP.find((f) => f.id === id);
}

/** Passo que divide `T` em `X`, insere a peça em linha (e reduções se DN divergir) e aplica recuos das bolsas. */
export function passoInserirPecaEmLinha(
  T: TrechoAlvo,
  X: V3,
  fam: Familia,
  dnPeca: number,
  giro: number,
  idSegundo: Id,
  idRedA?: Id,
  idRedB?: Id,
): PassoDoPlano {
  return (env, avisos) => {
    const pr0 = env.project();
    const c = pr0.elements[T.id];
    const famTubo = isComponent(c) ? pr0.componentFamilies?.[c.familyId] : undefined;
    const pontas = famTubo ? pontasDoTubo(famTubo, T.tubo.dn) : null;
    const regras = regrasDoTrecho(T.tubo);
    if (!isComponent(c) || !famTubo || !pontas) return false;
    if (regras) garantirFamilias(env, { familia: famTubo, pontas }, regras, true);
    if (!env.project().componentFamilies?.[fam.id]) env.exec({ type: 'upsertFamily', family: structuredClone(fam) });

    const u = unit(sub(T.b, T.a));
    const negU: V3 = [-u[0], -u[1], -u[2]];
    const precisaRed = Math.abs(dnPeca - T.tubo.dn) > 0.5;
    if (precisaRed) {
      if (!regras?.reducao || !idRedA || !idRedB) return false;
      const famRed = familiaDe(env.project(), regras.reducao);
      if (!famRed) return false;
      if (!env.project().componentFamilies?.[famRed.id]) env.exec({ type: 'upsertFamily', family: structuredClone(famRed) });
      const offsetRed = Math.max(0.08, (Math.max(T.tubo.dn, dnPeca) * 2.5) / 1000);
      const XredA: V3 = [X[0] - u[0] * offsetRed, X[1] - u[1] * offsetRed, X[2] - u[2] * offsetRed];
      const XredB: V3 = [X[0] + u[0] * offsetRed, X[1] + u[1] * offsetRed, X[2] + u[2] * offsetRed];
      const antigoFim = c.ligacoes?.[T.tubo.idB];
      const cmdP = comandoDePose(pr0, T, T.a, XredA);
      const stubA = trechoDeTubo(XredA, X, famTubo, dnPeca, { id: idRedA, levelId: c.levelId });
      const stubB = trechoDeTubo(X, XredB, famTubo, dnPeca, { id: idRedB, levelId: c.levelId });
      const segundo = trechoDeTubo(XredB, T.b, famTubo, T.tubo.dn, { id: idSegundo, levelId: c.levelId });
      if (!cmdP || !stubA || !stubB || !segundo) return false;
      if (antigoFim) env.exec({ type: 'disconnectComponents', a: T.id, ligacaoA: T.tubo.idB });
      env.exec(cmdP);
      env.exec({ type: 'addComponent', component: { ...stubA, values: { ...c.values, DN: dnPeca, L: stubA.values?.L ?? 0 } } });
      env.exec({ type: 'addComponent', component: { ...stubB, values: { ...c.values, DN: dnPeca, L: stubB.values?.L ?? 0 } } });
      env.exec({ type: 'addComponent', component: { ...segundo, values: { ...c.values, L: segundo.values?.L ?? 0 } } });
      if (antigoFim) env.exec({ type: 'connectComponents', a: idSegundo, ligacaoA: T.tubo.idB, b: antigoFim.componenteId, ligacaoB: antigoFim.ligacaoId });

      const posF = posicionarConexao(fam, X, { tipo: 'luva', familiaId: fam.id, direcoes: [negU, u], diametros: [dnPeca, dnPeca] });
      const rA = inserirConexao(env, { tipo: 'reducao', familiaId: famRed.id, direcoes: [negU, u], diametros: [T.tubo.dn, dnPeca] }, XredA, [{ componentId: T.id, ligacaoId: T.tubo.idB }, { componentId: idRedA, ligacaoId: T.tubo.idA }], avisos);
      const rB = inserirConexao(env, { tipo: 'reducao', familiaId: famRed.id, direcoes: [negU, u], diametros: [dnPeca, T.tubo.dn] }, XredB, [{ componentId: idRedB, ligacaoId: T.tubo.idB }, { componentId: idSegundo, ligacaoId: T.tubo.idA }], avisos);
      if (!posF || !rA || !rB) return false;
      const oriF = rotacionarNoEixo(posF.rotation, posF.inclinacao, u, giro);
      const cidF = newId('cm');
      env.exec({ type: 'addComponent', component: { id: cidF, kind: 'component', familyId: fam.id, typeId: posF.typeId ?? null, levelId: env.levelId(), x: posF.x, y: posF.y, z: posF.z, rotation: oriF.rotation, inclinacao: oriF.inclinacao, mirrored: false, values: posF.values, mark: '' } });
      env.exec({ type: 'connectComponents', a: cidF, ligacaoA: posF.ligacoes[0]!, b: idRedA, ligacaoB: T.tubo.idB });
      env.exec({ type: 'connectComponents', a: cidF, ligacaoA: posF.ligacoes[1]!, b: idRedB, ligacaoB: T.tubo.idA });
      const recF = recuosEfetivosDaPeca(fam, posF);
      ajustarPonta(env, T.id, 'b', rA.recuosComSinal[0] ?? 0, avisos);
      ajustarPonta(env, idRedA, 'a', rA.recuosComSinal[1] ?? 0, avisos);
      ajustarPonta(env, idRedA, 'b', recF[0], avisos);
      ajustarPonta(env, idRedB, 'a', recF[1], avisos);
      ajustarPonta(env, idRedB, 'b', rB.recuosComSinal[0] ?? 0, avisos);
      ajustarPonta(env, idSegundo, 'a', rB.recuosComSinal[1] ?? 0, avisos);
      return true;
    }

    const pos = posicionarConexao(fam, X, { tipo: 'luva', familiaId: fam.id, direcoes: [negU, u], diametros: [dnPeca, dnPeca] });
    if (!pos) return false;
    const primeiro = comandoDePose(pr0, T, T.a, X);
    const segundo = trechoDeTubo(X, T.b, famTubo, T.tubo.dn, { id: idSegundo, levelId: c.levelId });
    if (!primeiro || !segundo) return false;
    const antigoFim = c.ligacoes?.[T.tubo.idB];
    env.exec({ type: 'addComponent', component: { ...segundo, values: { ...c.values, L: segundo.values?.L ?? 0 } } });
    if (antigoFim) env.exec({ type: 'disconnectComponents', a: T.id, ligacaoA: T.tubo.idB });
    env.exec(primeiro);
    if (antigoFim) env.exec({ type: 'connectComponents', a: idSegundo, ligacaoA: T.tubo.idB, b: antigoFim.componenteId, ligacaoB: antigoFim.ligacaoId });

    const ori = rotacionarNoEixo(pos.rotation, pos.inclinacao, u, giro);
    const cid = newId('cm');
    env.exec({
      type: 'addComponent',
      component: {
        id: cid,
        kind: 'component',
        familyId: fam.id,
        typeId: pos.typeId ?? null,
        levelId: env.levelId(),
        x: pos.x,
        y: pos.y,
        z: pos.z,
        rotation: ori.rotation,
        inclinacao: ori.inclinacao,
        mirrored: false,
        values: pos.values,
        mark: '',
      },
    });
    const rec = recuosEfetivosDaPeca(fam, pos);
    env.exec({ type: 'connectComponents', a: cid, ligacaoA: pos.ligacoes[0]!, b: T.id, ligacaoB: T.tubo.idB });
    env.exec({ type: 'connectComponents', a: cid, ligacaoA: pos.ligacoes[1]!, b: idSegundo, ligacaoB: T.tubo.idA });
    ajustarPonta(env, T.id, 'b', rec[0], avisos);
    ajustarPonta(env, idSegundo, 'a', rec[1], avisos);
    return true;
  };
}

/** Executa remoção da peça em linha e fusão dos tubos adjacentes em uma única transação do histórico. */
export function aplicarRemoverPlanoPeca(env: ToolEnv, plano: PlanoTrecho): { ok: boolean; motivo?: string } {
  const r = aplicarPlanoTrecho(env, plano, 'Remover peça de linha');
  return r.ok ? { ok: true } : { ok: false, motivo: r.motivo };
}
