import { describe, expect, it } from 'vitest';
import { chatStrings } from './i18n.ts';

describe('chat i18n (pt, en, es)', () => {
  const langs = ['pt', 'en', 'es'] as const;

  it('tem todas as chaves preenchidas em pt, en e es', () => {
    const base = Object.keys(chatStrings('pt')).sort();
    for (const lang of langs) {
      const dict = chatStrings(lang);
      expect(Object.keys(dict).sort()).toEqual(base);
      for (const k of base) {
        const val = dict[k as keyof typeof dict];
        if (typeof val === 'string') {
          expect(val.trim().length, `${lang}.${k}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it('formata funções de tradução sem textos vazios', () => {
    for (const lang of langs) {
      const s = chatStrings(lang);
      expect(s.configuredStatus('gpt-4o')).toContain('gpt-4o');
      expect(s.providerHost('api.openai.com')).toContain('api.openai.com');
      expect(s.batchesApplied(1)).toBeTruthy();
      expect(s.batchesApplied(3)).toContain('3');
      expect(s.keySavedKeyring('OpenAI')).toContain('OpenAI');
      expect(s.missingKeyForModels('OpenAI', true)).toContain('OpenAI');
      expect(s.moreModels(12)).toContain('12');
    }
    expect(chatStrings('pt').newSessionButton).toBe('Nova conversa');
    expect(chatStrings('en').newSessionButton).toBe('New conversation');
    expect(chatStrings('es').newSessionButton).toBe('Nueva conversación');
  });

  it('cai para inglês em idiomas não listados', () => {
    expect(chatStrings('de')).toEqual(chatStrings('en'));
  });
});
