// Suplemento "Assistente de Ambientes" (runtime script; permissões model.read/write, actions.* e ui.*).
//
// UM CONSTRUTOR, DOIS CAMINHOS:
//   - `criar(ctx, valores)` é o handler do diálogo da faixa e devolve `{ proposal: { label, commands, note } }` para a
//     prévia obrigatória do Hestia (ensaio numa cópia, Aplicar em um passo de Desfazer);
//   - `ambiente(ctx, params)` é o handler da ação contribuída `com.hestia.assistente:ambiente.criar` e devolve
//     `{ commands }`; quem chamou segue o mesmo fluxo de prévia.
//
// NENHUMA GEOMETRIA PRÓPRIA: o construtor só escolhe ONDE criar (o retângulo a partir da origem) e chama as ações do
// host pelo `ctx.actions.run`. Campos, camadas, validação e os ids novos ficam com o host:
//   parede.criar ×4 → piso.criar / laje.criar / forro.criar (conforme os bools) → ambiente.criar →
//   abertura.criar (porta na parede 1, janela na parede 3) → cotas.automaticas.
// Os comandos de cada chamada são CONCATENADOS; uma ação que falhe ou venha sem comandos aborta o lote com o id dela.
// O suplemento nunca aplica nada sozinho (`ctx.model.apply` não é usado aqui).

const TIPOS = {
  sala: { pt: 'Sala', en: 'Living room' },
  cozinha: { pt: 'Cozinha', en: 'Kitchen' },
  banheiro: { pt: 'Banheiro', en: 'Bathroom' },
  escritorio: { pt: 'Escritório', en: 'Office' },
};

const LADO_MIN = 0.5;
const LADO_MAX = 20;
const PE_DIREITO_PADRAO = 2.8;

/** O que entra no lote quando o chamador não diz nada (os MESMOS padrões do diálogo no manifesto). */
const PADROES = { piso: true, laje: true, forro: false, porta: true, janela: true, cotas: true };

/** Número de metros dentro da faixa do diálogo; ausente usa o padrão. */
function medida(valor, campo, padrao) {
  if (valor === undefined || valor === null) {
    if (padrao === undefined) throw new Error(`"${campo}" é obrigatório (em metros)`);
    return padrao;
  }
  if (typeof valor !== 'number' || !Number.isFinite(valor)) {
    throw new Error(`"${campo}" deve ser um número em metros`);
  }
  if (valor < LADO_MIN || valor > LADO_MAX) {
    throw new Error(`"${campo}" deve ficar entre ${LADO_MIN} e ${LADO_MAX} m (recebido ${valor})`);
  }
  return valor;
}

/** Booleano do diálogo/ação; ausente usa o padrão declarado. */
function booleano(valor, campo, padrao) {
  if (valor === undefined || valor === null) return padrao;
  if (typeof valor !== 'boolean') throw new Error(`"${campo}" deve ser verdadeiro ou falso`);
  return valor;
}

/** Tipo de ambiente declarado no manifesto; devolve a chave e o nome que vai para `ambiente.criar`. */
function tipoDeAmbiente(valor) {
  const chave = typeof valor === 'string' ? valor.trim().toLowerCase() : '';
  if (!Object.prototype.hasOwnProperty.call(TIPOS, chave)) {
    throw new Error(`"tipo" inválido: use ${Object.keys(TIPOS).join(', ')}`);
  }
  return { chave, nome: TIPOS[chave].pt };
}

/** Os quatro cantos do retângulo a partir de (0, 0), no sentido anti-horário. */
function cantosDoRetangulo(largura, profundidade) {
  return [
    { x: 0, y: 0 },
    { x: largura, y: 0 },
    { x: largura, y: profundidade },
    { x: 0, y: profundidade },
  ];
}

