import { useSyncExternalStore } from 'react';

/**
 * Abertura do diálogo "Localização" (ficha U1). Mini-store próprio, como o do `ImportTerrenoDialog`: o diálogo não entra no `DialogKind`
 * (estado.ts). A faixa chama `abrirLocalizacao()`; o `App` monta `<LocalizacaoDialog />`.
 *
 * A ferramenta "Definir norte na planta" (N3) fecha o diálogo, mede o ângulo e o reabre preenchido (`abrirLocalizacaoComNorte`);
 * o valor só entra no projeto quando o usuário confirma no diálogo.
 */
let aberto = false;
let nortePendente: number | null = null;
const ouvintes = new Set<() => void>();
const definir = (v: boolean): void => {
  if (aberto === v) return;
  aberto = v;
  for (const o of ouvintes) o();
};

/** O diálogo está aberto? (leitura direta, para testes e para quem não usa React). */
export const localizacaoAberta = (): boolean => aberto;

/** Ângulo medido pela ferramenta de norte (graus), ou null quando o diálogo abre sem medida pendente. */
export const nortePendenteDaLocalizacao = (): number | null => nortePendente;

/** Hook de abertura (também responde na renderização no servidor, usada pelos testes). */
export function useLocalizacaoAberta(): boolean {
  return useSyncExternalStore(
    (cb) => {
      ouvintes.add(cb);
      return () => ouvintes.delete(cb);
    },
    localizacaoAberta,
    localizacaoAberta,
  );
}

export const abrirLocalizacao = (): void => {
  nortePendente = null;
  definir(true);
};

/** Abre a Localização com o ângulo do norte medido pela planta (graus), ainda sem gravar. */
export const abrirLocalizacaoComNorte = (graus: number): void => {
  nortePendente = graus;
  definir(true);
};

export const fecharLocalizacao = (): void => {
  nortePendente = null;
  definir(false);
};
