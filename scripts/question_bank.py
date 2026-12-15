#!/usr/bin/env python3
"""SolveLab 题库站点，只依赖 Python 标准库。"""
import argparse
from contextlib import closing, contextmanager
from hashlib import sha256
import hmac
from http import HTTPStatus
from ipaddress import ip_address
import json
import mimetypes
import os
from pathlib import Path
import re
import secrets
from socketserver import ThreadingMixIn
import sqlite3
import time
from urllib.parse import quote_from_bytes
from wsgiref.simple_server import WSGIRequestHandler, WSGIServer, make_server

if __package__:
    from . import solvelab_solver as solver
    from .solvelab_page import solve_page
    from .solvelab_catalog import catalog
    from .solvelab_config import DEFAULT_PORT, data_dir
else:
    import solvelab_solver as solver
    from solvelab_page import solve_page
    from solvelab_catalog import catalog
    from solvelab_config import DEFAULT_PORT, data_dir

ROOT = Path(__file__).resolve().parents[1]
ENGINE = ROOT / "engine"
IDENTIFIER = r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}"
JS_FILENAME = r"[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}\.js"
MAX_BODY = 4 * 1024 * 1024


def json_text(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True, separators=(",", ":"))


def script_json(value):
    return json_text(value).replace("<", "\\u003c")


@contextmanager
def database(path):
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("PRAGMA foreign_keys = ON")
        db.row_factory = sqlite3.Row
        yield db


