#!/usr/bin/env python3
"""
从 MIT 18.01 中文学案源码（src/ch00–ch36.md）与发布站（site/index.html）提取全书 37 章结构化白名单索引。
确保所有小节锚点（anchor）100% 存在于真实 HTML 中，并同步 75 张原生 SVG 矢量插图。
"""
from pathlib import Path
import json
import os
import re
import shutil

MIT_ROOT = Path(os.environ.get("MIT_GUIDE_ROOT", "../mit-18.01"))
AGENT_ROOT = Path(__file__).resolve().parents[1]
DEEP_VERIFIED_CHS = {1, 2, 8, 13, 32}


def unit_of(ch_num: int):
    if ch_num == 0:
        return {"id": "unit0", "name": "预备与函数基础", "short": "预备基础", "tier": "core"}
    if 1 <= ch_num <= 7:
        return {"id": "unit1", "name": "单元一：极限、连续与微分法", "short": "极限与微分", "tier": "core"}
    if 8 <= ch_num <= 13:
        return {"id": "unit2", "name": "单元二：微分应用与中值定理", "short": "微分应用", "tier": "core"}
    if 14 <= ch_num <= 24:
        return {"id": "unit3", "name": "单元三：积分与微积分基本定理", "short": "积分基础", "tier": "ext"}
    if 25 <= ch_num <= 31:
        return {"id": "unit4", "name": "单元四：积分技巧与极坐标", "short": "积分技巧", "tier": "ext"}
    return {
        "id": "unit5",
        "name": "单元五：洛必达、反常积分与级数",
        "short": "洛必达与级数",
        "tier": "core" if ch_num == 32 else "ext",
    }


def clean_md_line(s: str) -> str:
    s = re.sub(r"\{\{FIG:[^}]+\}\}", "", s)
    return re.sub(r"\s+", " ", s).strip()


def extract_section(text: str, heading: str) -> str:
    m = re.search(rf"^##\s+{re.escape(heading)}\s*$(.*?)(?=^##\s+|\Z)", text, re.M | re.S)
    return m.group(1).strip() if m else ""


def extract_exercises(text: str):
    sec = extract_section(text, "分层练习")
    groups = {"A": [], "B": [], "C": []}
    if not sec:
        return groups
    cur = None
    for line in sec.splitlines():
        l = line.strip()
        if l.startswith(":::"):
            break
        if re.match(r"^###\s*A\s*组", l):
            cur = "A"
            continue
        if re.match(r"^###\s*B\s*组", l):
            cur = "B"
            continue
        if re.match(r"^###\s*C\s*组", l):
            cur = "C"
            continue
        m = re.match(r"^(\d+)\.\s*(?:（[^）]*）)?\s*(.+)$", l)
        if m and cur:
            qtxt = clean_md_line(m.group(2))
            groups[cur].append({"num": int(m.group(1)), "text": qtxt})
    return groups


