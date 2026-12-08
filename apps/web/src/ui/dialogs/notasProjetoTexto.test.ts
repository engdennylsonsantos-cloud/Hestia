import { createEmptyProject, GRUPOS_NOTAS, NOTAS_PADRAO, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import {
  CABECALHO_NOTAS_PROJETO,
  TITULO_NOTAS_PROJETO,
  notasProjetoCsv,
  notasProjetoTexto,
} from './notasProjetoTexto.ts';

/*
 * Ficha M73: relatório em texto e CSV das notas de projeto. Os valores de referência são literais (copiados da
 * tabela de notas) e o projeto editado é montado à mão, para não depender do motor.
 */

const projeto = (): Project => createEmptyProject('t');

const comTomadaBaixaAlterada = (): Project => {
  const p = projeto();
  p.notasProjeto = {
    'altura.tomadaBaixa': { valor: 350, conferidoPor: 'Ana', conferidoEm: '2026-12-07' },
  };
  return p;
};

describe('notasProjetoTexto', () => {
  it('projeto sem edição: um título, os seis grupos na ordem e toda nota marcada [padrão]', () => {
    const linhas = notasProjetoTexto(projeto()).split('\n');
    expect(linhas[0]).toBe(TITULO_NOTAS_PROJETO);
    expect(linhas.filter((l) => GRUPOS_NOTAS.includes(l))).toEqual([...GRUPOS_NOTAS]);
    const deNota = linhas.filter((l) => l !== TITULO_NOTAS_PROJETO && !GRUPOS_NOTAS.includes(l));
    expect(deNota).toHaveLength(NOTAS_PADRAO.length);
    for (const linha of deNota) expect(linha.endsWith(' [padrão]')).toBe(true);
    expect(linhas).toHaveLength(1 + GRUPOS_NOTAS.length + NOTAS_PADRAO.length);
  });

  it('nota alterada e conferida mostra o padrão anterior e o selo', () => {
    const linhas = notasProjetoTexto(comTomadaBaixaAlterada()).split('\n');
    expect(linhas).toContain(
      'Tomada baixa: 350 mm [alterado; padrão 300] - conferido por Ana em 2026-12-07',
    );
    expect(linhas).toContain('Tomada média (bancada, cabeceira): 1100 mm [padrão]');
  });

  it('nota alterada sem conferência não ganha selo', () => {
    const p = projeto();
    p.notasProjeto = { 'altura.tomadaBaixa': { valor: 350 } };
    expect(notasProjetoTexto(p).split('\n')).toContain('Tomada baixa: 350 mm [alterado; padrão 300]');
  });
});

describe('notasProjetoCsv', () => {
  it('tem o cabeçalho fixo e uma linha por nota de NOTAS_PADRAO', () => {
    const linhas = notasProjetoCsv(projeto()).split('\n');
    expect(linhas[0]).toBe(CABECALHO_NOTAS_PROJETO);
    expect(linhas).toHaveLength(1 + NOTAS_PADRAO.length);
    for (const linha of linhas.slice(1)) {
      const campos = linha.split(';');
      expect(campos).toHaveLength(9);
      expect(campos[6]).toMatch(/^(sim|nao)$/);
    }
  });

  it('usa ponto decimal no valor', () => {
    expect(notasProjetoCsv(projeto())).not.toMatch(/\d,\d/);
  });

  it('marca a nota sem edição como nao e a alterada como sim, com o selo', () => {
    const linhas = notasProjetoCsv(comTomadaBaixaAlterada()).split('\n');
    expect(linhas).toContain('Alturas de pontos;altura.tomadaBaixa;Tomada baixa;350;mm;300;sim;Ana;2026-12-07');
    expect(linhas).toContain('Alturas de pontos;altura.tomadaMedia;Tomada média (bancada, cabeceira);1100;mm;1100;nao;;');
  });
});
