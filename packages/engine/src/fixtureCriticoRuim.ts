import {
  buildTemplate,
  createEmptyProject,
  makeRoom,
  makeStair,
  makeWall,
  ProjectStore,
  type Command,
  type Id,
  type Opening,
  type OpeningType,
  type Project,
} from '@hestia/model';

/**
 * Projetos PROPOSITALMENTE RUINS para provar que o crítico acusa o que deve (térreo e sobrado). Cada problema é conhecido
 * e listado em `ESPERADO_*`. Não são modelos de exemplo para o usuário.
 */

const EXT = 'wt_ext19';
const INT = 'wt_alv9';

const parede = (id: Id, lv: Id, a: [number, number], b: [number, number], tipo = INT): Command => ({
  type: 'addWall',
  wall: makeWall({ id, typeId: tipo, levelId: lv, a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] } }),
});

const porta = (id: Id, host: Id, tipo: Id, offset: number, extra: Partial<Opening> = {}): Command => ({
  type: 'addOpening',
  opening: { id, kind: 'door', typeId: tipo, hostId: host, offset, flipHand: false, flipFacing: false, sillOverride: null, mark: '', ...extra },
});
const janela = (id: Id, host: Id, tipo: Id, offset: number): Command => ({
  type: 'addOpening',
  opening: { id, kind: 'window', typeId: tipo, hostId: host, offset, flipHand: false, flipFacing: false, sillOverride: null, mark: '' },
});

const ambiente = (id: Id, lv: Id, nome: string, x: number, y: number): Command => ({
  type: 'addRoom',
  room: makeRoom({ id, levelId: lv, name: nome, number: '', point: { x, y } }),
});

const tipoPorta = (id: Id, largura: number): OpeningType => ({
  id,
  kind: 'door',
  name: `Porta ${Math.round(largura * 100)}`,
  width: largura,
  height: 2.1,
  sill: 0,
  leaves: 1,
  plan: 'swing',
  frameMaterialId: 'mat_madeira',
  glassMaterialId: 'mat_vidro',
  closure: 'inherit',
});

/**
 * Perímetro retangular em sentido horário (face externa à esquerda). Atenção aos offsets: S corre de x = w a 0, L de y = h a 0
 * (offset = w − x e h − y); O corre de y = 0 a h e N de x = 0 a w.
 */
function perimetro(lv: Id, pre: string, w: number, h: number): Command[] {
  return [
    parede(`${pre}-S`, lv, [w, 0], [0, 0], EXT),
    parede(`${pre}-O`, lv, [0, 0], [0, h], EXT),
    parede(`${pre}-N`, lv, [0, h], [w, h], EXT),
    parede(`${pre}-L`, lv, [w, h], [w, 0], EXT),
  ];
}

function montar(cmds: Command[], nome: string): Project {
  const store = new ProjectStore(createEmptyProject(nome));
  for (const c of cmds) store.exec(c);
  return store.project;
}

/**
 * Térreo ruim, 9 × 10 m. Problemas plantados:
 *  Quarto 1: pequeno, e a ENTRADA PRINCIPAL abre nele; Quarto 2: pequeno, sem janela, só se chega por Quarto 1;
 *  Banho: pequeno e abre para a Cozinha; Cozinha: sem janela; Serviço: só se liga à Sala (sem acesso externo);
 *  Sala: estreita e alongada; Corredor: 0,70 m; Quarto 3: porta de 0,60; Quarto 4: pequeno.
 */
export const ESPERADO_TERREO = [
  'dim.area_minima',
  'dim.menor_dimensao',
  'dim.proporcao',
  'luz.sem_janela',
  'luz.razao_janela',
  'priv.banho_cozinha_jantar',
  'priv.quarto_passagem',
  'priv.servico_social',
  'priv.entrada_intima',
  'circ.corredor_estreito',
  'circ.porta_estreita',
] as const;

