// Junta duas saídas de `interacao.mjs` (antes e depois) numa tabela Markdown: mediana / pior caso da resposta e da estabilização,
// commits do React e tarefas longas, com a meta de cada grupo marcada.
// Uso: node tests/perf/tabela.mjs antes.json depois.json [filtro-grupo,...] > tabela.md
import { readFileSync } from 'node:fs';

const [, , aPath, bPath, grupos] = process.argv;
const ler = (p) => (p ? JSON.parse(readFileSync(p, 'utf8')) : { resultados: [] });
const A = ler(aPath);
const B = ler(bPath);
const filtro = grupos ? new Set(grupos.split(',')) : null;
const chave = (r) => `${r.grupo}|${r.nome}`;
const mapaB = new Map(B.resultados.map((r) => [chave(r), r]));
const mapaA = new Map(A.resultados.map((r) => [chave(r), r]));
const ordem = [...new Set([...A.resultados, ...B.resultados].map(chave))];
const f = (v) => (v == null ? '–' : String(Math.round(v)));
const par = (r, a, b) => (r && r[a] != null ? `${f(r[a])} / ${f(r[b])}` : '–');
const META = { mouse: 16, modais: 100, abas: 100, atalhos: 100, botoes: 100, selecao: 100, historico: 100, vistas: 100, digitar: 100 };
const marca = (r, g) => {
  if (!r) return '';
  const v = r.mouse ? r.mouse.cpuPorEventoMs : r.resp;
  return v == null ? '' : v > (META[g] ?? 100) ? ' (!)' : ' ok';
};
console.log('| Ação | Antes: resposta med / pior (ms) | Depois: resposta med / pior (ms) | Antes: estável med / pior | Depois: estável med / pior | Commits antes → depois | Tarefa longa máx (ms) antes → depois |');
console.log('|---|---|---|---|---|---|---|');
for (const k of ordem) {
  const a = mapaA.get(k);
  const b = mapaB.get(k);
  const g = (a ?? b).grupo;
  if (filtro && !filtro.has(g)) continue;
  if (!a?.n && !b?.n && !a?.mouse && !b?.mouse) continue;
  const m = (a ?? b).mouse;
  const resp = (r) => (r?.mouse ? `${f(r.mouse.cpuPorEventoMs)} ms CPU/evento${marca(r, g)}` : r?.n ? `${par(r, 'resp', 'respPior')}${marca(r, g)}` : '–');
  const est = (r) => (r?.mouse ? `script ${f(r.mouse.scriptPorEventoMs)}` : r?.n ? par(r, 'est', 'estPior') : '–');
  const com = (r) => (r?.mouse ? r.commitsPorEvento + '/ev' : r?.n ? f(r.commits) : '–');
  void m;
  console.log(`| ${(a ?? b).nome} | ${resp(a)} | ${resp(b)} | ${est(a)} | ${est(b)} | ${com(a)} → ${com(b)} | ${f(a?.maior)} → ${f(b?.maior)} |`);
}