def main():
    site_html = (MIT_ROOT / "site" / "index.html").read_text(encoding="utf-8")
    all_ids = set(re.findall(r'id="(ch\d+(?:-[^"]*)?)"', site_html))
    headings_by_ch = {}
    for lvl, hid, htxt in re.findall(r'<h([23])\s+id="(ch\d+-[^"]+)"[^>]*>(.*?)</h\1>', site_html, re.S):
        ch_key = hid.split("-")[0]
        headings_by_ch.setdefault(ch_key, []).append(
            {"level": int(lvl), "anchor": hid, "title": re.sub(r"<[^>]+>", "", htxt).strip()}
        )

    chapters = []
    figs_used = set()
    for ch_num in range(37):
        raw = (MIT_ROOT / "src" / f"ch{ch_num:02d}.md").read_text(encoding="utf-8")
        m_title = re.search(r"^#\s+(.+)$", raw, re.M)
        full_title = m_title.group(1).strip() if m_title else f"第 {ch_num} 章"
        short_title = re.sub(r"^第\s*\d+\s*章[\s　：:]*", "", full_title).strip() or full_title
        ch_anchor = f"ch{ch_num}"
        assert ch_anchor in all_ids, f"Missing anchor {ch_anchor}"

        overview = extract_section(raw, "概述")
        paras = [
            clean_md_line(p)
            for p in re.split(r"\n\s*\n", overview)
            if p.strip() and not p.strip().startswith((">", "{{"))
        ]
        summary = (paras[0][:190] + ("…" if len(paras[0]) > 190 else "")) if paras else short_title

        core_sec = extract_section(raw, "核心定义与定理")
        key_defs = [clean_md_line(m.group(1)) for m in re.finditer(r"^###\s+(.+)$", core_sec, re.M)][:5]
        pit_sec = extract_section(raw, "常见错误与辨析")
        pitfalls = [
            clean_md_line(m.group(1))[:135]
            for m in re.finditer(r"^(?:\d+\.|-\s+|\*\*\d+\.|\*\*误区[^*]*\*\*)\s*(.+)$", pit_sec, re.M)
            if len(clean_md_line(m.group(1))) > 12
        ][:3]

        figs = []
        for fm in re.finditer(r"\{\{FIG:([^|\}]+)\|([^\}]+)\}\}", raw):
            fid, cap = fm.group(1).strip(), fm.group(2).strip()
            if (MIT_ROOT / "figs" / f"{fid}.svg").exists():
                figs.append({"id": fid, "caption": cap, "file": f"assets/figs/{fid}.svg"})
                figs_used.add(fid)

        exercises = extract_exercises(raw)
        u = unit_of(ch_num)
        chapters.append(
            {
                "id": ch_anchor,
                "chapter": ch_num,
                "unitId": u["id"],
                "unitName": u["name"],
                "unitShort": u["short"],
                "tier": u["tier"],
                "verified": ch_num in DEEP_VERIFIED_CHS,
                "title": full_title,
                "shortTitle": short_title,
                "anchor": ch_anchor,
                "summary": summary,
                "keyDefinitions": key_defs,
                "commonPitfalls": pitfalls,
                "figs": figs,
                "sections": headings_by_ch.get(ch_anchor, []),
                "exercises": exercises,
                "exerciseCount": sum(len(v) for v in exercises.values()),
            }
        )

    figs_dest = AGENT_ROOT / "assets" / "figs"
    figs_dest.mkdir(parents=True, exist_ok=True)
    for fid in sorted(figs_used):
        shutil.copy2(MIT_ROOT / "figs" / f"{fid}.svg", figs_dest / f"{fid}.svg")

    out = {
        "guideBaseUrl": "https://umtairitsusama.github.io/mit-18-01-chinese-study-guide/",
        "guideTitle": "MIT 18.01 单变量微积分中文自学学案",
        "author": "UmTairstsuSama（Songqi）",
        "sourceLicense": "改编自 MIT OCW 18.01（David Jerison, Fall 2006），遵循 CC BY-NC-SA 4.0；中文自编解答非 MIT 官方答案。",
        "generatedAt": "2026-11-30",
        "chapterCount": len(chapters),
        "svgCount": len(figs_used),
        "totalExercises": sum(c["exerciseCount"] for c in chapters),
        "verifiedChapters": sorted(DEEP_VERIFIED_CHS),
        "chapters": chapters,
    }
    (AGENT_ROOT / "js" / "study_guide_index.json").write_text(
        json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (AGENT_ROOT / "js" / "study-guide-index.js").write_text(
        "// Auto-generated from MIT 18.01 Chinese Study Guide\nwindow.STUDY_GUIDE_INDEX = "
        + json.dumps(out, ensure_ascii=False)
        + ";\n",
        encoding="utf-8",
    )
    print(f"OK: {len(chapters)} chapters, {out['totalExercises']} exercises, {len(figs_used)} SVGs")


if __name__ == "__main__":
    main()
    import subprocess, sys
    subprocess.run([sys.executable, str(AGENT_ROOT / 'scripts' / 'sync_exercises.py'), str(MIT_ROOT / 'site' / 'index.html')], check=True)
