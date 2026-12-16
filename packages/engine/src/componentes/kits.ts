import { familiaDaBiblioteca, isComponent, newId, notaDe, openingTypeById, wallsOnLevel, type Command, type Component, type Familia, type Id, type ItemKit, type Kit, type Project, type ProjectStore } from '@hestia/model';
import { pointInPolygon, polygonArea, type Polygon, type Vec2 } from '@hestia/geom';
import { roomRegionAt } from '../rooms.ts';
import { caixaLocalDoComponente } from './encaixeProjeto.ts';
import type { CaixaLocal } from './encaixeTipos.ts';

/*
 * Kits de ambiente (ficha M45): banheiro, cozinha e área de serviço. `planejarKit` é PURO: devolve as instâncias a criar (família, tipo,
 * pose e valores de altura) sem mexer no projeto; `aplicarKit` cria tudo numa transação (1 Ctrl+Z). Kit NUNCA traz ponto elétrico.
 *
 * Quadro de referência: a parede de referência é a mais longa que tem porta na parede oposta, senão a mais longa. O eixo X do quadro corre
 * ao longo dela e o eixo Y entra no ambiente (par de eixos sempre positivo). Âncoras (deslocamento em mm, [dx, dy]):
 *  - 'parede_fundo': encostado na parede de referência, a partir do início dela (x = dx; y = dy);
 *  - 'parede_lateral': encostado na parede do início (x = 0), a `dx` da parede de referência, de frente para dentro (gira 90°);
 *  - 'canto': no canto do fim da parede de referência, a `dx` dele ao longo da parede (x = largura - dx - L) e y = dy;
 *  - 'centro': centro do ambiente, deslocado de [dx, dy].
 * O item ocupa a partir do deslocamento (caixa mínima do aparelho). `rotacaoRelativa` (graus) soma à rotação da âncora; 0 = frente para dentro (a pose base já gira o aparelho 180° em relação ao eixo do quadro, porque a família tem a frente em y = 0 e a parede em y = P).
 */

/** Afastamento (m) do item à parede. CONFERIR: valor típico de mercado, o usuário ajusta depois (cada aparelho é um componente comum). */
export const AFASTAMENTO_PAREDE_M = 0.02;
/** Quanto (m) o item colidido anda para fugir de parede ou porta antes de avisar. */
export const PASSO_FUGA_M = 0.05;
/** Diferença de área (fração) entre o ambiente e o retângulo do quadro acima da qual se avisa que o ambiente não é retangular. */
export const LIMITE_AREA_NAO_RETANGULAR = 0.15;

/** Categorias de família que um kit nunca cria (o usuário coloca todos os pontos elétricos). */
const CATEGORIAS_ELETRICAS: readonly string[] = ['dispositivo_eletrico', 'luminaria', 'iluminacao'];

export interface ItemPlanejado {
  /** Posição do item na lista `kit.itens`. */
  indice: number;
  familiaId: string;
  tipoId: string | null;
  /** Posição (m) e rotação (rad) da instância. */
  x: number;
  y: number;
  rotation: number;
  /** Valores de altura (mm) lidos das notas de projeto. */
  values: Record<string, number>;
}

export interface AvisoKit {
  codigo: 'nao_cabe_tudo' | 'ambiente_pequeno' | 'ambiente_nao_retangular' | 'colide' | 'familia_ausente' | 'item_eletrico_ignorado' | 'ambiente_inexistente' | 'parametro_ignorado';
  mensagem: string;
  /** Item a que o aviso se refere. */
  indice?: number;
}

export interface PlanoKit {
  ok: boolean;
  kitId: string;
  ambienteId: Id;
  itens: ItemPlanejado[];
  avisos: AvisoKit[];
}

export interface OpcoesKit {
  /** Quartos de volta (90°) a girar o kit em torno do centro do ambiente (a tecla R na prévia). */
  giros?: number;
  /** Índice da aresta do ambiente a usar como parede de referência (ausente = a escolha automática). */
  arestaDeReferencia?: number;
}

