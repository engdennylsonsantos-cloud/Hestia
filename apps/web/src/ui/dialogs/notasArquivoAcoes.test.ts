import { createEmptyProject, notaDe, ProjectStore, type Project } from '@hestia/model';
import { lerNotas, serializarNotas } from '@hestia/io';
import { describe, expect, it } from 'vitest';
import { aplicarNotasLidas, resumoDaCarga } from './notasArquivoAcoes.ts';
import { editarNota, marcarConferida } from './notasProjetoEdicao.ts';

/* Arquivo de notas aplicado ao projeto (ficha M72): resumo, transação única, valor igual ao padrão, conferência não vem do arquivo. */

const loja = (): ProjectStore => new ProjectStore(createEmptyProject('t') as Project);

describe('aplicarNotasLidas', () => {
  it('salva de um projeto e carrega em outro: as 3 notas aparecem alteradas e Ctrl+Z desfaz o conjunto', () => {
    const origem = loja();
    editarNota(origem, 'altura.tomadaBaixa', 350);
    editarNota(origem, 'dn.af.ramalAparelho', 25);
    editarNota(origem, 'decl.pluvial', 1.5);
    const lido = lerNotas(serializarNotas(origem.project));
    expect(resumoDaCarga(lido)).toEqual({ notas: 3, tabelas: 0 });

    const destino = loja();
    expect(aplicarNotasLidas(destino, lido)).toEqual({ notas: 3, tabelas: 0 });
    expect(notaDe(destino.project, 'altura.tomadaBaixa')).toBe(350);
    expect(notaDe(destino.project, 'dn.af.ramalAparelho')).toBe(25);
    expect(notaDe(destino.project, 'decl.pluvial')).toBe(1.5);
    destino.undo();
    expect(destino.project.notasProjeto).toBeUndefined();
  });

  it('não marca conferido', () => {
    const destino = loja();
    aplicarNotasLidas(destino, lerNotas('{"formato":"hestia-notas","versao":1,"notas":{"altura.tomadaBaixa":350}}'));
    expect(destino.project.notasProjeto?.['altura.tomadaBaixa']?.conferidoPor).toBeUndefined();
  });

  it('valor igual ao padrão apaga a nota que o projeto tinha', () => {
    const destino = loja();
    editarNota(destino, 'altura.tomadaBaixa', 350);
    marcarConferida(destino, 'altura.tomadaAlta', 'Ana', '2026-12-08');
    aplicarNotasLidas(destino, lerNotas('{"formato":"hestia-notas","versao":1,"notas":{"altura.tomadaBaixa":300}}'));
    expect(destino.project.notasProjeto?.['altura.tomadaBaixa']).toBeUndefined();
    expect(destino.project.notasProjeto?.['altura.tomadaAlta']?.conferidoPor).toBe('Ana');
  });

  it('tabelas do arquivo entram sobre as do projeto e vão no mesmo passo', () => {
    const destino = loja();
    destino.exec({ type: 'setTabelasDimensionamento', tabelas: { quedaMaximaPct: 5 } });
    const lido = lerNotas('{"formato":"hestia-notas","versao":1,"notas":{"altura.tomadaBaixa":350},"tabelas":{"disjuntoresA":[10,20]}}');
    expect(aplicarNotasLidas(destino, lido)).toEqual({ notas: 1, tabelas: 1 });
    expect(destino.project.dimensionamentoEletrico?.tabelas).toEqual({ quedaMaximaPct: 5, disjuntoresA: [10, 20] });
    destino.undo();
    expect(destino.project.notasProjeto).toBeUndefined();
    expect(destino.project.dimensionamentoEletrico?.tabelas).toEqual({ quedaMaximaPct: 5 });
  });

  it('arquivo sem nada utilizável não muda o projeto nem cria passo de desfazer', () => {
    const destino = loja();
    const lido = lerNotas('{"formato":"hestia-notas","versao":1,"notas":{"chave.inventada":1}}');
    expect(lido.avisos).toHaveLength(1);
    expect(aplicarNotasLidas(destino, lido)).toEqual({ notas: 0, tabelas: 0 });
    expect(destino.project.notasProjeto).toBeUndefined();
  });
});
