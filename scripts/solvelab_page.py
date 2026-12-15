"""Python-rendered online workspace. All URLs are relative to the WSGI mount."""
from html import escape


def solve_page(base, limit):
    base = escape(base)
    return f'''<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>我要解题 · SolveLab</title>
  <link rel="icon" href="{base}/favicon.ico">
  <link rel="stylesheet" href="{base}/engine/css/catalog.css">
  <link rel="stylesheet" href="{base}/engine/css/solve.css">
  <script defer src="{base}/engine/js/solve.js"></script>
</head>
<body class="catalog-page solve-page">
<main class="catalog-sheet">
  <div class="catalog-masthead">
    <a class="catalog-brand" href="https://3dfans.site/" target="_blank" rel="noopener noreferrer">SolveLab</a>
    <a class="back" href="{base}/">← 返回题库</a>
  </div>
  <header class="catalog-heading">
    <h1>我要解题 <span class="model-note">（内置GPT-6.2Astra模型）</span></h1>
    <p>拍下一道理科题，生成可分享的分步动画讲解。</p>
    <a class="jump" href="#install">了解解题技能 ↓</a>
  </header>
  <div class="solve-layout">
    <section aria-labelledby="online">
      <form id="solve" action="{base}/api/solve" method="post">
        <div class="section-head">
          <h2 id="online">在线解题</h2>
          <span id="quota" aria-live="polite">本 IP 剩余 <b id="left">–</b> / {limit} 次</span>
        </div>
        <div class="upload">
          <input id="camera" type="file" accept="image/*" capture="environment" hidden>
          <input id="files" type="file" accept="image/*" hidden>
          <button id="shoot" type="button">
            <svg aria-hidden="true" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 8a2 2 0 0 1 2-2h3l1.6-2h4.8L16 6h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="4"/>
            </svg>
            <strong>拍照解题</strong>
          </button>
          <button id="choose" type="button">选择图片</button>
          <span>也可以粘贴截图或拖入图片，每次一道题</span>
        </div>
        <div id="preview" hidden>
          <img alt="待识别的题目">
          <button id="remove" type="button">移除图片</button>
        </div>
        <div class="field">
          <label for="question">题干 / 解析</label>
          <span id="count">0 字</span>
        </div>
        <textarea id="question" rows="6" maxlength="4000" placeholder="在这里输入或粘贴题目。已上传图片时，可补充条件、指定解法，也可以留空。"></textarea>
        <p id="publish-note">题目和讲解将公开展示在题库中，请先遮挡姓名、学校等个人信息。</p>
        <div class="actions">
          <button id="generate" type="submit" aria-describedby="publish-note" disabled>生成讲解</button>
          <button type="reset">清空</button>
          <span class="shortcut"><kbd>Ctrl</kbd> + <kbd>Enter</kbd></span>
        </div>
        <p id="status" role="status" aria-live="polite"></p>
        <div id="result" hidden>
          <h3 id="title"></h3>
          <details><summary>查看识别的题干</summary><p id="stem"></p></details>
          <a id="open" target="_blank" rel="noopener">打开动画讲解 ↗</a>
          <button type="button" id="copy">复制链接</button>
          <a id="in-catalog" class="back" href="{base}/">在题库中查看</a>
          <input id="link" readonly aria-label="讲解链接" hidden>
        </div>
        <div class="notes">
          <p>每个 IP 共可生成 {limit} 次，失败不扣次。AI 讲解可能有误，请核对题干和答案。</p>
          <p>题图和文字会发给第三方 AI 服务。本站不保存原图。</p>
        </div>
      </form>
    </section>
    <aside id="install" aria-labelledby="skill">
      <h2 id="skill">在你的智能体 agent 中使用</h2>
      <p><strong>SolveLab</strong> 把数学、物理、化学、生物和编程算法题做成互动试卷，配合图形、板书和语音讲解每一步。</p>
      <button class="download" type="button" disabled aria-describedby="skill-status">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>
        下载技能包 <small>ZIP</small>
      </button>
      <p id="skill-status">内测中，稍后开放。</p>
      <h3>安装与使用</h3>
      <ol>
        <li>准备支持技能的智能体 agent 和 Python 3，解压技能包。</li>
        <li>把 <code>SolveLab</code> 文件夹放入用户主目录的 <code>.agents/skills/</code>，确认文件夹内有 <code>SKILL.md</code>。</li>
        <li>在你的智能体 agent 中附上题图，输入下面的指令。</li>
      </ol>
      <blockquote>用 $SolveLab 分步讲解这道题，生成可离线打开的动画试卷。</blockquote>
      <p>双击生成的 <code>index.html</code>，选择题目，点击试卷开始播放。</p>
    </aside>
  </div>
</main>
</body>
</html>'''
