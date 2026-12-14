import { describe, expect, it } from 'vitest';
import { mesmoBotao, type Face } from './parts.tsx';

/*
 * Auditoria de desempenho da interação (lag-ui): a faixa redesenhava os ~70 botões (com ícones) a cada seleção ou edição. O botão
 * agora é memorizado pela aparência: só refaz quando algum campo visível da face muda.
 */
const clique = (): void => undefined;
const face = (extra: Partial<Face> = {}): Face => ({ icon: 'wall', label: 'Parede', title: 'Parede (WA)', on: false, soon: false, disabled: false, onClick: clique, ...extra });

describe('mesmoBotao', () => {
  it('faces iguais (mesmo clique estável) não redesenham, mesmo sendo objetos novos', () => {
    expect(mesmoBotao({ f: face(), size: 'large' }, { f: face(), size: 'large' })).toBe(true);
  });

  it('muda o que o usuário vê: redesenha', () => {
    const base = { f: face(), size: 'large' as const };
    for (const extra of [{ on: true }, { disabled: true }, { soon: true }, { label: 'Porta' }, { title: 'Porta' }, { icon: 'door' }] as Array<Partial<Face>>) {
      expect(mesmoBotao(base, { f: face(extra), size: 'large' }), JSON.stringify(extra)).toBe(false);
    }
  });

  it('muda o tamanho, a seta ou o clique: redesenha', () => {
    const base = { f: face(), size: 'large' as const };
    expect(mesmoBotao(base, { f: face(), size: 'small' })).toBe(false);
    expect(mesmoBotao(base, { f: face(), size: 'large', arrow: true })).toBe(false);
    expect(mesmoBotao(base, { f: face({ onClick: () => undefined }), size: 'large' })).toBe(false);
  });
});
