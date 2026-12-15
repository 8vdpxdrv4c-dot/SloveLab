# SolveLab 题库部署

## 放进原有 Python 项目

解压 `solvelab.zip`，把里面的 `solvelab/` 整个放到项目可导入的位置，通常是 `manage.py`、`app.py` 或 `main.py` 同级。题库本体使用 Python 3.9+、标准库和 SQLite。演示资源已随包提供。

```text
your-project/
  app.py                       # 或 manage.py、main.py
  solvelab/
    __init__.py
    scripts/
    engine/
```

在原项目服务的环境变量中设置 `SOLVELAB_DATA_DIR` 和 `SOLVELAB_TOKEN`。数据目录应是服务用户可写的持久化目录，建议使用绝对路径。下面以 Linux 的服务目录为例。

```bash
export SOLVELAB_DATA_DIR='/var/lib/your-project/solvelab'
export SOLVELAB_TOKEN='替换为你生成的随机令牌'
```

可用 `python -c "import secrets; print(secrets.token_urlsafe(32))"` 生成令牌。若省略令牌，启动时会在数据目录创建 `api-token`。若省略数据目录，默认使用运行服务用户的 `~/.solvelab/`。

### Flask

在应用入口或应用工厂中，完成 Flask 初始化后加入下面两行，继续使用原项目的启动命令。这种挂载在 WSGI 层按路径分流。[Flask 应用分发文档](https://flask.palletsprojects.com/en/stable/patterns/appdispatch/)

```python
from solvelab import create_app, mount

app.wsgi_app = mount(app.wsgi_app, create_app(), prefix="/solvelab")
```

### Django 或其他 WSGI 项目

在原有的 `wsgi.py` 中，保留创建 `application` 的代码，在其后挂载题库。部署入口继续指向这个模块的 `application`。[Django WSGI 部署文档](https://docs.djangoproject.com/en/5.2/howto/deployment/wsgi/)

```python
from solvelab import create_app, mount

application = mount(application, create_app(), prefix="/solvelab")
```

### FastAPI

在原项目的 Python 环境安装 WSGI 适配器，并把 `a2wsgi` 写进项目的依赖声明。[FastAPI 的 WSGI 挂载文档](https://fastapi.tiangolo.com/advanced/wsgi/)

```bash
python -m pip install a2wsgi
```

在已有的 `app = FastAPI(...)` 后加入挂载代码。如果项目有匹配所有路径的兜底路由，把题库挂载放在它前面。

```python
from a2wsgi import WSGIMiddleware
from solvelab import create_app

app.mount("/solvelab", WSGIMiddleware(create_app()))
```

## 启动与检查

照常启动原项目，访问原域名下的 `/solvelab/`。如有反向代理，让现有后端接收完整的 `/solvelab/…` 路径和发布请求的 `Authorization` 头。

- `/solvelab/` 打开题库。
- `/solvelab/solve` 打开拍照解题和技能安装说明。
- `/solvelab/api/health` 返回 `{"service":"SolveLab"}`。
- `/solvelab/problems/题目ID?view=demo` 直达已发布题目的讲解。

独立检查安装包时，从原项目根目录运行 `python -m solvelab --port 8790`，打开 `http://127.0.0.1:8790/`。这是本机检查入口，随原项目部署时按上文挂载。

## 配置在线解题

使用支持图片输入和结构化 JSON 输出的 Chat Completions 模型。在服务端环境设置下列变量。密钥与题库发布令牌分开保管。

| 环境变量 | 用途 |
| --- | --- |
| `SOLVELAB_OPENAI_API_KEY` | 模型服务密钥。标准 OpenAI 接口也可读取 `OPENAI_API_KEY`。 |
| `SOLVELAB_OPENAI_BASE_URL` | 默认 `https://api.openai.com/v1`，也可指定可信兼容服务的 HTTPS 地址，保留版本路径，省略 `/chat/completions`。 |
| `SOLVELAB_OPENAI_MODEL` | 默认 `gpt-4.1-mini`，根据提供方可用的视觉模型设置。 |

如果需要在运行时替换密钥，可在持久化数据目录放置 `solver.json`，字段为 `api_key`、`base_url`、`model`，仅允许服务账号读写。请求会重新读取文件，专用环境变量优先。不要把该文件放入站点目录、代码仓库或安装包。模型服务会收到题图和题干，使用前请核对服务商的数据处理条款。

访问 `/solvelab/api/solve` 检查是否已配置。配置正确时 `available` 为 true，实际可用性以完成一次生成验证为准。浏览器压缩照片并移除原始文件元数据，服务端接收的 JSON 上限为 4 MiB。代理应允许相应请求体，读取超时建议大于 120 秒。

额度按 WSGI 的 `REMOTE_ADDR` 判断。反向代理应覆盖外部传入的转发头，应用服务器仅信任指定代理传入的地址。直连模式忽略客户端传入的 IP 请求头。如果所有访问者看到相同额度，检查可信代理配置。

讲解和额度单独存入同一数据库的 `solutions` 表，按 IP 的带密钥摘要计数。生成时先占用名额，失败后释放，意外中止的占位在 5 分钟后失效。每个 IP 共 2 次，不按日期重置。链接可重复打开。

公开题库按学科列出所有生成成功的在线讲解，包括升级前的历史题目。各科先列在线题目，按提交时间倒序，再列手动发布的题目。题名链接到原有的 `/solutions/<编号>`，查看讲解不扣次数。`/api/problems` 仍只列出手动发布的题目。更新部署时保留原数据库和 `api-token`。安装包里的 `dist/SolveLab.zip` 同时提供下载和教学指南。

## 让解题技能发布到新站点

在**运行技能的机器**上设置 `SOLVELAB_URL` 为其他人能打开的完整地址，保留挂载路径。将 `SOLVELAB_TOKEN` 设为与站点端一致的写入令牌。PowerShell 示例

```powershell
$env:SOLVELAB_URL = 'https://你的域名/solvelab'
$env:SOLVELAB_TOKEN = '与站点端相同的令牌'
```

将示例域名和令牌占位值换成实际值。技能在征得用户同意后提交题目 JSON 和构件 JS。也可在确认后手动提交，以下命令从已解压的包所在项目根目录运行。

```bash
python -m solvelab.scripts.solvelab_publish /path/to/problem-id.json
```

有专用构件时，加 `--component /path/to/component.js --builder buildComponent`。本题的其他 JS 文件可以追加 `--component`。相同题目 ID 会更新原记录。构件会作为演示代码运行，请把写入令牌交给可信的发布者。

新建题库为空。需要带上原题时，把原本机的 `~/.solvelab/questions.sqlite3` 复制到部署端的 `SOLVELAB_DATA_DIR`，在暂停写入时进行。备份时保存同一个 SQLite 文件。
