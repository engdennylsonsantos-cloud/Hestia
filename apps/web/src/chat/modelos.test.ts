import { describe as suite, expect, it } from 'vitest';
import { contarModelos, MAX_MODELOS, normalizarModelos } from './modelos.ts';

suite('catálogo de modelos', () => {
  it('aceita só id texto, remove duplicatas e ordena por id', () => {
    expect(
      normalizarModelos([
        { id: 'gpt-b', ownedBy: 'openai' },
        { id: ' gpt-a ' },
        { id: 'gpt-a' },
        { id: '' },
        { id: 42 },
        'gpt-c',
        null,
      ]),
    ).toEqual([{ id: 'gpt-a' }, { id: 'gpt-b', ownedBy: 'openai' }]);
  });

  it('limita o catálogo e o tamanho do id', () => {
    const muitos = Array.from({ length: MAX_MODELOS + 10 }, (_, i) => ({ id: `m${String(i).padStart(3, '0')}` }));
    expect(normalizarModelos(muitos)).toHaveLength(MAX_MODELOS);
    expect(normalizarModelos([{ id: 'x'.repeat(300) }])[0]?.id).toHaveLength(200);
  });

  it('conta no singular e no plural para o painel', () => {
    expect(contarModelos(0)).toBe('0 modelos');
    expect(contarModelos(1)).toBe('1 modelo');
    expect(contarModelos(12)).toBe('12 modelos');
  });
});
