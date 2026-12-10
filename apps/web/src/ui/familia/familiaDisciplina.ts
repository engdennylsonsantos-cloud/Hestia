import {
  BUILTIN_DISCIPLINES,
  DISCIPLINA_DA_CATEGORIA,
  disciplinasDoProjeto,
  isDisciplineId,
  type Familia,
  type Project,
} from '@hestia/model';

/*
 * Disciplina da família no editor (0.2.9): a lista do seletor são as cinco embutidas e, quando o editor está sobre um
 * projeto, também as disciplinas declaradas nele. `Familia.disciplina` já aceita o id de uma disciplina do projeto; o
 * campo ausente continua valendo a disciplina padrão da categoria.
 */

/** Uma opção do seletor, já com o nome que o projeto ou o catálogo embutido exibem. */
export interface OpcaoDisciplinaFamilia {
  id: string;
  nome: string;
}

/** Disciplinas oferecidas: as cinco embutidas e, com projeto, as do projeto (sem repetir as embutidas). */
export function opcoesDisciplinaDaFamilia(projeto?: Pick<Project, 'disciplines'> | null): OpcaoDisciplinaFamilia[] {
  if (projeto === undefined || projeto === null) return BUILTIN_DISCIPLINES.map((id) => ({ id, nome: id }));
  return disciplinasDoProjeto(projeto).map((d) => ({ id: d.id, nome: d.name }));
}

/** Disciplina que a família mostra: a declarada nela ou, sem ela, a padrão da categoria (família antiga). */
export function disciplinaEfetivaDaFamilia(f: Pick<Familia, 'disciplina' | 'categoria'>): string {
  return isDisciplineId(f.disciplina) ? f.disciplina : DISCIPLINA_DA_CATEGORIA[f.categoria];
}

/**
 * Grava a disciplina no rascunho da família (dentro de `useFamilia.executar`, um passo de desfazer). Texto vazio limpa o
 * campo e volta a valer a disciplina da categoria; id malformado é recusado sem alterar nada.
 */
export function definirDisciplinaDaFamilia(f: Familia, disciplina: string): string | null {
  if (typeof disciplina !== 'string') return 'Disciplina inválida.';
  if (disciplina === '') {
    delete f.disciplina;
    return null;
  }
  if (!isDisciplineId(disciplina)) return `Disciplina inválida: “${disciplina}”.`;
  f.disciplina = disciplina;
  return null;
}
