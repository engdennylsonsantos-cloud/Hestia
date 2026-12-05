import type { Vec2 } from '@hestia/geom';
import type { Id } from '../../types.ts';
import { arestasDoAnel, distanciaAoSegmento, ladosDoRetangulo, penetracao } from '../geometriaMoveis.ts';
import { folgasDaPorta, relacaoDeSetores, varreduraDaFolha } from '../geometriaPortas.ts';
import type { AberturaAnalisavel, Ambiente, PavimentoAnalisavel, ProblemaCritico, Regra } from '../tipos.ts';
import { cardinal, descreveAbertura, descrevePar } from '../descritor.ts';
import { m1, nomeDe, num, porPavimento, problema } from './util.ts';

const portasDe = (pav: PavimentoAnalisavel): AberturaAnalisavel[] => pav.aberturas.filter((a) => a.tipo === 'porta');
const comFolha = (a: AberturaAnalisavel): boolean => a.giraPara !== null && !!a.varredura;
const ambDe = (pav: PavimentoAnalisavel, id: Id | undefined): Ambiente | undefined => (id ? pav.ambientes.find((x) => x.id === id) : undefined);
const ladoAmb = (pav: PavimentoAnalisavel, l: { tipo: string; ambienteId?: Id }): Ambiente | undefined => (l.tipo === 'ambiente' ? ambDe(pav, l.ambienteId) : undefined);
const arred = (v: number): number => Math.round(v * 100) / 100;
/** Sentido cardeal de andar `s` metros (sinal) ao longo do eixo da abertura. */
const rumo = (u: Vec2, s: number): string => cardinal({ x: u.x * Math.sign(s || 1), y: u.y * Math.sign(s || 1) });
const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;

/** Setores da porta com o giro ou a dobradiça trocados (para testar a correção antes de sugeri-la). */
function varreduraTrocada(ab: AberturaAnalisavel, troca: 'mao' | 'sentido'): Vec2[][] {
  const mao = ab.dobradica === 'b';
  const gira = ab.giraPara ?? 'esquerda';
  return varreduraDaFolha({
    c: ab.centro,
    u: ab.u,
    n: ab.n,
    espessura: ab.espessuraParede,
    largura: ab.largura,
    giraPara: troca === 'sentido' ? (gira === 'esquerda' ? 'direita' : 'esquerda') : gira,
    folhas: ab.folhas,
    flipHand: troca === 'mao' ? !mao : mao,
  });
}

const ocupaSetor = (a: readonly (readonly Vec2[])[], b: readonly (readonly Vec2[])[], toque: number): boolean => a.some((x) => b.some((y) => { const r = relacaoDeSetores(x, y); return r.penetracao > 0 || r.distancia <= toque; }));