/** Nome do tipo padrão de abertura: `defaults` do projeto, ou o primeiro tipo do `kind` pedido. */
function tipoDeAbertura(projeto, campo, kind) {
  const padrao = kind === 'door' ? projeto.defaults?.doorTypeId : projeto.defaults?.windowTypeId;
  if (typeof padrao === 'string' && padrao !== '') return padrao;
  const achado = Object.entries(projeto.openingTypes ?? {}).find(([, tipo]) => tipo?.kind === kind)?.[0];
  if (!achado) throw new Error(`o projeto não tem tipo de ${campo} para a abertura`);
  return achado;
}

/**
 * Chama UMA ação do host e devolve `{ commands, result }`. Falha de permissão sobe intacta (o host a tipifica); as
 * demais falhas e o lote vazio viram erro com o id da ação, para a mensagem dizer o que parou o assistente.
 */
async function chamar(ctx, id, params) {
  let resultado;
  try {
    resultado = await ctx.actions.run(id, params);
  } catch (erro) {
    if (erro instanceof Error && erro.name === 'PermissionDeniedError') throw erro;
    const motivo = erro instanceof Error ? erro.message : String(erro);
    throw new Error(`a ação "${id}" falhou: ${motivo}`);
  }
  const commands = Array.isArray(resultado?.commands) ? resultado.commands : [];
  if (commands.length === 0) throw new Error(`a ação "${id}" não devolveu comandos`);
  return { commands, result: resultado?.result };
}

/**
 * Construtor único do lote. Entrada: `tipo`, `largura`, `profundidade` (obrigatórios) e `peDireito`, `piso`, `laje`,
 * `forro`, `porta`, `janela`, `cotas` (opcionais). Devolve os comandos na ordem fixa e um resumo para o rótulo/nota.
 */
async function construir(ctx, entrada) {
  if (!ctx.actions?.run) throw new Error('este Hestia não oferece ctx.actions.run; atualize o Hestia');
  if (!ctx.model?.read) throw new Error('este Hestia não oferece ctx.model.read; atualize o Hestia');

  const tipo = tipoDeAmbiente(entrada?.tipo);
  const largura = medida(entrada?.largura, 'largura');
  const profundidade = medida(entrada?.profundidade, 'profundidade');
  const peDireito = medida(entrada?.peDireito, 'peDireito', PE_DIREITO_PADRAO);
  const piso = booleano(entrada?.piso, 'piso', PADROES.piso);
  const laje = booleano(entrada?.laje, 'laje', PADROES.laje);
  const forro = booleano(entrada?.forro, 'forro', PADROES.forro);
  const porta = booleano(entrada?.porta, 'porta', PADROES.porta);
  const janela = booleano(entrada?.janela, 'janela', PADROES.janela);
  const cotas = booleano(entrada?.cotas, 'cotas', PADROES.cotas);

  const projeto = await ctx.model.read();
  const nivel = projeto.levels?.[0]?.id;
  if (typeof nivel !== 'string' || nivel === '') {
    throw new Error('o projeto precisa de pelo menos um nível para receber o ambiente');
  }
  const tipoParede = projeto.defaults?.wallTypeId ?? Object.keys(projeto.wallTypes ?? {})[0];
  if (typeof tipoParede !== 'string' || tipoParede === '') {
    throw new Error('o projeto precisa de um tipo de parede para criar o ambiente');
  }

  const cantos = cantosDoRetangulo(largura, profundidade);
  const contorno = cantos.map((ponto) => ({ ...ponto }));
  const commands = [];
  const paredes = [];

  // 1) Quatro paredes fechando o retângulo; a altura vem do pé-direito pedido.
  for (let i = 0; i < 4; i++) {
    const lote = await chamar(ctx, 'parede.criar', {
      a: cantos[i],
      b: cantos[(i + 1) % 4],
      levelId: nivel,
      typeId: tipoParede,
      height: peDireito,
    });
    commands.push(...lote.commands);
    const paredeId = lote.result?.id;
    if (typeof paredeId !== 'string' || paredeId === '') {
      throw new Error('a ação "parede.criar" não devolveu o id da parede criada');
    }
    // A parede ainda é só comando: guardamos id/a/b para a abertura do MESMO lote (hostWall).
    const parede = lote.commands[0]?.wall;
    if (!parede || typeof parede !== 'object' || parede.id !== paredeId) {
      throw new Error('a ação "parede.criar" não devolveu o comando addWall da parede');
    }
    paredes.push({ id: paredeId, a: parede.a, b: parede.b });
  }

  // 2) Superfícies horizontais com o mesmo contorno, conforme os bools.
  const superficies = [];
  if (piso) {
    commands.push(...(await chamar(ctx, 'piso.criar', { levelId: nivel, contorno })).commands);
    superficies.push('piso');
  }
  if (laje) {
    commands.push(...(await chamar(ctx, 'laje.criar', { levelId: nivel, contorno })).commands);
    superficies.push('laje');
  }
  if (forro) {
    commands.push(...(await chamar(ctx, 'forro.criar', { levelId: nivel, contorno })).commands);
    superficies.push('forro');
  }

  // 3) Ambiente com o contorno do retângulo e o nome do tipo.
  commands.push(...(await chamar(ctx, 'ambiente.criar', { levelId: nivel, nome: tipo.nome, contorno })).commands);

  // 4) Aberturas: porta na parede 1 e janela na parede 3, ambas no centro (o host calcula o offset).
  let aberturas = 0;
  if (porta) {
    const lote = await chamar(ctx, 'abertura.criar', {
      hostWall: paredes[0],
      typeId: tipoDeAbertura(projeto, 'porta', 'door'),
    });
    commands.push(...lote.commands);
    aberturas += 1;
  }
  if (janela) {
    const lote = await chamar(ctx, 'abertura.criar', {
      hostWall: paredes[2],
      typeId: tipoDeAbertura(projeto, 'janela', 'window'),
    });
    commands.push(...lote.commands);
    aberturas += 1;
  }

  // 5) Cotas automáticas do nível, por último (elas leem as paredes e aberturas do lote já aplicado).
  if (cotas) {
    commands.push(...(await chamar(ctx, 'cotas.automaticas', { levelId: nivel })).commands);
  }

  return { commands, tipo, largura, profundidade, peDireito, superficies, aberturas, cotas };
}

