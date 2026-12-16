import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Grava o IFC de um teste wasm em `IFC_DUMP_DIR` (se definida), para passá-lo nas regras normativas do IFC
 * (`python3 scripts/ifc-quality/bsi-rules.py $IFC_DUMP_DIR/*.ifc`). Sem a variável, não faz nada.
 */
export function dumpIfc(nome: string, texto: string): void {
  const dir = process.env.IFC_DUMP_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${nome}.ifc`), texto);
}