type V = readonly [number, number];
const sub2 = (a: Vec2, b: Vec2): V => [a.x - b.x, a.y - b.y];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1];
const cruz = (a: V, b: V): number => a[0] * b[1] - a[1] * b[0];
const norma = (a: V): V => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };

interface Quadro {
  origem: Vec2;
  ex: V;
  ey: V;
  largura: number;
  profundidade: number;
}

/** Retângulo orientado: centro, eixos unitários e meias-medidas. */
interface Orientado { c: Vec2; ex: V; ey: V; hx: number; hy: number }

function sobrepoe(a: Orientado, b: Orientado): boolean {
  const eixos: V[] = [a.ex, a.ey, b.ex, b.ey];
  const d: V = [b.c.x - a.c.x, b.c.y - a.c.y];
  for (const e of eixos) {
    const ra = a.hx * Math.abs(dot(a.ex, e)) + a.hy * Math.abs(dot(a.ey, e));
    const rb = b.hx * Math.abs(dot(b.ex, e)) + b.hy * Math.abs(dot(b.ey, e));
    if (Math.abs(dot(d, e)) >= ra + rb - 1e-9) return false;
  }
  return true;
}

function aneis(poly: Polygon): Vec2[] {
  const r = poly[0] ?? [];
  const ultimo = r[r.length - 1];
  return r.length > 1 && ultimo && r[0] && Math.hypot(ultimo.x - r[0].x, ultimo.y - r[0].y) < 1e-9 ? r.slice(0, -1) : r;
}

/** Zonas de porta (m) sobre as arestas do contorno: a largura da folha, para dentro do ambiente numa profundidade igual à largura. */
function zonasDePorta(p: Project, levelId: Id, anel: readonly Vec2[], poly: Polygon): Orientado[] {
  const zonas: Orientado[] = [];
  const paredes = new Map(wallsOnLevel(p, levelId).map((w) => [w.id, w]));
  for (const e of Object.values(p.elements)) {
    if (e.kind !== 'door') continue;
    const w = paredes.get(e.hostId);
    const tipo = openingTypeById(p, e.typeId);
    if (!w || !tipo) continue;
    const eixo = norma(sub2(w.b, w.a));
    const c: Vec2 = { x: w.a.x + eixo[0] * e.offset, y: w.a.y + eixo[1] * e.offset };
    // Só conta a porta que está numa aresta do contorno deste ambiente (a menos de 0,3 m).
    const perto = anel.some((a, i) => {
      const b = anel[(i + 1) % anel.length]!;
      const ab = sub2(b, a);
      const t = Math.max(0, Math.min(1, dot(sub2(c, a), ab) / (dot(ab, ab) || 1)));
      return Math.hypot(a.x + ab[0] * t - c.x, a.y + ab[1] * t - c.y) < 0.3;
    });
    if (!perto) continue;
    let n: V = [-eixo[1], eixo[0]];
    if (!pointInPolygon({ x: c.x + n[0] * 0.2, y: c.y + n[1] * 0.2 }, poly)) n = [-n[0], -n[1]];
    zonas.push({ c: { x: c.x + n[0] * tipo.width / 2, y: c.y + n[1] * tipo.width / 2 }, ex: eixo, ey: n, hx: tipo.width / 2, hy: tipo.width / 2 });
  }
  return zonas;
}

/** Parede de referência: a aresta mais longa com porta na aresta oposta; senão a mais longa. */
function arestaDeReferencia(anel: readonly Vec2[], portas: readonly Orientado[]): number {
  const n = anel.length;
  const ordem = anel.map((a, i) => ({ i, l: Math.hypot(anel[(i + 1) % n]!.x - a.x, anel[(i + 1) % n]!.y - a.y) })).sort((x, y) => y.l - x.l || x.i - y.i);
  const comPortaOposta = (i: number): boolean => {
    const a = anel[i]!;
    const b = anel[(i + 1) % n]!;
    const u = norma(sub2(b, a));
    return portas.some((z) => Math.abs(cruz(u, sub2(z.c, a))) > 0.5 && Math.abs(dot(u, norma(z.ex))) > 0.99);
  };
  return (ordem.find((o) => comPortaOposta(o.i)) ?? ordem[0])?.i ?? 0;
}