export function terreoRuim(): Project {
  const T = 'lv_0';
  const c: Command[] = [{ type: 'upsertOpeningType', openingType: tipoPorta('ot_p60', 0.6) }];
  c.push(...perimetro(T, 'R', 9, 10));
  c.push(
    parede('R-i1', T, [2.2, 0], [2.2, 6]),
    parede('R-i2', T, [0, 3], [2.2, 3]),
    parede('R-i3', T, [3.5, 0], [3.5, 2.6]),
    parede('R-i4', T, [2.2, 2.6], [6.5, 2.6]),
    parede('R-i5', T, [6.5, 0], [6.5, 6]),
    parede('R-i6', T, [0, 6], [9, 6]),
    parede('R-i7', T, [0, 6.7], [9, 6.7]),
    parede('R-i8', T, [3, 6.7], [3, 10]),
    parede('R-i9', T, [5, 6.7], [5, 10]),
  );
  c.push(
    porta('d_entrada', 'R-S', 'ot_p90', 8.35),
    janela('j_q1', 'R-S', 'ot_j60', 7.3),
    porta('d_q1q2', 'R-i2', 'ot_p80', 1.1),
    porta('d_banho_coz', 'R-i4', 'ot_p70', 0.65),
    porta('d_serv_sala', 'R-i5', 'ot_p80', 1.3),
    janela('j_serv', 'R-S', 'ot_j60', 4.2),
    porta('d_coz_corr', 'R-i6', 'ot_p80', 4.3),
    porta('d_sala_corr', 'R-i6', 'ot_p90', 7.75),
    janela('j_sala', 'R-L', 'ot_j120', 7),
    porta('d_q3', 'R-i7', 'ot_p60', 1.5),
    porta('d_q4', 'R-i7', 'ot_p80', 4),
    porta('d_jantar', 'R-i7', 'ot_p80', 7),
    janela('j_q3', 'R-O', 'ot_j120', 8.3),
    janela('j_q4', 'R-N', 'ot_j120', 4),
    janela('j_jantar', 'R-N', 'ot_j120', 7),
  );
  c.push(
    ambiente('a_q1', T, 'Quarto 1', 1.1, 1.5),
    ambiente('a_q2', T, 'Quarto 2', 1.1, 4.5),
    ambiente('a_banho', T, 'Banho', 2.85, 1.3),
    ambiente('a_serv', T, 'Área de serviço', 5, 1.3),
    ambiente('a_coz', T, 'Cozinha', 4.3, 4.3),
    ambiente('a_sala', T, 'Sala de estar', 7.75, 3),
    ambiente('a_corr', T, 'Corredor', 4.5, 6.35),
    ambiente('a_q3', T, 'Quarto 3', 1.5, 8.3),
    ambiente('a_q4', T, 'Quarto 4', 4, 8.3),
    ambiente('a_jantar', T, 'Sala de jantar', 7, 8.3),
  );
  return montar(c, 'Térreo ruim (teste do crítico)');
}

/**
 * Sobrado ruim, 8 × 9,4 m. Problemas plantados:
 *  Banho do térreo abre para a Sala de jantar; Serviço sem janela; escada de 0,70 m de largura, com espelho de 21 cm e piso
 *  de 20 cm; pavimento superior com 3 quartos e SEM banho; Quarto B só se chega por Quarto A; corredor de 0,80 m.
 */
export const ESPERADO_SOBRADO = [
  'priv.banho_cozinha_jantar',
  'luz.sem_janela',
  'vert.escada_largura',
  'vert.escada_espelho',
  'vert.escada_piso',
  'vert.banho_pavimento',
  'priv.quarto_passagem',
  'circ.corredor_estreito',
] as const;

