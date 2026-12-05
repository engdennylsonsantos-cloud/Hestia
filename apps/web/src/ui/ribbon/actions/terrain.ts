import { definirMapaCorteAterro } from '@hestia/engine';
import { editor } from '../../../editor/controller.ts';
import { useUi } from '../../../editor/state.ts';
import { abrirImportTerreno } from '../../../editor/terrenoImport.ts';
import { abrirLocalizacao } from '../../dialogs/localizacaoAberta.ts';
import { abrirLoteRumos } from '../../dialogs/loteRumosAberto.ts';
import { abrirLoteSchedule } from '../../dialogs/loteScheduleAberta.ts';
import { abrirTerrenoSchedule } from '../../dialogs/terrenoScheduleAberta.ts';
import { ativarTopografia, editarTerreno } from '../../terrainActions.ts';
import { t } from '../model.ts';
import { ctxNow, type ActionDef } from './ctx.ts';
import { ativarRegiao, regiaoAtiva, semTerrenoNoProjeto } from './helpers.ts';

/** Topografia, regiões, lote e o mapa de corte e aterro. */
export const terrainActions = {
  // PEDIDO: `terreno.criar` — os pontos e as curvas são desenhados pela ferramenta; falta ação que receba a lista.
  terrenoPontos: {
    label: t('Colocar pontos', 'Place Points'),
    icon: 'terrPoints',
    hint: t('Cada clique coloca um ponto do terreno na cota do campo "Cota".', 'Each click places a terrain point at the elevation of the "Elevation" field.'),
    run: () => void ativarTopografia('pontos', editor),
  },
  terrenoCurvas: {
    label: t('Desenhar curvas', 'Draw Contours'),
    icon: 'terrContours',
    hint: t('Desenha curvas de nível; Enter conclui a curva e a cota avança pelo "Passo".', 'Draws contour lines; Enter finishes the curve and the elevation advances by the "Step".'),
    run: () => void ativarTopografia('curvas', editor),
  },
  regiaoSubdivisao: {
    label: t('Subdivisão', 'Subregion'),
    icon: 'terrSubregion',
    hint: t('Desenha um polígono sobre o terreno: divide a superfície e define o material e a permeabilidade.', 'Draws a polygon over the terrain: splits the surface and sets its material and permeability.'),
    run: () => ativarRegiao('subdivisao'),
    pressed: regiaoAtiva('subdivisao'),
    disabled: semTerrenoNoProjeto,
  },
  regiaoPlataforma: {
    label: t('Plataforma', 'Building Pad'),
    icon: 'terrPad',
    hint: t('Desenha um plano de cota fixa sobre o terreno (bordas verticais); corta e aterra o terreno existente.', 'Draws a flat pad at a fixed elevation over the terrain (vertical edges); cuts and fills the existing terrain.'),
    run: () => ativarRegiao('plataforma'),
    pressed: regiaoAtiva('plataforma'),
    disabled: semTerrenoNoProjeto,
  },
  regiaoPlataformaElemento: {
    label: t('Plataforma por elemento', 'Building Pad by Element'),
    icon: 'terrPadElem',
    hint: t('Clique numa laje ou piso: copia o contorno e usa a face inferior como cota da plataforma.', 'Click a slab or floor: copies its outline and uses its bottom face as the pad elevation.'),
    run: () => ativarRegiao('plataforma', true),
    pressed: regiaoAtiva('plataforma', true),
    disabled: semTerrenoNoProjeto,
  },
  regiaoNivelada: {
    label: t('Região nivelada', 'Graded Region'),
    icon: 'terrGraded',
    hint: t('Desenha um plano de cota fixa com taludes (1,5 de corte e 2 de aterro por padrão) sobre o terreno.', 'Draws a flat region at a fixed elevation with side slopes (1.5 cut and 2 fill by default) over the terrain.'),
    run: () => ativarRegiao('nivelada'),
    pressed: regiaoAtiva('nivelada'),
    disabled: semTerrenoNoProjeto,
  },
  // PEDIDO: `lote.criar` — o polígono do lote vem do desenho ou da tabela de rumos; falta ação com o contorno.
  loteDesenhar: {
    label: t('Desenhar', 'Draw'),
    icon: 'lotDraw',
    hint: t('Desenha o polígono do lote (linhas de propriedade); o primeiro lado desenhado é a frente.', 'Draws the lot polygon (property lines); the first side drawn is the front.'),
    run: () => editor.setTool('lot'),
    pressed: (c) => c.tool === 'lot',
  },
  lotePorTabela: {
    label: t('Por tabela…', 'From Table…'),
    icon: 'lotTable',
    hint: t('Cria o lote por uma tabela de azimutes e distâncias, com o erro de fechamento ao vivo.', 'Creates the lot from a table of azimuths and distances, with a live closing error.'),
    run: abrirLoteRumos,
  },
  indicesLote: {
    label: t('Índices do lote', 'Lot Indices'),
    icon: 'lotIndices',
    hint: t('Abre a tabela dos índices de cada lote (taxa de ocupação, coeficiente e permeabilidade) com os limites, a marca e exportação em CSV.', 'Opens the table of each lot\'s indices (site coverage, floor area ratio and permeability) with the limits, the mark and CSV export.'),
    run: abrirLoteSchedule,
  },
  importTerreno: {
    label: t('Importar levantamento…', 'Import Survey…'),
    icon: 'terrImport',
    hint: t('Cria o terreno a partir de um levantamento DXF ou CSV.', 'Creates the terrain from a DXF or CSV survey.'),
    run: abrirImportTerreno,
  },
  editTerreno: {
    label: t('Editar terreno', 'Edit Terrain'),
    icon: 'terrEdit',
    hint: t('Edita pontos, curvas, linhas de quebra e borda do terreno selecionado.', 'Edits points, contours, breaklines and boundary of the selected terrain.'),
    run: () => {
      const c = ctxNow();
      editarTerreno(c.p, c.selection, c.levelId, (id) => editor.setTool(id));
    },
  },
  // PEDIDO: `localizacao.definir` — o diálogo grava coordenadas, altitude e norte; falta ação equivalente.
  localizacao: {
    label: t('Localização', 'Location'),
    icon: 'nav',
    hint: t('Coordenadas reais da origem, altitude da cota zero e norte verdadeiro do projeto.', 'Real coordinates of the origin, ground-zero altitude and true north of the project.'),
    run: abrirLocalizacao,
  },
  corteAterro: {
    label: t('Corte e aterro', 'Cut and Fill'),
    icon: 'terrCutFill',
    hint: t('Abre a tabela de volumes de corte e aterro por região e por terreno, com exportação em CSV.', 'Opens the cut and fill volume table per region and per terrain, with CSV export.'),
    run: abrirTerrenoSchedule,
  },
  mapaCorteAterro: {
    label: t('Mapa de corte e aterro', 'Cut and Fill Map'),
    icon: 'terrCutFillMap',
    hint: t('Pinta na planta o corte de vermelho e o aterro de azul.', 'Paints cut red and fill blue on the plan.'),
    run: () => {
      const ligar = !useUi.getState().mapaCorteAterro;
      definirMapaCorteAterro(ligar);
      useUi.setState((x) => ({ mapaCorteAterro: ligar, previewTick: x.previewTick + 1 }));
    },
    pressed: (c) => c.mapaCorteAterro,
  },
} satisfies Record<
  'terrenoPontos' | 'terrenoCurvas' | 'regiaoSubdivisao' | 'regiaoPlataforma' | 'regiaoPlataformaElemento'
  | 'regiaoNivelada' | 'loteDesenhar' | 'lotePorTabela' | 'indicesLote' | 'importTerreno' | 'editTerreno'
  | 'localizacao' | 'corteAterro' | 'mapaCorteAterro',
  ActionDef
>;
