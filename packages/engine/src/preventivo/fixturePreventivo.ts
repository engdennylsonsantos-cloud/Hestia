import type { Vec2 } from '@hestia/geom';
import { createEmptyProject, FAMILIA_FORMATO, FAMILIA_VERSAO, makeRoom, makeWall, ProjectStore, type Component, type Familia, type Id, type Project } from '@hestia/model';

/*
 * Cenas de TESTE do preventivo (não faz parte da API): uma casa de 10 × 8 m com divisórias, portas e componentes. As famílias
 * de teste entram direto em `componentFamilies` (sem `upsertFamily`): só importam os parâmetros que os verificadores leem.
 */

const ring = (pts: Array<[number, number]>): Vec2[] => pts.map(([x, y]) => ({ x, y }));
export const anelRetangularDeTeste = (x0: number, y0: number, x1: number, y1: number): Vec2[] => ring([[x0, y0], [x0, y1], [x1, y1], [x1, y0]]);

/** Família de teste com `hBase`, `H` e o derivado `hAlca = hBase + H`, como a família de extintor da M90. */
export function familiaExtintorTeste(id: string): Familia {
  return {
    formato: FAMILIA_FORMATO, versao: FAMILIA_VERSAO, id, nome: id, categoria: 'equipamento', descricao: '', unidade: 'mm', hospedagem: 'nivel', origem: 'canto',
    parametros: [
      { id: 'hBase', nome: 'Altura da base', tipo: 'comprimento', escopo: 'instancia', padrao: 150, min: 0, max: 3000, passo: 10, grupo: 'Dimensões' },
      { id: 'H', nome: 'Altura do cilindro', tipo: 'comprimento', escopo: 'instancia', padrao: 500, min: 100, max: 1000, passo: 10, grupo: 'Dimensões' },
      { id: 'hAlca', nome: 'Altura da alça', tipo: 'numero', escopo: 'tipo', padrao: 0, formula: 'hBase + H', grupo: 'Derivados' },
    ],
    planos: [], pecas: [], aninhados: [], ferragens: [], conectores: [], tipos: [{ id: 'padrao', nome: 'Padrão', valores: {} }], tipoPadrao: 'padrao',
  } as unknown as Familia;
}

/** Família de placa de teste (sem parâmetros). */
export function familiaPlacaTeste(id: string): Familia {
  return { ...familiaExtintorTeste(id), parametros: [], hospedagem: 'parede' } as unknown as Familia;
}

/** Família de abrigo ou mangotinho de teste: `hReg` (altura do registro) e a ligação `entrada`. */
export function familiaHidranteTeste(id: string, hReg = 1300): Familia {
  const base = familiaExtintorTeste(id) as unknown as Record<string, unknown>;
  return {
    ...base,
    hospedagem: 'parede',
    parametros: [{ id: 'hReg', nome: 'Altura do registro', tipo: 'comprimento', escopo: 'instancia', padrao: hReg, min: 0, max: 3000, passo: 10, grupo: 'Dimensões' }],
    ligacoes: [{ id: 'entrada', nome: 'Entrada', dominio: 'incendio', sistema: 'Incêndio', secao: 'redonda', posicao: ['0', '0', '0'], direcao: ['0', '1', '0'], diametro: '65', fluxo: 'entrada' }],
  } as unknown as Familia;
}

/** Caixa d'água de teste com o parâmetro `reservaIncendioL`. */
export function familiaCaixaTeste(id = 'fam_caixa_dagua'): Familia {
  return {
    ...(familiaExtintorTeste(id) as unknown as Record<string, unknown>),
    parametros: [{ id: 'reservaIncendioL', nome: 'Reserva técnica de incêndio (L)', tipo: 'comprimento', escopo: 'instancia', padrao: 0, min: 0, max: 100000, passo: 100, grupo: 'Incêndio' }],
  } as unknown as Familia;
}

export interface OpcoesCasa {
  /** Y (m) do centro da porta da divisória x = 5; ausente = divisória SEM porta. */
  portaDivisoriaY?: number;
  /** X (m) do centro da porta da divisória y = 4 do lado leste; ausente = sem porta. */
  portaLesteX?: number;
  /** Famílias extras a registrar. */
  familias?: Familia[];
}

