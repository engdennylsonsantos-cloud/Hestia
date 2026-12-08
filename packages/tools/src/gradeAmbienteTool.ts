import { ToolBase } from './base.ts';

/**
 * Ferramenta Grade no ambiente (ficha M96): a M01 só abre o arquivo; a grade de chuveiros automáticos acionada pelo
 * usuário entra na ficha dona. Sem botão na faixa, a ferramenta ainda não é acionada pelo usuário.
 */
export class GradeAmbienteTool extends ToolBase {
  readonly id = 'gradeAmbiente';
  readonly label = 'Grade no ambiente';
  readonly hint = 'Grade no ambiente: ferramenta em preparação. Esc sai.';

  protected reset(): void {
    this.items = [];
    this.inf = null;
  }

  protected busy(): boolean {
    return false;
  }
}
