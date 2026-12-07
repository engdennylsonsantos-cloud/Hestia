import { describe, expect, it } from 'vitest';
import { extremosDasEscadas, PERFIL_PADRAO, type Command } from '@hestia/model';
import { analisarProjetoResolvido, plantaDoProjeto } from './critico.ts';
import { casaDoGerador, GERADORES, geradoresCritico, type Gerador } from './fixtureCriticoGeradores.ts';
import { montar, parede } from './fixtureCriticoRuim.ts';

const casa = (g: Gerador, extras: Command[] = []) => {
  const c: Command[] = [];
  casaDoGerador(c, g, 0);
  return montar([...c, ...extras], g);
};

describe('crítico: escadas de todos os geradores', () => {
  for (const g of GERADORES) {
    describe(g, () => {
      it('tem pé no térreo e chegada no sobrado, com direção unitária e linha do espelho', () => {
        const ext = extremosDasEscadas(plantaDoProjeto(casa(g)));
        const pe = ext.find((x) => x.nome === 'pe');
        const ch = ext.find((x) => x.nome === 'chegada');
        expect(pe?.pavimento.id).toBe('lv_0');
        expect(ch?.pavimento.id).toBe('lv_1');
        for (const x of [pe!, ch!]) {
          expect(Math.hypot(x.ponta.fora.x, x.ponta.fora.y)).toBeCloseTo(1, 6);
          expect(Math.hypot(x.ponta.risca[0].x - x.ponta.risca[1].x, x.ponta.risca[0].y - x.ponta.risca[1].y)).toBeGreaterThan(0.3);
        }
        expect(ext.find((x) => x.nome === 'pe')!.escada.contorno.length).toBeGreaterThan(0);
      });

      it('casa sem nada perto: nenhuma regra de chegada de escada dispara', () => {
        const r = analisarProjetoResolvido(casa(g), PERFIL_PADRAO);
        expect(r.problemas.filter((p) => ['vert.escada_patamar', 'vert.porta_frente_escada', 'vert.porta_arco_escada', 'vert.porta_junto_escada'].includes(p.regraId)), JSON.stringify(r.problemas.map((p) => p.mensagem))).toHaveLength(0);
      });

      it('parede a 0,3 m do pé e da chegada: patamar grave nos dois pavimentos', () => {
        const base = extremosDasEscadas(plantaDoProjeto(casa(g)));
        const parBarra = (lv: string, id: string, x: { ponto: { x: number; y: number }; fora: { x: number; y: number } }) => {
          const c = { x: x.ponto.x + x.fora.x * 0.3, y: x.ponto.y + x.fora.y * 0.3 };
          const p = { x: -x.fora.y, y: x.fora.x };
          return parede(id, lv, [c.x + p.x * 1.5, c.y + p.y * 1.5], [c.x - p.x * 1.5, c.y - p.y * 1.5]);
        };
        const proj = casa(g, [parBarra('lv_0', 'bP', base.find((x) => x.nome === 'pe')!.ponta), parBarra('lv_1', 'bC', base.find((x) => x.nome === 'chegada')!.ponta)]);
        const r = analisarProjetoResolvido(proj, PERFIL_PADRAO);
        const pat = r.problemas.filter((p) => p.regraId === 'vert.escada_patamar');
        expect(pat.map((p) => p.pavimentoId).sort()).toEqual(['lv_0', 'lv_1']);
        expect(pat.every((p) => p.nivel === 'grave')).toBe(true);
        expect(pat[0]!.sugestaoEstruturada?.acao).toBe('afastar_obstaculo');
      });
    });
  }

  it('os seis geradores formam um projeto só, com seis escadas', () => {
    const p = geradoresCritico();
    for (const g of GERADORES) expect(p.elements[`ES-${g}`], g).toBeDefined();
    const planta = plantaDoProjeto(p);
    expect(planta.pavimentos[0]!.escadas.map((e) => e.id).sort()).toEqual(GERADORES.map((g) => `ES-${g}`).sort());
  });
});
