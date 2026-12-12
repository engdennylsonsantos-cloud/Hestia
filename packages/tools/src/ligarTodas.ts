import { isComponent, ProjectStore, type Command, type Component, type Id, type Project } from '@hestia/model';
import { planejarLigacao, type AlternativaLigacao, type DestinoLigacao } from './ligarRota.ts';
import { langOf } from './i18n.ts';
import { pickRoomAt } from './roomPick.ts';
import { ligacoesAbertas, type LigacaoAberta } from './tuboApoio.ts';
import { extremosDoTubo } from './tuboGeometria.ts';
import { meioDeTubo } from './tuboMeio.ts';
import { DOMINIOS_DE_TUBO } from './tuboOrigem.ts';
import { aplicarPlanoTrecho, problemasNovos } from './tuboPegadoresPlano.ts';
import type { ToolEnv } from './types.ts';

/*
 * Ligação em lote (ficha M13): "Ligar todas as portas" e "Ligar à rede" conectam as bocas MEP abertas
 * da seleção (ou de um ambiente) aos tubos/redes compatíveis em uma única transação (1 Ctrl+Z).
 * Usa exclusivamente `planejarLigacao` (M12), sem duplicar rota nem geometria, evitando cruzamentos
 * no mesmo nível/cota e gerando resumo estruturado com id para seleção na interface.
 */

export type EstadoPortaLote = 'ligada' | 'pendente';

export interface ItemResumoLigarTodas {
  componentId: Id;
  nomePeca: string;
  ligacaoId: string;
  dominio: string;
  estado: EstadoPortaLote;
  destino?: string;
  motivo?: string;
  sugestao?: string;
}

export interface OpcoesLigarTodas {
  ids?: readonly Id[];
  nivelId?: Id;
  roomId?: Id;
  redeDestinoId?: Id;
  declividade?: number;
}

export interface ResultadoLigarTodas {
  ok: boolean;
  ligadas: number;
  pendentes: number;
  itens: ItemResumoLigarTodas[];
  tempoMs: number;
}

// CONFERIR: valor típico de mercado (conferir)
const DN_PADRAO_MERCADO: Readonly<Record<string, number>> = {
  esgoto: 100,
  agua_fria: 25,
  agua_quente: 25,
  eletroduto: 20,
  incendio: 25,
};

/** Lê DN padrão de `p.notasProjeto` (quando editado no projeto) com fallback documentado. */
export function dnPadraoDoProjeto(p: Project, dominio: string): number {
  const nota = p.notasProjeto?.[`dn.padrao.${dominio}`]?.valor;
  if (typeof nota === 'number' && Number.isFinite(nota) && nota > 0) return nota;
  // CONFERIR: valor típico de mercado (conferir)
  return DN_PADRAO_MERCADO[dominio] ?? 50;
}

function ambienteGravador(store: ProjectStore, base: ToolEnv, comandos: Command[]): ToolEnv {
  return {
    ...base,
    project: () => store.project,
    exec: (c) => {
      store.exec(c);
      comandos.push(c);
    },
    transaction: (_l, fn) => fn(),
    say: () => {},
    done: () => {},
  };
}

const ehConexaoOuTubo = (p: Project, comp: Component): boolean => {
  const cat = p.componentFamilies?.[comp.familyId]?.categoria;
  return cat === 'tubulacao' || cat === 'eletroduto' || cat === 'conexao_tubo';
};

const ehTuboReal = (p: Project, comp: Component): boolean => {
  const cat = p.componentFamilies?.[comp.familyId]?.categoria;
  return cat === 'tubulacao' || cat === 'eletroduto';
};

const dist2d = (a: readonly number[], b: readonly number[]): number => Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0));

const segsCruzam2d = (
  a0: readonly number[],
  a1: readonly number[],
  b0: readonly number[],
  b1: readonly number[],
): boolean => {
  const ax = (a1[0] ?? 0) - (a0[0] ?? 0);
  const ay = (a1[1] ?? 0) - (a0[1] ?? 0);
  const bx = (b1[0] ?? 0) - (b0[0] ?? 0);
  const by = (b1[1] ?? 0) - (b0[1] ?? 0);
  const den = ax * by - ay * bx;
  if (Math.abs(den) < 1e-8) return false;
  const cx = (b0[0] ?? 0) - (a0[0] ?? 0);
  const cy = (b0[1] ?? 0) - (a0[1] ?? 0);
  const t = (cx * by - cy * bx) / den;
  const u = (cx * ay - cy * ax) / den;
  return t > 0.05 && t < 0.95 && u > 0.05 && u < 0.95;
};

