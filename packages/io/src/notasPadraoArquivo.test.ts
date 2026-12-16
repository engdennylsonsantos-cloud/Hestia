import { createEmptyProject, NOTAS_PADRAO, tabelasDoProjeto, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { ErroArquivoNotas, FORMATO_NOTAS, lerNotas, serializarNotas, VERSAO_NOTAS } from './notasPadraoArquivo.ts';

/* Arquivo de notas do escritório (ficha M72): ida e volta, chave desconhecida, valor inválido, versão maior, arquivo vazio e tabelas. */

const projeto = (extra: Partial<Project> = {}): Project => ({ ...createEmptyProject('t'), ...extra });
const arquivo = (corpo: Record<string, unknown>): string => JSON.stringify({ formato: FORMATO_NOTAS, versao: VERSAO_NOTAS, ...corpo });

describe('serializarNotas', () => {
  it('projeto sem nada grava só o cabeçalho e notas vazias', () => {
    const j = JSON.parse(serializarNotas(projeto()));
    expect(j).toEqual({ formato: 'hestia-notas', versao: 1, notas: {} });
  });

  it('grava só as notas que diferem do padrão, sem conferência, e as tabelas editadas', () => {
    const p = projeto({
      notasProjeto: {
        'altura.tomadaBaixa': { valor: 350, conferidoPor: 'Ana', conferidoEm: '2026-12-08' },
        'altura.tomadaAlta': { valor: 1700 },
      },
      dimensionamentoEletrico: { tabelas: { quedaMaximaPct: 5 } },
    });
    const texto = serializarNotas(p);
    expect(texto).not.toContain('Ana');
    expect(JSON.parse(texto)).toEqual({ formato: 'hestia-notas', versao: 1, notas: { 'altura.tomadaBaixa': 350 }, tabelas: { quedaMaximaPct: 5 } });
  });

  it('ignora chave de nota que não existe mais', () => {
    expect(JSON.parse(serializarNotas(projeto({ notasProjeto: { 'nao.existe': { valor: 1 } } }))).notas).toEqual({});
  });
});

describe('lerNotas', () => {
  it('ida e volta', () => {
    const p = projeto({ notasProjeto: { 'altura.tomadaBaixa': { valor: 350 }, 'dn.af.ramalAparelho': { valor: 25 } }, dimensionamentoEletrico: { tabelas: { disjuntoresA: [10, 20, 32] } } });
    const lido = lerNotas(serializarNotas(p));
    expect(lido.notas).toEqual({ 'altura.tomadaBaixa': 350, 'dn.af.ramalAparelho': 25 });
    expect(lido.tabelas).toEqual({ disjuntoresA: [10, 20, 32] });
    expect(lido.avisos).toEqual([]);
  });

  it('chave desconhecida é ignorada e listada; o resto vale', () => {
    const lido = lerNotas(arquivo({ notas: { 'altura.tomadaBaixa': 350, 'chave.inventada': 5 } }));
    expect(lido.notas).toEqual({ 'altura.tomadaBaixa': 350 });
    expect(lido.avisos).toHaveLength(1);
    expect(lido.avisos[0]).toContain('chave.inventada');
  });

  it('valor inválido (texto, negativo, nulo, infinito) é ignorado e listado', () => {
    const lido = lerNotas(arquivo({ notas: { 'altura.tomadaBaixa': 'abc', 'altura.tomadaAlta': -5, 'altura.interruptor': null, 'altura.arandela': 1900 } }));
    expect(lido.notas).toEqual({ 'altura.arandela': 1900 });
    expect(lido.avisos).toHaveLength(3);
  });

  it('versão maior, formato de outro programa, não-JSON e arquivo vazio são recusados com mensagem', () => {
    expect(() => lerNotas(JSON.stringify({ formato: FORMATO_NOTAS, versao: 2, notas: {} }))).toThrow(ErroArquivoNotas);
    expect(() => lerNotas(JSON.stringify({ formato: 'outro', versao: 1, notas: {} }))).toThrow(/não é um arquivo de notas/);
    expect(() => lerNotas('isto não é json')).toThrow(/JSON válido/);
    expect(() => lerNotas('   ')).toThrow(/vazio/);
    expect(() => lerNotas('[1,2]')).toThrow(ErroArquivoNotas);
    expect(() => lerNotas(JSON.stringify({ formato: FORMATO_NOTAS, notas: {} }))).toThrow(/versão/);
  });

  it('arquivo sem a lista de notas é aceito (só tabelas)', () => {
    const lido = lerNotas(arquivo({ tabelas: { quedaMaximaPct: 3 } }));
    expect(lido.notas).toEqual({});
    expect(lido.tabelas).toEqual({ quedaMaximaPct: 3 });
  });

  it('tabela com forma errada ou reprovada pela validação é ignorada com aviso', () => {
    const padrao = tabelasDoProjeto({});
    const lido = lerNotas(arquivo({ tabelas: { quedaMaximaPct: 0, resistividade: 'x', disjuntoresA: [20, 10], fatorTemperatura: 0.9, secaoMinimaPorTipo: { iluminacao: 1.5 }, inventada: [1] } }));
    expect(lido.tabelas).toEqual({ fatorTemperatura: 0.9 });
    expect(lido.avisos.length).toBeGreaterThanOrEqual(5);
    expect(lido.avisos.some((a) => a.includes('inventada'))).toBe(true);
    expect(padrao.quedaMaximaPct).toBe(4);
  });

  it('tabela completa aceita e copiada sem propriedades extras', () => {
    const padrao = tabelasDoProjeto({});
    const entrada = { ...padrao, correntePorSecao: padrao.correntePorSecao.map((l) => ({ ...l, extra: 'x' })) };
    const lido = lerNotas(arquivo({ tabelas: entrada }));
    expect(lido.tabelas?.correntePorSecao).toEqual(padrao.correntePorSecao);
    expect(lido.tabelas?.secaoMinimaPorTipo).toEqual(padrao.secaoMinimaPorTipo);
  });

  it('a chave `__proto__` não polui nada', () => {
    const lido = lerNotas('{"formato":"hestia-notas","versao":1,"notas":{"__proto__":{"x":1},"altura.tomadaBaixa":320}}');
    expect(lido.notas).toEqual({ 'altura.tomadaBaixa': 320 });
    expect(({} as Record<string, unknown>).x).toBeUndefined();
    expect(NOTAS_PADRAO.length).toBeGreaterThan(0);
  });
});