function quadroDe(anel: readonly Vec2[], poly: Polygon, i: number, giros: number): Quadro {
  const n = anel.length;
  const a = anel[i]!;
  const b = anel[(i + 1) % n]!;
  let u = norma(sub2(b, a));
  let normal: V = [-u[1], u[0]];
  const meio: Vec2 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  if (!pointInPolygon({ x: meio.x + normal[0] * 0.05, y: meio.y + normal[1] * 0.05 }, poly)) normal = [-normal[0], -normal[1]];
  // Par positivo (X x Y > 0): se a normal para dentro cai à direita de u, o quadro corre ao contrário.
  if (cruz(u, normal) < 0) u = [-u[0], -u[1]];
  let ex = u;
  let ey = normal;
  for (let g = 0; g < ((giros % 4) + 4) % 4; g++) {
    // Gira o quadro 90° em torno do centro: o novo X é o antigo Y e o antigo X vira o Y de sinal oposto.
    const novoEx: V = ey;
    const novoEy: V = [-ex[0], -ex[1]];
    ex = novoEx;
    ey = novoEy;
  }
  // Origem = o canto do contorno com menor projeção em (ex, ey).
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const v of anel) {
    const px = v.x * ex[0] + v.y * ex[1];
    const py = v.x * ey[0] + v.y * ey[1];
    minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py);
  }
  return { origem: { x: minX * ex[0] + minY * ey[0], y: minX * ex[1] + minY * ey[1] }, ex, ey, largura: maxX - minX, profundidade: maxY - minY };
}

const paraMundo = (q: Quadro, x: number, y: number): Vec2 => ({ x: q.origem.x + q.ex[0] * x + q.ey[0] * y, y: q.origem.y + q.ex[1] * x + q.ey[1] * y });

interface Pegada { l: number; pr: number }

/** Caixa local (m) do aparelho com a família garantida no projeto de medição (sem família, as peças não resolvem). */
function caixaDoItem(p: Project, familia: Familia, tipoId: string | null): CaixaLocal | null {
  const rascunho: Component = { id: 'kit_medida', kind: 'component', familyId: familia.id, typeId: tipoId, levelId: '', order: 0, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: '' };
  const projeto: Project = { ...p, componentFamilies: { ...(p.componentFamilies ?? {}), [familia.id]: familia } };
  return caixaLocalDoComponente(projeto, rascunho);
}

/** Largura (m, ao longo de X local) e profundidade (m, ao longo de Y local) do aparelho, da caixa local das peças; sem peças, 0,6 x 0,6. */
function pegadaDoItem(p: Project, familia: Familia, tipoId: string | null): Pegada {
  const caixa = caixaDoItem(p, familia, tipoId);
  return caixa ? { l: caixa.max[0] - caixa.min[0], pr: caixa.max[1] - caixa.min[1] } : { l: 0.6, pr: 0.6 };
}

/**
 * Parâmetros que o kit pede e a família guarda com outro nome (ou de onde a família deriva a altura). O lavatório de parede
 * não tem `hAF`/`hEsg`: a altura de instalação `hInst` é o fundo da cuba (o esgoto) e a água sai em `hInst + A / 2`. Os dois
 * pedidos do kit apontam para `hInst`; `hEsg` (o fundo da cuba) é o valor que fica, porque é o que posiciona a peça.
 */
const PARAMETROS_EQUIVALENTES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  fam_lavatorio: { hAF: 'hInst', hEsg: 'hInst' },
};

function valoresDeAltura(p: Project, familia: Familia, item: ItemKit, avisos: AvisoKit[], indice: number): Record<string, number> {
  const valores: Record<string, number> = {};
  for (const [parametro, chave] of Object.entries(item.valoresDeNotas ?? {})) {
    const alvo = familia.parametros.some((q) => q.id === parametro) ? parametro : PARAMETROS_EQUIVALENTES[familia.id]?.[parametro];
    if (!alvo || !familia.parametros.some((q) => q.id === alvo)) {
      // Nada de ignorar em silêncio: o kit pediu uma altura que a família não aplica.
      avisos.push({
        codigo: 'parametro_ignorado',
        mensagem: `${familia.nome}: o kit pede ${parametro}, que a família não tem; a altura de ${chave} não foi aplicada.`,
        indice,
      });
      continue;
    }
    const mm = notaDe(p, chave);
    if (Number.isFinite(mm)) valores[alvo] = mm;
  }
  return valores;
}

