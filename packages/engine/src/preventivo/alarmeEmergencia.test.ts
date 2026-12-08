import type { Project, ProjectStore } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { distanciaAPe, distanciasAPartirDe } from './caminhamento.ts';
import { verificarAlarme } from './alarmeEmergencia.ts';
import { casaDeTresComodos, comComponentes, componenteDeTeste, familiaPlacaTeste } from './fixturePreventivo.ts';

/* Ficha M97: cada código, a mudança por nota, a ausência de saída e alarme_sem_circuito. Casa 10 x 8 m; saída na parede oeste (y = 4). */

const FAM = ['fam_inc_detector_fumaca', 'fam_inc_acionador_manual', 'fam_inc_avisador_sonoro', 'fam_inc_central_alarme', 'fam_inc_bloco_emergencia'];
const ACI = 'fam_inc_acionador_manual';
const BLO = 'fam_inc_bloco_emergencia';
const casa = (comSaida = true, portas = false): ProjectStore => {
  const s = casaDeTresComodos({ ...(portas ? { portaDivisoriaY: 3, portaLesteX: 7 } : {}), familias: FAM.map((f) => familiaPlacaTeste(f)) });
  if (comSaida) {
    s.exec({ type: 'addOpening', opening: { id: 'saida', kind: 'door', typeId: 'ot_p90', hostId: 'ext_0', offset: 4, flipHand: false, flipFacing: false, sillOverride: null, mark: '' } });
    s.exec({ type: 'addRotaFuga', rota: { id: 'rf1', nivelId: 'lv_0', nome: 'R', pontos: [[4500, 7000], [0, 4000]], saidaId: 'saida' } });
  }
  return s;
};
const cod = (p: Project): string[] => verificarAlarme(p, 'lv_0').map((a) => a.codigo);
const comNotas = (p: Project, n: Record<string, number>): Project => ({ ...p, notasProjeto: Object.fromEntries(Object.entries(n).map(([k, valor]) => [k, { valor }])) });

describe('distanciaAPe', () => {
  it('ponto sobre a parede usa a célula andável mais próxima', () => {
    const g = distanciasAPartirDe(casa().project, 'lv_0', [[1, 4]]);
    expect(distanciaAPe(g, 0.02, 4)).toBeLessThan(1500);
    expect(distanciaAPe(g, -50, -50)).toBe(Infinity);
  });
});

describe('verificarAlarme', () => {
  it('sem nenhum dispositivo do preventivo, nada a avisar', () => {
    expect(verificarAlarme(casa().project, 'lv_0')).toEqual([]);
  });

  it('sem_central: acionador sem central avisa; com central, não', () => {
    const sem = comComponentes(casa(), [componenteDeTeste('a1', ACI, 1, 4)]);
    expect(cod(sem)).toContain('sem_central');
    const com = comComponentes(casa(), [componenteDeTeste('a1', ACI, 1, 4), componenteDeTeste('c1', 'fam_inc_central_alarme', 1, 6)]);
    expect(cod(com)).not.toContain('sem_central');
  });

  it('acionador_longe_da_saida: longe avisa, a nota maior resolve, e perto não avisa', () => {
    const longe = comComponentes(casa(), [componenteDeTeste('a1', ACI, 4.8, 7)]);
    const a = verificarAlarme(longe, 'lv_0').find((x) => x.codigo === 'acionador_longe_da_saida');
    expect(a?.limite).toBe(5000);
    expect(a?.valor).toBeGreaterThan(5000);
    expect(cod(comNotas(longe, { 'incendio.acionador.distanciaSaida': 15000 }))).not.toContain('acionador_longe_da_saida');
    const perto = comComponentes(casa(), [componenteDeTeste('a1', ACI, 1, 4)]);
    expect(cod(perto)).not.toContain('acionador_longe_da_saida');
  });

  it('acionador em outro ambiente sem porta: sem caminho, aviso sem valor', () => {
    const p = comComponentes(casa(true, false), [componenteDeTeste('a1', ACI, 7.5, 2)]);
    const a = verificarAlarme(p, 'lv_0').find((x) => x.codigo === 'acionador_longe_da_saida');
    expect(a).toBeDefined();
    expect(a!.valor).toBeUndefined();
  });

  it('sem saída marcada: aviso informativo e nenhum de distância', () => {
    const p = comComponentes(casa(false), [componenteDeTeste('a1', ACI, 4.8, 7)]);
    expect(cod(p)).toContain('sem_saida_marcada');
    expect(cod(p)).not.toContain('acionador_longe_da_saida');
  });

  it('bloco_emergencia_afastado: dois blocos a 8 m com limite menor; um aviso só por par', () => {
    const p = comNotas(comComponentes(casa(), [componenteDeTeste('b1', BLO, 1, 1), componenteDeTeste('b2', BLO, 4.5, 8.2 - 1)]), { 'incendio.emergencia.distanciaMax': 5000 });
    const lista = verificarAlarme(p, 'lv_0').filter((x) => x.codigo === 'bloco_emergencia_afastado');
    expect(lista).toHaveLength(1);
    expect(lista[0]!.limite).toBe(5000);
    expect(lista[0]!.valor).toBeGreaterThan(5000);
    expect(cod(comComponentes(casa(), [componenteDeTeste('b1', BLO, 1, 1), componenteDeTeste('b2', BLO, 4.5, 7)]))).not.toContain('bloco_emergencia_afastado');
  });

  it('ambiente_sem_emergencia: a rota passa pela sala oeste e ela não tem bloco', () => {
    const sem = comComponentes(casa(), [componenteDeTeste('b1', BLO, 7.5, 2)]);
    expect(verificarAlarme(sem, 'lv_0').find((x) => x.codigo === 'ambiente_sem_emergencia')?.ambientes).toEqual(['r_oeste']);
    const com = comComponentes(casa(), [componenteDeTeste('b1', BLO, 2.5, 4)]);
    expect(cod(com)).not.toContain('ambiente_sem_emergencia');
  });

  it('alarme_sem_circuito: some quando o dispositivo entra num circuito de alarme; circuito de outro tipo não vale', () => {
    const s = casa();
    const p0 = comComponentes(s, [componenteDeTeste('a1', ACI, 1, 4)]);
    expect(verificarAlarme(p0, 'lv_0').find((x) => x.codigo === 'alarme_sem_circuito')?.elementId).toBe('a1');
    s.exec({ type: 'addCircuitoEletrico', circuito: { id: 'c1', nome: 'C1', tipo: 'alarme', tensao: 127, cor: '#d9480f', pontos: [{ componenteId: 'a1', potenciaVA: 0 }] } });
    expect(cod(s.project)).not.toContain('alarme_sem_circuito');
    const t = casa();
    comComponentes(t, [componenteDeTeste('a1', ACI, 1, 4)]);
    t.exec({ type: 'addCircuitoEletrico', circuito: { id: 'c1', nome: 'C1', tipo: 'iluminacao', tensao: 127, cor: '#d9480f', pontos: [{ componenteId: 'a1', potenciaVA: 100 }] } });
    expect(cod(t.project)).toContain('alarme_sem_circuito');
  });

  it('não lança em nível inexistente', () => {
    expect(verificarAlarme(casa().project, 'nao_existe')).toEqual([]);
  });
});
