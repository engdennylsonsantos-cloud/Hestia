import {
  avaliarEncontro,
  ligacaoNoMundo,
  resolverComponente,
  trechoDeTubo,
  type PontoSegmento,
  type RegrasConexao,
  type TrechoEncontro,
} from '@hestia/engine';
import { familiaDaBiblioteca, isComponent, newId, type Component, type Id, type Project } from '@hestia/model';
import { posicionarPecaEmLinha, recuosEfetivosDaPeca } from './pecaLinhaAplicar.ts';
import { fmtNumLang } from './i18n.ts';
import { regrasDoDominio, type ContextoTraco } from './tuboApoio.ts';
import { aparar, garantirFamilias, inserirConexao } from './tuboDerivacao.ts';
import { extremosDoTubo, type ExtremosTubo, type PontoTubo } from './tuboGeometria.ts';
import type { Verificacao } from './tuboRota.ts';
import type { ToolEnv } from './types.ts';

const ID_CAIXA_PASSAGEM = 'fam_caixa_passagem';
/** Comprimento mínimo (m) de cada perna ao continuar automaticamente da saída da caixa até o destino clicado. */
const PASSO_MINIMO_SAIDA = 0.08;

export type V3 = [number, number, number];

export interface EncontroForaDoCatalogo {
  anguloGraus: number;
  vertice: PontoTubo;
  anteriorId: Id;
  anteriorPonta: 'a' | 'b';
  outroExt: ExtremosTubo;
  destino: PontoTubo;
  motivo: string;
}

const sub = (a: readonly number[], b: readonly number[]): V3 => [
  (a[0] ?? 0) - (b[0] ?? 0),
  (a[1] ?? 0) - (b[1] ?? 0),
  (a[2] ?? 0) - (b[2] ?? 0),
];
const dot = (a: readonly number[], b: readonly number[]): number =>
  (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0) + (a[2] ?? 0) * (b[2] ?? 0);
const unit = (v: readonly number[]): V3 => {
  const n = Math.hypot(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0) || 1;
  return [(v[0] ?? 0) / n, (v[1] ?? 0) / n, (v[2] ?? 0) / n];
};

function dirEntradaNoVertice(ext: ExtremosTubo, ponta: 'a' | 'b'): V3 {
  return ponta === 'b' ? unit(sub(ext.b, ext.a)) : unit(sub(ext.a, ext.b));
}

function anguloDesvioGraus(uIn: V3, uOut: V3): number {
  const c = Math.max(-1, Math.min(1, dot(uIn, uOut)));
  return Math.round(((Math.acos(c) * 180) / Math.PI) * 10) / 10;
}

function formatarGraus(g: number): string {
  return fmtNumLang(g, Number.isInteger(g) ? 0 : 1, 'pt');
}

function checarPontaContraTubo(
  projeto: Project,
  ctx: ContextoTraco,
  regras: RegrasConexao,
  dnSegmento: number,
  ptPonta: PontoTubo,
  ptOutro: PontoTubo,
  pontaSeg: 'a' | 'b',
): EncontroForaDoCatalogo | null {
  if (!ptPonta.alvo) return null;
  const outro = projeto.elements[ptPonta.alvo.componentId];
  if (!isComponent(outro) || outro.familyId !== ctx.familia.id) return null;
  const ext = extremosDoTubo(projeto, outro);
  if (!ext) return null;
  const pontaOutro: 'a' | 'b' = ptPonta.alvo.ligacaoId === ext.idA ? 'a' : 'b';
  const segA = pontaSeg === 'a' ? ptPonta.xyz : ptOutro.xyz;
  const segB = pontaSeg === 'a' ? ptOutro.xyz : ptPonta.xyz;
  const r = avaliarEncontro(
    { a: ext.a, b: ext.b, dn: ext.dn },
    pontaOutro,
    { a: segA, b: segB, dn: dnSegmento },
    pontaSeg,
    regras,
    projeto.componentFamilies,
  );
  if (r.codigo !== 'angulo_sem_peca') return null;
  const uIn = dirEntradaNoVertice(ext, pontaOutro);
  const uOut = unit(sub(ptOutro.xyz, ptPonta.xyz));
  const anguloGraus = anguloDesvioGraus(uIn, uOut);
  const motivo = `Ângulo de ${formatarGraus(anguloGraus)}° fora de 0°, 45° e 90° não tem curva automática no eletroduto rígido.`;
  return {
    anguloGraus,
    vertice: ptPonta,
    anteriorId: outro.id,
    anteriorPonta: pontaOutro,
    outroExt: ext,
    destino: ptOutro,
    motivo,
  };
}

