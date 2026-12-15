import { $, THEME_BY_SUBJECT } from './util.js';
import { readPrintedQuestion } from './paper.js';
import { DemoController } from './demo.js';
import { loadLabelFont } from './components/labels.js';
import { bindPaperLens } from './components/paper-lens.js';
import { bindEraserLink } from './components/eraser-link.js';
import { BUILDERS } from './components/builders.js';

async function loadProblem(src = '../examples/math-cube.json') {
  // 双击本地 HTML（file://）时浏览器会拦截模块和 fetch，单文件版把题目写在页面里。
  if (window.__JIETI_PROBLEMS__) {
    const key = String(src).split('/').pop().replace(/\.json$/i, '');
    const bag = window.__JIETI_PROBLEMS__;
    if (bag[key]) return bag[key];
    if (bag['math-cube']) return bag['math-cube'];
    const first = Object.values(bag)[0];
    if (first) return first;
  }
  if (window.__JIETI_PROBLEM__) return window.__JIETI_PROBLEM__;
  const url = new URL(src, location.href).href;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`加载题目失败: ${res.status} ${url}`);
  return res.json();
}

function show(viewId) {
  const target = $(viewId);
  document.querySelectorAll('.view').forEach((view) => {
    view.classList.toggle('active', view === target);
    view.inert = view !== target;
  });
}

async function main() {
  const params = new URLSearchParams(location.search);
  const src = params.get('data') || params.get('problem') || undefined;
  const demoLocation = () => location.hash === '#demo' || params.get('view') === 'demo';
  const embedded = window.__JIETI_PROBLEMS__;
  const emptyCatalog = embedded && Object.keys(embedded).length === 0;
  if ($('#view-catalog .catalog-sheet') && (emptyCatalog || (!src && !demoLocation()))) {
    document.title = 'SolveLab · 题库';
    show('#view-catalog');
    const anchor = document.getElementById(location.hash.slice(1));
    if (anchor?.closest('#view-catalog')) anchor.scrollIntoView();
    return;
  }

  const download = $('#eraser-download');
  if (embedded && download) {
    // A downloaded library can have any filename. Keep question IDs and #demo out of the link.
    const library = new URL(location.href);
    library.search = library.hash = '';
    if (library.protocol === 'file:') {
      // Use a same-origin Blob for local downloads. Capture the self-contained HTML
      // before the scene, board, speech controls or any user choices are initialised.
      const file = new Blob(['<!DOCTYPE html>\n', document.documentElement.outerHTML], { type: 'text/html;charset=utf-8' });
      download.addEventListener('click', () => {
        const url = URL.createObjectURL(file);
        download.href = url;
        setTimeout(() => { download.href = library.href; }, 0);
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      });
    }
    download.href = library.href;
  }

  const data = await loadProblem(src);
  const component = window.__JIETI_SITE_COMPONENT__;
  if (component) {
    const module = await import(component.url);
    const build = module[component.export];
    if (typeof build !== 'function') throw new Error('找不到题目的演示构件');
    BUILDERS[data.scene.type] = build;
  }
  document.title = `SolveLab · ${(data.exam && data.exam.title) || data.id || '3D 演示'}`;
  document.body.dataset.theme = data.theme || THEME_BY_SUBJECT[data.subject] || 'gold';

  const [printed] = await Promise.all([readPrintedQuestion(data), loadLabelFont()]);
  const demo = new DemoController();
  const demoView = $('#view-demo');
  const voicePicker = $('#voice-picker');
  const sheetToggle = $('#btn-sheet');
  const narrow = matchMedia('(max-width: 960px)');
  function positionVoicePicker() {
    const preview = demoView.classList.contains('paper-preview');
    (preview ? demoView : $('#board-heading')).append(sheetToggle);
    if (narrow.matches || demoView.classList.contains('paper-preview')) {
      demoView.prepend(voicePicker);
    } else {
      $('#board-heading').append(voicePicker);
    }
  }
  narrow.addEventListener('change', positionVoicePicker);
  const canvas = $('#c3d');
  show('#view-demo');
  demo.initScene();
  const { scene } = demo;
  const lens = bindPaperLens(scene, () => void enterDemo(true));
  const updateLink = download && bindEraserLink(scene, download);
  scene.afterRender = () => {
    updateLink?.();
    lens.update();
  };
  let opening = false;

  function setPreview(preview, animate = false) {
    demoView.classList.toggle('paper-preview', preview);
    positionVoicePicker();
    canvas.tabIndex = preview ? 0 : -1;
    if (preview) {
      canvas.setAttribute('role', 'button');
      canvas.setAttribute('aria-label', '打开桌上的试卷，开始 3D 讲解');
    } else {
      canvas.removeAttribute('role');
      canvas.setAttribute('aria-label', '3D 解题场景');
    }
    demo.syncTimelineLayout?.();
    scene.setDeskPreview(preview, animate);
  }

  async function enterDemo(byClick) {
    if (opening || !scene.preview) return;
    opening = true;
    lens.hide();
    const motion = byClick && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    try {
      demoView.inert = motion;
      if (motion) await scene.scanDeskPaper();
      setPreview(false, motion);
      demo.startExplanation();
      if (byClick) {
        history.pushState(null, '', '#demo');
        demo.player.play();
      }
    } catch (error) {
      console.error(error);
      setPreview(true);
    } finally {
      demoView.inert = false;
      (scene.preview ? canvas : demoView).focus({ preventScroll: true });
      opening = false;
    }
  }

  window.addEventListener('popstate', () => {
    if (demoLocation()) {
      void enterDemo(false);
      return;
    }
    if (scene.preview) return;
    demo.player.pause();
    setPreview(true);
    demo.load(data, { printed });
    canvas.focus({ preventScroll: true });
  });

  setPreview(!demoLocation());
  demo.load(data, { printed });
  await scene.classroomReady;

  // expose for tests
  window.__JIETI__ = { data, demo, show };
}

main().catch((err) => {
  console.error(err);
  show('#view-error');
});
