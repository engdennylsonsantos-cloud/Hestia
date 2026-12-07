/**
 * Textos do painel de chat nativo em pt-BR, inglês e espanhol (0.2.9 · E1).
 *
 * Idiomas fora de `pt`/`en`/`es` caem no inglês (`en`).
 */

import { useI18n, type Lang } from '../editor/i18n.ts';

export interface ChatStrings {
  readonly title: string;
  readonly openAssistant: string;
  readonly closeAssistant: string;
  readonly configureProvider: string;
  readonly configureProviderTitle: string;
  readonly configuredStatus: (model: string) => string;
  readonly notConfiguredStatus: string;
  readonly bridgeDisconnected: string;
  readonly nativeReady: string;
  readonly consultingKeyring: string;
  readonly consultingBridge: string;
  readonly providerHost: (host: string) => string;
  readonly disconnectBridge: string;
  readonly connectBridgeFirst: string;
  readonly notConfiguredBannerNative: string;
  readonly notConfiguredBannerBridge: string;
  readonly emptyThread: string;
  readonly assistantTyping: string;
  readonly undoNotice: string;
  readonly inputLabel: string;
  readonly inputPlaceholder: string;
  readonly send: string;
  readonly stop: string;
  readonly deleteSession: string;
  readonly deleteSessionConfirm: string;
  readonly yesDelete: string;
  readonly no: string;
  readonly exportMd: string;
  readonly roleSystem: string;
  readonly roleUser: string;
  readonly roleAssistant: string;
  readonly messageAt: (role: string, when: string) => string;

  // Sessões
  readonly sessionsLabel: string;
  readonly newSessionOption: string;
  readonly newSessionButton: string;
  readonly newSessionEmptyHint: string;
  readonly newSessionHint: string;

  // Gravação / proposta / desfazer
  readonly confirmBeforeApply: string;
  readonly proposalAria: string;
  readonly proposalTitle: string;
  readonly proposalHint: string;
  readonly apply: string;
  readonly discard: string;
  readonly undoRequest: string;
  readonly undoing: string;
  readonly batchesApplied: (count: number) => string;

  // Conexão externa (navegador / desenvolvimento)
  readonly connectTitle: string;
  readonly connectBody: string;
  readonly bridgePortLabel: string;
  readonly bridgeTokenLabel: string;
  readonly bridgeTokenPlaceholder: string;
  readonly connectButton: string;
  readonly connectingButton: string;
  readonly useDevToken: string;
  readonly invalidPort: string;
  readonly shortToken: (min: number) => string;

  // Configuração do provedor
  readonly configFormAria: string;
  readonly configAdvancedAria: string;
  readonly keySavedKeyring: (provider?: string) => string;
  readonly keySavedBridge: (provider?: string) => string;
  readonly simpleIntroKeyring: string;
  readonly simpleIntroBridge: string;
  readonly apiKeyLabel: string;
  readonly apiKeyPlaceholder: string;
  readonly detectProvider: string;
  readonly detecting: string;
  readonly forgetKey: string;
  readonly forgettingKey: string;
  readonly listingModels: string;
  readonly modelsReleased: (provider: string | undefined, countText: string) => string;
  readonly modelSelectLabel: string;
  readonly useThisModel: string;
  readonly saving: string;
  readonly configureLater: string;
  readonly advancedLink: string;
  readonly advancedIntroKeyring: string;
  readonly advancedIntroBridge: string;
  readonly providerLabel: string;
  readonly baseUrlLabel: string;
  readonly providerKeyLabel: string;
  readonly placeholderLocal: string;
  readonly placeholderReuseKeyring: string;
  readonly placeholderReuseBridge: string;
  readonly save: string;
  readonly backToSimple: string;
  readonly configFootnoteKeyring: string;
  readonly configFootnoteBridge: string;

  // Campo de modelo
  readonly modelInputLabel: string;
  readonly modelPlaceholderList: string;
  readonly fetchModels: string;
  readonly fetchingModels: string;
  readonly refreshModels: string;
  readonly missingBaseUrl: string;
  readonly missingKeyForModels: (label: string, nativeMode: boolean) => string;
  readonly modelFallbackSuffix: string;
  readonly fetchingCatalog: string;
  readonly catalogCountHint: (countText: string) => string;
  readonly fetchOrTypeHint: string;
}

