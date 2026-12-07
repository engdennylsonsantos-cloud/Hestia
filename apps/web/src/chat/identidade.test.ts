import { describe as suite, expect, it } from 'vitest';
import { identidadeDoProjeto } from './identidade.ts';

suite('identidade do projeto no chat', () => {
  it('pasta da biblioteca tem prioridade sobre o uid', () => {
    expect(identidadeDoProjeto({ pasta: 'casa-1', uid: 'abc', geracao: 3 }, 'pg')).toEqual({ id: 'casa-1', rascunho: false });
  });

  it('sem pasta usa o uid do projeto, estável entre aberturas', () => {
    const a = identidadeDoProjeto({ pasta: null, uid: 'abc', geracao: 1 }, 'pg1');
    const b = identidadeDoProjeto({ pasta: null, uid: 'abc', geracao: 7 }, 'pg2');
    expect(a).toEqual({ id: 'abc', rascunho: false });
    expect(b.id).toBe(a.id);
  });

  it('dois projetos novos (mesmo nome) não dividem identidade', () => {
    const primeiro = identidadeDoProjeto({ pasta: null, geracao: 1 }, 'pg');
    const segundo = identidadeDoProjeto({ pasta: null, geracao: 2 }, 'pg');
    expect(primeiro.rascunho).toBe(true);
    expect(segundo.rascunho).toBe(true);
    expect(primeiro.id).not.toBe(segundo.id);
  });

  it('rascunhos de carregamentos diferentes do app também diferem', () => {
    expect(identidadeDoProjeto({ pasta: null, geracao: 1 }, 'pg1').id).not.toBe(identidadeDoProjeto({ pasta: null, geracao: 1 }, 'pg2').id);
  });
});
