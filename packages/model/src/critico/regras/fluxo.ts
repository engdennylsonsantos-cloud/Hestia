import type { Lang } from '../../i18n.ts';
import type { Id } from '../../types.ts';
import type { Ambiente, PavimentoAnalisavel, ProblemaCritico, Regra } from '../tipos.ts';
import { normalizarTexto } from '../uso.ts';
import { nomeDe, problema } from './util.ts';

type Texto = { pt: string; en: string; es: string };

function escolher(lang: Lang | undefined, t: Texto): string {
  if (lang === 'en') return t.en;
  if (lang === 'es') return t.es;
  return t.pt;
}

const SOCIAIS = new Set(['sala', 'jantar', 'varanda']);
const PRIVADOS_DE_PASSAGEM = new Set(['closet', 'banho']);
const ORIGENS_PUBLICAS = new Set(['circulacao', 'escada']);
const ORIGENS_DE_FALLBACK = new Set(['sala', 'jantar', 'cozinha', 'servico', 'despensa', 'varanda', 'garagem']);

interface Grafo {
  ambientes: Ambiente[];
  porId: Map<Id, Ambiente>;
  vizinhos: Map<Id, Set<Id>>;
  origens: Set<Id>;
}

function montarGrafo(ctx: Parameters<Regra['verifica']>[0]): Grafo {
  const ambientes: Ambiente[] = [];
  const porId = new Map<Id, Ambiente>();
  for (const pav of ctx.planta.pavimentos) {
    for (const a of pav.ambientes) {
      ambientes.push(a);
      porId.set(a.id, a);
    }
  }
  const vizinhos = new Map<Id, Set<Id>>(ambientes.map((a) => [a.id, new Set<Id>()]));
  const ligar = (a: Id, b: Id): void => {
    if (a === b || !porId.has(a) || !porId.has(b)) return;
    vizinhos.get(a)!.add(b);
    vizinhos.get(b)!.add(a);
  };
  const origens = new Set<Id>();
  for (const pav of ctx.planta.pavimentos) {
    for (const c of pav.conexoes) {
      if (c.b === 'exterior') {
        if (c.a !== 'exterior' && porId.has(c.a)) {
          const a = porId.get(c.a)!;
          if (!['closet', 'banho', 'lavabo'].includes(a.uso)) origens.add(a.id);
        }
      } else if (c.a !== 'exterior') ligar(c.a, c.b);
    }
    for (const a of pav.ambientes) if (a.comum || ORIGENS_PUBLICAS.has(a.uso)) origens.add(a.id);
    for (const e of pav.escadas) {
      if (e.ambienteBaseId && e.ambienteTopoId) ligar(e.ambienteBaseId, e.ambienteTopoId);
    }
  }
  for (const l of ctx.planta.ligacoes) {
    if (l.ambienteDe && l.ambientePara) ligar(l.ambienteDe, l.ambientePara);
  }
  if (origens.size === 0) {
    for (const a of ambientes) if (ORIGENS_DE_FALLBACK.has(a.uso)) origens.add(a.id);
  }
  if (origens.size === 0) {
    for (const a of ambientes) if (!PRIVADOS_DE_PASSAGEM.has(a.uso) && a.uso !== 'lavabo') origens.add(a.id);
  }
  return { ambientes, porId, vizinhos, origens };
}

function alcancaveis(g: Grafo, bloqueados: ReadonlySet<Id> = new Set(), partida?: Id): Set<Id> {
  const vistos = new Set<Id>();
  const fila: Id[] = [];
  const iniciais = partida ? [partida] : [...g.origens];
  for (const id of iniciais) {
    if (bloqueados.has(id) || !g.porId.has(id)) continue;
    vistos.add(id);
    fila.push(id);
  }
  while (fila.length > 0) {
    const u = fila.shift()!;
    for (const v of g.vizinhos.get(u) ?? []) {
      if (vistos.has(v) || bloqueados.has(v)) continue;
      vistos.add(v);
      fila.push(v);
    }
  }
  return vistos;
}

