import { describe as suite, expect, it } from 'vitest';
import { criarAutoConexao, lerConexaoDaUrl, lerParametrosConexaoDaUrl, type ConexaoDaUrl } from './autoConnect.ts';

const TOKEN = 'dev-local-hestia-token';

suite('conexão vinda da URL', () => {
  it('lê token e porta só em loopback', () => {
    expect(lerConexaoDaUrl(`?agent=1&token=${TOKEN}&port=8791`, '127.0.0.1')).toEqual({ port: 8791, token: TOKEN });
    expect(lerConexaoDaUrl(`?token=${TOKEN}`, 'localhost')).toEqual({ port: 8791, token: TOKEN });
    expect(lerConexaoDaUrl(`?token=${TOKEN}`, 'hestia.example.com')).toBeNull();
    expect(lerConexaoDaUrl('?agent=1', 'localhost')).toBeNull();
    expect(lerConexaoDaUrl('?token=curto', 'localhost')).toBeNull();
  });

  it('lê porta independente de token (e ignora fora de loopback ou inválida)', () => {
    expect(lerParametrosConexaoDaUrl(`?agent=1&port=8795&token=${TOKEN}`, '127.0.0.1')).toEqual({ port: 8795, token: TOKEN });
    expect(lerParametrosConexaoDaUrl('?agent=1&port=8795', '127.0.0.1')).toEqual({ port: 8795 });
    expect(lerParametrosConexaoDaUrl('?agent=1&port=abc', '127.0.0.1')).toEqual({});
    expect(lerParametrosConexaoDaUrl(`?agent=1&port=8795&token=${TOKEN}`, 'hestia.example.com')).toEqual({});
  });

  it('porta inválida cai na padrão', () => {
    expect(lerConexaoDaUrl(`?token=${TOKEN}&port=abc`, 'localhost')).toEqual({ port: 8791, token: TOKEN });
    expect(lerConexaoDaUrl(`?token=${TOKEN}&port=80`, 'localhost')).toEqual({ port: 8791, token: TOKEN });
  });
});

suite('auto-conexão do painel', () => {
  it('conecta uma única vez, com token presente, e preenche os campos', async () => {
    const chamadas: Array<{ port: number; token: string }> = [];
    const preenchidos: ConexaoDaUrl[] = [];
    const auto = criarAutoConexao({
      conectar: async (port, token) => {
        chamadas.push({ port, token });
      },
      preencher: (alvo) => preenchidos.push(alvo),
    });

    expect(await auto('?agent=1', 'localhost')).toBeNull();
    expect(await auto(`?agent=1&token=${TOKEN}&port=8791`, '127.0.0.1')).toEqual({ port: 8791, token: TOKEN });
    expect(await auto(`?token=${TOKEN}`, '127.0.0.1')).toBeNull();
    expect(chamadas).toEqual([{ port: 8791, token: TOKEN }]);
    expect(preenchidos).toEqual([{ port: 8791, token: TOKEN }]);
  });

  it('não conecta fora de localhost nem quando já existe conexão', async () => {
    let conexoes = 0;
    const auto = criarAutoConexao({
      conectar: async () => {
        conexoes += 1;
      },
      preencher: () => undefined,
      jaConectado: () => false,
    });
    expect(await auto(`?token=${TOKEN}`, 'hestia.example.com')).toBeNull();
    expect(conexoes).toBe(0);

    const jaPronto = criarAutoConexao({
      conectar: async () => {
        conexoes += 1;
      },
      preencher: () => undefined,
      jaConectado: () => true,
    });
    expect(await jaPronto(`?token=${TOKEN}`, 'localhost')).toBeNull();
    expect(conexoes).toBe(0);
  });

  it('falha do pareamento propaga para o painel mostrar o erro normal', async () => {
    const auto = criarAutoConexao({
      conectar: async () => {
        throw new Error('Token inválido/ausente.');
      },
      preencher: () => undefined,
    });
    await expect(auto(`?token=${TOKEN}`, 'localhost')).rejects.toThrow(/Token inválido/);
    // A tentativa já foi usada: chamar de novo não repete o erro em loop.
    expect(await auto(`?token=${TOKEN}`, 'localhost')).toBeNull();
  });
});