/**
 * T2: detecta encontro de eletroduto rígido fora de 0°, 45° e 90° (`codigo === 'angulo_sem_peca'`).
 * Ângulos de 45° sem `curva45` no tipo retornam `tipo_sem_peca` e seguem preservando o aviso sem bloquear.
 */
export function detectarAnguloForaDoCatalogo(
  projeto: Project,
  ctx: ContextoTraco,
  regras: RegrasConexao | null,
  dn: number,
  v: Verificacao,
  a: PontoTubo,
  b: PontoTubo,
): EncontroForaDoCatalogo | null {
  if (!regras || v.bloqueio) return null;
  const pts = v.pts.length >= 2 ? v.pts : [a, b];
  const dns = v.dns ?? pts.slice(1).map(() => dn);

  const erroInicio = checarPontaContraTubo(projeto, ctx, regras, dns[0] ?? dn, a, pts[1] as PontoTubo, 'a');
  if (erroInicio) return erroInicio;

  const erroFim = checarPontaContraTubo(
    projeto,
    ctx,
    regras,
    dns[dns.length - 1] ?? dn,
    b,
    pts[pts.length - 2] as PontoTubo,
    'b',
  );
  if (erroFim) return erroFim;

  for (let i = 1; i < pts.length - 1; i++) {
    const pAnt = (pts[i - 1] as PontoTubo).xyz;
    const pVert = (pts[i] as PontoTubo).xyz;
    const pProx = (pts[i + 1] as PontoTubo).xyz;
    const r = avaliarEncontro(
      { a: pAnt, b: pVert, dn: dns[i - 1] ?? dn },
      'b',
      { a: pVert, b: pProx, dn: dns[i] ?? dn },
      'a',
      regras,
      projeto.componentFamilies,
    );
    if (r.codigo === 'angulo_sem_peca') {
      const anguloGraus = anguloDesvioGraus(unit(sub(pVert, pAnt)), unit(sub(pProx, pVert)));
      return {
        anguloGraus,
        vertice: pts[i] as PontoTubo,
        anteriorId: a.alvo?.componentId ?? '',
        anteriorPonta: 'b',
        outroExt: { a: pAnt, b: pVert, dn: dns[i - 1] ?? dn, idA: ctx.pontas.inicio.id, idB: ctx.pontas.fim.id },
        destino: pts[i + 1] as PontoTubo,
        motivo: `Ângulo de ${formatarGraus(anguloGraus)}° fora de 0°, 45° e 90° não tem curva automática no eletroduto rígido.`,
      };
    }
  }
  return null;
}

/**
 * T2 (M15/M55): insere `fam_caixa_passagem` no vértice do encontro inválido, apara e conecta o eletroduto anterior à boca de
 * entrada, e continua automaticamente até `destino` por saída reta + curva 90° quando há espaço útil, ou ancora o início na saída.
 */
