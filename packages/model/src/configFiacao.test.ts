import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION, createEmptyProject, migrateProject, validateProject } from './index.ts';
import { ProjectStore } from './history.ts';

/* Ajustes da fiação (esquema 37 intocado): comando com ida e volta, validação e projeto antigo igual. */

describe('setConfigFiacao', () => {
  it('grava campo a campo, desfaz em um passo e limpa o campo ao voltar ao padrão', () => {
    const s = new ProjectStore(createEmptyProject('t'));
    expect('dimensionamentoEletrico' in s.project).toBe(false);
    s.exec({ type: 'setConfigFiacao', config: { sobraPct: 15, ocupacaoMaxPct: 33, cores: { fase: '#ff0000' } } });
    expect(s.project.dimensionamentoEletrico?.fiacao).toEqual({ sobraPct: 15, ocupacaoMaxPct: 33, cores: { fase: '#ff0000' } });
    s.undo();
    expect('dimensionamentoEletrico' in s.project).toBe(false);
    s.redo();
    s.exec({ type: 'setConfigFiacao', config: null });
    expect('dimensionamentoEletrico' in s.project).toBe(false);
  });

  it('recusa valores fora da faixa e cores inválidas em português', () => {
    const s = new ProjectStore(createEmptyProject('t'));
    expect(() => s.exec({ type: 'setConfigFiacao', config: { sobraPct: -1 } })).toThrow(/sobra da fiação/);
    expect(() => s.exec({ type: 'setConfigFiacao', config: { ocupacaoMaxPct: 0 } })).toThrow(/ocupação máxima/);
    expect(() => s.exec({ type: 'setConfigFiacao', config: { sobraPorCaixaM: 9 } })).toThrow(/sobra por caixa/);
    expect(() => s.exec({ type: 'setConfigFiacao', config: { cores: { fase: 'vermelho' } } })).toThrow(/#rrggbb/);
    expect(() => s.exec({ type: 'setConfigFiacao', config: { cores: { xis: '#000000' } as never } })).toThrow(/desconhecido/);
  });

  it('o esquema continua 37 e projeto antigo abre igual (sem o campo novo)', () => {
    expect(SCHEMA_VERSION).toBe(37);
    const p = createEmptyProject('antigo');
    const aberto = migrateProject(JSON.parse(JSON.stringify(p)));
    expect(JSON.stringify(aberto)).toBe(JSON.stringify(p));
    expect(() => validateProject(aberto)).not.toThrow();
  });

  it('projeto com a fiação configurada salva e reabre com o mesmo campo', () => {
    const s = new ProjectStore(createEmptyProject('t'));
    s.exec({ type: 'setConfigFiacao', config: { sobraPorCaixaM: 0.3 } });
    const volta = migrateProject(JSON.parse(JSON.stringify(s.project)));
    expect(volta.dimensionamentoEletrico?.fiacao).toEqual({ sobraPorCaixaM: 0.3 });
  });
});