const PT: ChatStrings = {
  title: 'Assistente',
  openAssistant: 'Abrir o assistente',
  closeAssistant: 'Fechar o assistente',
  configureProvider: 'Configurar o provedor',
  configureProviderTitle: 'Configurar o provedor de IA (chave da IA)',
  configuredStatus: (model) => `Configurado: ${model}`,
  notConfiguredStatus: 'modelo não configurado',
  bridgeDisconnected: 'bridge desconectado',
  nativeReady: 'chat nativo',
  consultingKeyring: 'Consultando configuração…',
  consultingBridge: 'Consultando o bridge…',
  providerHost: (host) => `provedor: ${host}`,
  disconnectBridge: 'Desconectar',
  connectBridgeFirst: 'Conecte o bridge primeiro. O token do bridge é a senha local; a chave da IA vai aqui no ⚙.',
  notConfiguredBannerNative: 'Modelo não configurado. Use ⚙ para informar a chave da IA (salva no cofre do sistema) e escolher o modelo.',
  notConfiguredBannerBridge: 'Modelo não configurado. Use ⚙ para escolher o provedor e informar a chave (ela fica só no bridge).',
  emptyThread: 'Sessão vazia. Pergunte algo ou peça uma alteração no modelo em edição (ex.: “crie uma sala 4×5 com porta e janela”).',
  assistantTyping: 'Assistente respondendo…',
  undoNotice: 'O assistente pode alterar o projeto; cada pedido aplicado é um único passo de Desfazer.',
  inputLabel: 'Mensagem para o assistente',
  inputPlaceholder: 'Escreva para o assistente… (Enter envia, Shift+Enter quebra)',
  send: 'Enviar',
  stop: 'Parar',
  deleteSession: 'Apagar sessão',
  deleteSessionConfirm: 'Apagar esta sessão?',
  yesDelete: 'Sim, apagar',
  no: 'Não',
  exportMd: 'Exportar .md',
  roleSystem: 'Sistema',
  roleUser: 'Você',
  roleAssistant: 'Assistente',
  messageAt: (role, when) => `${role} em ${when}`,

  sessionsLabel: 'Sessões deste projeto',
  newSessionOption: 'Nova sessão',
  newSessionButton: 'Nova sessão',
  newSessionEmptyHint: 'Esta sessão ainda está vazia',
  newSessionHint: 'Começar uma conversa nova neste projeto (a atual fica guardada)',

  confirmBeforeApply: 'Confirmar antes de aplicar',
  proposalAria: 'Confirmar antes de aplicar',
  proposalTitle: 'O assistente quer alterar o projeto',
  proposalHint: 'Sua resposta vale para este pedido inteiro; tudo o que ele aplicar é um único passo de Desfazer.',
  apply: 'Aplicar',
  discard: 'Descartar',
  undoRequest: 'Desfazer este pedido',
  undoing: 'Desfazendo…',
  batchesApplied: (count) => (count === 1 ? '1 lote aplicado' : `${count} lotes aplicados`),

  connectTitle: '1) Conexão local (navegador / agente externo):',
  connectBody: 'conecte o bridge (o app web não abre porta). O token abaixo é a senha local do bridge — não é a chave da IA; a chave vai no ⚙.',
  bridgePortLabel: 'Porta do bridge',
  bridgeTokenLabel: 'Token do bridge (senha local)',
  bridgeTokenPlaceholder: 'senha local do bridge',
  connectButton: 'Conectar',
  connectingButton: 'Conectando…',
  useDevToken: 'usar token de desenvolvimento',
  invalidPort: 'Porta inválida (1024..65535).',
  shortToken: (min) => `Token 1.1 curto: mínimo ${min} caracteres.`,

  configFormAria: 'Configurar o provedor',
  configAdvancedAria: 'Configurar o provedor (avançado)',
  keySavedKeyring: (p) => `Chave salva no cofre de senhas do sistema${p ? ` (${p})` : ''}. Escolha o modelo.`,
  keySavedBridge: (p) => `Chave salva no bridge${p ? ` (${p})` : ''}. Escolha o modelo.`,
  simpleIntroKeyring: 'Cole a chave da IA uma vez: o app descobre o provedor, lista os modelos e guarda a chave no cofre de senhas do sistema.',
  simpleIntroBridge: 'Cole a chave da IA: o bridge descobre o provedor e mostra os modelos que ela libera. A chave fica só no bridge — não é o token de conexão local.',
  apiKeyLabel: 'Chave da IA',
  apiKeyPlaceholder: 'cole a chave aqui',
  detectProvider: 'Detectar provedor',
  detecting: 'Detectando…',
  forgetKey: 'Esquecer chave',
  forgettingKey: 'Removendo…',
  listingModels: 'Consultando o catálogo do provedor…',
  modelsReleased: (provider, countText) => `${provider ? `Provedor: ${provider}. ` : ''}${countText} liberados pela chave.`,
  modelSelectLabel: 'Modelo',
  useThisModel: 'Usar este modelo',
  saving: 'Salvando…',
  configureLater: 'configurar depois',
  advancedLink: 'avançado: endereço personalizado',
  advancedIntroKeyring: 'Provedor OpenAI-compatible direto do app. A chave fica guardada no cofre de senhas do sistema.',
  advancedIntroBridge: 'Provedor OpenAI-compatible do bridge. A chave vai uma vez ao processo local, nunca ao app.',
  providerLabel: 'Provedor do modelo',
  baseUrlLabel: 'URL base do provedor',
  providerKeyLabel: 'Chave da IA (provedor)',
  placeholderLocal: 'vazio neste provedor local',
  placeholderReuseKeyring: 'vazio: usa a chave salva no cofre (mesma base)',
  placeholderReuseBridge: 'vazio: usa a chave salva no bridge (mesma base)',
  save: 'Salvar',
  backToSimple: 'voltar ao modo simples',
  configFootnoteKeyring: 'Só URL base e modelo ficam em arquivo de configuração; a chave fica apenas no cofre de senhas do sistema.',
  configFootnoteBridge: 'Só a URL base e o modelo ficam lembrados; a chave não é guardada no app.',

  modelInputLabel: 'Modelo do provedor',
  modelPlaceholderList: 'escolha na lista ou digite',
  fetchModels: 'Buscar modelos',
  fetchingModels: 'Buscando…',
  refreshModels: 'Atualizar',
  missingBaseUrl: 'Informe a URL base do provedor antes de buscar os modelos.',
  missingKeyForModels: (label, nativeMode) =>
    nativeMode
      ? `Informe a chave do ${label} para buscar os modelos (ela será guardada no cofre do sistema).`
      : `Informe a chave do ${label} para buscar os modelos (ela fica só no bridge).`,
  modelFallbackSuffix: ' O campo do modelo continua aceitando o nome digitado.',
  fetchingCatalog: 'Consultando o catálogo do provedor…',
  catalogCountHint: (countText) => `${countText} na lista; digite para filtrar.`,
  fetchOrTypeHint: 'Use “Buscar modelos” ou digite o nome do modelo.',
};

