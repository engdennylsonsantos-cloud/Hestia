# Estado — exportação IFC até 0 erros (retomada)

Objetivo: o IFC do Hestia passar **sem erro e sem aviso** nas regras normativas da buildingSMART, e as paredes
anexadas ao telhado saírem aparadas (oitão). Branch de trabalho: `claude/intelligent-feynman-7x0hnm`.

## Como medir (local, sem login)

```bash
scripts/ifc-quality/bsi-setup.sh          # 1x: clona ifc-gherkin-rules + instala ifcopenshell/behave (BSI_GHERKIN_DIR)
npm run ifc:bsi                            # exporta os 6 modelos e roda as regras da buildingSMART em cada um
python3 scripts/ifc-quality/bsi-rules.py arquivo.ifc --verbose
```

É o mesmo motor das camadas *Normative IFC Rules* e *Industry Practices* do `validate.buildingsmart.org`
(modo TESTING, sem banco). Falta só o envio manual final para conferir a versão das regras do serviço.

> **Situação (2026-12-09):** 0 erros nos 6 modelos de partida; resta 1 aviso (GRF003, CRS: depende de decisão sobre georreferência). GEM052 resolvido (subcontexto `Body`). Topo de parede anexada ao telhado implementado e verificado.

## Linha de base (2026-12-09, `house2.ifc`): 68 erros, 12 avisos

| Regra | Problema | Correção planejada |
|---|---|---|
| PSE001 | `Pset_Hestia_*` não é conjunto padrão | renomear para `Hestia_*`; importador aceita os dois |
| IFC102 | `IfcWall.PredefinedType = STANDARD` obsoleto | `NOTDEFINED` (importador aceita os dois) |
| BLT001/BLT002/OJT001 | porta/janela com tipo repetem `OperationType`/`PartitioningType`/`PredefinedType` | ocorrência com `$` quando há tipo |
| QTY001 | `Qto_*` sem `MethodOfMeasurement = 'BaseQuantities'` | preencher |
| GEM111 | polilinha com primeiro e último ponto distintos por referência | reutilizar a mesma `IfcCartesianPoint` |
| IFC106 | recurso (ponto/estilo) sem referência de entidade raiz | achar quem fica órfão |
| GEM052 | contexto geométrico sem subcontexto | subcontexto `Body` |
| GRF003 | `IfcBuilding` sem `IfcProjectedCRS` | decidir (aviso) |

Topo da parede anexada ao telhado: `ResolvedWall.profileTop` não chega ao exportador (`apps/web/src/editor/ifcExport.ts`
`wallsOfLevel`); corrigir com semiespaços (`IfcBooleanClippingResult` + `IfcPolygonalBoundedHalfSpace`).

## Progresso

- [x] Validador local montado (`bsi-setup.sh`, `bsi-rules.py`, `npm run ifc:bsi`)
- [ ] Corrigir as regras acima, uma por commit
  - [x] PSE001: `Pset_Hestia_*` → `Hestia_*` (import lê os dois; `Hestia_Generic` para o objeto genérico)
  - [x] IFC102: `IfcWall` `NOTDEFINED`; BLT001/BLT002/OJT001: ocorrência de porta/janela sem `PredefinedType`/`OperationType`/`PartitioningType` (ficam no tipo; porta de mão invertida usa tipo `(mirrored)`) → `house2` 68→20 erros
  - [x] QTY001 (`MethodOfMeasurement='BaseQuantities'`), GEM111 (polilinha fecha com a mesma referência), IFC106 (sem `IFCMATERIAL` órfão: material só de peça ganha só o `IFCSURFACESTYLE`) → `house2`, `studio`, `esquadrias`: **0 erros** (restam GEM052 e GRF003, avisos)
  - [x] Estrutura e quantidades: `IfcSpace` agregado ao pavimento (SPS002); `IfcGrid` contido no edifício (SPS007); águas de telhado e lances de escada com placement relativo ao todo e fora da contenção (OJP001, SPS005); atributos obsoletos do `IfcStairFlight` → `Pset_StairFlightCommon` (IFC102); `Qto_CoveringBaseQuantities` no forro, `Width` na laje, `Hestia_StairQuantities`/`Hestia_RoofQuantities` para o que não é padrão (QTY001) → **os 6 modelos de partida: 0 erros**
- [x] Topo de parede anexada ao telhado por semiespaços (`ifcWallTop.ts`, representação `Clipping`): oitão de 6 m medido no IfcOpenShell = 3,205 m nas pontas e 4,105 m na cumeeira, sem sobra; teste `ifcWallTop.test.ts`
  - [x] Teste ponta a ponta (`tests/ifc-export/oitao-telhado.test.ts`) e fixture `casa-oitao` (0 erros nas regras; topo medido no IfcOpenShell: 3,205 m no beiral, 4,105 m na cumeeira) + interferência parede × telhado contra o perfil do motor
  - [ ] Parede curva/inclinada anexada ao telhado sai plana, **de propósito, igual ao aplicativo**: a curva não usa perfil no motor (`roofWall.ts`: "Parede curva não usa perfil"), e na inclinada reta o motor calcula o perfil mas o 3D monta o topo por faixas em degraus, sem regra definida para a inclinação contra a face do telhado. Aparar só no IFC faria IFC e programa discordarem. Caminho: implementar primeiro no motor (curva e inclinada seguirem o telhado) e depois reproduzir no exportador com o mesmo critério.
