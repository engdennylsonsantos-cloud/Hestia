"""Roda as regras normativas do IFC (ifc-gherkin-rules) num ou mais IFC, localmente e sem login.

Uso: python scripts/ifc-quality/bsi-rules.py arquivo.ifc [outro.ifc ...] [--warnings-fail] [--permitir=GRF003,...] [--verbose]

É o mesmo motor do serviço oficial de validação (camadas "Normative IFC Rules" e "Industry Practices"). Roda em modo TESTING
(o repositório das regras o usa nos próprios testes), que dispensa banco de dados. Sai com código 1 se houver erro
(ou aviso, com --warnings-fail; `--permitir=CODIGOS` isenta avisos de regras com decisão registrada, ex.: GRF003). Prepare com `scripts/ifc-quality/bsi-setup.sh`; `BSI_GHERKIN_DIR` aponta a pasta.
"""
import base64
import collections
import json
import os
import subprocess
import sys
import tempfile

GHERKIN = os.environ.get("BSI_GHERKIN_DIR", os.path.expanduser("~/.cache/hestia/ifc-gherkin-rules"))


def run(path: str) -> list[dict]:
    fd, out = tempfile.mkstemp(suffix=".json")
    os.close(fd)
    subprocess.run(
        [sys.executable, "-m", "behave", "--tags=-disabled",
         "--define", f"input={os.path.abspath(path)}",
         "--define", "execution_mode=ExecutionMode.TESTING",
         "--define", "max_outcomes_per_rule=10",
         "--define", "purepythonparser=False",
         "-f", "outcome_embedding_json", "-o", out],
        cwd=GHERKIN, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
    with open(out, encoding="utf-8") as f:
        features = json.load(f)
    os.unlink(out)
    found = []
    for feat in features:
        for el in feat.get("elements", []):
            blob = el.get("validation_outcomes")
            if not blob:
                continue
            for o in json.loads(base64.b64decode(blob[0]["data"])):
                sev = str(o.get("severity", "")).upper()
                if "ERR" in sev or "WARN" in sev:
                    found.append({"rule": feat["name"], "sev": "ERROR" if "ERR" in sev else "WARNING", **o})
    return found


def main() -> int:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not args or not os.path.isdir(GHERKIN):
        print(__doc__)
        print(f"(pasta das regras: {GHERKIN} {'não existe: rode bsi-setup.sh' if not os.path.isdir(GHERKIN) else ''})")
        return 2
    verbose = "--verbose" in sys.argv
    permitidos = tuple(c for a in sys.argv[1:] if a.startswith("--permitir=") for c in a.split("=", 1)[1].split(",") if c)
    bad = False
    for path in args:
        found = run(path)
        by = collections.defaultdict(list)
        for o in found:
            by[(o["sev"], o["rule"])].append(o)
        errors = sum(1 for o in found if o["sev"] == "ERROR")
        warns = len(found) - errors
        print(f"{path}: {errors} erro(s), {warns} aviso(s) em {len(by)} regra(s)")
        for (sev, rule), items in sorted(by.items()):
            first = items[0]
            print(f"  {sev:7} {rule[:78]}  x{len(items)}  #{first.get('instance_id')}  {str(first.get('observed'))[:90]}")
            if verbose:
                print(f"          esperado: {str(first.get('expected'))[:140]}")
        # Avisos de regras permitidas (decisão registrada em docs/ifc/ESTADO-validacao.md) não derrubam o gate.
        warns_contam = sum(1 for o in found if o["sev"] == "WARNING" and not o["rule"].startswith(permitidos))
        if errors or ("--warnings-fail" in sys.argv and warns_contam):
            bad = True
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
