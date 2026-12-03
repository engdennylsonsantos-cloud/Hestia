/**
 * r13/FP-14 — nenhuma chave `render.*.reason` órfã.
 *
 * O jargão de fase saiu do painel; as chaves `*.reason` que sobrarem no dicionário precisam ser
 * consumidas por algum componente de produção. Varre `src` (sem `editor/i18n/` e sem testes) para
 * falhar quando uma explicação de fase ficar sem uso depois da limpeza.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PT_RENDER } from '../../../editor/i18n/areas/render.ts';

const SRC = fileURLToPath(new URL('../../../', import.meta.url));

function fonteDeProducao(dir: string): string[] {
  const arquivos: string[] = [];
  for (const entrada of readdirSync(dir)) {
    const caminho = join(dir, entrada);
    if (statSync(caminho).isDirectory()) {
      if (entrada === 'i18n') continue;
      arquivos.push(...fonteDeProducao(caminho));
    } else if (/\.(ts|tsx)$/.test(entrada) && !/\.test\.(ts|tsx)$/.test(entrada)) {
      arquivos.push(caminho);
    }
  }
  return arquivos;
}

describe('r13/FP-14 — chaves render.*.reason sem uso', () => {
  it('toda chave *.reason do dicionário é lida pelo código de produção', () => {
    const fonte = fonteDeProducao(SRC)
      .map((arquivo) => readFileSync(arquivo, 'utf8'))
      .join('\n');
    const chaves = Object.keys(PT_RENDER).filter((chave) => /^render\..*\.reason$/.test(chave));
    for (const chave of chaves) {
      expect(fonte, `chave órfã: ${chave}`).toContain(chave);
    }
  });
});