const EN: ChatStrings = {
  title: 'Assistant',
  openAssistant: 'Open assistant',
  closeAssistant: 'Close assistant',
  configureProvider: 'Configure provider',
  configureProviderTitle: 'Configure AI provider (API key)',
  configuredStatus: (model) => `Configured: ${model}`,
  notConfiguredStatus: 'model not configured',
  bridgeDisconnected: 'bridge disconnected',
  nativeReady: 'native chat',
  consultingKeyring: 'Checking configuration…',
  consultingBridge: 'Checking bridge…',
  providerHost: (host) => `provider: ${host}`,
  disconnectBridge: 'Disconnect',
  connectBridgeFirst: 'Connect the bridge first. The bridge token is the local password; the AI key goes here in ⚙.',
  notConfiguredBannerNative: 'Model not configured. Use ⚙ to enter your AI key (stored in the system keyring) and pick a model.',
  notConfiguredBannerBridge: 'Model not configured. Use ⚙ to choose a provider and enter your key (kept only in the bridge).',
  emptyThread: 'Empty session. Ask a question or request a model edit (e.g. “create a 4×5 room with a door and window”).',
  assistantTyping: 'Assistant replying…',
  undoNotice: 'The assistant can modify the project; each applied request is a single Undo step.',
  inputLabel: 'Message to the assistant',
  inputPlaceholder: 'Write to the assistant… (Enter sends, Shift+Enter newline)',
  send: 'Send',
  stop: 'Stop',
  deleteSession: 'Delete session',
  deleteSessionConfirm: 'Delete this session?',
  yesDelete: 'Yes, delete',
  no: 'No',
  exportMd: 'Export .md',
  roleSystem: 'System',
  roleUser: 'You',
  roleAssistant: 'Assistant',
  messageAt: (role, when) => `${role} at ${when}`,

  sessionsLabel: 'Sessions for this project',
  newSessionOption: 'New session',
  newSessionButton: 'New session',
  newSessionEmptyHint: 'This session is still empty',
  newSessionHint: 'Start a new conversation in this project (the current one is saved)',

  confirmBeforeApply: 'Confirm before applying',
  proposalAria: 'Confirm before applying',
  proposalTitle: 'The assistant wants to modify the project',
  proposalHint: 'Your choice applies to this entire request; everything it applies is a single Undo step.',
  apply: 'Apply',
  discard: 'Discard',
  undoRequest: 'Undo this request',
  undoing: 'Undoing…',
  batchesApplied: (count) => (count === 1 ? '1 batch applied' : `${count} batches applied`),

  connectTitle: '1) Local connection (browser / external agent):',
  connectBody: 'connect the bridge (the web app does not open a port). The token below is the bridge local password — not the AI API key; the key goes in ⚙.',
  bridgePortLabel: 'Bridge port',
  bridgeTokenLabel: 'Bridge token (local password)',
  bridgeTokenPlaceholder: 'bridge local password',
  connectButton: 'Connect',
  connectingButton: 'Connecting…',
  useDevToken: 'use development token',
  invalidPort: 'Invalid port (1024..65535).',
  shortToken: (min) => `Token 1.1 too short: minimum ${min} characters.`,

  configFormAria: 'Configure provider',
  configAdvancedAria: 'Configure provider (advanced)',
  keySavedKeyring: (p) => `Key saved in the system keyring${p ? ` (${p})` : ''}. Choose a model.`,
  keySavedBridge: (p) => `Key saved in the bridge${p ? ` (${p})` : ''}. Choose a model.`,
  simpleIntroKeyring: 'Paste your AI key once: the app detects the provider, lists its models, and stores the key in the system keyring.',
  simpleIntroBridge: 'Paste your AI key: the bridge detects the provider and lists its available models. The key stays only in the bridge — it is not the local bridge token.',
  apiKeyLabel: 'AI API key',
  apiKeyPlaceholder: 'paste key here',
  detectProvider: 'Detect provider',
  detecting: 'Detecting…',
  forgetKey: 'Forget key',
  forgettingKey: 'Removing…',
  listingModels: 'Fetching provider catalog…',
  modelsReleased: (provider, countText) => `${provider ? `Provider: ${provider}. ` : ''}${countText} available for this key.`,
  modelSelectLabel: 'Model',
  useThisModel: 'Use this model',
  saving: 'Saving…',
  configureLater: 'configure later',
  advancedLink: 'advanced: custom endpoint',
  advancedIntroKeyring: 'OpenAI-compatible provider directly from the app. Your key is stored in the system keyring.',
  advancedIntroBridge: 'OpenAI-compatible provider via bridge. The key is sent once to the local process, never stored by the app.',
  providerLabel: 'Model provider',
  baseUrlLabel: 'Provider base URL',
  providerKeyLabel: 'AI API key (provider)',
  placeholderLocal: 'empty for this local provider',
  placeholderReuseKeyring: 'empty: uses key saved in keyring (same URL)',
  placeholderReuseBridge: 'empty: uses key saved in bridge (same URL)',
  save: 'Save',
  backToSimple: 'back to simple mode',
  configFootnoteKeyring: 'Only the base URL and model are stored in config; the key lives exclusively in the system keyring.',
  configFootnoteBridge: 'Only the base URL and model are remembered; the key is not stored in the app.',

  modelInputLabel: 'Provider model',
  modelPlaceholderList: 'choose from list or type',
  fetchModels: 'Fetch models',
  fetchingModels: 'Fetching…',
  refreshModels: 'Refresh',
  missingBaseUrl: 'Enter the provider base URL before fetching models.',
  missingKeyForModels: (label, nativeMode) =>
    nativeMode
      ? `Enter the ${label} API key to fetch models (stored in the system keyring).`
      : `Enter the ${label} API key to fetch models (kept only in the bridge).`,
  modelFallbackSuffix: ' You can still type the model name manually.',
  fetchingCatalog: 'Fetching provider catalog…',
  catalogCountHint: (countText) => `${countText} in list; type to filter.`,
  fetchOrTypeHint: 'Use “Fetch models” or type the model name.',
};

