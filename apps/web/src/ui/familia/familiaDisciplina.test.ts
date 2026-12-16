import { FAMILIA_ARMARIO, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import {
  definirDisciplinaDaFamilia,
  disciplinaEfetivaDaFamilia,
  opcoesDisciplinaDaFamilia,
} from './familiaDisciplina.ts';
import { useFamilia } from './familiaStore.ts';

/*
 * Seletor da disciplina da família (0.2.9): as cinco embutidas sempre e, com o projeto aberto, também as disciplinas
 * declaradas nele. O campo ausente continua valendo a disciplina padrão da categoria.
 */

describe('disciplina da família no editor', () => {
  it('sem projeto oferece só as cinco embutidas, na ordem do modelo', () => {
    expect(opcoesDisciplinaDaFamilia().map((o) => o.id)).toEqual(['arquitetura', 'estrutura', 'hidrossanitario', 'eletrico', 'hvac']);
  });

  it('com projeto acrescenta as disciplinas do projeto, sem repetir embutida nem aceitar id malformado', () => {
    const projeto = {
      disciplines: [
        { id: 'piscina', name: 'Piscina' },
        { id: 'eletrico', name: 'Repetida' },
        { id: '  ', name: 'Inválida' },
      ],
    } satisfies Pick<Project, 'disciplines'>;
    const opcoes = opcoesDisciplinaDaFamilia(projeto);
    expect(opcoes).toHaveLength(6);
    expect(opcoes.slice(0, 5).map((o) => o.id)).toEqual(['arquitetura', 'estrutura', 'hidrossanitario', 'eletrico', 'hvac']);
    expect(opcoes[5]).toEqual({ id: 'piscina', nome: 'Piscina' });
  });

  it('a disciplina efetiva é a da família ou a padrão da categoria', () => {
    expect(disciplinaEfetivaDaFamilia({ ...FAMILIA_ARMARIO })).toBe('arquitetura');
    expect(disciplinaEfetivaDaFamilia({ ...FAMILIA_ARMARIO, categoria: 'tubulacao' })).toBe('hidrossanitario');
    expect(disciplinaEfetivaDaFamilia({ ...FAMILIA_ARMARIO, disciplina: 'piscina' })).toBe('piscina');
  });

  it('grava a disciplina do projeto no rascunho e limpar volta à disciplina da categoria', () => {
    const familia = structuredClone(FAMILIA_ARMARIO);
    expect(definirDisciplinaDaFamilia(familia, 'piscina')).toBeNull();
    expect(familia.disciplina).toBe('piscina');
    expect(disciplinaEfetivaDaFamilia(familia)).toBe('piscina');
    expect(definirDisciplinaDaFamilia(familia, '')).toBeNull();
    expect(familia.disciplina).toBeUndefined();
    expect(disciplinaEfetivaDaFamilia(familia)).toBe('arquitetura');
  });

  it('id malformado é recusado sem alterar a família', () => {
    const familia = structuredClone(FAMILIA_ARMARIO);
    familia.disciplina = 'eletrico';
    expect(definirDisciplinaDaFamilia(familia, ' piscina ')).toMatch(/inválida/i);
    expect(familia.disciplina).toBe('eletrico');
  });

  it('a escolha entra no histórico do editor como um passo de desfazer', () => {
    useFamilia.getState().novaFamilia(structuredClone(FAMILIA_ARMARIO));
    const estado = useFamilia.getState();
    expect(estado.executar('Mudar disciplina da família', (f) => definirDisciplinaDaFamilia(f, 'piscina'))).toBeNull();
    expect(useFamilia.getState().familia().disciplina).toBe('piscina');
    expect(useFamilia.getState().historico.rotuloDesfazer).toBe('Mudar disciplina da família');
    expect(useFamilia.getState().desfazer()).toBe(true);
    expect(useFamilia.getState().familia().disciplina).toBeUndefined();
  });
});