export function inserirCaixaNoVertice(
  env: ToolEnv,
  ctx: ContextoTraco,
  dn: number,
  proposta: EncontroForaDoCatalogo,
  avisos: string[],
): { ok: boolean; proximoInicio: PontoTubo | null; caixaId: Id | null } {
  if (!proposta.anteriorId) return { ok: false, proximoInicio: null, caixaId: null };
  const pr0 = env.project();
  const famCaixa = pr0.componentFamilies?.[ID_CAIXA_PASSAGEM] ?? familiaDaBiblioteca(ID_CAIXA_PASSAGEM);
  if (!famCaixa) return { ok: false, proximoInicio: null, caixaId: null };

  const V: V3 = [proposta.vertice.xyz[0], proposta.vertice.xyz[1], proposta.vertice.xyz[2]];
  const uIn = dirEntradaNoVertice(proposta.outroExt, proposta.anteriorPonta);
  const negUIn: V3 = [-uIn[0], -uIn[1], -uIn[2]];
  const diamAlvoMm = Math.round(ctx.pontas.inicio.diametro * 1000);
  const dnCaixa = famCaixa.tipos.some((tp) => tp.valores.DN === dn)
    ? dn
    : (typeof famCaixa.tipos[0]?.valores.DN === 'number' ? famCaixa.tipos[0].valores.DN : dn);

  const pos = posicionarPecaEmLinha(famCaixa, V, negUIn, uIn, dnCaixa, diamAlvoMm);
  if (!pos) return { ok: false, proximoInicio: null, caixaId: null };
  const [recuoA, recuoB] = recuosEfetivosDaPeca(famCaixa, pos);

  const regras = regrasDoDominio(ctx, pr0, dn);
  const caixaId = newId('cm');
  const ligIn = pos.ligacoes[0] ?? 'a';
  const ligOut = pos.ligacoes[1] ?? 'b';
  let posSaida: V3 = [V[0] + uIn[0] * recuoB, V[1] + uIn[1] * recuoB, V[2] + uIn[2] * recuoB];
  let proximoInicio: PontoTubo | null = null;

  env.transaction('Inserir caixa de passagem no vértice', () => {
    garantirFamilias(env, ctx, regras, true);
    if (!env.project().componentFamilies?.[famCaixa.id]) {
      env.exec({ type: 'upsertFamily', family: structuredClone(famCaixa) });
    }

    const caixaComp: Omit<Component, 'order'> = {
      id: caixaId,
      kind: 'component',
      familyId: famCaixa.id,
      typeId: pos.typeId ?? null,
      levelId: env.levelId(),
      x: pos.x,
      y: pos.y,
      z: pos.z,
      rotation: pos.rotation,
      inclinacao: pos.inclinacao,
      mirrored: false,
      values: pos.values,
      mark: '',
    };
    env.exec({ type: 'addComponent', component: caixaComp });
    env.exec({
      type: 'connectComponents',
      a: caixaId,
      ligacaoA: ligIn,
      b: proposta.anteriorId,
      ligacaoB: proposta.anteriorPonta === 'a' ? proposta.outroExt.idA : proposta.outroExt.idB,
    });
    aparar(env, proposta.anteriorId, proposta.anteriorPonta, recuoA, avisos);

    const criada = env.project().elements[caixaId];
    if (isComponent(criada)) {
      const lOut = resolverComponente(env.project(), criada).ligacoes?.find((l) => l.id === ligOut);
      if (lOut) {
        const lm = ligacaoNoMundo(lOut, criada);
        posSaida = [lm.posicaoMundo[0], lm.posicaoMundo[1], lm.posicaoMundo[2]];
      }
    }

    const dest = proposta.destino.xyz;
    const delta = sub(dest, posSaida);
    const proj = dot(delta, uIn);
    const perp: V3 = [delta[0] - uIn[0] * proj, delta[1] - uIn[1] * proj, delta[2] - uIn[2] * proj];
    const lenPerp = Math.hypot(perp[0], perp[1], perp[2]);

    const cur1Id = newId('cm');
    const cur2Id = newId('cm');
    const pMid: PontoSegmento = [posSaida[0] + uIn[0] * proj, posSaida[1] + uIn[1] * proj, posSaida[2] + uIn[2] * proj];
    const s1 = proj >= PASSO_MINIMO_SAIDA && lenPerp >= PASSO_MINIMO_SAIDA
      ? trechoDeTubo(posSaida, pMid, ctx.familia, dn, { id: cur1Id, levelId: env.levelId() })
      : null;
    const s2 = s1
      ? trechoDeTubo(pMid, dest, ctx.familia, dn, { id: cur2Id, levelId: env.levelId() })
      : null;

    if (s1 && s2 && regras) {
      const t1: TrechoEncontro = { a: posSaida, b: pMid, dn };
      const t2: TrechoEncontro = { a: pMid, b: dest, dn };
      const enc = avaliarEncontro(t1, 'b', t2, 'a', regras, env.project().componentFamilies);
      if (enc.conexao) {
        env.exec({ type: 'addComponent', component: s1 });
        env.exec({ type: 'connectComponents', a: cur1Id, ligacaoA: ctx.pontas.inicio.id, b: caixaId, ligacaoB: ligOut });
        env.exec({ type: 'addComponent', component: s2 });
        const posCurva = inserirConexao(
          env,
          enc.conexao,
          pMid,
          [
            { componentId: cur1Id, ligacaoId: ctx.pontas.fim.id },
            { componentId: cur2Id, ligacaoId: ctx.pontas.inicio.id },
          ],
          avisos,
          1,
        );
        if (posCurva) {
          aparar(env, cur1Id, 'b', posCurva.recuos[0] ?? 0, avisos);
          aparar(env, cur2Id, 'a', posCurva.recuos[1] ?? 0, avisos);
        } else {
          env.exec({ type: 'connectComponents', a: cur1Id, ligacaoA: ctx.pontas.fim.id, b: cur2Id, ligacaoB: ctx.pontas.inicio.id });
        }
        proximoInicio = {
          xyz: [dest[0], dest[1], dest[2]],
          alvo: { componentId: cur2Id, ligacaoId: ctx.pontas.fim.id },
          saidaDeTubo: unit(perp),
        };
        return;
      }
    }

    proximoInicio = {
      xyz: posSaida,
      alvo: { componentId: caixaId, ligacaoId: ligOut },
      direcao: uIn,
    };
  });

  return { ok: true, proximoInicio, caixaId };
}
