import { describe, expect, it } from 'vitest';
import type { Familia } from '../tipos.ts';
import { APARELHOS_COZINHA_SERVICO } from './aparelhosCozinhaServico.ts';
import { APARELHOS_BANHO } from './aparelhosBanho.ts';
import { RESERVATORIO_PRUMADAS } from './reservatorioPrumadas.ts';
import { EQUIPAMENTOS_HIDRO } from './equipamentosHidro.ts';
import { PECAS_EM_LINHA } from './pecasEmLinha.ts';
import { TUBULACAO_VENTILACAO } from './tuboVentilacao.ts';
import { TUBULACAO_PLUVIAL } from './tuboPluvial.ts';
import { TUBULACAO_AGUA_QUENTE } from './tuboAguaQuente.ts';
import { TUBULACAO_GAS } from './tuboGas.ts';
import { TUBULACAO_INCENDIO } from './tuboIncendio.ts';
import { PONTOS_ELETRICOS } from './pontosEletricos.ts';
import { INCENDIO_EXTINTORES } from './incendioExtintores.ts';
import { INCENDIO_HIDRANTES } from './incendioHidrantes.ts';
import { INCENDIO_DETECCAO } from './incendioDeteccao.ts';
import { INCENDIO_SINALIZACAO } from './incendioSinalizacao.ts';
import { BIBLIOTECA_MEP } from './index.ts';

/*
 * Ficha M01: as listas de famílias que as outras fichas da 0.2.9 preenchem nascem vazias e registradas na BIBLIOTECA_MEP.
 * Este teste só garante o contêiner (existe, é array) e que o registro continua sem id repetido; as famílias de cada
 * lista são conferidas pelo teste da própria ficha.
 */

const LISTAS: Record<string, readonly Familia[]> = {
  APARELHOS_COZINHA_SERVICO,
  APARELHOS_BANHO,
  RESERVATORIO_PRUMADAS,
  EQUIPAMENTOS_HIDRO,
  PECAS_EM_LINHA,
  TUBULACAO_VENTILACAO,
  TUBULACAO_PLUVIAL,
  TUBULACAO_AGUA_QUENTE,
  TUBULACAO_GAS,
  TUBULACAO_INCENDIO,
  PONTOS_ELETRICOS,
  INCENDIO_EXTINTORES,
  INCENDIO_HIDRANTES,
  INCENDIO_DETECCAO,
  INCENDIO_SINALIZACAO,
};

describe('esqueleto da 0.2.9 (ficha M01)', () => {
  for (const [nome, lista] of Object.entries(LISTAS)) {
    it(`${nome} existe e é uma lista de famílias`, () => {
      expect(Array.isArray(lista)).toBe(true);
    });
  }

  it('todos os ids da BIBLIOTECA_MEP continuam únicos', () => {
    const ids = BIBLIOTECA_MEP.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
