// Gera o projeto de teste da auditoria de desempenho da interação: o sobrado MEP da fixture de qualidade IFC (2 pavimentos,
// paredes, portas, janelas, pisos, laje, ambientes, hidrossanitário, incêndio e 1 rede elétrica por pavimento) engordado com
// móveis da biblioteca e com mais fileiras elétricas (quadro → eletrodutos → caixas → tomadas/interruptores/luminárias) e circuitos.
// Uso: npx vite-node tests/perf/gerar-projeto-lag.mts [saida.json] [escala]   (padrão: lag-projeto.hestia.json no diretório atual)
import { writeFileSync } from 'node:fs';
import { familiaDaBiblioteca, serializeProject, type Component, type ConexaoComponente, type Id, type Project } from '@hestia/model';
import { projetoSobradoMep } from '../../scripts/ifc-quality/fixture-sobrado.ts';

// Escala: argv[3] (padrão 1). Cada unidade soma 5 fileiras elétricas por pavimento e 10 móveis (escala 8 ≈ 1 000 elementos).
const ESCALA = Math.max(1, Number(process.argv[3] ?? 1));
const FILEIRAS_EXTRAS = 5 * ESCALA; // além da fileira original de cada pavimento
const p: Project = projetoSobradoMep();
let ordem = p.nextOrder ?? 1000;

function usarFamilia(id: Id): void {
  if (p.componentFamilies?.[id]) return;
  const f = familiaDaBiblioteca(id);
  if (!f) throw new Error(`Família ${id} ausente`);
  p.componentFamilies = { ...(p.componentFamilies ?? {}), [id]: structuredClone(f) };
}
function comp(id: Id, familyId: Id, levelId: Id, x: number, y: number, z = 0, extra: Partial<Component> = {}): Component {
  usarFamilia(familyId);
  const c: Component = { id, kind: 'component', familyId, typeId: null, levelId, order: ordem++, x, y, z, rotation: 0, mirrored: false, mark: id.toUpperCase(), ...extra };
  p.elements[id] = c;
  return c;
}
function ligar(a: Component, la: string, b: Component, lb: string): void {
  const A = (a.ligacoes ?? {}) as Record<string, ConexaoComponente>;
  const B = (b.ligacoes ?? {}) as Record<string, ConexaoComponente>;
  A[la] = { componenteId: b.id, ligacaoId: lb, sistemaId: 'sis_ele' };
  B[lb] = { componenteId: a.id, ligacaoId: la, sistemaId: 'sis_ele' };
  a.ligacoes = A; b.ligacoes = B;
}

// Fileiras elétricas extras, ao longo do eixo y de cada pavimento (mesma cadeia da fixture).
for (const [levelId, pre] of [['lv_0', 't'], ['lv_1', 's']] as const) {
  const quadro = p.elements[`${pre}_qd`] as Component;
  for (let k = 1; k <= FILEIRAS_EXTRAS; k++) {
    const y = 8.5 - ((k - 1) % 8) * 0.9 - Math.floor((k - 1) / 8) * 0.07;
    const id = (n: string): string => `${pre}${k}_${n}`;
    const cxA = comp(id('cx_a'), 'fam_caixa_4x4', levelId, 2.0, y, 0.3);
    const cxB = comp(id('cx_b'), 'fam_caixa_4x4', levelId, 4.0, y, 0.3);
    const cxC = comp(id('cx_c'), 'fam_caixa_octogonal', levelId, 6.0, y, 2.55);
    const elA = comp(id('el_a'), 'fam_eletroduto_rigido', levelId, 1.0, y, 0.15);
    const elB = comp(id('el_b'), 'fam_eletroduto_rigido', levelId, 3.0, y, 0.15);
    const elC = comp(id('el_c'), 'fam_eletroduto_rigido', levelId, 5.0, y, 0.15);
    const tA = comp(id('tomada_a'), 'fam_tomada_2p_t', levelId, 2.0, y, 0.3, { caixaId: cxA.id });
    const tB = comp(id('tomada_b'), 'fam_tomada_2p_t', levelId, 4.0, y, 0.3, { caixaId: cxB.id });
    const lum = comp(id('lum'), 'fam_luminaria_plafon_redondo', levelId, 6.0, y, 2.55, { caixaId: cxC.id });
    ligar(quadro, 'a', elA, 'a'); // vários circuitos saem do mesmo quadro
    ligar(elA, 'b', cxA, 'a'); ligar(cxA, 'c', tA, 'eletroduto'); ligar(cxA, 'b', elB, 'a');
    ligar(elB, 'b', cxB, 'a'); ligar(cxB, 'c', tB, 'eletroduto'); ligar(cxB, 'b', elC, 'a');
    ligar(elC, 'b', cxC, 'a'); ligar(cxC, 'c', lum, 'eletroduto');
    const cid = `c_${pre}${k}`;
    p.circuitosEletricos = {
      ...(p.circuitosEletricos ?? {}),
      [`${cid}_tug`]: { id: `${cid}_tug`, nome: `C${pre}${k}a`, tipo: 'tomadas_uso_geral', quadroId: `${pre}_qd`, tensao: 127, cor: '#d9480f', pontos: [{ componenteId: tA.id, potenciaVA: 600 }, { componenteId: tB.id, potenciaVA: 600 }] },
      [`${cid}_ilu`]: { id: `${cid}_ilu`, nome: `C${pre}${k}b`, tipo: 'iluminacao', quadroId: `${pre}_qd`, tensao: 127, cor: '#1c7ed6', pontos: [{ componenteId: lum.id, potenciaVA: 18 }] },
    };
  }
}

// Móveis da biblioteca nos dois pavimentos.
const moveis: Array<[string, number, number, number]> = [
  ['fam_sofa', 2.0, 6.0, 0], ['fam_mesa_centro', 2.5, 5.0, 0], ['fam_mesa_jantar', 6.0, 7.0, 0], ['fam_armario_baixo', 7.5, 9.0, 0], ['fam_mesa_lateral', 0.6, 5.0, 0],
  ['fam_cama', 2.0, 6.5, 0], ['fam_cama', 6.0, 6.5, 0], ['fam_armario_baixo', 0.5, 9.0, 0], ['fam_mesa_escritorio', 6.0, 4.0, 0], ['fam_armario_baixo', 4.0, 9.5, 0],
];
for (let e = 0; e < ESCALA; e++) moveis.forEach(([fam, x, y, z], i) => comp(`mov_${e}_${i}`, fam, i < 5 ? 'lv_0' : 'lv_1', x + e * 0.05, y, z));

p.nextOrder = ordem;
const alvo = process.argv[2] ?? 'lag-projeto.hestia.json';
writeFileSync(alvo, serializeProject(p, 1));
const comps = Object.values(p.elements);
console.log(`${alvo}: ${comps.length} elementos, ${Object.keys(p.circuitosEletricos ?? {}).length} circuitos`);
