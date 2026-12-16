import { GerenciadorKernelV2, type ExportsAbi2, type InstanciaAbi2 } from '@hestia/geom';
import { definirGerenciadorDoKernel, gerenciadorDoKernel } from './kernelDespacho.ts';

/**
 * Caminho headless/Node (pranchas e PDF fora do navegador): carrega o mesmo wasm do app em sincronia, uma vez, e
 * instala o gerenciador do kernel para os serviços que desenham no motor (terreno cortado, guarda-corpo, etc.).
 * No navegador não faz nada (`process` não existe); lá quem carrega é o boot do app (`iniciarDespachoKernel`).
 * Falha em silêncio (retorna false) quando o wasm não está disponível: o desenho segue sem o que depende do kernel.
 */
let tentado = false;

export function prepararKernelEmNode(): boolean {
  if (gerenciadorDoKernel()?.ligado) return true;
  if (tentado) return false;
  const proc = (globalThis as {
    process?: { versions?: { node?: string }; env?: Record<string, string | undefined>; getBuiltinModule?: (id: string) => unknown };
  }).process;
  if (!proc?.versions?.node || typeof proc.getBuiltinModule !== 'function') return false;
  tentado = true;
  try {
    const fs = proc.getBuiltinModule('node:fs') as { readFileSync: (p: string) => Uint8Array };
    const path = proc.getBuiltinModule('node:path') as { dirname: (p: string) => string; resolve: (...p: string[]) => string };
    const url = proc.getBuiltinModule('node:url') as { fileURLToPath: (u: string) => string };
    const envPath = proc.env?.KERNEL_WASM_PATH;
    const dir = path.dirname(url.fileURLToPath(import.meta.url));
    const bytes = fs.readFileSync(envPath && envPath.length > 0 ? envPath : path.resolve(dir, '../../geom/assets/geom_wasm.wasm'));
    const modulo = new WebAssembly.Module(bytes as unknown as BufferSource);
    const ger = GerenciadorKernelV2.criar({
      criarInstancia: (): InstanciaAbi2 => {
        const inst = new WebAssembly.Instance(modulo, {});
        const memory = inst.exports.memory;
        if (!(memory instanceof WebAssembly.Memory)) throw new Error('wasm sem memória');
        return { exports: inst.exports as unknown as ExportsAbi2, memory };
      },
    });
    definirGerenciadorDoKernel(ger);
    return ger.ligado;
  } catch {
    return false;
  }
}