export function sobradoRuim(): Project {
  const T = 'lv_0';
  const S = 'lv_1';
  const c: Command[] = [];
  // térreo
  c.push(...perimetro(T, 'T', 8, 9.4));
  c.push(
    parede('T-i1', T, [5, 0], [5, 6]),
    parede('T-i2', T, [5, 3.5], [8, 3.5]),
    parede('T-i3', T, [0, 6], [8, 6]),
    parede('T-i4', T, [1.4, 6], [1.4, 9.4]),
    parede('T-i6', T, [3.4, 6], [3.4, 9.4]),
  );
  c.push(
    porta('T-d_entrada', 'T-S', 'ot_p90', 5.3),
    janela('T-j_sala', 'T-S', 'ot_j200', 7.0),
    porta('T-d_sala_coz', 'T-i1', 'ot_p80', 1.75),
    janela('T-j_coz', 'T-S', 'ot_j120', 1.5),
    porta('T-d_serv_coz', 'T-i2', 'ot_p80', 1.5),
    porta('T-d_serv_ext', 'T-L', 'ot_p80', 4.65),
    porta('T-d_sala_esc', 'T-i3', 'ot_p80', 0.7),
    { type: 'addOpening', opening: { id: 'T-v_jantar', kind: 'door', typeId: 'ot_vao140', hostId: 'T-i3', offset: 4.2, flipHand: false, flipFacing: false, sillOverride: null, mark: '' } },
    porta('T-d_banho', 'T-i6', 'ot_p80', 1.0),
    janela('T-j_jantar', 'T-N', 'ot_j200', 5.9),
    janela('T-j_esc', 'T-O', 'ot_j60', 7.6),
  );
  c.push(
    ambiente('T-a_sala', T, 'Sala de estar', 2.5, 3),
    ambiente('T-a_coz', T, 'Cozinha', 6.5, 1.7),
    ambiente('T-a_serv', T, 'Área de serviço', 6.5, 4.7),
    ambiente('T-a_esc', T, 'Escada', 0.7, 7.5),
    ambiente('T-a_banho', T, 'Banho', 2.4, 7.7),
    ambiente('T-a_jantar', T, 'Sala de jantar', 6, 7.5),
  );
  // pavimento superior
  c.push({ type: 'upsertOpeningType', openingType: tipoPorta('ot_p60', 0.6) });
  c.push(...perimetro(S, 'S', 8, 9.4));
  c.push(
    parede('S-i1', S, [4, 0], [4, 5.2]),
    parede('S-i2', S, [0, 5.2], [8, 5.2]),
    parede('S-i3', S, [0, 6], [8, 6]),
    parede('S-i4', S, [1.4, 6], [1.4, 9.4]),
  );
  c.push(
    porta('S-d_qa', 'S-i2', 'ot_p80', 2),
    porta('S-d_qab', 'S-i1', 'ot_p80', 2.5),
    janela('S-j_qa', 'S-S', 'ot_j120', 6),
    janela('S-j_qb', 'S-S', 'ot_j120', 1.5),
    porta('S-d_qc', 'S-i3', 'ot_p80', 4.5),
    porta('S-d_esc', 'S-i3', 'ot_p80', 0.7),
    janela('S-j_qc', 'S-N', 'ot_j200', 5),
    janela('S-j_esc', 'S-O', 'ot_j60', 7.6),
  );
  c.push(
    ambiente('S-a_qa', S, 'Quarto A', 2, 2.5),
    ambiente('S-a_qb', S, 'Quarto B', 6, 2.5),
    ambiente('S-a_corr', S, 'Corredor', 4, 5.6),
    ambiente('S-a_esc', S, 'Escada', 0.7, 7.5),
    ambiente('S-a_qc', S, 'Quarto C', 4.5, 7.5),
  );
  // escada descendo para o sul: 14 espelhos de 21,4 cm e piso de 20 cm, largura 0,70 m
  const n = 14;
  const y0 = 9.2;
  const piso = 0.2;
  const yAt = (i: number): number => y0 - i * piso;
  c.push({
    type: 'addStair',
    stair: makeStair({
      id: 'ES-ruim',
      typeId: 'stt_monolitica',
      levelId: T,
      components: [
        {
          id: 'ES-ruim-lance',
          kind: 'run',
          boundaryLeft: [{ a: { x: 1.05, y: y0 }, b: { x: 1.05, y: yAt(n - 1) }, sag: 0 }],
          boundaryRight: [{ a: { x: 0.35, y: y0 }, b: { x: 0.35, y: yAt(n - 1) }, sag: 0 }],
          risers: Array.from({ length: n }, (_, i) => ({ a: { x: 1.05, y: yAt(i) }, b: { x: 0.35, y: yAt(i) }, sag: 0 })),
          path: [],
          generatedBy: 'straight',
        },
      ],
      openingMode: 'none',
    }),
  });
  return montar(c, 'Sobrado ruim (teste do crítico)');
}

/** Projetos do relatório: os modelos do app e os dois ruins. */
export function projetosDoCritico(): Array<{ nome: string; projeto: () => Project }> {
  return [
    { nome: 'terreo-ruim', projeto: terreoRuim },
    { nome: 'sobrado-ruim', projeto: sobradoRuim },
    { nome: 'casa-alto-padrao', projeto: () => buildTemplate('house-premium') },
    { nome: 'casa-disciplinas', projeto: () => buildTemplate('casa-disciplinas') },
    { nome: 'predio-10', projeto: () => buildTemplate('predio10') },
  ];
}