- [x] GEM052: `IfcGeometricRepresentationSubContext` `Body` (MODEL_VIEW), usado por todos os corpos
- [x] PSE001 residual: `Reference` dos `Pset_*Common` é `IfcIdentifier`
- [x] Erro de esquema (`validate.py`): relação das janelas com um painel por `IfcRelDefinesByProperties` → `ifc:quality`: 0 erros nos 6 modelos
- [x] GRF003 (fase 1, como o Revit): `TrueNorth` da Localização + `IfcProjectedCRS` (EPSG SIRGAS 2000 / UTM, conferido no PROJ) + `IfcMapConversion` quando a Localização tem zona/hemisfério (ou lat/lon). Fixture `casa-georref`: 0 erros, 0 avisos; IfcOpenShell reproduz `coordenadaReal` (~2 µm). Os demais modelos de teste não têm localização e mantêm só o aviso GRF003, por desenho.
- [x] **Sinal do diálogo de Localização corrigido (decisão do usuário):** no modo "quadrícula" o norte verdadeiro agora é quadrícula − γ (antes + γ), e a inversa (seta de norte, troca de modo) é verdadeiro + γ. Testado com a referência do PROJ (São Paulo, γ = +0,651415°). Projetos que usaram esse modo com zona e coordenadas têm o norte salvo alterado em até ~3°; nos modos verdadeiro e parede nada muda.
- [x] Fase 2 (decidido pelo usuário: opção b, tecnicamente correta): `TrueNorth` = θ (norte verdadeiro); o eixo X do `IfcMapConversion` e a `coordenadaReal` do app usam θg = θ + γ (`anguloQuadricula`, função única; γ = convergência meridiana quando há zona e latitude/longitude; sem elas, θg = θ). Conferido contra o PROJ (SP: γ ≈ +0,6514°, 100 m ao norte verdadeiro = (−1,1368; 99,99) na quadrícula).
- [ ] Rodar nos 6 modelos de partida + casos novos até 0/0
- [ ] Ligar `ifc:bsi` no gate (`ifc:quality`)
- [x] Regras para elemento novo escritas em `docs/ifc/regras-exportacao.md` (só texto; a automação R1/R2 ainda não existe)
- [x] Tabela de cobertura (`ifcCobertura.ts`, tipada por `Element['kind']`), fixture `todos-elementos` e teste `cobertura.test.ts` (R1/R2). A fixture revelou e corrigiu: `Pset_StairFlightCommon` com `IfcCountMeasure` (PSE001) e `IfcGrid` sem eixos numa direção (agora sai aviso e não se escreve a grade). 9 fixtures: 0 erros.
- [x] Gate: `ifc:quality` agora falha com erro de esquema ou erro/aviso das regras da buildingSMART (exceto GRF003 permitido); sem as regras instaladas avisa, e falha com `HESTIA_BSI_OBRIGATORIO=1` (CI). `docs/decisoes/0020-ifc.md` atualizado.
- [x] Tipos com kernel (cortina, guarda-corpo, massa, terreno) validados via `IFC_DUMP_DIR` nos testes wasm: achou e corrigiu OJP001 (peças agregadas da cortina e do guarda-corpo com placement relativo ao todo), QTY001 (`Qto_CurtainWallQuantities` padrão + `Hestia_CurtainWallQuantities`) e OJT001 (`PredefinedType` do guarda-corpo só no tipo). Agora 0 erros. Não é gate automático (precisa do wasm).
- [x] Lote (`lot`) exportado: `IfcAnnotation` com polilinha fechada, contida no `IfcSite` (o `IfcSite` não admite representação, SPS008). Fixture `todos-elementos`, 0 erros.
- [x] Móvel importado (`furniture`) exportado como `IfcFurniture` com malha das peças no mundo (espelhado inverte a ordem dos vértices). Fixture `todos-elementos`, 0 erros.
- [x] Massa, terreno, guarda-corpo e cortina: o job `wasm` do CI grava o IFC dos testes (`IFC_DUMP_DIR`) e roda as regras da buildingSMART (`--warnings-fail --permitir=GRF003`); o job é `continue-on-error`, então aparece no CI sem bloquear o merge.
- [ ] Upload manual no serviço oficial (usuário)

Licenças: CreaBIM/ConstructCraft/Arch3D são GPL-3.0 (o Hestia é MIT): só técnicas do padrão IFC, nada de código copiado.

- [x] GRF003 sem localização: decisão mantida (como Revit, BIMCraft, CreaBIM, BimCraft: só se escreve CRS quando o usuário o define; nada é inventado). Ao salvar o IFC, o app avisa que o arquivo sai sem georreferência (`avisoSemGeorreferencia`). Conferido nos repositórios abertos: o BimCraft (getcadcraft) também corrige o `TrueNorth` pela convergência da grade, como a opção (b).
