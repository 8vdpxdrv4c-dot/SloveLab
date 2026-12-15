#!/usr/bin/env python3
"""把解题演示打成可双击打开的本地页面，不需要本地服务器。

生成：
  index.html              题库目录，双击打开
  demos/index.html        同上
  engine/index.html       单文件题库与演示，题目已写进页面
  engine/js/app.bundle.js 普通脚本（不是 ES module）

新题写入 examples/*.json 后重新运行本脚本。
引擎源码更新后由 esbuild 重新打包。仅新增题目时直接复用随包提供的 bundle。
"""
import argparse
import base64
import json
import re
import shutil
import subprocess
from pathlib import Path

from solvelab_catalog import catalog, catalog_sheet, offline_href

ROOT = Path(__file__).resolve().parents[1]
TEMPLATE = ROOT / "engine" / "index.template.html"
BUNDLE = ROOT / "engine" / "js" / "app.bundle.js"


def rebuild_bundle():
    newest = max(p.stat().st_mtime for p in (ROOT / "engine" / "js").rglob("*.js") if p.name != "app.bundle.js")
    if BUNDLE.exists() and BUNDLE.stat().st_mtime >= newest:
        return
    node = shutil.which("node")
    if node and (ROOT / "node_modules" / "esbuild" / "package.json").exists():
        options = {
            "entryPoints": ["engine/js/app.js"],
            "bundle": True,
            "format": "iife",
            "platform": "browser",
            "alias": {"three": "./engine/vendor/three.module.js", "three/addons": "./engine/vendor/addons"},
            "outfile": "engine/js/app.bundle.js",
        }
        subprocess.run([node, "-e", f'require("esbuild").buildSync({json.dumps(options)})'], check=True, cwd=ROOT)
        return
    esbuild = shutil.which("esbuild")
    if not esbuild:
        raise SystemExit("引擎源码已更新。请运行 npm ci 安装 esbuild 后重新生成。")
    cmd_tail = [
        str(ROOT / "engine" / "js" / "app.js"),
        "--bundle", "--format=iife", "--platform=browser",
        f"--alias:three={ROOT / 'engine' / 'vendor' / 'three.module.js'}",
        f"--alias:three/addons={ROOT / 'engine' / 'vendor' / 'addons'}",
        f"--outfile={BUNDLE}",
    ]
    subprocess.run([esbuild, *cmd_tail], check=True, cwd=ROOT)


def embed_fonts(css: str) -> str:
    fonts = ROOT / "engine" / "vendor" / "katex" / "fonts"

    def repl(m):
        fp = fonts / Path(m.group(1)).name
        if not fp.exists():
            return m.group(0)
        mime = {".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf"}.get(fp.suffix.lower(), "application/octet-stream")
        data = base64.b64encode(fp.read_bytes()).decode()
        return f"url(data:{mime};base64,{data})"

    return re.sub(r"url\((?:\./)?fonts/([^)]+)\)", repl, css)


def safe_script(text: str) -> str:
    return text.replace("</script>", "<\\/script>").replace("</SCRIPT>", "<\\/SCRIPT>")


def load_problems():
    problems = {}
    for fp in sorted((ROOT / "examples").rglob("*.json")):
        problems[fp.stem] = json.loads(fp.read_text(encoding="utf-8-sig"))
    return problems


def build_engine(problems, catalog_css):
    html = TEMPLATE.read_text(encoding="utf-8")
    css = (ROOT / "engine" / "css" / "main.css").read_text(encoding="utf-8")
    katex_css = embed_fonts((ROOT / "engine" / "vendor" / "katex" / "katex.min.css").read_text(encoding="utf-8"))
    katex_js = safe_script((ROOT / "engine" / "vendor" / "katex" / "katex.min.js").read_text(encoding="utf-8"))
    auto_js = safe_script((ROOT / "engine" / "vendor" / "katex" / "auto-render.min.js").read_text(encoding="utf-8"))
    bundle = safe_script(BUNDLE.read_text(encoding="utf-8"))
    problems_js = json.dumps(problems, ensure_ascii=False).replace("<", "\\u003c")
    classroom = base64.b64encode((ROOT / "engine" / "assets" / "classroom-skybox.webp").read_bytes()).decode("ascii")
    teacher = base64.b64encode((ROOT / "engine" / "assets" / "teacher.png").read_bytes()).decode("ascii")
    html = html.replace('href="./assets/teacher.png"', 'href="data:image/png;base64,' + teacher + '"')

    html = html.replace('<link rel="stylesheet" href="./css/main.css" />', "<style>\n" + css + "\n</style>")
    html = html.replace('<link rel="stylesheet" href="./css/catalog.css" />', "<style>\n" + catalog_css + "\n</style>")
    html = html.replace('<link rel="stylesheet" href="./vendor/katex/katex.min.css" />', "<style>\n" + katex_css + "\n</style>")
    html = html.replace('<script defer src="./vendor/katex/katex.min.js"></script>', "<script>\n" + katex_js + "\n</script>")
    html = html.replace('<script defer src="./vendor/katex/auto-render.min.js"></script>', "<script>\n" + auto_js + "\n</script>")
    html = re.sub(r'\s*<script type="importmap">[\s\S]*?</script>', "", html)
    # Query-only links still open the embedded questions if a downloaded copy is renamed.
    html = html.replace("<!-- offline-catalog -->", catalog_sheet(problems, offline_href("")))
    html = html.replace(
        '<script type="module" src="./js/app.js"></script>',
        "<script>window.__JIETI_CLASSROOM__ = 'data:image/webp;base64," + classroom + "';\n"
        "window.__JIETI_PROBLEMS__ = " + problems_js + ";</script>\n<script>\n" + bundle + "\n</script>",
    )
    if 'type="module"' in html or 'src="./js/app.js"' in html:
        raise SystemExit("离线页面仍包含 module 脚本")
    (ROOT / "engine" / "index.html").write_text(html, encoding="utf-8")


def main():
    argparse.ArgumentParser(description="生成 SolveLab 离线页面。").parse_args()
    if not TEMPLATE.exists():
        raise SystemExit("缺少 engine/index.template.html")
    rebuild_bundle()
    problems = load_problems()
    catalog_css = (ROOT / "engine" / "css" / "catalog.css").read_text(encoding="utf-8")
    build_engine(problems, catalog_css)
    (ROOT / "index.html").write_text(catalog(problems, offline_href("engine/index.html"), catalog_css), encoding="utf-8")
    (ROOT / "demos" / "index.html").write_text(catalog(problems, offline_href("../engine/index.html"), catalog_css), encoding="utf-8")
    print(f"Built offline demo and catalog with {len(problems)} problems. Open index.html.", flush=True)


if __name__ == "__main__":
    main()