/**
 * Planeja o kit `kit` dentro do ambiente `ambienteId`, sem alterar o projeto. Itens que colidem com parede ou porta andam 50 mm;
 * se ainda colidem, ou não cabem, ficam de fora com aviso. Ambiente menor que o kit: aviso "não cabe tudo" e só o que cabe.
 */
export function planejarKit(p: Project, kit: Kit, ambienteId: Id, opcoes: OpcoesKit = {}): PlanoKit {
  const plano: PlanoKit = { ok: false, kitId: kit.id, ambienteId, itens: [], avisos: [] };
  const sala = p.elements[ambienteId];
  if (!sala || sala.kind !== 'room') {
    plano.avisos.push({ codigo: 'ambiente_inexistente', mensagem: 'O ambiente não foi encontrado.' });
    return plano;
  }
  const poly = roomRegionAt(p, sala.levelId, sala.point).polygon;
  const anel = poly ? aneis(poly) : [];
  if (!poly || anel.length < 3) {
    plano.avisos.push({ codigo: 'ambiente_inexistente', mensagem: 'O ambiente não tem contorno fechado.' });
    return plano;
  }
  const portas = zonasDePorta(p, sala.levelId, anel, poly);
  const ref = opcoes.arestaDeReferencia ?? arestaDeReferencia(anel, portas);
  const q = quadroDe(anel, poly, ((ref % anel.length) + anel.length) % anel.length, opcoes.giros ?? 0);
  const areaQuadro = q.largura * q.profundidade;
  if (areaQuadro > 0 && Math.abs(areaQuadro - polygonArea(poly)) / areaQuadro > LIMITE_AREA_NAO_RETANGULAR) {
    plano.avisos.push({ codigo: 'ambiente_nao_retangular', mensagem: 'O ambiente não é retangular: o kit usa o retângulo que o envolve; confira as posições.' });
  }
  if (q.largura * 1000 < kit.larguraMinMm || q.profundidade * 1000 < kit.profundidadeMinMm) {
    plano.avisos.push({ codigo: 'ambiente_pequeno', mensagem: `O ambiente é menor que o kit (${kit.larguraMinMm} x ${kit.profundidadeMinMm} mm): não cabe tudo.` });
  }
  const colocados: Orientado[] = [];
  kit.itens.forEach((item, indice) => {
    const familia = p.componentFamilies?.[item.familiaId] ?? familiaDaBiblioteca(item.familiaId);
    if (!familia) {
      plano.avisos.push({ codigo: 'familia_ausente', mensagem: `Família ${item.familiaId} não encontrada.`, indice });
      return;
    }
    if (CATEGORIAS_ELETRICAS.includes(String(familia.categoria))) {
      plano.avisos.push({ codigo: 'item_eletrico_ignorado', mensagem: `${familia.nome}: kit não cria ponto elétrico.`, indice });
      return;
    }
    const tipoId = item.tipoId ?? null;
    const { l, pr } = pegadaDoItem(p, familia, tipoId);
    const [dx, dy] = [item.deslocamentoMm[0] / 1000, item.deslocamentoMm[1] / 1000];
    const folga = AFASTAMENTO_PAREDE_M;
    // Posição do canto de menor X e menor Y do item no quadro (m) e quarto de volta da pose da âncora (180° ou 90°).
    let cx = 0;
    let cy = 0;
    // Quarto de volta da POSE no quadro. As famílias de aparelho têm a frente em y = 0 e a parede em y = P: para a frente
    // ficar para dentro do ambiente, a rotação base é 180° (parede de fundo/canto/centro) ou 90° (parede lateral).
    let quartoBase = 2;
    let ocupaX = l;
    let ocupaY = pr;
    switch (item.ancora) {
      case 'parede_fundo': cx = dx; cy = folga + dy; break;
      case 'parede_lateral': quartoBase = 1; ocupaX = pr; ocupaY = l; cx = folga; cy = dx; break;
      case 'canto': cx = q.largura - dx - l - folga; cy = folga + dy; break;
      case 'centro': cx = q.largura / 2 + dx - l / 2; cy = q.profundidade / 2 + dy - pr / 2; break;
    }
    const rot = quartoBase * 90 + item.rotacaoRelativa;
    const dentroEColide = (x: number, y: number): boolean => {
      const centro = paraMundo(q, x + ocupaX / 2, y + ocupaY / 2);
      const r: Orientado = { c: centro, ex: q.ex, ey: q.ey, hx: ocupaX / 2, hy: ocupaY / 2 };
      const cantos: Vec2[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => paraMundo(q, x + ocupaX / 2 + sx! * ocupaX / 2, y + ocupaY / 2 + sy! * ocupaY / 2));
      const fora = cantos.some((c) => !pointInPolygon(c, poly) && !anel.some((a, i) => distSeg(c, a, anel[(i + 1) % anel.length]!) < 1e-3));
      return fora || portas.some((z) => sobrepoe(r, z)) || colocados.some((o) => sobrepoe(r, o));
    };
    let x = cx;
    let y = cy;
    if (dentroEColide(x, y)) {
      // Foge 50 mm ao longo da parede (para o lado de dentro, depois para o outro), e depois para dentro.
      const tentativas: V[] = [[PASSO_FUGA_M, 0], [-PASSO_FUGA_M, 0], [0, PASSO_FUGA_M]];
      const achou = tentativas.find(([tx, ty]) => !dentroEColide(cx + tx, cy + ty));
      if (!achou) {
        plano.avisos.push({ codigo: dentroDoAmbiente(q, poly, anel, cx, cy, ocupaX, ocupaY) ? 'colide' : 'nao_cabe_tudo', mensagem: `${familia.nome}: ${dentroDoAmbiente(q, poly, anel, cx, cy, ocupaX, ocupaY) ? 'colide com parede ou porta' : 'não cabe no ambiente'}; ficou de fora.`, indice });
        return;
      }
      x = cx + achou[0];
      y = cy + achou[1];
    }
    colocados.push({ c: paraMundo(q, x + ocupaX / 2, y + ocupaY / 2), ex: q.ex, ey: q.ey, hx: ocupaX / 2, hy: ocupaY / 2 });
    // Origem da instância: o canto local (0,0) do aparelho (a frente), que fica no lado oposto à parede na pose corrigida.
    // A volta extra de `rotacaoRelativa` só desloca o canto; os kits atuais usam 0, então os quatro casos bastam.
    const quarto = (((quartoBase + Math.round(item.rotacaoRelativa / 90)) % 4) + 4) % 4;
    const origemLocal =
      quarto === 0 ? paraMundo(q, x, y)
        : quarto === 1 ? paraMundo(q, x + ocupaX, y)
          : quarto === 2 ? paraMundo(q, x + ocupaX, y + ocupaY)
            : paraMundo(q, x, y + ocupaY);
    const anguloQuadro = Math.atan2(q.ex[1], q.ex[0]);
    plano.itens.push({ indice, familiaId: familia.id, tipoId, x: origemLocal.x, y: origemLocal.y, rotation: anguloQuadro + (rot * Math.PI) / 180, values: valoresDeAltura(p, familia, item, plano.avisos, indice) });
  });
  if (plano.itens.length < kit.itens.length && !plano.avisos.some((a) => a.codigo === 'ambiente_pequeno')) {
    plano.avisos.push({ codigo: 'nao_cabe_tudo', mensagem: 'Nem todos os itens do kit couberam no ambiente.' });
  }
  plano.ok = plano.itens.length > 0;
  return plano;
}

