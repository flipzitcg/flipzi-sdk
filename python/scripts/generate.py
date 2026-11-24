"""Generate src/flipzi/models.py (TypedDicts) from ../spec/openapi.yaml (shared with js/).

    python scripts/generate.py          write the file
    python scripts/generate.py --check  exit 1 if the file on disk is stale

PyYAML is a development dependency only; the generated module needs nothing
beyond `typing`. Every TypedDict uses the functional form, so keys that are not
identifiers (`7d`, `30d`) work, and is total=False: the API omits keys that do
not apply (plan-gated fields, optional blocks).
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
SPEC = ROOT.parent / "spec" / "openapi.yaml"
OUT = ROOT / "src" / "flipzi" / "models.py"

spec = yaml.safe_load(SPEC.read_text(encoding="utf-8"))
SCHEMAS: dict = spec["components"]["schemas"]

classes: dict[str, str] = {}  # name -> source
order: list[str] = []


def pascal(*parts: str) -> str:
    out = ""
    for p in parts:
        for w in re.split(r"[^A-Za-z0-9]+", p):
            if w:
                out += w[0].upper() + w[1:]
    if out and out[0].isdigit():
        out = "N" + out
    return out


def ref_name(ref: str) -> str:
    return ref.rsplit("/", 1)[-1]


def merged_properties(schema: dict) -> tuple[dict, list[str], str]:
    """Flatten allOf into one property map. Returns (properties, required, description)."""
    props: dict = {}
    required: list[str] = []
    desc = schema.get("description", "")
    parts = list(schema.get("allOf", []))
    if "properties" in schema:
        parts.append({"properties": schema["properties"], "required": schema.get("required", [])})
    for part in parts:
        if "$ref" in part:
            part = SCHEMAS[ref_name(part["$ref"])]
        if "allOf" in part:
            p, r, _ = merged_properties(part)
            props.update(p)
            required += r
        elif "properties" in part:
            props.update(part["properties"])
            required += part.get("required", [])
    return props, required, desc


def is_object(schema: dict) -> bool:
    return "properties" in schema or (
        "allOf" in schema and any("properties" in p or "$ref" in p for p in schema["allOf"])
        and not (len(schema["allOf"]) == 1 and "$ref" in schema["allOf"][0] and "properties" not in schema)
    )


def annotate(schema: dict | None, hint: str) -> str:
    """Python type expression for a schema; registers TypedDicts as needed."""
    if not schema:
        return "Any"
    nullable = schema.get("nullable", False)
    t = _annotate(schema, hint)
    if nullable and not t.startswith("Optional["):
        t = f"Optional[{t}]"
    return t


def _annotate(s: dict, hint: str) -> str:
    if "$ref" in s:
        name = ref_name(s["$ref"])
        emit_component(name)
        return name
    if "allOf" in s and len(s["allOf"]) == 1 and "properties" not in s:
        return _annotate(s["allOf"][0], hint)
    for key in ("oneOf", "anyOf"):
        if key in s:
            opts = []
            for i, o in enumerate(s[key]):
                a = annotate(o, f"{hint}{i}")
                if a not in opts:
                    opts.append(a)
            return opts[0] if len(opts) == 1 else f"Union[{', '.join(opts)}]"
    if "enum" in s:
        return "Literal[" + ", ".join(repr(v) for v in s["enum"] if v is not None) + "]"
    if is_object(s):
        emit_typed_dict(hint, s)
        return hint
    t = s.get("type")
    if t == "array":
        return f"List[{annotate(s.get('items'), hint + 'Item')}]"
    if t == "object" or "additionalProperties" in s:
        ap = s.get("additionalProperties")
        if isinstance(ap, dict) and ap:
            return f"Dict[str, {annotate(ap, hint + 'Value')}]"
        return "Dict[str, Any]"
    return {"string": "str", "integer": "int", "number": "float", "boolean": "bool"}.get(t, "Any")


def emit_component(name: str) -> None:
    if name in classes:
        return
    s = SCHEMAS[name]
    if is_object(s) or "allOf" in s:
        emit_typed_dict(name, s)
    else:
        classes[name] = "pending"
        expr = annotate(s, name + "Value")
        doc = s.get("description", "").strip().splitlines()
        comment = f"#: {doc[0]}\n" if doc else ""
        classes[name] = f"{comment}{name} = {expr}\n"
        order.append(name)


def emit_typed_dict(name: str, s: dict) -> None:
    if name in classes:
        return
    classes[name] = "pending"  # break cycles
    props, _required, desc = merged_properties(s)
    fields = []
    for key, sub in props.items():
        fields.append(f"        {key!r}: {annotate(sub, pascal(name, key))!r},")
    doc = " ".join(desc.split())
    lines = [f"{name} = TypedDict(", f"    {name!r},", "    {"] + fields + ["    },", "    total=False,", ")"]
    src = "\n".join(lines) + "\n"
    if doc:
        src = f'{src}{name}.__doc__ = {doc!r}\n'
    classes[name] = src
    order.append(name)


# Every component schema, then each Data API operation's 200 body.
for name in SCHEMAS:
    emit_component(name)

ops = []
for path, item in spec["paths"].items():
    for method, op in item.items():
        if not isinstance(op, dict) or "operationId" not in op:
            continue
        if "servers" in item or "servers" in op:  # scanner host, not this client
            continue
        ok = op.get("responses", {}).get("200", {})
        schema = ok.get("content", {}).get("application/json", {}).get("schema")
        name = pascal(op["operationId"]) + "Response"
        if name.startswith("Get"):
            name = name[3:]
        ops.append((op["operationId"], name, method.upper(), path))
        if schema:
            if "$ref" in schema:
                classes[name] = f"{name} = {ref_name(schema['$ref'])}\n"
                emit_component(ref_name(schema["$ref"]))
                order.append(name)
            else:
                emit_typed_dict(name, schema)

version = spec["info"]["version"]
header = f'''"""Response models for the Flipzi Data API (spec {version}).

GENERATED by scripts/generate.py from the SDK repo's spec/openapi.yaml. Do not edit.

Every model is a TypedDict: responses stay plain dicts, and type checkers see
their keys. All keys are optional (total=False), because the API leaves out
fields that do not apply to a plan or a card.
"""
from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional, TypedDict, Union

SPEC_VERSION = {version!r}

'''
body = "\n\n".join(classes[n].rstrip() for n in order) + "\n"
op_doc = "\n".join(f"#: {oid}: {m} {p} -> {n}" for oid, n, m, p in ops)
names = sorted(set(order))
all_list = "__all__ = [\n" + "".join(f"    {n!r},\n" for n in ["SPEC_VERSION"] + names) + "]\n"
out = header + "# Operations and their response models:\n" + op_doc + "\n\n\n" + body + "\n\n" + all_list

if "--check" in sys.argv:
    if not OUT.exists() or OUT.read_text(encoding="utf-8") != out:
        sys.exit("src/flipzi/models.py is stale: run `python scripts/generate.py`.")
    print("generated models are up to date")
else:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(out, encoding="utf-8")
    print(f"wrote src/flipzi/models.py (spec {version}, {len(order)} models)")
