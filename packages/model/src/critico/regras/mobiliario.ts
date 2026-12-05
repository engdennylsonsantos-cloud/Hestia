import type { Regra } from '../tipos.ts';

/**
 * Regras de mobiliário (próximo lote). O resumo da planta já traz, por pavimento, `moveis` (categoria, retângulo em planta,
 * rotação, frente, ambiente) e, nas aberturas, o lado de giro, a dobradiça e a varredura da folha; o perfil traz as folgas
 * em `perfil.mobiliario`. Candidatas: folga lateral de cama, frente de armário, recuo de cadeira de jantar, frente de
 * bancada e de louça; móvel bloqueando porta, janela ou giro de porta; "mobiliabilidade" do ambiente sem móveis
 * (cama de casal + criados + circulação, sofá + distância à TV, mesa de 4/6 lugares).
 */
export const REGRAS_MOBILIARIO: Regra[] = [];