/**
 * Casa 10 × 8 m com 3 ambientes: oeste (x < 5), leste-sul (x > 5, y < 4) e leste-norte (x > 5, y > 4). Paredes externas pela
 * face interna; divisórias pelo eixo, com 5 cm a mais em cada ponta para encostar no corpo da parede externa.
 */
export function casaDeTresComodos(opcoes: OpcoesCasa = {}): ProjectStore {
  const base = createEmptyProject('t');
  const familias = [familiaExtintorTeste('fam_inc_extintor_pqs'), familiaPlacaTeste('fam_inc_placa_extintor'), ...(opcoes.familias ?? [])];
  base.componentFamilies = { ...(base.componentFamilies ?? {}), ...Object.fromEntries(familias.map((f) => [f.id, f])) };
  const s = new ProjectStore(base);
  const externa = anelRetangularDeTeste(0, 0, 10, 8);
  externa.forEach((a, i) => {
    const b = externa[(i + 1) % externa.length]!;
    s.exec({ type: 'addWall', wall: makeWall({ id: `ext_${i}`, typeId: 'wt_alv14', levelId: 'lv_0', a, b, locationLine: 'finishInterior' }) });
  });
  s.exec({ type: 'addWall', wall: makeWall({ id: 'div_x', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 5, y: -0.05 }, b: { x: 5, y: 8.05 }, locationLine: 'wallCenter' }) });
  s.exec({ type: 'addWall', wall: makeWall({ id: 'div_y', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 4.95, y: 4 }, b: { x: 10.05, y: 4 }, locationLine: 'wallCenter' }) });
  const porta = (id: string, hostId: Id, offset: number): void =>
    void s.exec({ type: 'addOpening', opening: { id, kind: 'door', typeId: 'ot_p90', hostId, offset, flipHand: false, flipFacing: false, sillOverride: null, mark: '' } });
  if (opcoes.portaDivisoriaY !== undefined) porta('p_x', 'div_x', opcoes.portaDivisoriaY + 0.05);
  if (opcoes.portaLesteX !== undefined) porta('p_y', 'div_y', opcoes.portaLesteX - 4.95);
  const sala = (id: string, nome: string, x: number, y: number): void =>
    void s.exec({ type: 'addRoom', room: makeRoom({ id, levelId: 'lv_0', name: nome, number: id, point: { x, y } }) });
  sala('r_oeste', 'Sala', 2.5, 4);
  sala('r_sul', 'Quarto', 7.5, 2);
  sala('r_norte', 'Cozinha', 7.5, 6);
  return s;
}

/**
 * Uma sala retangular isolada de `largura` × `altura` m (canto em 0,0; paredes pela face interna) com 1 ambiente `sala`. As famílias
 * de teste vão em `familias`. Usada pela grade de chuveiros e pelas conferências de detector.
 */
export function salaIsolada(largura: number, altura: number, familias: Familia[] = []): ProjectStore {
  const base = createEmptyProject('t');
  base.componentFamilies = { ...(base.componentFamilies ?? {}), ...Object.fromEntries(familias.map((f) => [f.id, f])) };
  const s = new ProjectStore(base);
  const anel = anelRetangularDeTeste(0, 0, largura, altura);
  anel.forEach((a, i) => {
    const b = anel[(i + 1) % anel.length]!;
    s.exec({ type: 'addWall', wall: makeWall({ id: `s_${i}`, typeId: 'wt_alv14', levelId: 'lv_0', a, b, locationLine: 'finishInterior' }) });
  });
  s.exec({ type: 'addRoom', room: makeRoom({ id: 'sala', levelId: 'lv_0', name: 'Sala', number: '1', point: { x: largura / 2, y: altura / 2 } }) });
  return s;
}

/** Componente de teste no nível 0 (x e y em metros). */
export const componenteDeTeste = (id: string, familyId: string, x: number, y: number, values?: Component['values']): Omit<Component, 'order'> => ({
  id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', x, y, z: 0, rotation: 0, mirrored: false, mark: '', ...(values ? { values } : {}),
});

export function comComponentes(s: ProjectStore, itens: Array<Omit<Component, 'order'>>): Project {
  for (const c of itens) s.exec({ type: 'addComponent', component: c });
  return s.project;
}
