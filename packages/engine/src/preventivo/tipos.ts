import type { Id } from '@hestia/model';

/*
 * Tipos comuns do PREVENTIVO de incêndio (fichas M94 a M98). O programa CONFERE o que o usuário coloca; nunca escolhe onde ficam
 * os equipamentos. Só códigos e números (sem texto); a interface traduz.
 */

/** Um aviso de conferência do preventivo. `valor` e `limite` na unidade do código (mm, % ou contagem; ver cada verificador). */
export interface AvisoPreventivo {
  codigo: string;
  elementId?: Id;
  nivelId: Id;
  valor?: number;
  limite?: number;
  /** Ambientes envolvidos (ex.: os sem cobertura), pelo id do ambiente. */
  ambientes?: Id[];
  /** Rota de fuga a que o aviso se refere (M98); a rota não é elemento do modelo, por isso o "Ir para" usa este id. */
  rotaId?: Id;
}