const ES: ChatStrings = {
  title: 'Asistente',
  openAssistant: 'Abrir el asistente',
  closeAssistant: 'Cerrar el asistente',
  configureProvider: 'Configurar el proveedor',
  configureProviderTitle: 'Configurar el proveedor de IA (clave de IA)',
  configuredStatus: (model) => `Configurado: ${model}`,
  notConfiguredStatus: 'modelo no configurado',
  bridgeDisconnected: 'bridge desconectado',
  nativeReady: 'chat nativo',
  consultingKeyring: 'Consultando configuración…',
  consultingBridge: 'Consultando el bridge…',
  providerHost: (host) => `proveedor: ${host}`,
  disconnectBridge: 'Desconectar',
  connectBridgeFirst: 'Conecta el bridge primero. El token del bridge es la contraseña local; la clave de IA va aquí en ⚙.',
  notConfiguredBannerNative: 'Modelo no configurado. Usa ⚙ para ingresar tu clave de IA (guardada en el llavero del sistema) y elegir el modelo.',
  notConfiguredBannerBridge: 'Modelo no configurado. Usa ⚙ para elegir el proveedor e ingresar tu clave (queda solo en el bridge).',
  emptyThread: 'Sesión vacía. Pregunta algo o pide un cambio en el modelo actual (ej.: “crea una sala 4×5 con puerta y ventana”).',
  assistantTyping: 'Asistente respondiendo…',
  undoNotice: 'El asistente puede modificar el proyecto; cada solicitud aplicada es un único paso de Deshacer.',
  inputLabel: 'Mensaje para el asistente',
  inputPlaceholder: 'Escribe al asistente… (Enter envía, Shift+Enter salto de línea)',
  send: 'Enviar',
  stop: 'Detener',
  deleteSession: 'Borrar sesión',
  deleteSessionConfirm: '¿Borrar esta sesión?',
  yesDelete: 'Sí, borrar',
  no: 'No',
  exportMd: 'Exportar .md',
  roleSystem: 'Sistema',
  roleUser: 'Tú',
  roleAssistant: 'Asistente',
  messageAt: (role, when) => `${role} a las ${when}`,

  sessionsLabel: 'Sesiones de este proyecto',
  newSessionOption: 'Nueva sesión',
  newSessionButton: 'Nueva sesión',
  newSessionEmptyHint: 'Esta sesión aún está vacía',
  newSessionHint: 'Iniciar una nueva conversación en este proyecto (la actual queda guardada)',

  confirmBeforeApply: 'Confirmar antes de aplicar',
  proposalAria: 'Confirmar antes de aplicar',
  proposalTitle: 'El asistente quiere modificar el proyecto',
  proposalHint: 'Tu respuesta vale para toda esta solicitud; todo lo que aplique es un único paso de Deshacer.',
  apply: 'Aplicar',
  discard: 'Descartar',
  undoRequest: 'Deshacer esta solicitud',
  undoing: 'Deshaciendo…',
  batchesApplied: (count) => (count === 1 ? '1 lote aplicado' : `${count} lotes aplicados`),

  connectTitle: '1) Conexión local (navegador / agente externo):',
  connectBody: 'conecta el bridge (la app web no abre puerto). El token de abajo es la contraseña local del bridge — no es la clave de IA; la clave va en ⚙.',
  bridgePortLabel: 'Puerto del bridge',
  bridgeTokenLabel: 'Token del bridge (contraseña local)',
  bridgeTokenPlaceholder: 'contraseña local del bridge',
  connectButton: 'Conectar',
  connectingButton: 'Conectando…',
  useDevToken: 'usar token de desarrollo',
  invalidPort: 'Puerto inválido (1024..65535).',
  shortToken: (min) => `Token 1.1 corto: mínimo ${min} caracteres.`,

  configFormAria: 'Configurar el proveedor',
  configAdvancedAria: 'Configurar el proveedor (avanzado)',
  keySavedKeyring: (p) => `Clave guardada en el llavero del sistema${p ? ` (${p})` : ''}. Elige el modelo.`,
  keySavedBridge: (p) => `Clave guardada en el bridge${p ? ` (${p})` : ''}. Elige el modelo.`,
  simpleIntroKeyring: 'Pega la clave de IA una vez: la app detecta el proveedor, lista los modelos y guarda la clave en el llavero del sistema.',
  simpleIntroBridge: 'Pega la clave de IA: el bridge detecta el proveedor y muestra los modelos disponibles. La clave queda solo en el bridge — no es el token local.',
  apiKeyLabel: 'Clave de IA',
  apiKeyPlaceholder: 'pega la clave aquí',
  detectProvider: 'Detectar proveedor',
  detecting: 'Detectando…',
  forgetKey: 'Olvidar clave',
  forgettingKey: 'Quitando…',
  listingModels: 'Consultando el catálogo del proveedor…',
  modelsReleased: (provider, countText) => `${provider ? `Proveedor: ${provider}. ` : ''}${countText} disponibles con esta clave.`,
  modelSelectLabel: 'Modelo',
  useThisModel: 'Usar este modelo',
  saving: 'Guardando…',
  configureLater: 'configurar después',
  advancedLink: 'avanzado: dirección personalizada',
  advancedIntroKeyring: 'Proveedor OpenAI-compatible directo desde la app. La clave se guarda en el llavero del sistema.',
  advancedIntroBridge: 'Proveedor OpenAI-compatible del bridge. La clave va una vez al proceso local, nunca a la app.',
  providerLabel: 'Proveedor del modelo',
  baseUrlLabel: 'URL base del proveedor',
  providerKeyLabel: 'Clave de IA (proveedor)',
  placeholderLocal: 'vacío en este proveedor local',
  placeholderReuseKeyring: 'vacío: usa la clave guardada en el llavero (misma URL)',
  placeholderReuseBridge: 'vacío: usa la clave guardada en el bridge (misma URL)',
  save: 'Guardar',
  backToSimple: 'volver al modo simple',
  configFootnoteKeyring: 'Solo la URL base y el modelo quedan en configuración; la clave vive únicamente en el llavero del sistema.',
  configFootnoteBridge: 'Solo la URL base y el modelo se recuerdan; la clave no se guarda en la app.',

  modelInputLabel: 'Modelo del proveedor',
  modelPlaceholderList: 'elige de la lista o escribe',
  fetchModels: 'Buscar modelos',
  fetchingModels: 'Buscando…',
  refreshModels: 'Actualizar',
  missingBaseUrl: 'Ingresa la URL base del proveedor antes de buscar los modelos.',
  missingKeyForModels: (label, nativeMode) =>
    nativeMode
      ? `Ingresa la clave de ${label} para buscar los modelos (se guardará en el llavero del sistema).`
      : `Ingresa la clave de ${label} para buscar los modelos (queda solo en el bridge).`,
  modelFallbackSuffix: ' El campo del modelo sigue aceptando el nombre escrito.',
  fetchingCatalog: 'Consultando el catálogo del proveedor…',
  catalogCountHint: (countText) => `${countText} en la lista; escribe para filtrar.`,
  fetchOrTypeHint: 'Usa “Buscar modelos” o escribe el nombre del modelo.',
};

const DICTS: Partial<Record<Lang, ChatStrings>> = { pt: PT, en: EN, es: ES };

export function chatStrings(lang: Lang): ChatStrings {
  return DICTS[lang] ?? EN;
}

export function useChatI18n(): ChatStrings {
  const lang = useI18n((s) => s.lang);
  return chatStrings(lang);
}