/** Número curto para o rótulo (4, 4.5, 3.25). */
function numeroCurto(valor) {
  return Number.isInteger(valor) ? String(valor) : String(Number(valor.toFixed(2)));
}

/**
 * Handler do diálogo: o lote do construtor vira uma proposta para a prévia obrigatória. Nada é aplicado aqui.
 * Valores: `tipo`, `largura`, `profundidade`, `peDireito` e os bools `piso`, `laje`, `forro`, `porta`, `janela`, `cotas`.
 */
export async function criar(ctx, valores) {
  const lote = await construir(ctx, valores);
  const superficies = lote.superficies.length > 0 ? lote.superficies.join(' + ') : 'sem superfícies';
  return {
    proposal: {
      label: `${lote.tipo.nome} ${numeroCurto(lote.largura)} x ${numeroCurto(lote.profundidade)} m`,
      commands: lote.commands,
      note:
        `${lote.commands.length} comando(s) de ações do host: 4 paredes de ${numeroCurto(lote.peDireito)} m, ` +
        `${superficies}, 1 ambiente, ${lote.aberturas} abertura(s)${lote.cotas ? ' e cotas automáticas' : ''}. ` +
        'A prévia do Hestia confere o lote antes de aplicar.',
    },
  };
}

/**
 * Handler da ação contribuída `ambiente.criar` (grupo `model`, com namespace `com.hestia.assistente:`): devolve só os
 * comandos. Parâmetros: os mesmos do construtor; obrigatórios `tipo`, `largura` e `profundidade`.
 */
export async function ambiente(ctx, params) {
  const lote = await construir(ctx, params);
  return { commands: lote.commands };
}