function cruzaTuboNoMesmoNivel(p: Project, alt: AlternativaLigacao): boolean {
  if (alt.fantasmas.length === 0) return false;
  const tubos = Object.values(p.elements)
    .filter(isComponent)
    .filter((c) => ehTuboReal(p, c))
    .map((c) => ({ c, ext: extremosDoTubo(p, c) }))
    .filter((x): x is { c: Component; ext: NonNullable<ReturnType<typeof extremosDoTubo>> } => x.ext !== null);
  for (const f of alt.fantasmas) {
    const zMinF = Math.min(f.a[2], f.b[2]);
    const zMaxF = Math.max(f.a[2], f.b[2]);
    const folga = Math.max(0.03, (f.dn || 50) / 1000);
    for (const tb of tubos) {
      const zMinT = Math.min(tb.ext.a[2], tb.ext.b[2]);
      const zMaxT = Math.max(tb.ext.a[2], tb.ext.b[2]);
      if (zMaxF + folga < zMinT || zMaxT + folga < zMinF) continue;
      if (segsCruzam2d(f.a, f.b, tb.ext.a, tb.ext.b)) return true;
    }
  }
  return false;
}

function coletarPortasAlvo(p: Project, opc: OpcoesLigarTodas, levelId: Id): LigacaoAberta[] {
  const idSet = opc.ids && opc.ids.length > 0 ? new Set(opc.ids) : null;
  const todas = ligacoesAbertas(p).filter((l) => {
    const c = p.elements[l.componentId];
    if (!isComponent(c) || c.levelId !== levelId) return false;
    if (!DOMINIOS_DE_TUBO.has(l.lig.dominio)) return false;
    if (idSet && !idSet.has(l.componentId)) return false;
    if (opc.roomId) {
      const sala = pickRoomAt(p, levelId, { x: c.x, y: c.y });
      if (sala !== opc.roomId) return false;
    }
    return true;
  });
  const aparelhos = todas.filter((l) => !ehConexaoOuTubo(p, p.elements[l.componentId] as Component));
  const lista = aparelhos.length > 0 ? aparelhos : todas;
  return [...lista].sort((a, b) => a.lig.dominio.localeCompare(b.lig.dominio) || a.componentId.localeCompare(b.componentId) || a.lig.id.localeCompare(b.lig.id));
}

