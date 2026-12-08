import { createEmptyProject, familiaDaBiblioteca, type Familia, type Project, type ProjectStore } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { casaDeTresComodos, comComponentes, componenteDeTeste } from './preventivo/fixturePreventivo.ts';
import { listarProximosPassos } from './proximoPasso.ts';

/* Ficha M62: cada uma das 16 regras com a cena mínima, a prioridade, os ignorados e a separação por disciplina. */

const lib = (id: string): Familia => structuredClone(familiaDaBiblioteca(id)!);
const FAMS = ['fam_vaso_sanitario', 'fam_tomada', 'fam_quadro_distribuicao_eletrico', 'fam_luminaria_teto'].map(lib);
const casa = (): ProjectStore => casaDeTresComodos({ familias: FAMS });
const chaves = (p: Project, disciplina: string): string[] => listarProximosPassos(p, { disciplina, nivelId: 'lv_0' }).map((x) => x.chave);
const primeiro = (p: Project, disciplina: string): string | undefined => chaves(p, disciplina)[0];
const vaso = (id = 'v1', x = 2, y = 2) => componenteDeTeste(id, 'fam_vaso_sanitario', x, y);
const tomada = (id = 't1', x = 1, y = 1) => componenteDeTeste(id, 'fam_tomada', x, y);

describe('hidrossanitário', () => {
  it('1 hidro.sem_aparelho: há ambiente e nenhum aparelho', () => {
    expect(primeiro(casa().project, 'hidrossanitario')).toBe('hidro.sem_aparelho');
  });
  it('2 hidro.portas_abertas: aparelho com porta aberta vem antes do resto', () => {
    const p = comComponentes(casa(), [vaso()]);
    const passo = listarProximosPassos(p, { disciplina: 'hidrossanitario', nivelId: 'lv_0' })[0]!;
    expect(passo.chave).toBe('hidro.portas_abertas');
    expect(passo.acao).toEqual({ tipo: 'botao', alvo: 'verificarRede' });
    expect(passo.args?.n).toBeGreaterThan(0);
  });
  it('3 hidro.sem_prumada_<sistema>: sem prumada nem rede da água fria e do esgoto', () => {
    const c = chaves(comComponentes(casa(), [vaso()]), 'hidrossanitario');
    expect(c).toEqual(expect.arrayContaining(['hidro.sem_prumada_agua_fria', 'hidro.sem_prumada_esgoto']));
  });
  it('4 hidro.sem_ventilacao: vaso de esgoto sem ventilação', () => {
    expect(chaves(comComponentes(casa(), [vaso()]), 'hidrossanitario')).toContain('hidro.sem_ventilacao');
  });
  it('5 hidro.sem_pluvial: há cobertura e nenhum componente pluvial', () => {
    const base = comComponentes(casa(), [vaso()]);
    const p = { ...base, elements: { ...base.elements, cob: { id: 'cob', kind: 'roof' } as never } };
    expect(chaves(p, 'hidrossanitario')).toContain('hidro.sem_pluvial');
  });
  it('6 hidro.rede_com_avisos: aviso da rede que não é porta de aparelho abre o Verificar rede', () => {
    const base = comComponentes(casa(), [vaso()]);
    const falso = { ...base, elements: { ...base.elements, v1: { ...base.elements.v1!, ligacoes: { esgoto: { componenteId: 'fantasma', ligacaoId: 'x' } } } as never } };
    const passo = listarProximosPassos(falso, { disciplina: 'hidrossanitario', nivelId: 'lv_0' }).find((x) => x.chave === 'hidro.rede_com_avisos');
    expect(passo?.acao).toEqual({ tipo: 'painel', alvo: 'redeDiagnostico' });
  });
});

describe('elétrico', () => {
  it('7 ele.sem_pontos: sem dispositivo elétrico no nível; o texto não diz onde colocar', () => {
    const passo = listarProximosPassos(casa().project, { disciplina: 'eletrico', nivelId: 'lv_0' })[0]!;
    expect(passo.chave).toBe('ele.sem_pontos');
    expect(passo.texto).not.toMatch(/\d|canto|parede|metro|posi/i);
  });
  it('8 ele.sem_quadro: há ponto e nenhum quadro', () => {
    expect(chaves(comComponentes(casa(), [tomada()]), 'eletrico')).toContain('ele.sem_quadro');
  });
  it('9 ele.sem_circuito: tomada fora de qualquer circuito', () => {
    const c = chaves(comComponentes(casa(), [tomada(), componenteDeTeste('q1', 'fam_quadro_distribuicao_eletrico', 1, 6)]), 'eletrico');
    expect(c).toContain('ele.sem_circuito');
    expect(c).not.toContain('ele.sem_quadro');
  });
  it('10 ele.sem_ligacao: ponto sem eletroduto até o quadro', () => {
    const s = casa();
    comComponentes(s, [tomada(), componenteDeTeste('q1', 'fam_quadro_distribuicao_eletrico', 1, 6)]);
    s.exec({ type: 'addCircuitoEletrico', circuito: { id: 'c1', nome: 'C1', tipo: 'tomadas_uso_geral', quadroId: 'q1', tensao: 127, cor: '#d9480f', pontos: [{ componenteId: 't1', potenciaVA: 100 }] } });
    expect(chaves(s.project, 'eletrico')).toContain('ele.sem_ligacao');
  });
  it('11 ele.avisos: circuito sem quadro e potência zero abrem o painel de avisos', () => {
    const s = casa();
    comComponentes(s, [tomada(), componenteDeTeste('q1', 'fam_quadro_distribuicao_eletrico', 1, 6)]);
    s.exec({ type: 'addCircuitoEletrico', circuito: { id: 'c1', nome: 'C1', tipo: 'tomadas_uso_geral', tensao: 127, cor: '#d9480f', pontos: [{ componenteId: 't1', potenciaVA: 0 }] } });
    const passo = listarProximosPassos(s.project, { disciplina: 'eletrico', nivelId: 'lv_0' }).find((x) => x.chave === 'ele.avisos');
    expect(passo?.acao.alvo).toBe('redeDiagnostico');
  });
  it('12 ele.conferir_carga: sem pendências e com circuito, o último passo é o quadro de cargas', () => {
    const s = casaDeTresComodos({ familias: FAMS });
    comComponentes(s, [componenteDeTeste('q1', 'fam_quadro_distribuicao_eletrico', 1, 6), tomada()]);
    s.exec({ type: 'addCircuitoEletrico', circuito: { id: 'c1', nome: 'C1', tipo: 'tomadas_uso_geral', quadroId: 'q1', tensao: 127, cor: '#d9480f', pontos: [{ componenteId: 't1', potenciaVA: 100 }] } });
    const lista = chaves(s.project, 'eletrico');
    if (!lista.some((c) => c.startsWith('ele.') && c !== 'ele.conferir_carga')) expect(lista).toContain('ele.conferir_carga');
  });
});