/** Caminho mais curto de uma origem pública até `alvo`, com os ids intermediários. */
function caminhoDeOrigem(g: Grafo, alvo: Id): Id[] {
  const pai = new Map<Id, Id | null>();
  const fila: Id[] = [];
  for (const id of g.origens) {
    if (!g.porId.has(id)) continue;
    pai.set(id, null);
    fila.push(id);
  }
  while (fila.length > 0) {
    const u = fila.shift()!;
    if (u === alvo) break;
    for (const v of g.vizinhos.get(u) ?? []) {
      if (pai.has(v)) continue;
      pai.set(v, u);
      fila.push(v);
    }
  }
  if (!pai.has(alvo)) return [];
  const cam: Id[] = [];
  let u: Id | null = alvo;
  while (u !== null) {
    cam.unshift(u);
    u = pai.get(u) ?? null;
  }
  return cam;
}

function nomeLista(ambs: readonly Ambiente[]): string {
  return ambs.map((a) => nomeDe(a)).join(', ');
}

function banheiroDeSuite(g: Grafo, b: Ambiente): boolean {
  if (/suite|master|privativ/.test(normalizarTexto(b.nome))) return true;
  for (const n of g.vizinhos.get(b.id) ?? []) {
    const v = g.porId.get(n);
    if (!v) continue;
    if (v.uso === 'quarto') return true;
    if (v.uso === 'closet') {
      for (const m of g.vizinhos.get(v.id) ?? []) if (g.porId.get(m)?.uso === 'quarto') return true;
    }
  }
  return false;
}

function pavimentoDe(ctx: Parameters<Regra['verifica']>[0], a: Ambiente): PavimentoAnalisavel {
  return ctx.planta.pavimentos.find((p) => p.id === a.pavimentoId) ?? ctx.planta.pavimentos[0]!;
}