function distSeg(c: Vec2, a: Vec2, b: Vec2): number {
  const ab = sub2(b, a);
  const t = Math.max(0, Math.min(1, dot(sub2(c, a), ab) / (dot(ab, ab) || 1)));
  return Math.hypot(a.x + ab[0] * t - c.x, a.y + ab[1] * t - c.y);
}

function dentroDoAmbiente(q: Quadro, poly: Polygon, anel: readonly Vec2[], x: number, y: number, w: number, h: number): boolean {
  const c = paraMundo(q, x + w / 2, y + h / 2);
  return pointInPolygon(c, poly) || anel.some((a, i) => distSeg(c, a, anel[(i + 1) % anel.length]!) < 1e-3);
}

export interface RetanguloDoKit {
  /** Posição do item na lista `kit.itens`. */
  indice: number;
  /** Anel (m) do retângulo no mundo, girado pela pose da instância. */
  anel: Vec2[];
}

/**
 * Retângulos em planta dos itens do plano, no mundo, para a PRÉVIA ao vivo da ferramenta Componente em modo kit (ficha M45). É o
 * mesmo retângulo que o planejamento usa para a colisão (caixa local das peças), sem resolver a malha inteira: puro e barato, roda a
 * cada movimento do cursor. Itens sem família ficam de fora.
 */
