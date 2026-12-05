import { makeRoom, type Command, type Project } from '@hestia/model';
import { roomRegions } from '@hestia/engine';
import { pointInPolygon } from '@hestia/geom';

/**
 * Os modelos do app (casa de alto padrão, prédio de 10 pavimentos) não trazem ambientes cadastrados. Para o crítico ler o
 * uso de cada cômodo, o relatório os rotula pelos pontos internos, segundo o programa dos documentos dos modelos. Isto é
 * o que o usuário faria com a ferramenta Ambiente.
 */
type Rotulo = [nivel: string, x: number, y: number, nome: string];

const CASA_ALTO_PADRAO: Rotulo[] = [
  ['lv_0', 3, 3, 'Garagem'],
  ['lv_0', 3, 7.5, 'Cozinha'],
  ['lv_0', 3, 10.5, 'Despensa'],
  ['lv_0', 3, 12.7, 'Área de serviço'],
  ['lv_0', 7.2, 4.5, 'Hall de entrada'],
  ['lv_0', 7.2, 8.5, 'Sala de jantar'],
  ['lv_0', 9.8, 1, 'Lavabo'],
  ['lv_0', 10.3, 6, 'Sala de estar'],
  ['lv_1', 3, 3, 'Home office'],
  ['lv_1', 3, 7.15, 'Corredor'],
  ['lv_1', 3, 9.5, 'Suíte 2'],
  ['lv_1', 1.4, 12.7, 'Banho da suíte 2'],
  ['lv_1', 4.1, 12.7, 'Closet da suíte 2'],
  ['lv_1', 6.7, 8.9, 'Closet da suíte master'],
  ['lv_1', 6.7, 12, 'Banho da suíte master'],
  ['lv_1', 10, 10.8, 'Suíte master'],
  ['lv_1', 7.2, 1.5, 'Banho da suíte 3'],
  ['lv_1', 7.2, 4.8, 'Closet da suíte 3'],
  ['lv_1', 10.3, 3.3, 'Suíte 3'],
];

const PREDIO_10: Rotulo[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((i): Rotulo[] => {
  const n = `lv_${i}`;
  return [
    [n, 1.8, 1.6, 'Dormitório 2 (sul)'],
    [n, 4.4, 1.6, 'Banho (sul)'],
    [n, 14.4, 1.6, 'Banho da suíte (sul)'],
    [n, 17.5, 1.6, 'Suíte (sul)'],
    [n, 1.8, 11.4, 'Dormitório 2 (norte)'],
    [n, 4.4, 11.4, 'Banho (norte)'],
    [n, 14.4, 11.4, 'Banho da suíte (norte)'],
    [n, 17.5, 11.4, 'Suíte (norte)'],
    [n, 10, 6.5, 'Núcleo de escada'],
    [n, 10, 2, 'Sala de estar (sul e unidades laterais)'],
    [n, 10, 11, 'Sala de estar (norte e unidades laterais)'],
  ];
});

const TABELAS: Record<string, Rotulo[]> = { 'house-premium': CASA_ALTO_PADRAO, predio10: PREDIO_10 };

export function comandosDeRotulos(chave: string): Command[] {
  const tab = TABELAS[chave];
  if (!tab) return [];
  return tab.map(([nivel, x, y, nome], i) => ({ type: 'addRoom', room: makeRoom({ id: `rot_${chave}_${i}`, levelId: nivel, name: nome, number: '', point: { x, y } }) }));
}

/** Níveis sem nenhum ambiente: cada circuito fechado vira "Ambiente N" (uso indefinido). */
export function comandosAutomaticos(p: Project): Command[] {
  const cmds: Command[] = [];
  for (const l of p.levels) {
    if (Object.values(p.elements).some((e) => e.kind === 'room' && e.levelId === l.id)) continue;
    roomRegions(p, l.id).forEach((poly, i) => {
      let q = poly[0]![0]!;
      const b = poly[0]!;
      const cx = b.reduce((s, v) => s + v.x, 0) / b.length;
      const cy = b.reduce((s, v) => s + v.y, 0) / b.length;
      if (pointInPolygon({ x: cx, y: cy }, poly)) q = { x: cx, y: cy };
      cmds.push({ type: 'addRoom', room: makeRoom({ id: `auto_${l.id}_${i}`, levelId: l.id, name: `Ambiente ${i + 1}`, number: '', point: q }) });
    });
  }
  return cmds;
}
