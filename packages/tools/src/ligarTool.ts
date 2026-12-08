import { ToolBase } from './base.ts';

/**
 * Ferramenta Ligar (ficha M12): a M01 só abre o arquivo; o traçado com dois cliques e rota automática entra na ficha
 * dona. Sem botão na faixa, a ferramenta ainda não é acionada pelo usuário.
 */
export class LigarTool extends ToolBase {
  readonly id = 'ligar';
  readonly label = 'Ligar';
  readonly hint = 'Ligar: ferramenta em preparação. Esc sai.';

  protected reset(): void {
    this.items = [];
    this.inf = null;
  }

  protected busy(): boolean {
    return false;
  }
}
