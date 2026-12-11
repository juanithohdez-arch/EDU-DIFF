"""Prepara y divide data/course.json en archivos ligeros con LaTeX explícito ($...$) para KaTeX."""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SOURCE = Path(__file__).resolve().parent.parent.parent / "edu_diff" / "EDU-DIFF-Flet" / "data" / "course.json"


def load_math_segments():
    latex_render_dir = Path(r"C:\Users\Juan Hernandez\.gemini\antigravity\brain\c665bc4e-dc6c-49e5-82a6-eac5dc967e4d\scratch\edu_diff\EDU-DIFF-Flet")
    if not (latex_render_dir / "latex_render.py").exists():
        raise FileNotFoundError(f"No se encontró latex_render.py en {latex_render_dir}")
    sys.path.insert(0, str(latex_render_dir))
    from latex_render import math_segments  # noqa: E402
    return math_segments


def to_katex_prose(text: str, math_segments) -> str:
    if not text:
        return ""
    pieces = math_segments(str(text))
    if not any(is_math for _, is_math in pieces):
        return str(text)
    out = []
    for part, is_math in pieces:
        if is_math:
            clean = part.replace(r"\begin{matrix*}", r"\begin{matrix}").replace(r"\end{matrix*}", r"\end{matrix}")
            out.append(f"${clean}$")
        else:
            out.append(part)
    return "".join(out)


def convert_list(items, math_segments):
    return [to_katex_prose(item, math_segments) for item in (items or [])]


def convert_exercise(ex, math_segments):
    item = dict(ex)
    for field in ("prompt", "topic"):
        if field in item and isinstance(item[field], str):
            item[field] = to_katex_prose(item[field], math_segments)
    for field in ("hints", "solution"):
        if field in item and isinstance(item[field], list):
            item[field] = convert_list(item[field], math_segments)
    if isinstance(item.get("options"), list):
        item["options"] = [
            {**opt, "label": to_katex_prose(opt.get("label", ""), math_segments)}
            for opt in item["options"]
        ]
    return item


def build(source_path: Path):
    math_segments = load_math_segments()
    data = json.loads(source_path.read_text(encoding="utf-8"))
    out_dir = ROOT / "data"
    out_dir.mkdir(parents=True, exist_ok=True)

    core = {
        "institution": {
            **data["institution"],
            "competency": to_katex_prose(data["institution"]["competency"], math_segments),
        },
        "units": [
            {**u, "competency": to_katex_prose(u["competency"], math_segments)}
            for u in data["units"]
        ],
        "phases": [
            {
                **p,
                "objective": to_katex_prose(p["objective"], math_segments),
                "description": to_katex_prose(p["description"], math_segments),
            }
            for p in data["phases"]
        ],
        "references": data["references"],
        "policies": {
            **data["policies"],
            "description": to_katex_prose(data["policies"]["description"], math_segments),
            "topics": convert_list(data["policies"]["topics"], math_segments),
            "evaluation": convert_list(data["policies"]["evaluation"], math_segments),
        },
        "glossary": [
            {
                **g,
                "term": to_katex_prose(g["term"], math_segments),
                "text": to_katex_prose(g["text"], math_segments),
            }
            for g in data["glossary"]
        ],
    }

    lessons = []
    for l in data["lessons"]:
        item = dict(l)
        for field in ("title", "intro", "theory", "interpretation", "application", "summary"):
            if isinstance(item.get(field), str):
                item[field] = to_katex_prose(item[field], math_segments)
        for field in ("objectives", "prerequisites", "procedure", "errors"):
            if isinstance(item.get(field), list):
                item[field] = convert_list(item[field], math_segments)
        if isinstance(item.get("definitions"), list):
            item["definitions"] = [
                {"term": to_katex_prose(d["term"], math_segments), "text": to_katex_prose(d["text"], math_segments)}
                for d in item["definitions"]
            ]
        if isinstance(item.get("examples"), list):
            item["examples"] = [
                {
                    "prompt": to_katex_prose(ex["prompt"], math_segments),
                    "steps": convert_list(ex.get("steps", []), math_segments),
                    "answer": to_katex_prose(ex["answer"], math_segments),
                }
                for ex in item["examples"]
            ]
        if isinstance(item.get("exercises"), list):
            item["exercises"] = [
                {
                    **ex,
                    "prompt": to_katex_prose(ex["prompt"], math_segments),
                    "answer": to_katex_prose(ex["answer"], math_segments),
                }
                for ex in item["exercises"]
            ]
        lessons.append(item)

    activities = []
    for a in data["activities"]:
        item = dict(a)
        for field in ("objective", "instructions", "evidence", "resource", "rubricStatus", "rubric"):
            if isinstance(item.get(field), str):
                item[field] = to_katex_prose(item[field], math_segments)
        for field in ("criteria", "checklist"):
            if isinstance(item.get(field), list):
                item[field] = convert_list(item[field], math_segments)
        activities.append(item)

    cases = []
    for c in data["cases"]:
        item = dict(c)
        for field in ("phenomenon", "variables", "assumptions", "method", "development", "interpretation", "limits"):
            if isinstance(item.get(field), str):
                item[field] = to_katex_prose(item[field], math_segments)
            elif isinstance(item.get(field), list):
                item[field] = convert_list(item[field], math_segments)
        if isinstance(item.get("questions"), list):
            item["questions"] = convert_list(item["questions"], math_segments)
        cases.append(item)

    formulas = [
        {
            **f,
            "conditions": to_katex_prose(f["conditions"], math_segments),
            "example": to_katex_prose(f["example"], math_segments),
        }
        for f in data["formulas"]
    ]

    exercises = [convert_exercise(ex, math_segments) for ex in data["exercises"]]
    generated = [convert_exercise(ex, math_segments) for ex in data["generatedExercises"]]

    files = {
        "core.json": core,
        "lessons.json": lessons,
        "activities.json": activities,
        "cases.json": cases,
        "formulas.json": formulas,
        "exercises.json": exercises,
        "generated.json": generated,
    }
    for name, payload in files.items():
        target = out_dir / name
        target.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"{name}: {target.stat().st_size:,} bytes")


if __name__ == "__main__":
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(r"C:\Users\Juan Hernandez\.gemini\antigravity\brain\c665bc4e-dc6c-49e5-82a6-eac5dc967e4d\scratch\edu_diff\EDU-DIFF-Flet\data\course.json")
    build(src)
