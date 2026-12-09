# Regras da exportação IFC

Estas regras valem para **todo elemento, ferramenta ou disciplina nova** do Hestia (incluindo MEP) e para quem
altera um exportador existente. Elas existem porque cada uma já gerou erro real no validador da buildingSMART.
**Status:** regras escritas; a automação que as faz cumprir (R1, R2) ainda **não está implementada**. Ver "Automação prevista".

## Regras

**R1. Todo tipo de elemento do modelo tem destino declarado no IFC.**
Ao criar um tipo de elemento (ferramenta), registre na tabela de cobertura do exportador: ou a classe IFC que o
representa e o módulo que a escreve, ou "não exportado" com o motivo. Nenhum tipo fica sem entrada.

**R2. Todo tipo de elemento aparece na fixture "todos os elementos".**
A fixture passa pelo `ifc:bsi` (regras buildingSMART) e pelo `ifc:quality` (esquema, IfcOpenShell, geometria). Elemento
novo entra na fixture no mesmo PR que cria a ferramenta.

**R3. Classe e `PredefinedType` corretos.** Use a classe IFC4 mais específica que existe. `PredefinedType` coerente com o
tipo; `NOTDEFINED` quando o modelo não informa; nunca valores obsoletos. Quando há tipo (`IfcXxxType`), a ocorrência
deixa vazio o que o tipo já define (`PredefinedType`, `OperationType`, `PartitioningType`).

**R4. Nomes padrão são da buildingSMART; o que é nosso é `Hestia_*`.**
- Nunca crie `Pset_*` ou `Qto_*` que não exista no padrão (o prefixo é reservado: regra PSE001).
- Propriedade ou quantidade fora do padrão vai em `Hestia_<Assunto>` (ex.: `Hestia_Element`, `Hestia_StairQuantities`).
- Use o Pset/Qto padrão da classe quando existir (`Pset_WallCommon`, `Qto_SlabBaseQuantities`...), com os nomes e
  tipos de dado do padrão. `Reference` é `IfcIdentifier`. `Qto_*` leva `MethodOfMeasurement = 'BaseQuantities'`.
- Nomes lidos na importação aceitam também os antigos (`Pset_Hestia_*`) enquanto houver arquivos antigos.

**R5. Estrutura espacial e posicionamento.**
Todo produto está contido em um pavimento (ou agregado ao seu todo), nunca nos dois (SPS005). Partes agregadas usam
`PlacementRelTo` igual ao placement do todo (OJP001). `IfcSpace` é agregado ao pavimento; `IfcGrid` é contido.

**R6. Geometria.** Polilinha fechada repete a mesma referência de ponto (GEM111). Corpos usam o subcontexto
`Body`. Topo de parede com perfil (telhado, piso) é recortado por semiespaço, nunca fica passando do telhado.
Quantidades exportadas devem bater com a geometria exportada (comparação N2).

**R7. Sem entidades órfãs.** Material ou estilo que ninguém referencia não é escrito (IFC106).

**R8. Elemento novo, mapeamento completo.** Além do IFC, defina a ida e a volta: o que a importação lê de volta e o que
vai em `Hestia_*` para o round-trip exato. Ferramenta sem volta declarada precisa dizer isso na tabela de cobertura.

**R9. Nada vai para o gate com erro; aviso só com decisão registrada.** `ifc:bsi` e `ifc:quality` com 0 erros. Aviso que
permanece (hoje o GRF003) precisa de linha em `docs/ifc/ESTADO-validacao.md` explicando o motivo.

**R10. Licenças.** Referências de outros programas são só técnicas do padrão IFC. Código GPL (CreaBIM, ConstructCraft,
Arch3D) não é copiado.

## Checklist do PR de ferramenta nova

- [ ] Entrada na tabela de cobertura (R1) e instância na fixture "todos os elementos" (R2)
- [ ] Classe, `PredefinedType`, tipo × ocorrência (R3)
- [ ] Pset/Qto padrão com nomes e tipos corretos; o resto em `Hestia_*` (R4)
- [ ] Contenção, agregação e placement (R5); geometria e quantidades (R6, R7)
- [ ] Importação e round-trip (R8)
- [ ] `npm run ifc:bsi` e `npm run ifc:quality`: 0 erros (R9)

## MEP (futuro)

Quando o MEP estiver pronto, aplicam-se as mesmas regras, com o que é próprio do domínio: `IfcFlowSegment`,
`IfcFlowFitting`, `IfcFlowTerminal`, portas (`IfcDistributionPort` + `IfcRelConnectsPorts`), sistemas
(`IfcDistributionSystem` + `IfcRelAssignsToGroup`), Psets/Qtos padrão do MEP, e fixture MEP no gate.

## Automação prevista (não implementada)

1. Tabela de cobertura (R1) e teste que falha se um tipo de elemento do modelo não tiver entrada.
2. Fixture "todos os elementos" gerada a partir da tabela e teste que falha se faltar instância (R2).
3. `ifc:bsi` ligado ao `ifc:quality`, para o gate global (R9).
4. Helpers que recusam `Pset_*`/`Qto_*` fora da lista padrão (R4).
