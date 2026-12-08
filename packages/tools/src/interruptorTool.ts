import { ToolBase } from './base.ts';

/**
 * Ferramenta Interruptor (ficha M56): a M01 só abre o arquivo; o comando de iluminação do interruptor para a luminária
 * entra na ficha dona. Sem botão na faixa, a ferramenta ainda não é acionada pelo usuário.
 */
export class InterruptorTool extends ToolBase {
  readonly id = 'interruptor';
  readonly label = 'Interruptor';
  readonly hint = 'Interruptor: ferramenta em preparação. Esc sai.';

  protected reset(): void {
    this.items = [];
    this.inf = null;
  }

  protected busy(): boolean {
    return false;
  }
}