export const PASSAGEM_INDEVIDA: Regra = {
  id: 'circ.passagem_indevida',
  familia: 'circulacao',
  titulo: 'Fluxo e passagem indevidos entre ambientes',
  nivelPadrao: 'importante',
  aplica: (c) => c.planta.pavimentos.some((p) => p.ambientes.length > 0),
  verifica(ctx) {
    const lang = ctx.lang ?? 'pt';
    const g = montarGrafo(ctx);
    const alcancaveisDeOrigens = alcancaveis(g);
    const semClosetsEBanhos = alcancaveis(g, new Set(g.ambientes.filter((a) => PRIVADOS_DE_PASSAGEM.has(a.uso)).map((a) => a.id)));
    const out: ProblemaCritico[] = [];

    // 1. Quarto alcançado só passando por closet ou banho (grave).
    for (const q of g.ambientes.filter((a) => a.uso === 'quarto')) {
      if (!alcancaveisDeOrigens.has(q.id) || semClosetsEBanhos.has(q.id)) continue;
      const cam = caminhoDeOrigem(g, q.id);
      const intermediarios = cam
        .slice(0, -1)
        .map((id) => g.porId.get(id))
        .filter((a): a is Ambiente => !!a && a.uso !== 'quarto' && PRIVADOS_DE_PASSAGEM.has(a.uso));
      const passagem = intermediarios.length > 0 ? intermediarios : [...(g.vizinhos.get(q.id) ?? [])].map((id) => g.porId.get(id)).filter((a): a is Ambiente => !!a && PRIVADOS_DE_PASSAGEM.has(a.uso));
      if (passagem.length === 0) continue;
      out.push(
        problema(PASSAGEM_INDEVIDA, pavimentoDe(ctx, q), {
          nivel: 'grave',
          ambienteIds: [q.id, ...passagem.map((a) => a.id)],
          mensagem: escolher(lang, {
            pt: `${nomeDe(q)} só é acessado passando por ${nomeLista(passagem)}: ambiente íntimo alcançado através de closet ou banho, sem acesso independente.`,
            en: `${nomeDe(q)} is only reached through ${nomeLista(passagem)}: a private room entered through a closet or bathroom, with no independent access.`,
            es: `${nomeDe(q)} solo se accede pasando por ${nomeLista(passagem)}: ambiente íntimo al que se llega a través de un vestidor o baño, sin acceso independiente.`,
          }),
          sugestao: escolher(lang, {
            pt: 'Dar ao quarto acesso direto a partir de corredor, hall ou circulação; closet e banheiro não devem ser passagem.',
            en: 'Give the bedroom direct access from a corridor, hall or circulation; closets and bathrooms must not be passages.',
            es: 'Dar al dormitorio acceso directo desde un pasillo, hall o circulación; el vestidor y el baño no deben ser pasajes.',
          }),
        }),
      );
    }

    // 2. Banho como passagem para outro ambiente; o banho terminal da suíte (closet → banho) não é passagem.
    for (const b of g.ambientes.filter((a) => a.uso === 'banho')) {
      if (!alcancaveisDeOrigens.has(b.id)) continue;
      const semB = alcancaveis(g, new Set([b.id]));
      const dependentes = g.ambientes.filter((a) => a.id !== b.id && alcancaveisDeOrigens.has(a.id) && !semB.has(a.id));
      if (dependentes.length === 0) continue;
      out.push(
        problema(PASSAGEM_INDEVIDA, pavimentoDe(ctx, b), {
          ambienteIds: [b.id, ...dependentes.map((a) => a.id)],
          mensagem: escolher(lang, {
            pt: `${nomeDe(b)} é passagem para ${nomeLista(dependentes)}: o banheiro não deve ser caminho entre ambientes.`,
            en: `${nomeDe(b)} is a passage to ${nomeLista(dependentes)}: a bathroom must not be a route between rooms.`,
            es: `${nomeDe(b)} es pasaje hacia ${nomeLista(dependentes)}: el baño no debe ser un camino entre ambientes.`,
          }),
          sugestao: escolher(lang, {
            pt: 'Retirar a passagem pelo banheiro e abrir acesso próprio para os ambientes que dependem dele, a partir da circulação ou do ambiente que servem.',
            en: 'Remove the route through the bathroom and give the rooms that depend on it their own access from circulation or from the room they serve.',
            es: 'Eliminar el paso por el baño y abrir acceso propio para los ambientes que dependen de él, desde la circulación o desde el ambiente al que sirven.',
          }),
        }),
      );
    }

    // 3. Lavabo como passagem.
    for (const l of g.ambientes.filter((a) => a.uso === 'lavabo')) {
      if (!alcancaveisDeOrigens.has(l.id)) continue;
      const semL = alcancaveis(g, new Set([l.id]));
      const dependentes = g.ambientes.filter((a) => a.id !== l.id && alcancaveisDeOrigens.has(a.id) && !semL.has(a.id));
      if (dependentes.length === 0) continue;
      out.push(
        problema(PASSAGEM_INDEVIDA, pavimentoDe(ctx, l), {
          ambienteIds: [l.id, ...dependentes.map((a) => a.id)],
          mensagem: escolher(lang, {
            pt: `${nomeDe(l)} é usado como passagem para ${nomeLista(dependentes)}: o lavabo não deve ligar dois ambientes.`,
            en: `${nomeDe(l)} is used as a passage to ${nomeLista(dependentes)}: a powder room must not connect two rooms.`,
            es: `${nomeDe(l)} se usa como pasaje hacia ${nomeLista(dependentes)}: el aseo no debe unir dos ambientes.`,
          }),
          sugestao: escolher(lang, {
            pt: 'Dar aos ambientes vizinhos acesso próprio pela circulação e deixar o lavabo como ambiente terminal.',
            en: 'Give neighboring rooms their own access from circulation and keep the powder room as a terminal room.',
            es: 'Dar a los ambientes vecinos acceso propio por la circulación y dejar el aseo como ambiente terminal.',
          }),
        }),
      );
    }

    // 4. Área de serviço como passagem ou alcançada só atravessando a zona social.
    for (const s of g.ambientes.filter((a) => a.uso === 'servico')) {
      if (!alcancaveisDeOrigens.has(s.id)) continue;
      const semS = alcancaveis(g, new Set([s.id]));
      const dependentes = g.ambientes.filter((a) => a.id !== s.id && alcancaveisDeOrigens.has(a.id) && !semS.has(a.id));
      if (dependentes.length > 0) {
        out.push(
          problema(PASSAGEM_INDEVIDA, pavimentoDe(ctx, s), {
            ambienteIds: [s.id, ...dependentes.map((a) => a.id)],
            mensagem: escolher(lang, {
              pt: `${nomeDe(s)} é passagem para ${nomeLista(dependentes)}: a área de serviço não deve ser caminho para outros ambientes.`,
              en: `${nomeDe(s)} is a passage to ${nomeLista(dependentes)}: the service area must not be a route to other rooms.`,
              es: `${nomeDe(s)} es pasaje hacia ${nomeLista(dependentes)}: el área de servicio no debe ser camino hacia otros ambientes.`,
            }),
            sugestao: escolher(lang, {
              pt: 'Retirar a passagem pela área de serviço e dar acesso independente aos ambientes que dependem dela.',
              en: 'Remove the route through the service area and give the rooms that depend on it independent access.',
              es: 'Eliminar el paso por el área de servicio y dar acceso independiente a los ambientes que dependen de ella.',
            }),
          }),
        );
        continue;
      }
      const temSaidaExterna = ctx.planta.pavimentos.some((p) => p.id === s.pavimentoId && p.conexoes.some((c) => (c.a === s.id && c.b === 'exterior') || (c.b === s.id && c.a === 'exterior')));
      if (temSaidaExterna) continue;
      // Só alcança o resto da casa atravessando uma sala/jantar/varanda? Procura saída sem passar por ambiente social.
      const semSociais = new Set(g.ambientes.filter((a) => SOCIAIS.has(a.uso)).map((a) => a.id));
      const vistos = alcancaveis(g, semSociais, s.id);
      const chegouForaDoServico = [...vistos].some((id) => {
        const a = g.porId.get(id);
        return !!a && a.id !== s.id && a.uso !== 'servico' && a.uso !== 'despensa';
      });
      const sociaisVizinhos = [...(g.vizinhos.get(s.id) ?? [])].map((id) => g.porId.get(id)).filter((a): a is Ambiente => !!a && SOCIAIS.has(a.uso));
      if (chegouForaDoServico || sociaisVizinhos.length === 0) continue;
      out.push(
        problema(PASSAGEM_INDEVIDA, pavimentoDe(ctx, s), {
          ambienteIds: [s.id, ...sociaisVizinhos.map((a) => a.id)],
          mensagem: escolher(lang, {
            pt: `${nomeDe(s)} só se alcança atravessando a zona social (${nomeLista(sociaisVizinhos)}) e não tem saída externa: roupa, lixo e serviço cruzam a sala.`,
            en: `${nomeDe(s)} can only be reached through the social zone (${nomeLista(sociaisVizinhos)}) and has no outside exit: laundry, waste and service traffic cross the living area.`,
            es: `${nomeDe(s)} solo se alcanza atravesando la zona social (${nomeLista(sociaisVizinhos)}) y no tiene salida exterior: ropa, residuos y servicio cruzan la sala.`,
          }),
          sugestao: escolher(lang, {
            pt: 'Ligar a área de serviço à cozinha ou a um corredor de serviço e prever saída para a área externa.',
            en: 'Connect the service area to the kitchen or a service corridor and provide an exit to the outside.',
            es: 'Conectar el área de servicio con la cocina o con un pasillo de servicio y prever salida al exterior.',
          }),
        }),
      );
    }

    // 5. Banho de suíte acessível diretamente pela circulação.
    for (const b of g.ambientes.filter((a) => a.uso === 'banho')) {
      if (!banheiroDeSuite(g, b)) continue;
      const dir = [...(g.vizinhos.get(b.id) ?? [])]
        .map((id) => g.porId.get(id))
        .filter((a): a is Ambiente => !!a && (a.uso === 'circulacao' || a.uso === 'escada'));
      if (dir.length === 0) continue;
      out.push(
        problema(PASSAGEM_INDEVIDA, pavimentoDe(ctx, b), {
          ambienteIds: [b.id, ...dir.map((a) => a.id)],
          mensagem: escolher(lang, {
            pt: `${nomeDe(b)} é o banheiro da suíte e abre direto para ${nomeLista(dir)}: quem passa na circulação acessa e vê o banheiro da suíte.`,
            en: `${nomeDe(b)} is the suite bathroom and opens directly onto ${nomeLista(dir)}: people in the circulation can access and see the suite bathroom.`,
            es: `${nomeDe(b)} es el baño de la suite y abre directamente hacia ${nomeLista(dir)}: quien pasa por la circulación accede y ve el baño de la suite.`,
          }),
          sugestao: escolher(lang, {
            pt: 'Fechar a ligação do banheiro com a circulação e dar acesso apenas pelo quarto ou pelo closet da suíte.',
            en: 'Close the bathroom opening to the circulation and give access only from the bedroom or the suite closet.',
            es: 'Cerrar la conexión del baño con la circulación y dar acceso solo desde el dormitorio o el vestidor de la suite.',
          }),
        }),
      );
    }

    return out;
  },
};

export const REGRAS_FLUXO: Regra[] = [PASSAGEM_INDEVIDA];
