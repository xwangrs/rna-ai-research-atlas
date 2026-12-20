"""运行 python3 build_offline.py，将网站源码的修改打包进可直接打开的 HTML。"""

import json
import re
import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / "打开图谱.html"


def read(name):
    return (ROOT / name).read_text(encoding="utf-8")


def inline_import(match):
    names, filename = match.groups()
    source = re.sub(r"^export (?=function )", "", read(filename), flags=re.MULTILINE)
    # Each module keeps its own private declarations in the portable version.
    return f"const {{{names}}} = (() => {{\n{source}\nreturn {{{names}}};\n}})();"


def replace_once(text, original, replacement):
    if text.count(original) != 1:
        raise ValueError(f"在页面中需要一个入口 {original}")
    return text.replace(original, replacement)


def validate(graph):
    nodes = {n["id"]: n for n in graph["nodes"]}
    if len(nodes) != len(graph["nodes"]):
        raise ValueError("节点 id 重复")
    papers = graph["papers"]
    for ref, paper in papers.items():
        if not all(paper.get(k) for k in ("title", "label", "source", "date", "url", "how", "result", "limit")):
            raise ValueError(f"{ref} 的文献信息不完整")
        if len(paper["date"]) == 10:
            value = datetime.date.fromisoformat(paper["date"])
            if value > datetime.date.fromisoformat(graph["updated"]):
                raise ValueError(f"{ref} 的文献日期超出图谱日期")
        if paper["preprint"] != ("预印本" in paper["source"]):
            raise ValueError(f"{ref} 的文献类型与标注不符")
    cited = set()
    for n in nodes.values():
        if "chart" in n and n["chart"] not in graph["comparisons"]:
            raise ValueError(n["chart"])
        for ref in n["refs"] + n.get("index_refs", []):
            if not papers[ref]["url"].startswith("https://"):
                raise ValueError(ref)
            cited.add(ref)
        for link in n["related"]:
            if link not in nodes:
                raise ValueError(link)
    if cited != set(papers):
        raise ValueError("存在未引用的论文")
    visible = set()
    views = {v["id"] for v in graph["views"]}
    for view in graph["views"]:
        if view.get("group") not in ("path", "context") or not all(
            view.get(key) for key in ("label", "note", "nav", "shortNav", "tag", "summary", "brief")
        ):
            raise ValueError(f"阅读路线或视图说明不完整 {view['id']}")
    if {e["view"] for e in graph["edges"]} != views:
        raise ValueError("视图和边不一致")
    for view in views:
        edges = [e for e in graph["edges"] if e["view"] == view]
        ids = {e[key] for e in edges for key in ("from_id", "to_id")}
        if not ids <= set(nodes) or len({e["id"] for e in edges}) != len(edges):
            raise ValueError(f"视图 {view} 的连线无效")
        parents = {i: set() for i in ids}
        for e in edges:
            parents[e["to_id"]].add(e["from_id"])
        if {n for n, p in parents.items() if not p} != {"root"}:
            raise ValueError(f"视图 {view} 需要唯一的 root 起点")
        visited = set()
        while visited != ids:
            ready = {n for n in ids - visited if parents[n] <= visited}
            if not ready:
                raise ValueError(f"视图 {view} 存在环")
            visited.update(ready)
        config = next(v for v in graph["views"] if v["id"] == view)
        if "order" in config:
            if set(config["order"]) != ids or len(config["order"]) != len(ids):
                raise ValueError(f"{view} 的节点顺序与图谱不符")
            for row in config["rows"]:
                if len(row) != 2 or not set(row).issubset(ids):
                    raise ValueError(f"{view} 的对照节点无效")
        visible.update(visited)
    if visible != set(nodes):
        raise ValueError("存在未绘制的节点")


def validate_translation(graph, english):
    def check_keys(src, dst, keys, label):
        for key in keys:
            if not src.get(key):
                continue
            original, rendered = src[key], dst.get(key)
            if not rendered or type(original) is not type(rendered):
                raise ValueError(f"缺少英文 {label}.{key}")
            if isinstance(original, list) and len(original) != len(rendered):
                raise ValueError(f"中英文段落数不一致 {label}.{key}")
            values = rendered if isinstance(rendered, list) else [rendered]
            if any(not value.strip() or re.search(r"[\u4e00-\u9fff]", value) for value in values):
                raise ValueError(f"请检查英文 {label}.{key}")

    for name, keys in (
        ("views", ("label", "note", "nav", "shortNav", "tag", "summary", "brief")),
        ("nodes", ("k", "title", "hint", "body", "lead", "insight", "earlier", "brief")),
        ("papers", ("label", "source", "how", "result", "limit", "tie")),
    ):
        entries = graph[name]
        items = entries if isinstance(entries, dict) else {n["id"]: n for n in entries}
        if set(items) != set(english[name]):
            raise ValueError(f"中英文条目不一致 {name}")
        for key, value in items.items():
            check_keys(value, english[name][key], keys, key)
    for edge in graph["edges"]:
        if not english["edges"].get(edge["relation"]):
            raise ValueError(f"缺少英文连线 {edge['id']}")
    for key, chart in graph["comparisons"].items():
        translated = english["comparisons"][key]
        check_keys(chart, translated, ("title", "metric", "foot", "series"), key)
        for group in chart["series"]:
            for label, _ in group["items"]:
                if not translated["labels"].get(label):
                    raise ValueError(f"缺少英文图表项 {label}")
    for key, paper in graph["papers"].items():
        if paper["preprint"] != ("Preprint" in english["papers"][key]["source"]):
            raise ValueError(f"英文预印本标签不符 {key}")


def build():
    html = read("index.html").replace("在线图谱", "离线图谱")
    html = replace_once(html, '<link rel="stylesheet" href="styles.css">', "<style>\n" + read("styles.css") + "\n</style>")
    graph = json.loads(read("data.json"))["focus_graph"]
    validate(graph)
    english = json.loads(read("en.json"))
    validate_translation(graph, english)
    locale = json.dumps(english, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    content = json.dumps(graph, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    scripts = [f'<script id="atlas-data" type="application/json">{content}</script>']
    scripts.append(f'<script id="atlas-en" type="application/json">{locale}</script>')
    code = re.sub(r"^import \{([^}]+)\} from '\./([\w.-]+\.js)';$", inline_import, read("app.js"), flags=re.MULTILINE)
    if re.search(r"^import\b", code, flags=re.MULTILINE) or "</script" in code.lower():
        raise ValueError("请检查尚未内嵌的模块或脚本结束标签")
    scripts.append('<script type="module">\n' + code + "\n</script>")
    html = replace_once(html, '<script type="module" src="app.js"></script>', "\n".join(scripts))
    temporary = OUTPUT.with_suffix(".tmp")
    temporary.write_text(html, encoding="utf-8")
    temporary.replace(OUTPUT)


if __name__ == "__main__":
    build()
