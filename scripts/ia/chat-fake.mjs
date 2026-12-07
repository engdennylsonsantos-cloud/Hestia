#!/usr/bin/env node
// Provedor OpenAI-compatible FALSO, só para testar o chat no localhost (docs/ia/TESTE-LOCAL.md).
// Responde /v1/chat/completions com SSE e devolve o texto do usuário, sem rede externa.
// Uso: node scripts/ia/chat-fake.mjs   (escuta em 127.0.0.1:8792)
// No bridge: HESTIA_CHAT_BASE_URL=http://127.0.0.1:8792/v1 HESTIA_CHAT_MODEL=fake-local HESTIA_CHAT_API_KEY=fake

import http from 'node:http';

const PORTA = Number(process.env.HESTIA_FAKE_CHAT_PORT ?? 8792);
const MAX = 2_000;

function textoDoCorpo(corpo) {
  try {
    const dados = JSON.parse(corpo);
    const mensagens = Array.isArray(dados.messages) ? dados.messages : [];
    const ultima = [...mensagens].reverse().find((m) => m && m.role === 'user');
    const bruto = typeof ultima?.content === 'string' ? ultima.content : '';
    return bruto.slice(0, MAX);
  } catch {
    return '';
  }
}

const servidor = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url?.endsWith('/models')) {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        data: [
          { id: 'fake-local', owned_by: 'fake' },
          { id: 'fake-pro', owned_by: 'fake' },
          { id: 'llama3.2', owned_by: 'local' },
        ],
      }),
    );
    return;
  }
  if (req.method !== 'POST' || !req.url?.endsWith('/chat/completions')) {
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'use POST /v1/chat/completions' } }));
    return;
  }
  let corpo = '';
  req.setEncoding('utf8');
  req.on('data', (pedaco) => {
    corpo += pedaco;
    if (corpo.length > 1_000_000) req.destroy();
  });
  req.on('end', () => {
    const pergunta = textoDoCorpo(corpo);
    process.stderr.write(`[chat-fake] pedido: ${pergunta.slice(0, 80)}\n`);
    const partes = [
      'Olá! Sou o modelo FALSO de teste local. ',
      pergunta ? `Você disse: "${pergunta}". ` : '',
      'O streaming, o histórico e o exportar estão funcionando. ',
      'Para respostas reais, reinicie o bridge com HESTIA_CHAT_* apontando para o seu provedor.',
    ].filter(Boolean);
    res.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });
    let i = 0;
    const timer = setInterval(() => {
      if (i < partes.length) {
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: partes[i] } }] })}\n\n`);
        i += 1;
        return;
      }
      res.write('data: [DONE]\n\n');
      clearInterval(timer);
      res.end();
    }, 70);
    res.on('close', () => clearInterval(timer));
  });
});

servidor.listen(PORTA, '127.0.0.1', () => {
  process.stderr.write(`[chat-fake] http://127.0.0.1:${PORTA}/v1/chat/completions\n`);
});
