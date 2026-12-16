/**
 * Exemplo mínimo de agente contra o MOCK do contrato (nenhum app aberto, nenhuma porta real).
 *
 * Rodar:  npx vite-node sdk/actions/exemplo-agente.ts
 *
 * Mostra o ciclo completo: abrir sessão → descrever a ação → executar (`run` produz comandos) → ensaiar com
 * `dryRun` (prévia obrigatória) → aplicar (atômico, um passo de desfazer) → desfazer → capturar → contribuir uma
 * ação nova e validá-la. Cada número de comentário é uma linha do guia (docs/ia/09-guia-do-autor.md §4).
 */

import { abrirSessao, createActionRegistry, createMockHost, type ActionDef } from './index.ts';
import { validarDefinicao } from './validar.ts';

// 1) Host de mentira e sessão própria. `abrirSessao` devolve o id e o `ActionContext` pronto.
const host = createMockHost();
const { id: sessao, ctx } = abrirSessao(host, { name: 'exemplo', agent: 'sdk' });
console.log('sessão:', sessao, '— rev inicial:', ctx.rev);

// 2) Descoberta: o catálogo diz o quê, com quais parâmetros e que permissão cada ação exige.
const nivel = host.registry.describe('nivel.criar');
console.log('nivel.criar exige', nivel?.permission, '— parâmetros:', JSON.stringify(nivel?.params?.required));

// 3) Executar NÃO aplica: `run` valida os parâmetros e devolve comandos.
const saida = await host.registry.run('nivel.criar', { name: 'Cobertura', elevation: 6 }, ctx);
console.log('run devolveu ids:', saida.result, 'e', (saida.commands ?? []).length, 'comando(s)');

// 4) Prévia obrigatória: `dryRun` ensaia contra o `baseRev` visto e não grava.
const ensaio = host.apply(sessao, 'criar nível', saida.commands ?? [], { dryRun: true, baseRev: ctx.rev });
console.log('ensaio:', JSON.stringify(ensaio));

// 5) Aplicar: atômico, um passo de desfazer, `rev` sobe. Depois, um segundo lote usa o contexto novo.
const aplicado = host.apply(sessao, 'criar nível', saida.commands ?? [], { baseRev: ctx.rev });
console.log('aplicado:', JSON.stringify(aplicado));

const ctx2 = host.context(sessao);                 // `rev` atualizado: a base do lote seguinte
const parede = await host.registry.run('parede.criar', { a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }, ctx2);
console.log('parede aplicada:', JSON.stringify(host.apply(sessao, 'parede', parede.commands ?? [], { baseRev: ctx2.rev })));

// 6) Desfazer: só o lote da própria sessão, e só se ele for o topo da pilha.
console.log('desfazer:', JSON.stringify(host.undo(sessao)));

// 7) Captura: o mock devolve um PNG 1x1 válido com as dimensões pedidas (a captura real está em construção).
const foto = await host.capture.capture({ kind: 'plan', levelId: 'lv_0', width: 640, height: 480 });
console.log('captura:', foto.mime, foto.width + 'x' + foto.height, 'base64 com', foto.base64.length, 'caracteres');

// 8) Contribuir uma ação: id `<pluginId>:<id>`, registro seu (a ação do host não é sobrescrita).
const minha: ActionDef = {
  id: 'com.exemplo:resumo',
  group: 'query',
  title: { pt: 'Resumo curto', en: 'Short summary' },
  headless: true,
  mutates: false,
  run: (c) => ({ result: { niveis: 0, rev: c.rev } }),
};
console.log('validação da minha ação:', validarDefinicao(minha).length === 0 ? 'ok' : validarDefinicao(minha));
const registro = createActionRegistry([minha]);
const minhaSaida = await registro.run('com.exemplo:resumo', {}, ctx);
console.log('minha ação rodou:', JSON.stringify(minhaSaida.result));
