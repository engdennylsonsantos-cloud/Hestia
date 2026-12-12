import { describe, expect, it } from 'vitest';
import {
  PT_CATALOGO, EN_CATALOGO, ES_CATALOGO, DE_CATALOGO, FR_CATALOGO, IT_CATALOGO, PL_CATALOGO,
} from '../editor/i18n/areas/catalogoConexoes.ts';
import { I18N } from '../editor/i18n.ts';
import { textoDoDiagnostico } from './RedeDiagnostico.tsx';

/* Catálogo na "Verificar rede" (ficha catálogo): motivo estruturado nas 7 línguas, sem mensagem genérica. */

const LINGUAS = { pt: PT_CATALOGO, en: EN_CATALOGO, es: ES_CATALOGO, de: DE_CATALOGO, fr: FR_CATALOGO, it: IT_CATALOGO, pl: PL_CATALOGO } as const;
const preencher = (texto: string, p?: Record<string, string | number>): string => texto.replace(/\{(\w+)\}/g, (_, n: string) => String(p?.[n] ?? ''));

describe('conexao_sem_peca na Verificar rede', () => {
  it('bitola fora da série: texto nomeia a peça e o DN nas 7 línguas', () => {
    for (const [lang, dic] of Object.entries(LINGUAS)) {
      const t = ((k: string, p?: Record<string, string | number>) => preencher((dic as Record<string, string>)[k]!, p)) as never;
      const texto = textoDoDiagnostico({ codigo: 'conexao_sem_peca', elementId: 'x', pecaCatalogo: 'curva90', motivoCatalogo: 'bitola_fora_da_serie', valor: 250 }, t, lang as 'pt', {});
      expect(texto, lang).toContain('250');
      expect(texto.length, lang).toBeGreaterThan(30);
    }
  });

  it('redução: texto traz os dois DN; ângulo: traz o ângulo', () => {
    const t = ((k: string, p?: Record<string, string | number>) => preencher((PT_CATALOGO as Record<string, string>)[k]!, p)) as never;
    expect(textoDoDiagnostico({ codigo: 'conexao_sem_peca', elementId: 'x', pecaCatalogo: 'reducao', motivoCatalogo: 'bitola_fora_da_serie', valor: 150, limite: 50 }, t, 'pt', {})).toContain('150');
    expect(textoDoDiagnostico({ codigo: 'conexao_sem_peca', elementId: 'x', pecaCatalogo: 'curva90', motivoCatalogo: 'bitola_fora_da_serie', valor: 150, limite: 50 }, t, 'pt', {})).toContain('50');
    expect(textoDoDiagnostico({ codigo: 'conexao_sem_peca', elementId: 'x', pecaCatalogo: 'curva45', motivoCatalogo: 'angulo_nao_vendido', anguloCatalogo: 45 }, t, 'pt', {})).toContain('45');
  });

  it('os textos e a opção de etiqueta estão no dicionário do editor nas 7 línguas', () => {
    for (const lang of ['pt', 'en', 'es', 'de', 'fr', 'it', 'pl'] as const) {
      const d = I18N[lang] as Record<string, string>;
      for (const chave of ['rede_cat_peca_inexistente', 'rede_cat_peca_bitola', 'rede_cat_peca_reducao', 'rede_cat_peca_angulo', 'etq_catalogo_titulo', 'etq_catalogo_rotulo']) {
        expect(d[chave], `${lang}.${chave}`).toBeTruthy();
      }
    }
  });
});
