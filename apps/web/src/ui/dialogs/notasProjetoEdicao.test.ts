import { createEmptyProject, NOTAS_PADRAO, notaDe, ProjectStore, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import {
  agruparNotas, dataDeHoje, desmarcarConferida, editarNota, FILTRO_NOTAS_VAZIO, linhasDeNotas, marcarConferida, resumoDasNotas, restaurarTodas, validarValorNota, voltarAoPadrao,
} from './notasProjetoEdicao.ts';

/* Tela "Notas de projeto" (ficha M71), parte pura: linhas, filtros, validação e ações em comandos, sobre um ProjectStore real. */

const loja = (): ProjectStore => new ProjectStore(createEmptyProject('t') as Project);
const linha = (p: Project, chave: string) => linhasDeNotas(p).find((l) => l.chave === chave)!;

describe('notas de projeto: linhas e filtros', () => {
  it('uma linha por nota padrão, com o valor padrão quando o projeto não tem nota', () => {
    const p = loja().project;
    const linhas = linhasDeNotas(p);
    expect(linhas).toHaveLength(NOTAS_PADRAO.length);
    const tomada = linha(p, 'altura.tomadaBaixa');
    expect(tomada.valor).toBe(300);
    expect(tomada.padrao).toBe(300);
    expect(tomada.alterada).toBe(false);
    expect(tomada.conferida).toBe(false);
  });

  it('busca por texto ignora acento e caixa e olha a descrição e a chave', () => {
    const p = loja().project;
    const achadas = linhasDeNotas(p, { ...FILTRO_NOTAS_VAZIO, texto: 'TOMADA' });
    expect(achadas.length).toBeGreaterThan(0);
    expect(achadas.some((l) => l.chave === 'altura.tomadaBaixa')).toBe(true);
    expect(achadas.every((l) => `${l.rotulo} ${l.chave} ${l.grupo}`.toLowerCase().includes('tomada'))).toBe(true);
    expect(linhasDeNotas(p, { ...FILTRO_NOTAS_VAZIO, texto: 'declividade' }).length).toBeGreaterThan(0);
    expect(linhasDeNotas(p, { ...FILTRO_NOTAS_VAZIO, texto: 'zzzz-nada' })).toEqual([]);
  });

  it('"Só alteradas" e "Só não conferidas"', () => {
    const s = loja();
    editarNota(s, 'altura.tomadaBaixa', 350);
    marcarConferida(s, 'altura.interruptor', 'Ana', '2026-12-08');
    const alteradas = linhasDeNotas(s.project, { ...FILTRO_NOTAS_VAZIO, soAlteradas: true });
    expect(alteradas.map((l) => l.chave)).toEqual(['altura.tomadaBaixa']);
    const naoConferidas = linhasDeNotas(s.project, { ...FILTRO_NOTAS_VAZIO, soNaoConferidas: true });
    expect(naoConferidas).toHaveLength(NOTAS_PADRAO.length - 1);
    expect(naoConferidas.some((l) => l.chave === 'altura.interruptor')).toBe(false);
  });

  it('agrupa pelo grupo, na ordem da tabela', () => {
    const grupos = agruparNotas(linhasDeNotas(loja().project));
    expect(grupos.map((g) => g.grupo)).toEqual(['Alturas de pontos', 'Diâmetros mínimos por aparelho e por trecho', 'Declividades', 'Barras e conexões', 'Circuitos', 'Preventivo de incêndio']);
    expect(grupos.reduce((s, g) => s + g.linhas.length, 0)).toBe(NOTAS_PADRAO.length);
  });
});

describe('notas de projeto: validação do número', () => {
  it('recusa negativo, vazio e texto', () => {
    expect(validarValorNota(-1, 300)).toEqual({ ok: false });
    expect(validarValorNota('abc', 300)).toEqual({ ok: false });
    expect(validarValorNota('', 300)).toEqual({ ok: false });
    expect(validarValorNota(Number.NaN, 300)).toEqual({ ok: false });
  });
  it('aceita vírgula decimal e zero', () => {
    expect(validarValorNota('2,5', 2)).toEqual({ ok: true, valor: 2.5, confirmar: false });
    expect(validarValorNota(0, 300)).toEqual({ ok: true, valor: 0, confirmar: false });
  });
  it('pede confirmação acima de 10 vezes o padrão (e só então)', () => {
    expect(validarValorNota(3000, 300)).toEqual({ ok: true, valor: 3000, confirmar: false });
    expect(validarValorNota(3001, 300)).toEqual({ ok: true, valor: 3001, confirmar: true });
    expect(validarValorNota(5000, 0)).toEqual({ ok: true, valor: 5000, confirmar: false });
  });
});

describe('notas de projeto: ações', () => {
  it('editar grava a nota e o valor passa a valer; voltar ao padrão apaga', () => {
    const s = loja();
    editarNota(s, 'altura.tomadaBaixa', 350);
    expect(notaDe(s.project, 'altura.tomadaBaixa')).toBe(350);
    expect(linha(s.project, 'altura.tomadaBaixa').alterada).toBe(true);
    voltarAoPadrao(s, 'altura.tomadaBaixa');
    expect(notaDe(s.project, 'altura.tomadaBaixa')).toBe(300);
    expect(s.project.notasProjeto).toBeUndefined();
  });

  it('valor igual ao padrão não deixa nota gravada', () => {
    const s = loja();
    editarNota(s, 'altura.tomadaBaixa', 350);
    editarNota(s, 'altura.tomadaBaixa', 300);
    expect(s.project.notasProjeto).toBeUndefined();
  });

  it('cada ação é um passo de desfazer', () => {
    const s = loja();
    editarNota(s, 'altura.tomadaBaixa', 350);
    s.undo();
    expect(s.project.notasProjeto).toBeUndefined();
    marcarConferida(s, 'altura.tomadaBaixa', 'Ana', '2026-12-08');
    s.undo();
    expect(s.project.notasProjeto).toBeUndefined();
  });

  it('conferir pede o nome, grava quem e quando e mostra "conferida"', () => {
    const s = loja();
    expect(() => marcarConferida(s, 'altura.tomadaBaixa', '   ', '2026-12-08')).toThrow();
    marcarConferida(s, 'altura.tomadaBaixa', ' Ana ', '2026-12-08');
    const l = linha(s.project, 'altura.tomadaBaixa');
    expect(l.conferida).toBe(true);
    expect(l.conferidoPor).toBe('Ana');
    expect(l.conferidoEm).toBe('2026-12-08');
    expect(l.valor).toBe(300);
    expect(resumoDasNotas(s.project)).toEqual({ total: NOTAS_PADRAO.length, alteradas: 0, conferidas: 1 });
  });

  it('editar o número tira a conferência; desmarcar mantém o valor', () => {
    const s = loja();
    marcarConferida(s, 'altura.tomadaBaixa', 'Ana', '2026-12-08');
    editarNota(s, 'altura.tomadaBaixa', 350);
    expect(linha(s.project, 'altura.tomadaBaixa').conferida).toBe(false);
    marcarConferida(s, 'altura.tomadaBaixa', 'Ana', '2026-12-08');
    desmarcarConferida(s, 'altura.tomadaBaixa');
    const l = linha(s.project, 'altura.tomadaBaixa');
    expect(l.conferida).toBe(false);
    expect(l.valor).toBe(350);
  });

  it('restaurar todas apaga tudo numa transação só', () => {
    const s = loja();
    editarNota(s, 'altura.tomadaBaixa', 350);
    editarNota(s, 'altura.tomadaAlta', 1800);
    marcarConferida(s, 'altura.interruptor', 'Ana', '2026-12-08');
    expect(restaurarTodas(s)).toBe(3);
    expect(s.project.notasProjeto).toBeUndefined();
    s.undo();
    expect(Object.keys(s.project.notasProjeto ?? {}).sort()).toEqual(['altura.interruptor', 'altura.tomadaAlta', 'altura.tomadaBaixa']);
    expect(restaurarTodas(loja())).toBe(0);
  });

  it('chave desconhecida lança', () => {
    expect(() => editarNota(loja(), 'nao.existe', 1)).toThrow();
  });

  it('dataDeHoje usa aaaa-mm-dd', () => {
    expect(dataDeHoje(new Date(2026, 11, 8))).toBe('2026-12-08');
  });
});
