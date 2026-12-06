/**
 * Revisão do projeto e ids tocados por lote (D6, docs/ia/PLANO.md §5.3): concorrência otimista sem um segundo contador.
 *
 * O host já tem um contador monotônico no histórico (`ProjectStore.version`): cada escrita — inclusive desfazer — sobe a
 * versão. `RevisionHost` lê esse contador, guarda o maior valor observado e confere a revisão que veio no contexto da
 * ação. `touched` acumula os ids de um lote para o diff e para o conflito por elemento.
 */

import { ActionError } from '@hestia/action-api';

/**
 * Fonte da revisão viva do host (`ProjectStore` satisfaz). `contentVersion` ignora o Salvar (que sobe `version` sem
 * mudar o projeto); sem ela, cai em `version`.
 */
export interface RevisionSource {
  readonly version: number;
  readonly contentVersion?: number;
}

const versaoDe = (source: RevisionSource): number => source.contentVersion ?? source.version;

/** Extrai ids de um comando (ou de uma lista) sem depender do tipo fechado de `Command`. */
function idDe(valor: unknown): string | null {
  if (typeof valor !== 'string' || !valor) return null;
  return valor;
}

function idsDoObjeto(obj: Readonly<Record<string, unknown>>, saida: Set<string>): void {
  const direto = idDe(obj.id);
  if (direto) saida.add(direto);
  const novo = idDe(obj.newId);
  if (novo) saida.add(novo);
  if (Array.isArray(obj.ids)) {
    for (const id of obj.ids) {
      const s = idDe(id);
      if (s) saida.add(s);
    }
  }
  // `idMap` do transform/copy: origem e destino são tocados.
  if (obj.idMap && typeof obj.idMap === 'object' && !Array.isArray(obj.idMap)) {
    for (const [de, para] of Object.entries(obj.idMap as Record<string, unknown>)) {
      if (de) saida.add(de);
      const s = idDe(para);
      if (s) saida.add(s);
    }
  }
  // Objetos carregados por comandos (`level`, `wall`, `floor`, `tipo`...): o id do objeto é o id tocado.
  for (const valor of Object.values(obj)) {
    if (valor && typeof valor === 'object' && !Array.isArray(valor)) {
      const carregado = valor as Readonly<Record<string, unknown>>;
      const id = idDe(carregado.id);
      if (id) saida.add(id);
      // `copy` do transform carrega o `idMap` um nível abaixo.
      if (carregado.idMap && typeof carregado.idMap === 'object' && !Array.isArray(carregado.idMap)) {
        for (const [de, para] of Object.entries(carregado.idMap as Record<string, unknown>)) {
          if (de) saida.add(de);
          const s = idDe(para);
          if (s) saida.add(s);
        }
      }
    }
  }
}

/** Ids de elementos, níveis e tipos citados por um lote de comandos (união, na ordem de aparição). */
export function touchedFromCommands(commands: readonly unknown[]): readonly string[] {
  const saida = new Set<string>();
  for (const bruto of commands) {
    if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) continue;
    idsDoObjeto(bruto as Readonly<Record<string, unknown>>, saida);
  }
  return [...saida];
}

/** Dono da revisão no host. Um por projeto/host, criado junto com o registro de ações. */
export class RevisionHost {
  private maior: number;
  private lote: string[] = [];
  private loteSet = new Set<string>();

  constructor(private readonly source: RevisionSource) {
    this.maior = Number.isFinite(versaoDe(source)) ? versaoDe(source) : 0;
  }

  /** Revisão corrente, nunca menor que um valor já observado (o contador do host é monotônico). */
  rev(): number {
    const v = versaoDe(this.source);
    if (Number.isFinite(v) && v > this.maior) this.maior = v;
    return this.maior;
  }

  /** Confere a revisão de uma chamada; divergência recusa o lote com `conflict` e a revisão atual nos detalhes. */
  check(rev: number): number {
    const atual = this.rev();
    if (!Number.isInteger(rev) || rev !== atual) {
      throw new ActionError('conflict', `revisão ${String(rev)} vencida (atual ${atual})`, { rev: atual });
    }
    return atual;
  }

  /** Inicia um lote: zera os ids tocados (a revisão NÃO muda). */
  begin(): void {
    this.lote = [];
    this.loteSet.clear();
  }

  /** Registra ids tocados pelo lote, sem repetir. Aceita um id ou uma lista. */
  touch(ids: string | readonly string[]): void {
    const lista = typeof ids === 'string' ? [ids] : ids;
    for (const id of lista) {
      if (!id || this.loteSet.has(id)) continue;
      this.loteSet.add(id);
      this.lote.push(id);
    }
  }

  /** Ids tocados desde `begin`, em ordem de aparição. */
  touched(): readonly string[] {
    return this.lote;
  }

  /** Fecha o lote devolvendo os ids tocados (o próximo `begin` começa outra lista). */
  end(): readonly string[] {
    return this.lote;
  }

  /** Confere a revisão e acumula os ids do lote de uma vez. */
  beginBatch(rev: number, commands: readonly unknown[]): readonly string[] {
    this.check(rev);
    this.begin();
    this.touch(touchedFromCommands(commands));
    return this.touched();
  }
}
