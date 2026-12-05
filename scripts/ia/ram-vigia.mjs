#!/usr/bin/env node
// Vigia de RAM do canal de IA (docs/ia/PLANO.md, D11).
//
// Regra: nenhum subagente novo é liberado se a memória disponível não deixar, depois de reservar o piso,
// pelo menos um slot de agente. O piso é 500 MiB por padrão e nunca é rebaixado por este script.
//
// Uso:
//   node scripts/ia/ram-vigia.mjs --status          # JSON na saída; exit 0 = portão aberto, 2 = fechado
//   node scripts/ia/ram-vigia.mjs --spawn-check 1   # exit 0 só se couberem N agentes
//   node scripts/ia/ram-vigia.mjs --watch [ms]      # grava o estado a cada N ms (padrão 5000)
//
// Configuração (ambiente):
//   HESTIA_RAM_FLOOR_MB    piso de memória disponível (padrão 500)
//   HESTIA_AGENT_RESERVE_MB reserva por subagente (padrão 600)
//   HESTIA_MAX_AGENTS      teto de slots, mesmo com RAM sobrando (padrão 4)
//   HESTIA_RAM_STATUS      arquivo de estado do --watch (padrão /tmp/opencode/hestia-ram.json)
//   HESTIA_RAM_INTERVAL_MS intervalo do --watch (padrão 5000)
//
// O arquivo de estado é escrito de forma atômica (tmp + rename) e some do repositório: é dado de máquina.

import { readFileSync, renameSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import os from 'node:os';

const FLOOR_MB = inteiro('HESTIA_RAM_FLOOR_MB', 500, 64, 1_000_000);
const RESERVE_MB = inteiro('HESTIA_AGENT_RESERVE_MB', 600, 128, 1_000_000);
const MAX_AGENTS = inteiro('HESTIA_MAX_AGENTS', 2, 1, 32);
const STATUS = process.env.HESTIA_RAM_STATUS ?? '/tmp/opencode/hestia-ram.json';
const INTERVAL_MS = inteiro('HESTIA_RAM_INTERVAL_MS', 5000, 250, 3_600_000);

function inteiro(nome, padrao, min, max) {
  const bruto = Number(process.env[nome] ?? padrao);
  if (!Number.isFinite(bruto)) return padrao;
  return Math.min(max, Math.max(min, Math.round(bruto)));
}

/** Memória disponível em MiB. `/proc/meminfo` no Linux; `os.freemem()` fora dele. */
export function lerMemoria() {
  try {
    const texto = readFileSync('/proc/meminfo', 'utf8');
    const Total = Number(/(?:^|\n)MemTotal:\s+(\d+)\s+kB/.exec(texto)?.[1] ?? 0);
    const Disponivel = Number(/(?:^|\n)MemAvailable:\s+(\d+)\s+kB/.exec(texto)?.[1] ?? 0);
    if (Total > 0 && Disponivel > 0) {
      return { totalMb: Math.round(Total / 1024), availableMb: Math.round(Disponivel / 1024), fonte: 'meminfo' };
    }
  } catch {
    // sem /proc: cai no os.freemem()
  }
  return { totalMb: Math.round(os.totalmem() / 1024 / 1024), availableMb: Math.round(os.freemem() / 1024 / 1024), fonte: 'os' };
}

/** Slots de subagente possíveis com o piso respeitado. Nunca negativo. */
export function calularSlots(availableMb, floorMb = FLOOR_MB, reserveMb = RESERVE_MB, maxAgents = MAX_AGENTS) {
  const sobram = availableMb - floorMb;
  if (sobram < reserveMb) return 0;
  return Math.min(maxAgents, Math.floor(sobram / reserveMb));
}

/** Estado do portão: aberto só quando cabe pelo menos um agente inteiro acima do piso. */
export function avaliar(agora = Date.now(), memoria = lerMemoria()) {
  const slots = calularSlots(memoria.availableMb);
  return {
    ts: new Date(agora).toISOString(),
    totalMb: memoria.totalMb,
    availableMb: memoria.availableMb,
    fonte: memoria.fonte,
    floorMb: FLOOR_MB,
    reserveMb: RESERVE_MB,
    maxAgents: MAX_AGENTS,
    slots,
    gate: slots > 0 ? 'open' : 'closed',
    critico: memoria.availableMb < FLOOR_MB,
  };
}

export function gravar(estado, arquivo = STATUS) {
  try {
    mkdirSync(dirname(arquivo), { recursive: true });
    const tmp = `${arquivo}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(estado)}\n`, { mode: 0o600 });
    renameSync(tmp, arquivo);
  } catch (erro) {
    process.stderr.write(`ram-vigia: não gravei ${arquivo}: ${String(erro)}\n`);
  }
}

function assistir(ms) {
  const rodar = () => {
    const estado = avaliar();
    gravar(estado);
    if (estado.critico) {
      process.stderr.write(
        `ram-vigia: CRÍTICO ${estado.availableMb} MiB disponíveis (piso ${estado.floorMb}); ` +
          'nenhum subagente novo até liberar memória\n',
      );
    }
  };
  rodar();
  const t = setInterval(rodar, ms);
  const parar = () => {
    clearInterval(t);
    process.exit(0);
  };
  process.on('SIGINT', parar);
  process.on('SIGTERM', parar);
}

const argumentos = process.argv.slice(2);
if (argumentos.includes('--watch')) {
  const i = argumentos.indexOf('--watch');
  const ms = Number(argumentos[i + 1] ?? INTERVAL_MS);
  assistir(Number.isFinite(ms) && ms >= 250 ? ms : INTERVAL_MS);
} else if (argumentos.includes('--spawn-check')) {
  const i = argumentos.indexOf('--spawn-check');
  const quer = Math.max(1, Number(argumentos[i + 1] ?? 1));
  const estado = avaliar();
  process.stdout.write(`${JSON.stringify(estado)}\n`);
  process.exit(estado.slots >= quer ? 0 : 2);
} else {
  const estado = avaliar();
  process.stdout.write(`${JSON.stringify(estado)}\n`);
  process.exit(estado.gate === 'open' ? 0 : 2);
}
