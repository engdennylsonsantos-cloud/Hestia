import type { Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { coberturaDeHidrantes, verificarHidrantes } from './hidrantes.ts';
import { casaDeTresComodos, comComponentes, componenteDeTeste, familiaCaixaTeste, familiaHidranteTeste } from './fixturePreventivo.ts';

/* Ficha M95: os 4 códigos de conferência, o alcance a pé e a mudança por nota. */

const ABRIGO = 'fam_inc_hidrante_abrigo';
const MGT = 'fam_inc_hidrante_mangotinho';
const familias = () => ({ familias: [familiaHidranteTeste(ABRIGO, 1300), familiaHidranteTeste(MGT, 1200), familiaCaixaTeste()] });
const casa = (portas = true) => casaDeTresComodos({ ...(portas ? { portaDivisoriaY: 3, portaLesteX: 7 } : {}), ...familias() });
const comNotas = (p: Project, notas: Record<string, number>): Project => ({ ...p, notasProjeto: Object.fromEntries(Object.entries(notas).map(([k, valor]) => [k, { valor }])) });
const codigos = (p: Project): string[] => verificarHidrantes(p, 'lv_0').map((a) => a.codigo);
/** Liga a `entrada` de um componente (sem passar pelo comando de conexão, que exige a outra ponta). */
const ligado = (p: Project, id: string): Project => ({ ...p, elements: { ...p.elements, [id]: { ...p.elements[id]!, ligacoes: { entrada: { componenteId: 'prumada', ligacaoId: 'a' } } } as never } });

describe('coberturaDeHidrantes', () => {
  it('com portas ligando tudo e alcance de 30 m, o piso inteiro é alcançado', () => {
    const p = comComponentes(casa(), [componenteDeTeste('h1', ABRIGO, 2.5, 3.8)]);
    const c = coberturaDeHidrantes(p, 'lv_0');
    expect(c.hidrantes).toBe(1);
    expect(c.percentualSem).toBe(0);
    expect(c.grade).not.toBeNull();
  });

  it('sem portas, os ambientes vizinhos ficam fora do alcance', () => {
    const p = comComponentes(casa(false), [componenteDeTeste('h1', ABRIGO, 2.5, 3.8)]);
    expect(coberturaDeHidrantes(p, 'lv_0').ambientesSem).toEqual(expect.arrayContaining(['r_sul', 'r_norte']));
  });

  it('mangotinho tem alcance próprio: a nota do mangotinho menor deixa piso sem alcance', () => {
    const p = comNotas(comComponentes(casa(), [componenteDeTeste('m1', MGT, 0.5, 0.5)]), { 'incendio.mangotinho.alcance': 4000 });
    expect(coberturaDeHidrantes(p, 'lv_0').percentualSem).toBeGreaterThan(30);
  });
});

describe('verificarHidrantes', () => {
  it('sem hidrante no nível não avisa nada (nem reserva)', () => {
    expect(codigos(comNotas(casa().project, { 'incendio.reservaTecnicaL': 5000 }))).toEqual([]);
  });

  it('area_fora_do_alcance carrega % e ambientes; mudar a nota do alcance resolve', () => {
    const base = comComponentes(casa(false), [componenteDeTeste('h1', ABRIGO, 2.5, 3.8)]);
    const a = verificarHidrantes(base, 'lv_0').find((x) => x.codigo === 'area_fora_do_alcance');
    expect(a?.valor).toBeGreaterThan(40);
    expect(a?.ambientes).toEqual(expect.arrayContaining(['r_sul', 'r_norte']));
    const curto = comNotas(comComponentes(casa(), [componenteDeTeste('h1', ABRIGO, 2.5, 3.8)]), { 'incendio.hidrante.alcanceMangueira': 3000 });
    expect(codigos(curto)).toContain('area_fora_do_alcance');
  });

  it('hidrante_sem_rede: entrada aberta avisa; ligada, não', () => {
    const p = comComponentes(casa(), [componenteDeTeste('h1', ABRIGO, 2.5, 3.8)]);
    expect(codigos(p)).toContain('hidrante_sem_rede');
    expect(codigos(ligado(p, 'h1'))).not.toContain('hidrante_sem_rede');
  });

  it('registro_acima_do_limite: 1500 contra 1300 avisa; dentro de 100 mm, não; a nota muda o limite', () => {
    const alto = comComponentes(casa(), [componenteDeTeste('h1', ABRIGO, 2.5, 3.8, { hReg: 1500 })]);
    expect(verificarHidrantes(alto, 'lv_0').find((x) => x.codigo === 'registro_acima_do_limite')).toMatchObject({ elementId: 'h1', valor: 1500, limite: 1300 });
    const perto = comComponentes(casa(), [componenteDeTeste('h1', ABRIGO, 2.5, 3.8, { hReg: 1380 })]);
    expect(codigos(perto)).not.toContain('registro_acima_do_limite');
    expect(codigos(comNotas(alto, { 'incendio.hidrante.alturaRegistro': 1500 }))).not.toContain('registro_acima_do_limite');
  });

  it('reserva_tecnica_baixa só avisa quando a nota é preenchida; a reserva da caixa vem do parâmetro', () => {
    const p = comComponentes(casa(), [componenteDeTeste('h1', ABRIGO, 2.5, 3.8), componenteDeTeste('cx', 'fam_caixa_dagua', 8, 7)]);
    expect(codigos(p)).not.toContain('reserva_tecnica_baixa');
    const aviso = verificarHidrantes(comNotas(p, { 'incendio.reservaTecnicaL': 5000 }), 'lv_0').find((x) => x.codigo === 'reserva_tecnica_baixa');
    expect(aviso).toMatchObject({ elementId: 'cx', valor: 0, limite: 5000 });
    const cheia = comComponentes(casa(), [componenteDeTeste('h1', ABRIGO, 2.5, 3.8), componenteDeTeste('cx', 'fam_caixa_dagua', 8, 7, { reservaIncendioL: 6000 })]);
    expect(codigos(comNotas(cheia, { 'incendio.reservaTecnicaL': 5000 }))).not.toContain('reserva_tecnica_baixa');
  });

  it('não lança em nível inexistente', () => {
    expect(verificarHidrantes(casa().project, 'nao_existe')).toEqual([]);
  });
});
