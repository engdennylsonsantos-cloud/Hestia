import { ToolBase } from './base.ts';

/**
 * Ferramenta Peça em linha (ficha M15): a M01 só abre o arquivo; registro, válvula e ralo no meio do tubo entram na
 * ficha dona. Sem botão na faixa, a ferramenta ainda não é acionada pelo usuário.
 */
export class PecaLinhaTool extends ToolBase {
  readonly id = 'pecaLinha';
  readonly label = 'Peça em linha';
  readonly hint = 'Peça em linha: ferramenta em preparação. Esc sai.';

  protected reset(): void {
    this.items = [];
    this.inf = null;
  }

  protected busy(): boolean {
    return false;
  }
}