function destinosParaPorta(
  p: Project,
  orig: LigacaoAberta,
  opc: OpcoesLigarTodas,
  levelId: Id,
  aparelhoIds: ReadonlySet<Id>,
): DestinoLigacao[] {
  const out: DestinoLigacao[] = [];
  const origPos = orig.lig.posicaoMundo;
  const dnOrig = typeof orig.lig.dnNominal === 'number' ? orig.lig.dnNominal : Math.round(orig.lig.diametro * 1000);

  // 1) Destino explícito ("Ligar à rede"): ponta aberta ou meio do tubo indicado.
  if (opc.redeDestinoId && opc.redeDestinoId !== orig.componentId) {
    const compD = p.elements[opc.redeDestinoId];
    if (isComponent(compD) && compD.levelId === levelId) {
      const meio = extremosDoTubo(p, compD)
        ? meioDeTubo(p, compD.familyId, { x: origPos[0], y: origPos[1] }, origPos[2], 30, 0.15, 30, orig.componentId)
        : null;
      if (meio && meio.c.id === compD.id) out.push({ tipo: 'meio', meio });
      const portasD = ligacoesAbertas(p)
        .filter((l) => l.componentId === opc.redeDestinoId)
        .sort((a, b) => dist2d(origPos, a.lig.posicaoMundo) - dist2d(origPos, b.lig.posicaoMundo));
      for (const pd of portasD) out.push({ tipo: 'porta', alvo: pd });
      return out;
    }
  }

  // 2) Meios de tubos compatíveis no nível (ramal na rede principal mais próxima).
  const familiasTubo = new Set<string>();
  const famsComCentro: Array<{ d: number; dz: number; dest: DestinoLigacao }> = [];
  for (const e of Object.values(p.elements)) {
    if (!isComponent(e) || e.levelId !== levelId || e.id === orig.componentId || !ehTuboReal(p, e)) continue;
    const ext = extremosDoTubo(p, e);
    if (!ext || ext.dn < dnOrig - 0.5) continue;
    familiasTubo.add(e.familyId);
  }
  for (const famId of familiasTubo) {
    const meio = meioDeTubo(p, famId, { x: origPos[0], y: origPos[1] }, origPos[2], 30, 0.15, 30, orig.componentId);
    if (meio && meio.ext.dn >= dnOrig - 0.5) {
      famsComCentro.push({ d: dist2d(origPos, meio.xyz), dz: 0, dest: { tipo: 'meio', meio } });
    }
  }

  // 3) Pontas abertas / prumadas compatíveis (evita ligar diretamente a outro aparelho se existe rede/prumada).
  const abertas = ligacoesAbertas(p).filter((l) => {
    if (l.componentId === orig.componentId) return false;
    const c = p.elements[l.componentId];
    if (!isComponent(c) || c.levelId !== levelId) return false;
    if (!orig.lig.aceita.includes(l.lig.dominio) || !l.lig.aceita.includes(orig.lig.dominio)) return false;
    if (orig.lig.fluxo !== 'ambos' && l.lig.fluxo !== 'ambos' && orig.lig.fluxo === l.lig.fluxo) return false;
    if (aparelhoIds.has(l.componentId)) {
      const cat = p.componentFamilies?.[c.familyId]?.categoria;
      if (cat === 'loucas' || cat === 'equipamento') return false;
    }
    return true;
  });

  for (const l of abertas) {
    const comp = p.elements[l.componentId] as Component;
    const ehPrumada = /prumada/i.test(comp.familyId) || /prumada/i.test(comp.mark);
    const d = dist2d(origPos, l.lig.posicaoMundo) - (ehPrumada ? 0.5 : 0);
    // Prumada no mesmo ponto em planta (base e topo): desempata pela cota, para a origem acima pegar o topo e a origem abaixo, a base.
    famsComCentro.push({ d, dz: ehPrumada ? Math.abs(l.lig.posicaoMundo[2] - origPos[2]) : 0, dest: { tipo: 'porta', alvo: l } });
  }

  famsComCentro.sort((x, y) => (Math.abs(x.d - y.d) > 1e-6 ? x.d - y.d : x.dz - y.dz));
  for (const item of famsComCentro.slice(0, 6)) out.push(item.dest);
  return out;
}

