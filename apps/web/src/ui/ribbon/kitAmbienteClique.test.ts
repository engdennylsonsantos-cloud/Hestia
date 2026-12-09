import { KITS, type Kit } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { opcoesDaFerramentaKit } from './kitAmbiente.ts';

/* Modo "clicar no ambiente" da paleta de kits (ficha M45): as opções que a ferramenta Componente lê. */

const KIT: Kit = { id: 'kit_teste', nome: 'Kit de teste', ambiente: 'banho', larguraMinMm: 1000, profundidadeMinMm: 1000, itens: [] };

describe('opcoesDaFerramentaKit', () => {
  it('leva o kit sem religar à rede por padrão', () => {
    expect(opcoesDaFerramentaKit(KIT)).toEqual({ kitAmbienteId: 'kit_teste', kitGiros: 0, kitLigarAoAplicar: false });
  });

  it('normaliza o giro em quartos de volta (negativo e acima de três)', () => {
    expect(opcoesDaFerramentaKit(KIT, { giros: 1 }).kitGiros).toBe(1);
    expect(opcoesDaFerramentaKit(KIT, { giros: 5 }).kitGiros).toBe(1);
    expect(opcoesDaFerramentaKit(KIT, { giros: -1 }).kitGiros).toBe(3);
  });

  it('o "ligar à rede" da paleta chega como booleano', () => {
    expect(opcoesDaFerramentaKit(KIT, { ligar: true }).kitLigarAoAplicar).toBe(true);
  });

  it('usa o id de um kit real dos dados (M46)', () => {
    const real = KITS[0]!;
    expect(opcoesDaFerramentaKit(real).kitAmbienteId).toBe(real.id);
  });
});
