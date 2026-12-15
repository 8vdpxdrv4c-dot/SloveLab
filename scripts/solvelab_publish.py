"""在用户确认生成分享链接之后提交题目和构件。"""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener, urlopen

if __package__:
    from .solvelab_config import DEFAULT_URL, data_dir
else:
    from solvelab_config import DEFAULT_URL, data_dir


def build_submission(question, components, builder):
    problem = json.loads(question.read_text(encoding="utf-8-sig"))
    if not isinstance(problem, dict) or problem.get("id") != question.stem:
        raise ValueError("题目 JSON 的 id 必须与文件名一致。")
    submission = {"problem": problem}
    if components:
        files = {path.name: path.read_text(encoding="utf-8-sig") for path in components}
        if len(files) != len(components):
            raise ValueError("构件文件名不能重复。")
        submission["component"] = {"entry": components[0].name, "export": builder, "files": files}
    return submission


def ensure_local_site():
    def ready():
        try:
            with urlopen(DEFAULT_URL + "/api/health", timeout=1) as response:
                return json.load(response).get("service") == "SolveLab"
        except (URLError, OSError, ValueError):
            return False

    if ready():
        return
    directory = data_dir()
    server = Path(__file__).with_name("question_bank.py")
    registered = directory / "site-path.txt"
    if registered.is_file():
        registered_server = Path(registered.read_text(encoding="utf-8").strip())
        if registered_server.is_file():
            server = registered_server
    if not server.is_file():
        raise RuntimeError("找不到本地题库站点。请在站点目录运行 python scripts/question_bank.py。")
    directory.mkdir(parents=True, exist_ok=True)
    log = directory / "server.log"
    options = {"creationflags": subprocess.DETACHED_PROCESS} if os.name == "nt" else {"start_new_session": True}
    with log.open("ab") as output:
        subprocess.Popen([sys.executable, str(server)], cwd=server.parent.parent,
                         stdin=subprocess.DEVNULL, stdout=output, stderr=output, **options)
    deadline = time.monotonic() + 8
    while time.monotonic() < deadline:
        if ready():
            return
        time.sleep(0.2)
    raise RuntimeError(f"本地题库无法启动，日志在 {log}。")


class PublishRedirectHandler(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def publish_problem(submission):
    configured_url = os.environ.get("SOLVELAB_URL")
    token = os.environ.get("SOLVELAB_TOKEN")
    profile_url = ""
    profile_token = ""
    profile_path = data_dir() / "publisher" / "target.json"
    if profile_path.is_file() and (not configured_url or (configured_url.startswith("https://") and not token)):
        profile = json.loads(profile_path.read_text(encoding="utf-8"))
        if not isinstance(profile, dict) or not all(isinstance(profile.get(key), str) for key in ("url", "token")):
            raise ValueError("已保存的线上发布配置需要包含网址和令牌。")
        profile_url = profile["url"].rstrip("/")
        profile_token = profile["token"]
        if urlsplit(profile_url).scheme != "https":
            raise ValueError("已保存的线上发布配置必须使用 HTTPS。")
    target = configured_url or profile_url
    url = (target or DEFAULT_URL).rstrip("/")
    parsed = urlsplit(url)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc or parsed.query or parsed.fragment:
        raise ValueError("SOLVELAB_URL 必须是题库站点的 HTTP 或 HTTPS 地址。")
    if not target:
        ensure_local_site()
    if not token and url == profile_url:
        token = profile_token
    if not token and parsed.hostname in {"127.0.0.1", "localhost"}:
        token_path = data_dir() / "api-token"
        if token_path.is_file():
            token = token_path.read_text(encoding="utf-8").strip()
    if not token:
        raise RuntimeError("缺少提交凭据，请设置 SOLVELAB_TOKEN。")
    request = Request(
        url + "/api/problems",
        data=json.dumps(submission, ensure_ascii=False, allow_nan=False).encode("utf-8"),
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"},
        method="POST",
    )
    try:
        with build_opener(PublishRedirectHandler()).open(request, timeout=15) as response:
            result = json.load(response)
    except HTTPError as error:
        try:
            message = json.load(error)["error"]
        except (ValueError, KeyError, TypeError):
            message = error.reason
        raise RuntimeError(f"题库返回 {error.code}，{message}") from error
    except URLError as error:
        raise RuntimeError(f"无法连接 {url}，{error.reason}") from error
    path = result.get("url") if isinstance(result, dict) else None
    if not isinstance(path, str) or not path.startswith("/problems/"):
        raise RuntimeError("题库没有返回单题链接。")
    return url + path


def main():
    parser = argparse.ArgumentParser(description="Publish a confirmed question and its JavaScript components to SolveLab.")
    parser.add_argument("question", metavar="JSON", type=Path, help="JSON file for the approved question")
    parser.add_argument("--component", metavar="JS", type=Path, action="append", default=[],
                        help="Component or helper file, with the entry file first")
    parser.add_argument("--builder", metavar="EXPORT", help="Builder function exported by the entry file")
    args = parser.parse_args()
    if bool(args.component) != bool(args.builder):
        parser.error("--component 和 --builder 需要同时提供。")
    try:
        submission = build_submission(args.question, args.component, args.builder)
        link = publish_problem(submission)
    except (ValueError, OSError, RuntimeError) as error:
        raise SystemExit(f"题库提交失败。{error}") from error
    print(f"Published to SolveLab: {link}")


if __name__ == "__main__":
    main()