export function retangulosDoKit(p: Project, plano: PlanoKit): RetanguloDoKit[] {
  const retangulos: RetanguloDoKit[] = [];
  for (const it of plano.itens) {
    const familia = p.componentFamilies?.[it.familiaId] ?? familiaDaBiblioteca(it.familiaId);
    if (!familia) continue;
    const caixa = caixaDoItem(p, familia, it.tipoId);
    if (!caixa) continue;
    const cos = Math.cos(it.rotation);
    const sen = Math.sin(it.rotation);
    const cantos: V[] = [[caixa.min[0], caixa.min[1]], [caixa.max[0], caixa.min[1]], [caixa.max[0], caixa.max[1]], [caixa.min[0], caixa.max[1]]];
    retangulos.push({
      indice: it.indice,
      anel: cantos.map(([lx, ly]) => ({ x: it.x + lx * cos - ly * sen, y: it.y + lx * sen + ly * cos })),
    });
  }
  return retangulos;
}

/** Comandos do plano: uma instância por item, no nível do ambiente, com as famílias que ainda não estão no projeto. */
export function comandosDoKit(p: Project, plano: PlanoKit): Command[] {
  const sala = p.elements[plano.ambienteId];
  if (!sala || sala.kind !== 'room') return [];
  const comandos: Command[] = [];
  const subidas = new Set<string>();
  for (const it of plano.itens) {
    const familia = p.componentFamilies?.[it.familiaId] ?? familiaDaBiblioteca(it.familiaId);
    if (!familia) continue;
    if (p.componentFamilies?.[it.familiaId] === undefined && !subidas.has(it.familiaId)) {
      subidas.add(it.familiaId);
      comandos.push({ type: 'upsertFamily', family: structuredClone(familia) });
    }
    const componente: Component = { id: newId('cm'), kind: 'component', familyId: it.familiaId, typeId: it.tipoId, levelId: sala.levelId, order: 0, x: it.x, y: it.y, z: 0, rotation: it.rotation, mirrored: false, mark: '', ...(Object.keys(it.values).length > 0 ? { values: { ...it.values } } : {}) };
    comandos.push({ type: 'addComponent', component: componente });
  }
  return comandos;
}

export interface ResultadoKit {
  /** Ids dos componentes criados, na ordem do plano. */
  criados: Id[];
  avisos: AvisoKit[];
}

/** Aplica o kit em UMA transação (1 Ctrl+Z desfaz tudo). Plano vazio não grava nada. */
export function aplicarKit(store: ProjectStore, kit: Kit, ambienteId: Id, opcoes: OpcoesKit = {}): ResultadoKit {
  const plano = planejarKit(store.project, kit, ambienteId, opcoes);
  const comandos = comandosDoKit(store.project, plano);
  if (comandos.length === 0) return { criados: [], avisos: plano.avisos };
  store.transaction(`Kit: ${kit.nome}`, () => { for (const c of comandos) store.exec(c); });
  const criados = comandos.flatMap((c) => (c.type === 'addComponent' ? [c.component.id] : []));
  return { criados: criados.filter((id) => isComponent(store.project.elements[id])), avisos: plano.avisos };
}