def initialize(path):
    with database(path) as db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS component_packages (
                version TEXT PRIMARY KEY,
                manifest TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS problems (
                id TEXT PRIMARY KEY,
                document TEXT NOT NULL,
                component_version TEXT REFERENCES component_packages(version)
            );
            CREATE TABLE IF NOT EXISTS solve_key (
                id INTEGER PRIMARY KEY CHECK(id = 1), secret BLOB NOT NULL
            );
            INSERT OR IGNORE INTO solve_key VALUES (1, randomblob(32));
            CREATE TABLE IF NOT EXISTS solutions (
                id TEXT PRIMARY KEY,
                owner BLOB NOT NULL,
                started INTEGER NOT NULL,
                document TEXT
            );
            CREATE INDEX IF NOT EXISTS solutions_owner ON solutions(owner);
            CREATE INDEX IF NOT EXISTS solutions_pending ON solutions(started) WHERE document IS NULL;
        """)


def validate_submission(payload):
    problem = payload.get("problem") if isinstance(payload, dict) else None
    if not isinstance(problem, dict):
        raise ValueError("需要提供 problem 对象。")
    question_id = problem.get("id")
    if not isinstance(question_id, str) or not re.fullmatch(IDENTIFIER, question_id):
        raise ValueError("problem.id 需要使用字母、数字、连字符或下划线。")
    for key in ("exam", "paper", "scene"):
        if key in problem and not isinstance(problem[key], dict):
            raise ValueError(f"problem.{key} 必须是对象。")
    parts = problem.get("parts")
    if not isinstance(parts, list) or not parts or any(
        not isinstance(part, dict) or not isinstance(part.get("steps"), list) or not part["steps"]
        or any(not isinstance(step, dict) for step in part["steps"])
        for part in parts
    ):
        raise ValueError("每道题至少需要一个小问，各小问至少需要一个解题步骤。")

    component = payload.get("component")
    if component is not None:
        if not isinstance(component, dict):
            raise ValueError("component 必须是对象。")
        entry, export, files = (component.get(key) for key in ("entry", "export", "files"))
        if not isinstance(files, dict) or not isinstance(entry, str) or entry not in files:
            raise ValueError("构件入口需要出现在 component.files 中。")
        if not isinstance(export, str) or not re.fullmatch(r"[a-zA-Z_$][\w$]*", export, re.ASCII):
            raise ValueError("component.export 需要是有效的 JavaScript 导出名。")
        if any(not re.fullmatch(JS_FILENAME, name) or not isinstance(source, str) or not source.strip()
               for name, source in files.items()):
            raise ValueError("构件需要是带有源码的 .js 文件，文件名不能包含目录。")
        scene = problem.get("scene", {}).get("type")
        if not isinstance(scene, str) or not re.fullmatch(IDENTIFIER, scene):
            raise ValueError("专用构件需要有效的 problem.scene.type。")
    return problem, component


def save_problem(db, problem, component):
    question_id = problem["id"]
    db.execute("BEGIN IMMEDIATE")
    existing = db.execute("SELECT document, component_version FROM problems WHERE id = ?",
                          (question_id,)).fetchone()
    version = None
    if component is not None:
        manifest = json_text(component)
        version = sha256(manifest.encode("utf-8")).hexdigest()
        db.execute("INSERT OR IGNORE INTO component_packages VALUES (?, ?)", (version, manifest))
    elif existing:
        previous_scene = json.loads(existing["document"]).get("scene", {})
        if problem.get("scene", {}).get("type") == previous_scene.get("type"):
            version = existing["component_version"]
    db.execute("""
        INSERT INTO problems VALUES (?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            document = excluded.document,
            component_version = excluded.component_version
    """, (question_id, json_text(problem), version))
    return existing is None


def render_demo(problem, version, component, base):
    engine = base + "/engine/"
    imports = {"three": engine + "vendor/three.module.js", "three/addons/": engine + "vendor/addons/"}
    importmap = {"imports": imports}
    registration = None
    if component:
        root = f"{base}/components/{version}/"
        prefix = root + "js/components/"
        # Keep imports of engine helpers on the same URLs as the main app.
        scope = {root + "js/": engine + "js/", root + "vendor/": engine + "vendor/"}
        scope.update({prefix + name: prefix + name for name in component["files"]})
        importmap["scopes"] = {root: scope}
        registration = {"url": prefix + component["entry"], "export": component["export"]}
    page = (ENGINE / "index.template.html").read_text(encoding="utf-8")
    page = page.replace('="./', f'="{engine}').replace('href="?"', f'href="{base}/"')
    page = re.sub(r'<a id="eraser-download"[^>]*></a>', "", page)
    page = re.sub(r'(<script type="importmap">)[\s\S]*?(</script>)',
                  lambda match: match[1] + script_json(importmap) + match[2], page)
    classroom = engine + "assets/classroom-skybox.webp"
    bootstrap = (f"<script>window.__JIETI_CLASSROOM__={script_json(classroom)};"
                 f"window.__JIETI_PROBLEM__={script_json(problem)};"
                 f"window.__JIETI_SITE_COMPONENT__={script_json(registration)};</script>")
    app = f'<script type="module" src="{engine}js/app.js">'
    return page.replace(app, bootstrap + '\n  ' + app)


def app_base(environ):
    return quote_from_bytes(environ.get("SCRIPT_NAME", "").encode("latin-1"), safe="/").rstrip("/")


def json_response(status, value):
    return status, json_text(value), "application/json; charset=utf-8"


def html_response(status, page):
    return status, page, "text/html; charset=utf-8"


class QuestionBank:
    def __init__(self, db_path, token, html_transform=None):
        self.db_path = db_path
        self.authorization = f"Bearer {token}".encode("utf-8")
        self.html_transform = html_transform
        with database(db_path) as db:
            self.solve_key = db.execute("SELECT secret FROM solve_key").fetchone()[0]

    def __call__(self, environ, start_response):
        method = environ["REQUEST_METHOD"]
        path = environ.get("PATH_INFO") or "/"
        extra_headers = []
        private = path == "/api/solve" or path.startswith("/solutions/")
        if path == "/api/solve" and method in {"GET", "HEAD", "POST"}:
            try:
                status, content, content_type = self.solve(environ, method)
            except solver.SolveError as error:
                status, content, content_type = json_response(error.status, {"error": str(error)})
        elif method in {"GET", "HEAD"}:
            status, content, content_type = self.get(path, app_base(environ))
        elif method == "POST":
            status, content, content_type = self.post(path, environ)
        else:
            status, content, content_type = json_response(405, {"error": "接口不支持此请求方法。"})
            extra_headers.append(("Allow", "GET, HEAD, POST"))
        if self.html_transform is not None and content_type.startswith("text/html"):
            content = self.html_transform(content)
        if private:
            extra_headers.extend([("X-Robots-Tag", "noindex, nofollow"), ("Referrer-Policy", "no-referrer")])
        if path in {"/SolveLab.zip", "/jieti-3d.zip"} and status == 200:
            extra_headers.append(("Content-Disposition", 'attachment; filename="SolveLab.zip"'))
        if isinstance(content, str):
            content = content.encode("utf-8")
        start_response(f"{status} {HTTPStatus(status).phrase}", [
            ("Content-Type", content_type),
            ("Content-Length", str(len(content))),
            ("X-Content-Type-Options", "nosniff"),
            ("Cache-Control", "private, no-store" if private else "no-cache"),
            *extra_headers,
        ])
        return [] if method == "HEAD" else [content]

    def get_problem(self, question_id):
        with database(self.db_path) as db:
            return db.execute("""
                SELECT p.document, p.component_version, c.manifest
                FROM problems p LEFT JOIN component_packages c ON p.component_version = c.version
                WHERE p.id = ?
            """, (question_id,)).fetchone()

    def engine_file(self, relative):
        file = (ENGINE / relative).resolve()
        if (file == ENGINE / "js/app.bundle.js" or ".." in Path(relative).parts
                or not file.is_relative_to(ENGINE) or not file.is_file()):
            return json_response(404, {"error": "资源不存在。"})
        content_type = "text/javascript" if file.suffix == ".js" else mimetypes.guess_type(file.name)[0]
        return 200, file.read_bytes(), content_type or "application/octet-stream"

    def get(self, path, base):
        if path == "/api/health":
            return json_response(200, {"service": "SolveLab"})
        if path in {"/solve", "/solve/"}:
            return html_response(200, solve_page(base, solver.LIMIT))
        if path in {"/SolveLab.zip", "/jieti-3d.zip"} and solver.SKILL_ZIP.is_file():
            return 200, solver.SKILL_ZIP.read_bytes(), "application/zip"
        if match := re.fullmatch(r"/solutions/([a-f0-9]{40})", path):
            with database(self.db_path) as db:
                row = db.execute("SELECT document FROM solutions WHERE id=? AND document IS NOT NULL",
                                 (match[1],)).fetchone()
            if row:
                return html_response(200, render_demo(solver.prepare_page(json.loads(row[0])), None, None, base))
            return html_response(404, '<!doctype html><html lang="zh-CN"><meta charset="utf-8">'
                                 f'<title>未找到讲解</title><p>未找到讲解。<a href="{base}/solve">我要解题</a></p></html>')
        if path == "/api/problems":
            with database(self.db_path) as db:
                problems = [json.loads(row[0]) for row in db.execute("SELECT document FROM problems ORDER BY id")]
            return json_response(200, {"problems": problems})
        if path == "/":
            # Read finished lessons in place. Their original URLs, quota records
            # and the separate authenticated publishing API stay unchanged.
            with database(self.db_path) as db:
                entries = {}
                for row in db.execute("""
                    SELECT id, json_extract(document, '$.title') AS title,
                           json_extract(document, '$.subject') AS subject,
                           json_extract(document, '$.exam.tag') AS tag
                    FROM solutions WHERE document IS NOT NULL
                    ORDER BY started DESC, rowid DESC
                """):
                    entries["solutions/" + row["id"]] = {
                        "title": row["title"], "subject": row["subject"],
                        "exam": {"tag": row["tag"] or "在线解题"},
                    }
                for row in db.execute("SELECT id, document FROM problems ORDER BY id"):
                    entries["problems/" + row["id"]] = json.loads(row["document"])
            css = (ENGINE / "css/catalog.css").read_text(encoding="utf-8")
            css += (ENGINE / "css/solve-stamp.css").read_text(encoding="utf-8")
            return html_response(200, catalog(entries, lambda key: f"{base}/{key}", css,
                                              icon_href=base + "/favicon.ico", solve_href=base + "/solve"))
        if match := re.fullmatch(rf"(/api)?/problems/({IDENTIFIER})", path):
            row = self.get_problem(match[2])
            if row is None:
                if match[1]:
                    return json_response(404, {"error": "题目不存在。"})
                return html_response(404, '<!doctype html><html lang="zh-CN"><meta charset="utf-8">'
                                     f'<title>题目不存在 · SolveLab</title><h1>题目不存在</h1><a href="{base}/">返回题库</a>')
            problem = json.loads(row["document"])
            component = json.loads(row["manifest"]) if row["manifest"] else None
            if match[1]:
                return json_response(200, {"problem": problem, "component": component})
            return html_response(200, render_demo(problem, row["component_version"], component, base))
        if match := re.fullmatch(rf"/components/([0-9a-f]{{64}})/js/components/({JS_FILENAME})", path):
            with database(self.db_path) as db:
                row = db.execute("SELECT manifest FROM component_packages WHERE version = ?", (match[1],)).fetchone()
            if row:
                source = json.loads(row["manifest"])["files"].get(match[2])
                if source is not None:
                    return 200, source, "text/javascript; charset=utf-8"
        if path == "/favicon.ico":
            return self.engine_file("favicon.ico")
        if re.fullmatch(r"/engine/(?:assets|css|js|vendor)/[a-zA-Z0-9._/-]+", path):
            return self.engine_file(path.removeprefix("/engine/"))
        return json_response(404, {"error": "资源不存在。"})

    @staticmethod
    def read_json(environ):
        content_type = environ.get("CONTENT_TYPE", "").partition(";")[0].strip().lower()
        if content_type != "application/json":
            raise solver.SolveError(415, "请提交 application/json。")
        try:
            size = int(environ.get("CONTENT_LENGTH", "0"))
        except ValueError:
            size = 0
        if not 0 < size <= MAX_BODY:
            status = 413 if size > MAX_BODY else 400
            raise solver.SolveError(status, "请求必须包含不超过 4 MiB 的 JSON。")
        try:
            raw = environ["wsgi.input"].read(size)
            return json.loads(raw.decode("utf-8"))
        except (ValueError, RecursionError):
            raise solver.SolveError(400, "JSON 数据无效。") from None

    def solve(self, environ, method):
        # Only the server / trusted proxy middleware may determine REMOTE_ADDR.
        try:
            address = ip_address(environ.get("REMOTE_ADDR", ""))
        except ValueError:
            raise solver.SolveError(400, "无法识别访问地址。") from None
        address = getattr(address, "ipv4_mapped", None) or address
        owner = hmac.digest(self.solve_key, address.packed, "sha256")
        config = solver.settings(self.db_path.parent)
        if method == "POST":
            if environ.get("HTTP_SEC_FETCH_SITE") == "cross-site":
                raise solver.SolveError(403, "请从题库页面提交。")
            text, image = solver.read_input(self.read_json(environ))
            if not config:
                raise solver.SolveError(503, "在线解题暂未开通，请稍后再试。")

        # Reserve atomically across threads and workers. Never hold the database
        # lock during the model call. Abandoned reservations expire after 5 min.
        now = int(time.time())
        with database(self.db_path) as db:
            if method == "POST":
                db.execute("BEGIN IMMEDIATE")
                db.execute("DELETE FROM solutions WHERE document IS NULL AND started <= ?", (now - 300,))
            used, pending = db.execute("""
                SELECT count(*), count(*) - count(document) FROM solutions
                WHERE owner = ? AND (document IS NOT NULL OR started > ?)
            """, (owner, now - 300)).fetchone()
            remaining = max(0, solver.LIMIT - used)
            if method != "POST":
                return json_response(200, {"remaining": remaining, "limit": solver.LIMIT,
                                          "pending": pending, "available": bool(config)})
            if not remaining:
                raise solver.SolveError(429, "本 IP 的讲解正在生成，请稍候。" if pending else
                                        "本 IP 的两次机会已用完。")
            sid = secrets.token_hex(20)
            db.execute("INSERT INTO solutions VALUES (?, ?, ?, NULL)", (sid, owner, now))

        try:
            data = solver.generate(config, text, image)
            problem = solver.compile_lesson(data, sid)
            validate_submission({"problem": problem})
            document = json_text(problem)
            document.encode("utf-8")
            with database(self.db_path) as db:
                saved = db.execute("UPDATE solutions SET document=? WHERE id=? AND document IS NULL",
                                   (document, sid))
                if not saved.rowcount:
                    raise solver.SolveError(504, "本次生成超时，请重试。")
        except (ValueError, TypeError, KeyError, IndexError, AttributeError, RecursionError, OverflowError):
            raise solver.SolveError(502, "未能生成完整讲解，请核对题目后重试。") from None
        finally:
            with database(self.db_path) as db:
                db.execute("DELETE FROM solutions WHERE id=? AND document IS NULL", (sid,))
        base = app_base(environ)
        return json_response(201, {"title": problem["title"], "question": problem["exam"]["stem"],
                                   "url": f"{base}/solutions/{sid}", "catalog": f"{base}/#entry-solutions-{sid}"})

    def post(self, path, environ):
        if path != "/api/problems":
            return json_response(404, {"error": "接口不存在。"})
        authorization = environ.get("HTTP_AUTHORIZATION", "").encode("utf-8")
        if not secrets.compare_digest(authorization, self.authorization):
            return json_response(401, {"error": "需要有效的 API 令牌。"})
        try:
            problem, component = validate_submission(self.read_json(environ))
            with database(self.db_path) as db:
                created = save_problem(db, problem, component)
        except solver.SolveError as error:
            return json_response(error.status, {"error": str(error)})
        except (ValueError, RecursionError) as error:
            return json_response(400, {"error": str(error)})
        question_id = problem["id"]
        return json_response(201 if created else 200, {"id": question_id, "url": f"/problems/{question_id}"})


def create_app(data_directory=None, token=None, *, html_transform=None):
    """Create the WSGI app and open its own data directory."""
    directory = Path(data_directory).expanduser().resolve() if data_directory is not None else data_dir()
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    db_path = directory / "questions.sqlite3"
    initialize(db_path)
    token = token or os.environ.get("SOLVELAB_TOKEN")
    if not token:
        token_path = directory / "api-token"
        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            if not token_path.exists():
                fd = os.open(token_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
                with open(fd, "w", encoding="utf-8") as file:
                    file.write(secrets.token_urlsafe(32))
            token = token_path.read_text(encoding="utf-8").strip()
    return QuestionBank(db_path, token, html_transform)


def mount(parent_app, bank, prefix="/solvelab"):
    """Dispatch the bank below a prefix while preserving the parent application's routes."""
    prefix = prefix.rstrip("/")
    if not re.fullmatch(r"(?:/[a-zA-Z0-9_-]+)+", prefix):
        raise ValueError("题库挂载路径需要类似 /solvelab 或 /tools/solvelab。")

    def mounted(environ, start_response):
        path = environ.get("PATH_INFO", "")
        if path == prefix:
            location = app_base(environ) + prefix + "/"
            if query := environ.get("QUERY_STRING"):
                location += "?" + query
            start_response("308 Permanent Redirect", [("Location", location), ("Content-Length", "0")])
            return []
        if path.startswith(prefix + "/"):
            child = environ.copy()
            child["SCRIPT_NAME"] = environ.get("SCRIPT_NAME", "") + prefix
            child["PATH_INFO"] = path[len(prefix):]
            return bank(child, start_response)
        return parent_app(environ, start_response)

    return mounted


class QuestionBankServer(ThreadingMixIn, WSGIServer):
    daemon_threads = True
    request_queue_size = 64


class LocalRequestHandler(WSGIRequestHandler):
    def log_request(self, code="-", size="-"):
        if self.command == "POST" or str(code).startswith(("4", "5")):
            super().log_request(code, size)


def main():
    parser = argparse.ArgumentParser(description="Run the SolveLab question bank on localhost.")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help="Local HTTP port (default: %(default)s)")
    args = parser.parse_args()
    app = create_app()
    with make_server("127.0.0.1", args.port, app, QuestionBankServer, LocalRequestHandler) as server:
        if args.port == DEFAULT_PORT:
            (app.db_path.parent / "site-path.txt").write_text(str(Path(__file__).resolve()), encoding="utf-8")
        print(f"SolveLab is running at http://127.0.0.1:{server.server_port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
