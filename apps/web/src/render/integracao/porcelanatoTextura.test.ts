/**
 * Verificação dos mapas PBR de pisos polidos e cerâmicos (sem padrão xadrez preto/branco).
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_MATERIALS } from '@hestia/model';

const PASTA_WEBP = path.resolve(__dirname, '../../../public/texturas-basicas');

function quantisLuminancia(arquivo: string): { p05: number; p50: number; p95: number; mean: number } {
  const py = [
    'import json, sys',
    'from PIL import Image',
    'im = Image.open(sys.argv[1]).convert("L").resize((256, 256))',
    'vals = sorted(b / 255.0 for b in im.tobytes())',
    'n = len(vals)',
    'out = {"p05": vals[int(n*0.05)], "p50": vals[n//2], "p95": vals[int(n*0.95)], "mean": sum(vals)/n}',
    'print(json.dumps(out))',
  ].join('\n');
  const raw = execFileSync('python3', ['-c', py, path.join(PASTA_WEBP, arquivo)], { encoding: 'utf8' });
  return JSON.parse(raw.trim());
}

describe('Pisos polidos e cerâmicos sem padrão xadrez', () => {
  it('Tiles074 (Porcelanato Polido) é claro e uniforme, sem alternância preto/branco', () => {
    const q = quantisLuminancia('Tiles074.webp');
    expect(q.mean).toBeGreaterThan(0.85);
    expect(q.p05).toBeGreaterThan(0.80);
    expect(q.p95 - q.p05).toBeLessThan(0.15);
  });

  it('Tiles093 (Cerâmica Acetinada) é claro e uniforme, sem blocos escuros', () => {
    const q = quantisLuminancia('Tiles093.webp');
    expect(q.mean).toBeGreaterThan(0.75);
    expect(q.p05).toBeGreaterThan(0.70);
    expect(q.p95 - q.p05).toBeLessThan(0.15);
  });

  it('demais pisos polidos/minerais do catálogo mantêm mapas claros coerentes', () => {
    const pisos = ['Marble001.webp', 'Granite002A.webp'];
    for (const arq of pisos) {
      const q = quantisLuminancia(arq);
      expect(q.p05, arq).toBeGreaterThan(0.45);
    }
    const porc = DEFAULT_MATERIALS.find((m) => m.id === 'mat_porcelanato');
    expect(porc?.aparencia?.textura?.imagemId).toBe('basica:Tiles074');
  });
});
