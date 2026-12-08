import { ToolBase } from './base.ts';

/**
 * Ferramenta Rota de fuga (ficha M98): a M01 só abre o arquivo; o desenho do caminho e a medida até a saída entram na
 * ficha dona. Sem botão na faixa, a ferramenta ainda não é acionada pelo usuário.
 */
export class RotaFugaTool extends ToolBase {
  readonly id = 'rotaFuga';
  readonly label = 'Rota de fuga';
  readonly hint = 'Rota de fuga: ferramenta em preparação. Esc sai.';

  protected reset(): void {
    this.items = [];
    this.inf = null;
  }

  protected busy(): boolean {
    return false;
  }
}