// ---------------------------------------------------------------------------------------------------------------------
export const PORTA_CANTO: Regra = {
  id: 'porta.canto',
  familia: 'portas',
  titulo: 'Porta encostada no canto, sem batente livre',
  nivelPadrao: 'importante',
  aplica: (c) => c.planta.pavimentos.some((p) => portasDe(p).length > 0 && p.paredes.length > 0),
  verifica(ctx) {
    const { jambaMin, jambaAlvo, tocoEstreito } = ctx.perfil.portas;
    return porPavimento(ctx, (pav) => {
      const out: ProblemaCritico[] = [];
      for (const ab of portasDe(pav)) {
        const f = folgasDaPorta(pav, ab, 0);
        if (!f) continue;
        const desc = descreveAbertura(pav, ab);
        const amb = [ab.esquerda, ab.direita].flatMap((l) => (l.tipo === 'ambiente' && l.ambienteId ? [l.ambienteId] : []));
        const curta = f.a <= f.b ? { lado: 'a' as const, g: f.a } : { lado: 'b' as const, g: f.b };
        if (curta.g < jambaMin) {
          const outra = curta.lado === 'a' ? f.b : f.a;
          const falta = jambaAlvo - curta.g;
          const sinal = curta.lado === 'a' ? 1 : -1;
          const cabe = outra - falta >= jambaMin;
          const soma = f.a + f.b;
          out.push(
            problema(PORTA_CANTO, pav, {
              ambienteIds: amb,
              elementoIds: [ab.id],
              medido: arred(curta.g),
              recomendado: jambaMin,
              mensagem: `A ${desc} deixa ${m1(curta.g)} de parede entre o vão e a parede perpendicular (o perfil recomenda ao menos ${m1(jambaMin)}): sem batente, a guarnição e a folha ficam coladas no canto.`,
              sugestao: cabe ? `Mover a ${desc} ${m1(falta)} para o ${rumo(ab.u, sinal)}, afastando-a do canto.` : Number.isFinite(soma) ? `Reduzir a largura do vão em ${m1(Math.max(0.05, 2 * jambaAlvo - soma))} ou deslocar a porta para outra parede: não há trecho livre nos dois lados.` : `Mover a porta ${m1(falta)} para longe do canto.`,
              sugestaoEstruturada: cabe || !Number.isFinite(soma)
                ? { acao: 'mover_abertura', elementoId: ab.id, parametros: { deslocamento: arred(sinal * falta) } }
                : { acao: 'reduzir_largura', elementoId: ab.id, parametros: { largura: arred(Math.max(0.6, ab.largura - Math.max(0.05, 2 * jambaAlvo - soma))) } },
            }),
          );
          continue;
        }
        // porta no meio de uma parede curta: os dois trechos laterais ficam estreitos demais para qualquer uso
        // (portas de banho, closet e despensa em parede estreita são o normal: só vale quando um dos lados é ambiente de permanência)
        const maior = Math.max(f.a, f.b);
        const ladosAmb = [ab.esquerda, ab.direita].map((l) => ladoAmb(pav, l)).filter((x): x is Ambiente => !!x);
        const reservado = ladosAmb.some((x) => x.uso === 'banho' || x.uso === 'lavabo' || x.uso === 'closet' || x.uso === 'despensa' || x.uso === 'servico');
        if (Number.isFinite(maior) && maior >= jambaAlvo + 0.1 && maior < tocoEstreito && !reservado && ladosAmb.some((x) => x.permanencia)) {
          const desloc = curta.g - jambaAlvo;
          const sinal = curta.lado === 'a' ? -1 : 1;
          out.push(
            problema(PORTA_CANTO, pav, {
              nivel: 'observacao',
              ambienteIds: amb,
              elementoIds: [ab.id],
              medido: arred(maior),
              recomendado: tocoEstreito,
              mensagem: `A ${desc} fica no meio de uma parede curta e deixa trechos de ${m1(f.a)} e ${m1(f.b)} dos lados: nenhum comporta móvel nem painel (o perfil pede ao menos ${m1(tocoEstreito)} de um lado).`,
              sugestao: `Mover a ${desc} ${m1(desloc)} para o ${rumo(ab.u, sinal)}, até restarem ${m1(jambaAlvo)} de batente, concentrando a parede livre do outro lado.`,
              sugestaoEstruturada: { acao: 'mover_abertura', elementoId: ab.id, parametros: { deslocamento: arred(sinal * desloc) } },
            }),
          );
        }
      }
      return out;
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------
export const PORTA_DOBRADICA: Regra = {
  id: 'porta.dobradica',
  familia: 'portas',
  titulo: 'Folha da porta abre para o meio do ambiente',
  nivelPadrao: 'observacao',
  aplica: (c) => c.planta.pavimentos.some((p) => portasDe(p).some((a) => comFolha(a) && a.dobradica) && p.paredes.length > 0),
  verifica(ctx) {
    const { alcanceParede, dobradicaDiferenca, dobradicaImportante } = ctx.perfil.portas;
    return porPavimento(ctx, (pav) => {
      const out: ProblemaCritico[] = [];
      for (const ab of portasDe(pav)) {
        if (!comFolha(ab) || !ab.dobradica || ab.folhas !== 1) continue;
        const f = folgasDaPorta(pav, ab, ab.giraPara === 'esquerda' ? 1 : -1);
        if (!f) continue;
        const lim = (g: number): number => (g > alcanceParede ? Infinity : g);
        const gH = lim(ab.dobradica === 'a' ? f.a : f.b);
        const gO = lim(ab.dobradica === 'a' ? f.b : f.a);
        if (!Number.isFinite(gO) || gO + dobradicaDiferenca >= gH) continue;
        const dif = gH - gO;
        const rec = ladoAmb(pav, ab.giraPara === 'esquerda' ? ab.esquerda : ab.direita);
        const desc = descreveAbertura(pav, ab);
        out.push(
          problema(PORTA_DOBRADICA, pav, {
            nivel: dif >= dobradicaImportante ? 'importante' : 'observacao',
            ambienteIds: rec ? [rec.id] : [],
            elementoIds: [ab.id],
            medido: Number.isFinite(gH) ? arred(gH) : alcanceParede,
            recomendado: arred(gO),
            mensagem: `A folha da ${desc} tem a dobradiça ${Number.isFinite(gH) ? `a ${m1(gH)}` : `longe`} da parede mais próxima de um lado, enquanto a parede do outro lado está a ${m1(gO)}: aberta, a folha fica no meio do ambiente em vez de encostar na parede.`,
            sugestao: `Inverter a dobradiça da ${desc} para o lado ${rumo(ab.u, ab.dobradica === 'a' ? 1 : -1)} (a folha passa a encostar na parede a ${m1(gO)}).`,
            sugestaoEstruturada: { acao: 'inverter_dobradica', elementoId: ab.id, parametros: { dobradica: ab.dobradica === 'a' ? 'b' : 'a' } },
          }),
        );
      }
      return out;
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------
export const PORTA_ARCOS: Regra = {
  id: 'porta.arcos_cruzados',
  familia: 'portas',
  titulo: 'Arcos de duas portas se cruzam',
  nivelPadrao: 'importante',
  aplica: (c) => c.planta.pavimentos.some((p) => portasDe(p).filter(comFolha).length >= 2),
  verifica(ctx) {
    const { arcoColisao, arcoToque } = ctx.perfil.portas;
    return porPavimento(ctx, (pav) => {
      const portas = portasDe(pav).filter(comFolha).sort((a, b) => a.id.localeCompare(b.id));
      const out: ProblemaCritico[] = [];
      for (let i = 0; i < portas.length; i++) {
        for (let j = i + 1; j < portas.length; j++) {
          const A = portas[i]!;
          const B = portas[j]!;
          if (Math.hypot(A.centro.x - B.centro.x, A.centro.y - B.centro.y) > 2 * (A.largura + B.largura)) continue;
          let pen = 0;
          let dist = Infinity;
          for (const x of A.varredura!) for (const y of B.varredura!) {
            const r = relacaoDeSetores(x, y);
            pen = Math.max(pen, r.penetracao);
            dist = Math.min(dist, r.distancia);
          }
          if (pen <= 0 && dist > arcoToque) continue;
          const bate = pen > arcoColisao;
          // correção que resolve o par: tenta trocar a mão e o sentido de cada porta, na ordem
          const tentativas: Array<[AberturaAnalisavel, AberturaAnalisavel, 'mao' | 'sentido']> = [[A, B, 'mao'], [B, A, 'mao'], [A, B, 'sentido'], [B, A, 'sentido']];
          const ok = A.folhas === 1 || B.folhas === 1 ? tentativas.find(([x, y, t]) => x.folhas === 1 && !ocupaSetor(varreduraTrocada(x, t), y.varredura!, arcoToque)) : undefined;
          const [dA, dB] = descrevePar(pav, A, B);
          const dOf = (x: AberturaAnalisavel): string => (x === A ? dA : dB);
          const ambs = [...new Set([A.ambienteQueRecebeFolha, B.ambienteQueRecebeFolha].filter((x): x is Id => !!x))];
          const sug = ok
            ? { acao: ok[2] === 'mao' ? 'inverter_dobradica' : 'inverter_sentido', elementoId: ok[0].id, parametros: {} }
            : { acao: 'trocar_por_porta_de_correr', elementoId: B.id, parametros: {} };
          out.push(
            problema(PORTA_ARCOS, pav, {
              nivel: bate ? 'grave' : 'importante',
              ambienteIds: ambs,
              elementoIds: [A.id, B.id],
              medido: bate ? arred(pen) : arred(pen > 0 ? 0 : dist),
              recomendado: arcoToque,
              mensagem: bate
                ? `Os arcos da ${dA} e da ${dB} se cruzam em ${m1(pen)}: as duas folhas se chocam quando abertas ao mesmo tempo.`
                : `Os arcos da ${dA} e da ${dB} se tocam (folga ${m1(Math.max(0, dist))}, o perfil recomenda mais de ${m1(arcoToque)}): as folhas abertas se encostam.`,
              sugestao: ok
                ? ok[2] === 'mao'
                  ? `Inverter a dobradiça da ${dOf(ok[0])}: o arco deixa de cruzar o da ${dOf(ok[1])}.`
                  : `Inverter o sentido de abertura da ${dOf(ok[0])}: o arco deixa de cruzar o da ${dOf(ok[1])}.`
                : `Trocar a ${dB} por porta de correr ou afastar as duas portas.`,
              sugestaoEstruturada: sug,
            }),
          );
        }
      }
      return out;
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------
/** Zona do usuário do vaso: o retângulo da peça estendido pela folga da frente. */
function zonaDoVaso(r: readonly [Vec2, Vec2, Vec2, Vec2], folga: number): Vec2[] {
  const n = ladosDoRetangulo(r)[0]!.normal;
  const mv = (p: Vec2): Vec2 => ({ x: p.x + n.x * folga, y: p.y + n.y * folga });
  return [r[0], r[1], mv(r[1]), mv(r[0])];
}

export const PORTA_BANHO_PEQUENO: Regra = {
  id: 'porta.banho_pequeno_sentido',
  familia: 'portas',
  titulo: 'Porta abre para dentro de banho pequeno, sobre o vaso',
  nivelPadrao: 'importante',
  aplica: (c) => c.planta.pavimentos.some((p) => p.moveis.some((m) => m.categoria === 'vaso_sanitario')),
  verifica(ctx) {
    const { banhoPequenoArea, arcoToque } = ctx.perfil.portas;
    const folga = ctx.perfil.mobiliario.folgaFrenteLouca;
    return porPavimento(ctx, (pav) => {
      const out: ProblemaCritico[] = [];
      for (const b of pav.ambientes.filter((a) => (a.uso === 'banho' || a.uso === 'lavabo') && a.area < banhoPequenoArea)) {
        const vasos = pav.moveis.filter((m) => m.ambienteId === b.id && m.categoria === 'vaso_sanitario');
        if (vasos.length === 0) continue;
        for (const ab of portasDe(pav).filter((a) => comFolha(a) && a.ambienteQueRecebeFolha === b.id)) {
          const bate = vasos.map((v) => ({ v, pen: Math.max(...ab.varredura!.map((s) => penetracao(s, zonaDoVaso(v.retangulo, folga)))) })).filter((x) => x.pen > 0.03).sort((x, y) => y.pen - x.pen)[0];
          if (!bate) continue;
          // a alternativa de inverter o sentido só serve se o arco de fora não bate em outra porta
          const fora = varreduraTrocada(ab, 'sentido');
          const livreFora = !portasDe(pav).some((o) => o.id !== ab.id && comFolha(o) && ocupaSetor(fora, o.varredura!, arcoToque));
          out.push(
            problema(PORTA_BANHO_PEQUENO, pav, {
              ambienteIds: [b.id],
              elementoIds: [ab.id, bate.v.id],
              medido: arred(bate.pen),
              recomendado: 0,
              mensagem: `${nomeDe(b)} tem ${num(b.area, 1)} m² (o perfil considera pequeno abaixo de ${num(banhoPequenoArea, 1)} m²) e a porta abre para dentro: o arco da folha invade ${m1(bate.pen)} da área do vaso.`,
              sugestao: livreFora ? 'Inverter o sentido de abertura (a porta abre para fora) ou trocar por porta de correr.' : 'Trocar por porta de correr: o arco para fora também esbarra em outra porta.',
              sugestaoEstruturada: livreFora
                ? { acao: 'inverter_sentido', elementoId: ab.id, parametros: { alternativa: 'trocar_por_porta_de_correr' } }
                : { acao: 'trocar_por_porta_de_correr', elementoId: ab.id, parametros: {} },
            }),
          );
        }
      }
      return out;
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------
export const PORTA_ALINHAMENTO: Regra = {
  id: 'porta.alinhamento',
  familia: 'portas',
  titulo: 'Portas frente a frente desalinhadas',
  nivelPadrao: 'observacao',
  aplica: (c) => c.planta.pavimentos.some((p) => portasDe(p).length >= 2),
  verifica(ctx) {
    const { alinhamentoMin, alinhamentoMax } = ctx.perfil.portas;
    return porPavimento(ctx, (pav) => {
      const out: ProblemaCritico[] = [];
      const vistos = new Set<string>();
      for (const amb of pav.ambientes.filter((a) => a.zona === 'circulacao' && !a.comum)) {
        const portas = portasDe(pav).filter((p) => amb.aberturaIds.includes(p.id)).sort((a, b) => a.id.localeCompare(b.id));
        for (let i = 0; i < portas.length; i++) {
          for (let j = i + 1; j < portas.length; j++) {
            const A = portas[i]!;
            const B = portas[j]!;
            if (Math.abs(dot(A.u, B.u)) < 0.99) continue;
            const d = { x: B.centro.x - A.centro.x, y: B.centro.y - A.centro.y };
            const entre = Math.abs(dot(d, A.n));
            // paredes opostas do mesmo corredor: separadas por mais que a espessura e por menos que a largura do corredor + paredes
            if (entre < Math.max(A.espessuraParede, B.espessuraParede) + 0.2 || entre > amb.larguraUtil + 0.6) continue;
            const lat = dot(d, A.u);
            if (Math.abs(lat) < alinhamentoMin || Math.abs(lat) > alinhamentoMax) continue;
            const chave = `${A.id}|${B.id}`;
            if (vistos.has(chave)) continue;
            vistos.add(chave);
            // mover B para o eixo de A: deslocamento ao longo de B.u
            const desloc = -lat * dot(A.u, B.u);
            const [dA, dB] = descrevePar(pav, A, B);
            out.push(
              problema(PORTA_ALINHAMENTO, pav, {
                ambienteIds: [amb.id],
                elementoIds: [A.id, B.id],
                medido: arred(Math.abs(lat)),
                recomendado: 0,
                mensagem: `A ${dA} e a ${dB}, uma de frente para a outra em ${nomeDe(amb)}, têm os eixos deslocados ${m1(Math.abs(lat))}: a diferença é grande demais para parecer alinhamento e pequena demais para parecer intencional.`,
                sugestao: `Alinhar o eixo da ${dB} com o da ${dA} (mover ${m1(Math.abs(desloc))} para o ${rumo(B.u, desloc)}) ou afastá-las mais que ${m1(alinhamentoMax)}.`,
                sugestaoEstruturada: { acao: 'mover_abertura', elementoId: B.id, parametros: { deslocamento: arred(desloc), referenciaId: A.id } },
              }),
            );
          }
        }
      }
      return out;
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------
interface TrechoLivre {
  comprimento: number;
  /** Maior trecho contínuo sem porta (m). */
  livre: number;
  portas: AberturaAnalisavel[];
  p: Vec2;
  e: Vec2;
}

function trechosDaParedes(pav: PavimentoAnalisavel, amb: Ambiente): TrechoLivre[] {
  const portas = portasDe(pav).filter((a) => amb.aberturaIds.includes(a.id));
  return arestasDoAnel(amb.poligono[0] ?? []).flatMap(([p, q]) => {
    const L = Math.hypot(q.x - p.x, q.y - p.y);
    if (L < 0.3) return [];
    const e = { x: (q.x - p.x) / L, y: (q.y - p.y) / L };
    const n = { x: -e.y, y: e.x };
    const nelas = portas.filter((a) => {
      const r = { x: a.centro.x - p.x, y: a.centro.y - p.y };
      const s = dot(r, e);
      return Math.abs(dot(r, n)) <= a.espessuraParede + 0.05 && s > -0.05 && s < L + 0.05;
    });
    const ocupados = nelas.map((a) => { const s = dot({ x: a.centro.x - p.x, y: a.centro.y - p.y }, e); return [s - a.largura / 2 - 0.05, s + a.largura / 2 + 0.05] as const; }).sort((x, y) => x[0] - y[0]);
    let cursor = 0;
    let livre = 0;
    for (const [d, a] of ocupados) {
      livre = Math.max(livre, d - cursor);
      cursor = Math.max(cursor, a);
    }
    livre = Math.max(livre, L - cursor);
    return [{ comprimento: L, livre, portas: nelas, p, e }];
  });
}

export const PORTA_CABECEIRA: Regra = {
  id: 'porta.cabeceira',
  familia: 'portas',
  titulo: 'Quarto sem parede livre para a cabeceira por causa das portas',
  nivelPadrao: 'importante',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.some((a) => a.uso === 'quarto')),
  verifica(ctx) {
    const { cabeceiraMin, jambaAlvo } = ctx.perfil.portas;
    return porPavimento(ctx, (pav) => {
      const out: ProblemaCritico[] = [];
      for (const q of pav.ambientes.filter((a) => a.uso === 'quarto')) {
        const t = trechosDaParedes(pav, q);
        const melhor = Math.max(0, ...t.map((x) => x.livre));
        // só vale quando a parede teria o comprimento e são as portas que o consomem (senão é falta de espaço, de outra regra)
        if (melhor >= cabeceiraMin || !t.some((x) => x.comprimento >= cabeceiraMin + 0.05)) continue;
        // melhor candidata: a parede longa com uma só porta que, encostada num canto, libera o trecho
        let sug: { porta: AberturaAnalisavel; desloc: number } | null = null;
        for (const x of t.filter((y) => y.comprimento >= cabeceiraMin + 0.05 && y.portas.length === 1)) {
          const a = x.portas[0]!;
          const s = dot({ x: a.centro.x - x.p.x, y: a.centro.y - x.p.y }, x.e);
          for (const fim of ['p', 'q'] as const) {
            const novo = fim === 'p' ? jambaAlvo + a.largura / 2 : x.comprimento - jambaAlvo - a.largura / 2;
            const livre = x.comprimento - (jambaAlvo + a.largura + 0.05);
            if (livre >= cabeceiraMin) {
              const d = (novo - s) * dot(x.e, a.u);
              if (!sug || Math.abs(d) < Math.abs(sug.desloc)) sug = { porta: a, desloc: d };
            }
          }
        }
        out.push(
          problema(PORTA_CABECEIRA, pav, {
            ambienteIds: [q.id],
            elementoIds: t.flatMap((x) => x.portas.map((p) => p.id)),
            medido: arred(melhor),
            recomendado: cabeceiraMin,
            mensagem: `${nomeDe(q)} não tem um trecho contínuo de parede livre de ${m1(cabeceiraMin)} para a cabeceira da cama: o maior tem ${m1(melhor)}, cortado pela posição das portas.`,
            sugestao: sug ? `Mover a ${descreveAbertura(pav, sug.porta)} ${m1(Math.abs(sug.desloc))} para o ${rumo(sug.porta.u, sug.desloc)}, junto do canto, liberando o trecho contínuo para a cabeceira.` : 'Reposicionar a porta para junto de um canto (ou para outra parede) de modo a liberar um trecho contínuo para a cabeceira.',
            sugestaoEstruturada: sug ? { acao: 'mover_abertura', elementoId: sug.porta.id, parametros: { deslocamento: arred(sug.desloc) } } : { acao: 'reposicionar_abertura', elementoId: t.flatMap((x) => x.portas)[0]?.id ?? q.id },
          }),
        );
      }
      return out;
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------
export const PORTA_VISTA_DIRETA: Regra = {
  id: 'porta.vista_direta',
  familia: 'portas',
  titulo: 'Porta com vista direta para o vaso ou a cama a partir da sala ou da entrada',
  nivelPadrao: 'observacao',
  aplica: (c) => c.planta.pavimentos.some((p) => p.moveis.some((m) => m.categoria === 'vaso_sanitario' || m.categoria === 'cama')),
  verifica(ctx) {
    const { vistaAlcance } = ctx.perfil.portas;
    const entrada = ctx.planta.entradaPrincipal;
    return porPavimento(ctx, (pav) => {
      const out: ProblemaCritico[] = [];
      for (const ab of portasDe(pav)) {
        if (ab.vaoLivre) continue;
        for (const [priv, vis, dir] of [[ab.esquerda, ab.direita, ab.n], [ab.direita, ab.esquerda, { x: -ab.n.x, y: -ab.n.y }]] as const) {
          const P = ladoAmb(pav, priv);
          const V = ladoAmb(pav, vis);
          if (!P || !V || V.id === P.id) continue;
          const alvoCat = P.uso === 'banho' || P.uso === 'lavabo' ? 'vaso_sanitario' : P.uso === 'quarto' ? 'cama' : null;
          const social = V.uso === 'sala' || V.uso === 'jantar' || (!!entrada && entrada.ambienteId === V.id && entrada.pavimentoId === pav.id);
          if (!alvoCat || !social) continue;
          const alvos = pav.moveis.filter((m) => m.ambienteId === P.id && m.categoria === alvoCat);
          if (alvos.length === 0) continue;
          const bordaSala = arestasDoAnel(P.poligono[0] ?? []);
          let achado: { id: Id; d: number; m0: number; m1: number } | null = null;
          const hw = ab.largura / 2;
          for (const off of [-0.6 * hw, 0, 0.6 * hw]) {
            const o = { x: ab.centro.x + ab.u.x * off + dir.x * (ab.espessuraParede / 2 + 0.02), y: ab.centro.y + ab.u.y * off + dir.y * (ab.espessuraParede / 2 + 0.02) };
            const dSala = distanciaAoSegmento(o, dir, bordaSala);
            for (const a of alvos) {
              const dA = distanciaAoSegmento(o, dir, arestasDoAnel(a.retangulo));
              if (dA < dSala - 1e-6 && dA <= vistaAlcance && (!achado || dA < achado.d)) {
                const proj = a.retangulo.map((c) => dot({ x: c.x - ab.centro.x, y: c.y - ab.centro.y }, ab.u));
                achado = { id: a.id, d: dA, m0: Math.min(...proj), m1: Math.max(...proj) };
              }
            }
          }
          if (!achado) continue;
          const h = 0.6 * hw + 0.05;
          const pos = achado.m1 + h;
          const neg = achado.m0 - h;
          const desloc = Math.abs(pos) <= Math.abs(neg) ? pos : neg;
          const alvoTxt = alvoCat === 'cama' ? 'a cama' : 'o vaso sanitário';
          out.push(
            problema(PORTA_VISTA_DIRETA, pav, {
              ambienteIds: [P.id, V.id],
              elementoIds: [ab.id, achado.id],
              medido: arred(achado.d),
              recomendado: vistaAlcance,
              mensagem: `Da ${nomeDe(V)}, olhando pela porta aberta de ${nomeDe(P)}, vê-se ${alvoTxt} em linha reta, a ${m1(achado.d)}.`,
              sugestao: `Deslocar a ${descreveAbertura(pav, ab)} ${m1(Math.abs(desloc))} para o ${rumo(ab.u, desloc)}, tirando ${alvoTxt} da linha de visão, ou girar a peça / criar um anteparo.`,
              sugestaoEstruturada: { acao: 'mover_abertura', elementoId: ab.id, parametros: { deslocamento: arred(desloc) } },
            }),
          );
        }
      }
      return out;
    });
  },
};

export const REGRAS_PORTAS: Regra[] = [PORTA_CANTO, PORTA_DOBRADICA, PORTA_ARCOS, PORTA_BANHO_PEQUENO, PORTA_ALINHAMENTO, PORTA_CABECEIRA, PORTA_VISTA_DIRETA];
