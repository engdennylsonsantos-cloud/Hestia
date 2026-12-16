import type { Command } from './commands.ts';
import { dependentGeometryOf, sectionViewIssue, sectionViewProjectIssues, viewNameIssue } from './sectionView.ts';
import type { Project, SectionView } from './types.ts';
import { t, type Lang } from './i18n.ts';

type ViewCommand = Extract<Command, { type: 'addView' | 'updateView' | 'deleteView' }>;

/** Aplica criar/alterar/excluir vista com validação e a cascata dos viewports da prancha. */
export function applyViewCommand(p: Project, c: ViewCommand, lang: Lang = 'pt'): void {
  switch (c.type) {
    case 'addView': {
      if (p.views.some((v) => v.id === c.view.id)) throw new Error(t(lang, 'md_cmd_view_exists'));
      // Dependente nasce sempre com a geometria da origem (o que o chamador mandou em a/b/depth é ignorado).
      const view: SectionView = c.view.dependentOf === undefined
        ? c.view
        : { ...c.view, ...dependentGeometryOf(p.views.find((v) => v.id === c.view.dependentOf) ?? c.view) };
      const issues = [sectionViewIssue(view), ...sectionViewProjectIssues(p, view), viewNameIssue(p.views, view.name)].filter((x): x is string => typeof x === 'string' && x !== '');
      if (issues.length > 0) throw new Error(issues.join(' '));
      p.views.push(view);
      break;
    }
    case 'updateView': {
      const v = p.views.find((x) => x.id === c.id);
      if (!v) throw new Error(t(lang, 'md_view_missing'));
      let next: SectionView = { ...v, ...c.patch, id: v.id };
      // O vínculo com a origem não muda por patch, e a dependente não edita a geometria: ela vem sempre da origem.
      next.dependentOf = v.dependentOf;
      if (v.dependentOf !== undefined) {
        const fonte = p.views.find((x) => x.id === v.dependentOf);
        if (!fonte) throw new Error(t(lang, 'md_view_missing'));
        next = { ...next, ...dependentGeometryOf(fonte), dependentOf: v.dependentOf };
      }
      // Editar a geometria de uma elevação automática à mão a torna manual. Quem mantém a automática (a atualização
      // derivada e "Voltar a automática") manda `auto: true` junto no patch.
      if (v.dependentOf === undefined && v.auto && !('auto' in c.patch) && (c.patch.a || c.patch.b || c.patch.depth !== undefined || 'refs' in c.patch)) delete next.auto;
      const issues = [
        sectionViewIssue(next),
        ...sectionViewProjectIssues(p, next),
        c.patch.name !== undefined ? viewNameIssue(p.views, next.name, v.id) : null,
      ].filter((x): x is string => typeof x === 'string' && x !== '');
      if (issues.length > 0) throw new Error(issues.join(' '));
      p.views = p.views.map((x) => (x.id === c.id ? next : x));
      // Mover/editar uma origem atualiza as dependentes no MESMO passo de desfazer.
      if (v.dependentOf === undefined && p.views.some((x) => x.dependentOf === v.id)) {
        const geometria = dependentGeometryOf(next);
        p.views = p.views.map((x) => (x.dependentOf === v.id ? { ...x, ...geometria } : x));
      }
      break;
    }
    case 'deleteView': {
      // Apagar a origem leva as dependentes junto (e os viewports das duas): um único passo de desfazer.
      const doomed = new Set<string>([c.id]);
      for (let mudou = true; mudou;) {
        mudou = false;
        for (const v of p.views) {
          if (v.dependentOf !== undefined && doomed.has(v.dependentOf) && !doomed.has(v.id)) {
            doomed.add(v.id);
            mudou = true;
          }
        }
      }
      p.views = p.views.filter((v) => !doomed.has(v.id));
      // A vista pode estar numa prancha: sem a origem, o viewport ficaria órfão. Sai junto no mesmo passo de desfazer.
      if (p.sheets) {
        p.sheets = p.sheets.map((s) => ({
          ...s,
          viewports: s.viewports.filter((vp) => !(vp.view.kind === 'section' && doomed.has(vp.view.sectionId))),
        }));
      }
      break;
    }
  }
}
