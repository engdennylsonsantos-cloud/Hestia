import { editor } from '../../../editor/controller.ts';
import { useFamilia } from '../../familia/familiaStore.ts';
import { useMontarFila } from '../../MontarFila.tsx';
import { useOrcamento } from '../../OrcamentoProjeto.tsx';
import { usePaletaMoveis } from '../../PaletaMoveis.tsx';
import { iniciarInsercaoDeLuminaria } from '../lightFixture.ts';
import { t } from '../model.ts';
import type { ActionDef } from './ctx.ts';
import { openDialog } from './helpers.ts';

/** Gerenciar e suplementos: diálogos de projeto, importação e as paletas de conteúdo. */
export const manageActions = {
  // PEDIDO: `material.criar` — o diálogo de materiais cria e edita materiais do projeto; falta a ação no registro.
  materials: { label: t('Materiais', 'Materials'), icon: 'materialSphere', run: openDialog('materials') },
  externalTools: {
    label: t('Ferramentas externas', 'External Tools'),
    icon: 'component',
    hint: t('Conecta programas externos (como o renderizador) ao modelo.', 'Connect external programs (such as the renderer) to the model.'),
    run: openDialog('externalTools'),
  },
  pluginManager: {
    label: t('Gerenciar suplementos', 'Manage Add-Ins'),
    icon: 'component',
    hint: t('Lista todos os suplementos: instala, atualiza, ajusta permissões, mostra o registro e os dados. Atalho: Alt+Shift+P.', 'Lists every add-in: install, update, adjust permissions, view the log and the data. Shortcut: Alt+Shift+P.'),
    run: openDialog('pluginManager'),
  },
  importCad: {
    label: t('Importar CAD (DXF)', 'Import CAD'),
    icon: 'open',
    hint: t('Insere um desenho DXF no nível, como um objeto só, com as camadas do arquivo.', 'Insert a DXF drawing on the level as a single object, with the file layers.'),
    run: openDialog('importCad'),
  },
  importFurniture: { label: t('Importar móvel', 'Import furniture'), icon: 'open', hint: t('Traz um móvel 3D de um arquivo (.skp, .glb, .obj...) para o projeto.', 'Brings a 3D piece of furniture from a file (.skp, .glb, .obj...) into the project.'), run: openDialog('importFurniture') },
  myBlocks: { label: t('Meus blocos', 'My blocks'), icon: 'layers', hint: t('Lista os blocos do projeto para colocar mais cópias.', 'Lists the project blocks so you can place more copies.'), run: openDialog('importFurniture', 'blocks') },
  manageCad: {
    label: t('Gerenciar CAD', 'Manage CAD'),
    icon: 'layers',
    hint: t('Lista os desenhos DXF importados: visibilidade, enquadramento, renomear e excluir.', 'Lists imported DXF drawings: visibility, framing, rename and delete.'),
    run: openDialog('manageCad'),
  },
  levels: { label: t('Gerenciar níveis', 'Manage Levels'), icon: 'level', hint: t('Cria e edita os níveis do projeto.', 'Create and edit project levels.'), run: openDialog('levels') },
  levelTool: { label: t('Nível (LL)', 'Level (LL)'), icon: 'level', hint: t('Cria um nível no corte ou elevação: clique no início e no fim da linha horizontal.', 'Creates a level in a section or elevation.'), run: () => editor.setTool('level') },
  lineWeights: { label: t('Espessuras de linha', 'Line Weights'), icon: 'detail', hint: t('Pesos de linha por escala, por categoria e limites de detalhe.', 'Line weights by scale and category.'), run: openDialog('lineWeights') },
  lineStyles: { label: t('Estilos de linha', 'Line Styles'), icon: 'detail', hint: t('Cria e edita estilos de linha: peso, cor, padrão de traço e rótulo de comprimento.', 'Create and edit line styles: weight, color, dash pattern and length label.'), run: openDialog('lineStyles') },
  penSets: { label: t('Conjuntos de penas', 'Pen Sets'), icon: 'pen', hint: t('Escolha um conjunto pronto de penas e hachuras (padrão, prancha técnica, leve, forte).', 'Choose a ready-made set of pens and hatches (standard, technical sheet, light, heavy).'), run: openDialog('penSets') },
  units: { label: t('Unidades do projeto', 'Project Units'), icon: 'type', hint: t('Unidades de comprimento, área, volume, ângulo e inclinação do projeto.', 'Project units for length, area, volume, angle and slope.'), shortcut: 'unidades', run: openDialog('units') },
  shortcutsConfig: { label: t('Atalhos de teclado…', 'Keyboard Shortcuts…'), icon: 'help', run: openDialog('shortcutsConfig') },
  shortcuts: { label: t('Lista de atalhos', 'Shortcut List'), icon: 'help', run: openDialog('shortcuts') },
  familyEditor: { label: t('Criador de componentes', 'Component Creator'), icon: 'familyEditor', hint: t('Crie e edite componentes e móveis paramétricos: caixaria, portas, gavetas, ferragens e acabamento (Meus modelos).', 'Create and edit parametric components and furniture: carcass, doors, drawers, hardware and finish (My models).'), run: () => useFamilia.getState().abrir() },
  componentLibrary: { label: t('Biblioteca', 'Library'), icon: 'componentLibrary', hint: t('Paleta de móveis padrão: clique ou arraste para posicionar no 3D ou na planta.', 'Standard furniture palette: click or drag to place in 3D or plan.'), run: () => usePaletaMoveis.getState().alternar(), pressed: () => usePaletaMoveis.getState().aberta },
  componentBudget: { label: t('Orçamento do projeto', 'Project Budget'), icon: 'componentBudget', hint: t('Soma peças, ferragens e custo de todos os componentes do projeto.', 'Sums parts, hardware and cost of every component in the project.'), run: () => useOrcamento.getState().abrir() },
  componentRun: { label: t('Montar fila', 'Build Run'), icon: 'componentRun', hint: t('Monta uma fila de módulos contra a face de uma parede reta selecionada.', 'Builds a run of modules against the face of a selected straight wall.'), run: () => useMontarFila.getState().abrir() },
  // Luminária (L4 · LUMINARIA §1): coloca uma instância da categoria Iluminação pelo mesmo caminho da Biblioteca.
  lightFixture: {
    label: t('Luminária', 'Lighting'),
    icon: 'component',
    hint: t('Coloca uma luminária da categoria Iluminação na planta ou no 3D; R gira 90° e Esc cancela.', 'Places a luminaire from the Lighting category in the plan or 3D view; R rotates 90° and Esc cancels.'),
    run: () => { iniciarInsercaoDeLuminaria(); },
    disabled: (c) => (c.view === 'plan' || c.view === '3d' ? false : t('Só em planta ou 3D.', 'Plan or 3D views only.')),
  },
} satisfies Record<
  'materials' | 'externalTools' | 'pluginManager' | 'importCad' | 'importFurniture' | 'myBlocks' | 'manageCad'
  | 'levels' | 'levelTool' | 'lineWeights' | 'lineStyles' | 'penSets' | 'units' | 'shortcutsConfig' | 'shortcuts' | 'familyEditor'
  | 'componentLibrary' | 'componentBudget' | 'componentRun' | 'lightFixture',
  ActionDef
>;
