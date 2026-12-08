import { ToolBase } from './base.ts';

/**
 * Ferramenta Bandeja (ficha M53): a M01 só abre o arquivo; o traçado de eletrocalha com curvas e derivações entra na
 * ficha dona. Sem botão na faixa, a ferramenta ainda não é acionada pelo usuário.
 */
export class BandejaTool extends ToolBase {
  readonly id = 'bandeja';
  readonly label = 'Bandeja';
  readonly hint = 'Bandeja: ferramenta em preparação. Esc sai.';

  protected reset(): void {
    this.items = [];
    this.inf = null;
  }

  protected busy(): boolean {
    return false;
  }
}
