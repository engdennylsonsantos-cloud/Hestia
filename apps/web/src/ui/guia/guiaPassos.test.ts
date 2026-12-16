import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DE_MEP029_GUIA,
  EN_MEP029_GUIA,
  ES_MEP029_GUIA,
  FR_MEP029_GUIA,
  IT_MEP029_GUIA,
  PL_MEP029_GUIA,
  PT_MEP029_GUIA,
} from '../../editor/i18n/areas/mep029-guia.ts';
import { ALVOS_ACAO, TRILHAS_GUIA } from './guiaPassos.ts';

/** O guia em texto é a fonte dos passos: o teste confere a contagem e o texto de cada item. */
const GUIA = new URL('../../../../../docs/familias-parametricas/GUIA-USO.md', import.meta.url);

function itensDoGuia(md: string, titulo: string): string[] {
  const linhas = md.split(/\r?\n/);
  const ini = linhas.findIndex((l) => l.trim() === `## ${titulo}`);
  if (ini < 0) throw new Error(`seção ausente no guia: ${titulo}`);
  const fim = linhas.findIndex((l, i) => i > ini && /^##\s/.test(l));
  const saida: string[] = [];
  for (const linha of linhas.slice(ini + 1, fim < 0 ? linhas.length : fim)) {
    const m = /^\d+\.\s+(.+)$/.exec(linha);
    if (m !== null) saida.push(m[1]!);
  }
  return saida;
}

const ALVOS_FECHADOS = [
  'aparelhoSanitario',
  'ligarTodas',
  'ligar',
  'tubo',
  'pontoEletrico',
  'quadroEletrico',
  'circuitos',
  'quadroDeCargas',
  'conferirEletrica',
  'notasProjeto',
  'preventivoPreset',
  'gradeAmbiente',
  'rotaFuga',
];

describe('M63 · dados do guia de uso', () => {
  it('tem duas trilhas com um passo por item numerado do guia', () => {
    const md = readFileSync(GUIA, 'utf8');
    const casa = itensDoGuia(md, 'Casa térrea');
    const sobrado = itensDoGuia(md, 'Sobrado');
    expect(casa).toHaveLength(28);
    expect(sobrado).toHaveLength(10);
    expect(TRILHAS_GUIA.map((t) => t.id)).toEqual(['casa_terrea', 'sobrado']);
    expect(TRILHAS_GUIA[0]!.passos).toHaveLength(casa.length);
    expect(TRILHAS_GUIA[1]!.passos).toHaveLength(sobrado.length);
    for (const trilha of TRILHAS_GUIA) {
      trilha.passos.forEach((passo, i) => {
        expect(passo.id).toBe(`${trilha.id}.${i + 1}`);
        expect(passo.chaveTitulo).toBe(`guia_${trilha.id}_${i + 1}_titulo`);
        expect(passo.chaveTexto).toBe(`guia_${trilha.id}_${i + 1}_texto`);
      });
    }
  });

  it('copia o texto de cada item do guia sem alterar', () => {
    const md = readFileSync(GUIA, 'utf8');
    const pt = PT_MEP029_GUIA as Record<string, string>;
    expect(TRILHAS_GUIA[0]!.passos.map((p) => pt[p.chaveTexto])).toEqual(itensDoGuia(md, 'Casa térrea'));
    expect(TRILHAS_GUIA[1]!.passos.map((p) => pt[p.chaveTexto])).toEqual(itensDoGuia(md, 'Sobrado'));
  });

  it('tem todas as chaves no PT, no EN e nos cinco idiomas provisórios', () => {
    const chaves = Object.keys(PT_MEP029_GUIA).sort();
    expect(chaves.length).toBeGreaterThan(76);
    const outros: Record<string, string>[] = [
      EN_MEP029_GUIA as Record<string, string>,
      ES_MEP029_GUIA as Record<string, string>,
      DE_MEP029_GUIA as Record<string, string>,
      FR_MEP029_GUIA as Record<string, string>,
      IT_MEP029_GUIA as Record<string, string>,
      PL_MEP029_GUIA as Record<string, string>,
    ];
    for (const shard of outros) expect(Object.keys(shard).sort()).toEqual(chaves);
    for (const trilha of TRILHAS_GUIA) {
      expect(PT_MEP029_GUIA[trilha.chaveTitulo as never]).toBeTypeOf('string');
      for (const passo of trilha.passos) {
        expect(PT_MEP029_GUIA[passo.chaveTitulo as never]).toBeTypeOf('string');
        expect(PT_MEP029_GUIA[passo.chaveTexto as never]).toBeTypeOf('string');
        expect(EN_MEP029_GUIA[passo.chaveTitulo as never]).toBeTypeOf('string');
        expect(EN_MEP029_GUIA[passo.chaveTexto as never]).toBeTypeOf('string');
      }
    }
  });

  it('não tem emoji nem nome de norma nos textos', () => {
    const emoji = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]|\u{FE0F}/u;
    for (const shard of [PT_MEP029_GUIA, EN_MEP029_GUIA]) {
      for (const texto of Object.values(shard)) {
        expect(texto).not.toMatch(emoji);
        expect(texto).not.toMatch(/\bnorma\b/i);
      }
    }
  });

  it('só usa alvos da lista fechada', () => {
    const permitidos = new Set(ALVOS_FECHADOS);
    const usados = new Set<string>();
    for (const trilha of TRILHAS_GUIA) {
      for (const passo of trilha.passos) {
        if (passo.acao !== undefined) usados.add(passo.acao.alvo);
      }
    }
    expect(usados.size).toBeGreaterThan(0);
    for (const alvo of usados) expect(permitidos.has(alvo)).toBe(true);
    expect([...ALVOS_ACAO].sort()).toEqual([...permitidos].sort());
  });
});
