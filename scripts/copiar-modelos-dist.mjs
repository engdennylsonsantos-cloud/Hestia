// Copia os modelos iniciais embutidos (`modelos/*.hestia.json`, fonte oficial no repositório) para `dist/modelos/`.
// Roda DEPOIS do `vite build` pelo mesmo motivo do kernel: ficam como asset ao lado do app (offline), fora do HTML único.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const origem = join(raiz, 'modelos');
const destino = join(raiz, 'apps', 'web', 'dist', 'modelos');

if (!existsSync(join(raiz, 'apps', 'web', 'dist'))) {
  console.error('[copiar-modelos] dist não existe: rode o vite antes.');
  process.exit(1);
}
if (!existsSync(origem)) {
  console.error('[copiar-modelos] pasta modelos/ ausente.');
  process.exit(1);
}
mkdirSync(destino, { recursive: true });
for (const f of readdirSync(origem).filter((n) => n.endsWith('.hestia.json'))) {
  copyFileSync(join(origem, f), join(destino, f));
  console.log(`[copiar-modelos] apps/web/dist/modelos/${f}`);
}