/** Executa a ligação automática em lote de todas as portas MEP abertas da seleção/ambiente em 1 única transação. */
export function ligarTodasAsPortas(env: ToolEnv, opc: OpcoesLigarTodas = {}): ResultadoLigarTodas {
  const t0 = performance.now();
  const antes = env.project();
  const levelId = opc.nivelId ?? env.levelId();
  const portas = coletarPortasAlvo(antes, opc, levelId);
  if (portas.length === 0) {
    return { ok: true, ligadas: 0, pendentes: 0, itens: [], tempoMs: performance.now() - t0 };
  }

  const aparelhoIds = new Set(portas.map((q) => q.componentId));
  let store = new ProjectStore(antes);
  const gravados: Command[] = [];
  const itens: ItemResumoLigarTodas[] = [];
  let ligadas = 0;
  let pendentes = 0;

  for (const origBase of portas) {
    const comp = store.project.elements[origBase.componentId];
    const nomePeca = isComponent(comp)
      ? `${store.project.componentFamilies?.[comp.familyId]?.nome ?? comp.familyId}${comp.mark ? ` (${comp.mark})` : ''}`
      : origBase.componentId;

    // Reconfirma que a porta segue aberta depois das ligações anteriores deste mesmo lote.
    const atualOrig = ligacoesAbertas(store.project).find((l) => l.componentId === origBase.componentId && l.lig.id === origBase.lig.id);
    if (!atualOrig) {
      itens.push({ componentId: origBase.componentId, nomePeca, ligacaoId: origBase.lig.id, dominio: origBase.lig.dominio, estado: 'ligada', destino: 'Ligada em conjunto no lote' });
      ligadas++;
      continue;
    }

    const candidatos = destinosParaPorta(store.project, atualOrig, opc, levelId, aparelhoIds);
    if (candidatos.length === 0) {
      const dnSug = dnPadraoDoProjeto(store.project, atualOrig.lig.dominio);
      itens.push({
        componentId: atualOrig.componentId,
        nomePeca,
        ligacaoId: atualOrig.lig.id,
        dominio: atualOrig.lig.dominio,
        estado: 'pendente',
        motivo: `Nenhuma rede ou prumada compatível (${atualOrig.lig.dominio}, DN ${dnSug} mm) encontrada no pavimento.`,
        sugestao: 'Desenhe um trecho principal ou prumada próxima com o mesmo domínio.',
      });
      pendentes++;
      continue;
    }

    let concluiu = false;
    let ultimoMotivo = 'Não foi possível encontrar rota sem cruzamento.';
    let ultimaSugestao: string | undefined;

    for (const dest of candidatos) {
      // O lote confere a rede depois de gravar no rascunho: não precisa ensaiar cada uma das rotas aqui. Como as
      // alternativas não passaram pelo ensaio, tenta uma a uma (a curta pode estar afastada e a seguinte servir).
      const alts = planejarLigacao(store.project, atualOrig, dest, opc.declividade === undefined ? { lang: langOf(env), ensaiar: false } : { declividade: opc.declividade, lang: langOf(env), ensaiar: false });
      const semBloq = alts.filter((a) => a.bloqueado === undefined);
      if (semBloq.length === 0) {
        ultimoMotivo = alts[0]?.bloqueado ?? ultimoMotivo;
        ultimaSugestao = alts[0]?.sugestao ?? undefined;
        continue;
      }
      let cruzou = false;
      for (const alt of semBloq) {
        if (cruzaTuboNoMesmoNivel(store.project, alt)) {
          cruzou = true;
          continue;
        }
        // Grava no estado de trabalho (que já é um rascunho): se a rota não servir, volta ao projeto da porta e
        // tenta a próxima. Nada disso chega ao projeto do usuário antes da transação única do fim. Sem o ensaio por
        // alternativa, uma recusa pode vir como exceção (ligação entre domínios/sistemas diferentes): ela é tratada
        // como rota inviável, não pode derrubar o lote inteiro.
        const antesDaPorta = store.project;
        const tmpCmds: Command[] = [];
        let res: ReturnType<typeof aplicarPlanoTrecho>;
        try {
          res = aplicarPlanoTrecho(ambienteGravador(store, env, tmpCmds), alt, 'Ligar porta', { ensaiar: false });
        } catch (erro) {
          store = new ProjectStore(antesDaPorta);
          ultimoMotivo = erro instanceof Error ? erro.message : String(erro);
          continue;
        }
        if (!res.ok) {
          store = new ProjectStore(antesDaPorta);
          ultimoMotivo = res.motivo;
          continue;
        }
        if (problemasNovos(antesDaPorta, store.project).length > 0) {
          store = new ProjectStore(antesDaPorta);
          ultimoMotivo = 'A ligação geraria erro geométrico na rede.';
          continue;
        }
        gravados.push(...tmpCmds);
        concluiu = true;
        ligadas++;
        itens.push({
          componentId: atualOrig.componentId,
          nomePeca,
          ligacaoId: atualOrig.lig.id,
          dominio: atualOrig.lig.dominio,
          estado: 'ligada',
          destino: alt.rotuloPeca,
        });
        break;
      }
      if (concluiu) break;
      if (cruzou) {
        ultimoMotivo = 'Rota cruzaria um tubo existente no mesmo nível.';
        ultimaSugestao = 'Ajuste a cota do tubo ou ligue manualmente com a ferramenta Ligar.';
      }
    }

    if (!concluiu) {
      pendentes++;
      itens.push({
        componentId: atualOrig.componentId,
        nomePeca,
        ligacaoId: atualOrig.lig.id,
        dominio: atualOrig.lig.dominio,
        estado: 'pendente',
        motivo: ultimoMotivo,
        ...(ultimaSugestao ? { sugestao: ultimaSugestao } : {}),
      });
    }
  }

  if (gravados.length > 0 && problemasNovos(antes, store.project).length === 0) {
    env.transaction('Ligar todas as portas', () => {
      for (const c of gravados) env.exec(c);
    });
  }

  return { ok: ligadas > 0 || pendentes === 0, ligadas, pendentes, itens, tempoMs: performance.now() - t0 };
}
