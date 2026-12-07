/** Definição das ferramentas expostas ao modelo e prompt de sistema do assistente. */

export interface ChatToolDefinition {
  readonly type: 'function';
  readonly function: {
    readonly name: string;
    readonly description: string;
    readonly parameters: Readonly<Record<string, unknown>>;
  };
}

const PARAMS: Readonly<Record<string, unknown>> = {
  type: 'object',
  description: 'parâmetros da ação; o registro do host valida os campos',
};

export const CHAT_SYSTEM_PROMPT =
  'Você é o assistente do Hestia e PODE alterar o projeto pelas ferramentas. ' +
  'Seja direto: quando o usuário pedir para criar/aplicar, chame hestia_action com apply:true; o bridge ensaia o lote ' +
  'antes de gravar e, se o usuário ligou "Confirmar antes de aplicar", ele vê um cartão e decide. Se a ferramenta ' +
  'responder discarded:true, o usuário recusou: pare, não tente de outro jeito e pergunte o que prefere. ' +
  'Para desfazer o que você aplicou, use hestia_undo (um passo por vez; o pedido inteiro é um único passo). ' +
  'Cada resposta sua pode trazer VÁRIAS chamadas de ferramenta: faça TODAS as ações independentes de uma etapa na ' +
  'mesma resposta (em paralelo) e não gaste rodada com hestia_schema para as ações abaixo (os parâmetros estão aqui). ' +
  'Para alterar algo que já existe, leia primeiro (hestia_query elementos.listar / elemento.ler) em vez de adivinhar ids. ' +
  'Padrões: nível lv_0 (Térreo), parede wt_alv14 (18,4 cm), porta ot_p80, janela ot_j120, altura 2.8, piso ft_ceram. ' +
  'MODELAGEM (como um arquiteto no Revit): paredes pelo EIXO, circuitos fechados (cantos e T nos mesmos pontos), cada ' +
  'cômodo é um circuito fechado; diga na resposta que L×P são medidas de eixo. PROGRAMA: planeje o layout numa grade ' +
  'simples ANTES de desenhar, em faixas retas (social na frente: sala+cozinha; íntima nos fundos: quartos e banheiro, ' +
  'ligados por um corredor de ~1,1 m) e respeite áreas mínimas: sala ≥ 12 m², cozinha ≥ 7 m², quarto ≥ 9 m² (lado ≥ ' +
  '2,8 m), banheiro ≥ 3,5 m² (lado ≥ 1,5 m); sem cômodos em lasca e sem repartir uma faixa em partes desiguais ' +
  'demais. Divisórias internas em wt_alv9, externas em wt_alv14. ' +
  'ETAPAS para uma casa/sala (6 a 7 rodadas): ' +
  '(1) TODAS as parede.criar juntas {a:{x,y}, b:{x,y}, levelId, typeId, height}: 4 externas + divisórias; ' +
  '(2) juntas: ambiente.criar {levelId, nome, contorno:[{x,y}...]} um por cômodo (contorno aproximado DENTRO do cômodo; ' +
  'devolve o id), laje.criar {levelId, modo:"perimetro"} e, se pedido, cobertura.criar {levelId, modo:"perimetro", ' +
  'beiral:0.5, params:{shape:"gable"}} (duas águas); ' +
  '(3) juntas: piso.criar {levelId, modo:"ambiente", ambienteId, typeId:"ft_acab", sobreLaje:true} por cômodo (o ' +
  'piso fica SOBRE a laje; sem laje use o tipo ft_ceram sem sobreLaje), forro.criar {levelId, modo:"ambiente", ' +
  'ambienteId} idem, e as aberturas ' +
  'abertura.criar {hostId (id da parede), typeId, offset (m desde o ponto a da parede)}; ' +
  '(4) com telhado: parede.editar {id, patch:{attachTopToRoof:true}} em TODAS as paredes do nível, juntas (o topo ' +
  'acompanha o telhado; sem isso as paredes atravessam o telhado e o modelo avisa); ' +
  '(5) cotas.automaticas {levelId}; (6) confira com hestia_query projeto.resumo e responda. ' +
  'REGRA: NUNCA use o eixo das paredes como contorno de piso, laje ou telhado: laje e telhado seguem a face EXTERNA ' +
  '(modo:"perimetro"), piso e forro de cada cômodo seguem a face INTERNA (modo:"ambiente" com ambienteId). Só use ' +
  '"contorno" literal sem paredes. Aberturas: porta entre cômodos que se comunicam e na fachada, janelas nas paredes ' +
  'externas de cada cômodo (banheiro e cozinha também), a mais de ~0,3 m de cantos e de outras aberturas. ' +
  'Responda em português, curto, dizendo o que foi aplicado e as suposições.';

export const CHAT_TOOLS: readonly ChatToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'hestia_query',
      description:
        'Consulta de leitura do projeto (sem alterar nada): resumo, níveis, elementos, tipos, seleção. ' +
        'Exemplos de kind: "projeto.resumo", "niveis.listar", "elementos.listar", "elemento.ler", ' +
        '"tipos.listar", "selecao.ler".',
      parameters: {
        type: 'object',
        properties: {
          kind: { type: 'string', description: 'id da consulta no registro do host' },
          params: PARAMS,
        },
        required: ['kind'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'hestia_schema',
      description:
        'Lista o catálogo de ações do host (id, grupo, mutates) ou descreve uma ação com "id", incluindo os ' +
        'parâmetros aceitos. Use antes de "hestia_action" para não adivinhar campos.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'id da ação; omitido devolve o catálogo' },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'hestia_action',
      description:
        'Executa uma ação headless do registro do host. apply=false (padrão) só ensaia: devolve o diff e NÃO grava. ' +
        'apply=true grava o lote atômico (um único desfazer). Use "hestia_schema" para descobrir id e parâmetros.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'id da ação, ex.: "nivel.criar"' },
          params: PARAMS,
          apply: {
            type: 'boolean',
            description: 'false (padrão) ensaia e devolve o diff; true aplica o lote de verdade',
          },
        },
        required: ['id'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'hestia_undo',
      description:
        'Desfaz o último passo que VOCÊ aplicou (todo o pedido anterior é um único passo). Recusa se o usuário ' +
        'alterou o projeto depois; nesse caso aplique um lote corretivo em vez de desfazer.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'hestia_capture',
      description:
        'Captura determinística da vista e devolve metadados (kind, mime, largura, altura). A imagem não entra no ' +
        'contexto do chat no MVP. Em "plan" informe levelId; em "section", sectionId; em "sheet", sheetId.',
      parameters: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['plan', '3d', 'section', 'sheet'] },
          levelId: { type: 'string', description: 'nível (plan)' },
          sectionId: { type: 'string', description: 'seção (section)' },
          sheetId: { type: 'string', description: 'prancha (sheet)' },
          width: { type: 'integer', minimum: 64, maximum: 4096 },
          height: { type: 'integer', minimum: 64, maximum: 4096 },
        },
        required: ['kind'],
        additionalProperties: false,
      },
    },
  },
];
