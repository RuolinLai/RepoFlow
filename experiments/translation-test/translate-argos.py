"""
Translation test, step 2: translate samples.json with Argos Translate,
the engine LibreTranslate runs on, so the quality is the same.

Needs:  pip install argostranslate
Run:    python translate-argos.py
Adds an "argos" field to each sample in samples.json.
"""
import json
import pathlib
import time

import argostranslate.package
import argostranslate.translate

HERE = pathlib.Path(__file__).parent
PAIRS = [("en", "zh"), ("zh", "en")]

# Download the two language models once.
argostranslate.package.update_package_index()
available = argostranslate.package.get_available_packages()
installed = {(p.from_code, p.to_code) for p in argostranslate.package.get_installed_packages()}
for src, dst in PAIRS:
    if (src, dst) in installed:
        continue
    pkg = next(p for p in available if p.from_code == src and p.to_code == dst)
    print(f"downloading model {src}->{dst} ...")
    argostranslate.package.install_from_path(pkg.download())

samples = json.loads((HERE / "samples.json").read_text(encoding="utf-8"))
start = time.time()
for i, s in enumerate(samples, 1):
    s["argos"] = argostranslate.translate.translate(s["text"], s["from"], s["to"])
    print(f"[{i}/{len(samples)}] {s['argos'][:60]}")

(HERE / "samples.json").write_text(json.dumps(samples, ensure_ascii=False, indent=2), encoding="utf-8")
print(f"done in {time.time() - start:.0f}s")
