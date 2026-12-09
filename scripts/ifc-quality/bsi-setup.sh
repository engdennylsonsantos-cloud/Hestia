#!/usr/bin/env bash
# Prepara o validador local das regras normativas da buildingSMART (ifc-gherkin-rules), o mesmo conjunto que o
# Validation Service (validate.buildingsmart.org) usa nas camadas "Normative IFC Rules" e "Industry Practices".
# Não precisa de login nem de rede depois do setup. Uso: scripts/ifc-quality/bsi-setup.sh [pasta]
set -euo pipefail
DIR="${1:-${BSI_GHERKIN_DIR:-$HOME/.cache/hestia/ifc-gherkin-rules}}"
mkdir -p "$(dirname "$DIR")"
if [ ! -d "$DIR/.git" ]; then
  GIT_LFS_SKIP_SMUDGE=1 git clone --depth 1 https://github.com/buildingSMART/ifc-gherkin-rules "$DIR"
fi
# O submódulo do modelo de dados fica vazio no clone raso: clonamos à parte.
if [ ! -f "$DIR/ifc_validation_models/models.py" ]; then
  rm -rf "$DIR/ifc_validation_models"
  GIT_LFS_SKIP_SMUDGE=1 git clone --depth 1 https://github.com/buildingSMART/ifc-validation-data-model "$DIR/ifc_validation_models"
fi
python3 -m pip install -q ifcopenshell behave==1.2.6 mpmath numpy pandas tabulate pyparsing pydantic rtree \
  lark-parser==0.12.0 pyspellchecker shapely pydot networkx python-dotenv pyproj django sqlalchemy sqlalchemy_utils
echo "ok: $DIR (use BSI_GHERKIN_DIR=$DIR)"