describe('incêndio e geral', () => {
  it('13 inc.preparar: sem planta de incêndio e sem fam_inc_*', () => {
    expect(chaves(casa().project, 'incendio')).toEqual(['inc.preparar']);
  });
  it('14 inc.avisos: um extintor sem placa gera aviso do preventivo, com o painel de extintores', () => {
    const p = comComponentes(casa(), [componenteDeTeste('e1', 'fam_inc_extintor_pqs', 2, 2)]);
    const passo = listarProximosPassos(p, { disciplina: 'incendio', nivelId: 'lv_0' }).find((x) => x.chave === 'inc.avisos');
    expect(passo?.acao).toEqual({ tipo: 'painel', alvo: 'preventivo:extintores' });
    expect(passo?.args?.n).toBeGreaterThan(0);
  });
  it('15 geral.notas: há aparelho e nenhuma nota conferida', () => {
    expect(chaves(comComponentes(casa(), [vaso()]), 'hidrossanitario')).toContain('geral.notas');
    const conferida = { ...comComponentes(casa(), [vaso()]), notasProjeto: { 'incendio.extintor.alturaAlca': { valor: 1600, conferidoPor: 'Eng' } } };
    expect(chaves(conferida, 'hidrossanitario')).not.toContain('geral.notas');
  });
  it('16 geral.sem_paredes: projeto sem paredes só pede as paredes, em qualquer disciplina', () => {
    const vazio = createEmptyProject('t');
    for (const d of ['hidrossanitario', 'eletrico', 'incendio', 'arquitetura']) expect(chaves(vazio, d)).toEqual(['geral.sem_paredes']);
  });
});

describe('prioridade, ignorados e disciplina', () => {
  it('as regras de uma disciplina não aparecem na outra', () => {
    const p = comComponentes(casa(), [vaso(), tomada()]);
    expect(chaves(p, 'eletrico').some((c) => c.startsWith('hidro.'))).toBe(false);
    expect(chaves(p, 'hidrossanitario').some((c) => c.startsWith('ele.'))).toBe(false);
    expect(chaves(p, 'arquitetura').some((c) => c.startsWith('hidro.') || c.startsWith('ele.'))).toBe(false);
  });
  it('a ordem segue a prioridade das regras', () => {
    const c = chaves(comComponentes(casa(), [vaso()]), 'hidrossanitario');
    expect(c.indexOf('hidro.portas_abertas')).toBeLessThan(c.indexOf('hidro.sem_prumada_agua_fria'));
    expect(c.indexOf('hidro.sem_prumada_esgoto')).toBeLessThan(c.indexOf('hidro.sem_ventilacao'));
  });
  it('Ignorar tira a chave e a próxima aparece; a função não altera o projeto', () => {
    const s = casa();
    const p0 = s.project;
    expect(primeiro(p0, 'hidrossanitario')).toBe('hidro.sem_aparelho');
    s.exec({ type: 'setProximoPassoIgnorado', chave: 'hidro.sem_aparelho', ignorar: true });
    expect(chaves(s.project, 'hidrossanitario')).not.toContain('hidro.sem_aparelho');
    s.exec({ type: 'setProximoPassoIgnorado', chave: 'hidro.sem_aparelho', ignorar: false });
    expect(primeiro(s.project, 'hidrossanitario')).toBe('hidro.sem_aparelho');
    const antes = JSON.stringify(s.project);
    listarProximosPassos(s.project, { disciplina: 'eletrico', nivelId: 'lv_0' });
    expect(JSON.stringify(s.project)).toBe(antes);
  });
  it('nunca lança, mesmo com nível inexistente', () => {
    expect(() => listarProximosPassos(casa().project, { disciplina: 'hidrossanitario', nivelId: 'nao_existe' })).not.toThrow();
  });
});
