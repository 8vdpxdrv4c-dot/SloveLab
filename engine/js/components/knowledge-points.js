import { renderMath } from '../util.js';

// Keep the quick reference and the final recap on the same source text.
function readKnowledgePoints(problem) {
  const review = problem.parts?.flatMap(part => part.steps || [])
    .find(step => step.id === 'knowledge-review');
  return (review?.beats || []).flatMap(beat => {
    const lines = [].concat(beat.write || []).map(line =>
      (typeof line === 'string' ? line : line?.content || '').trim()).filter(Boolean);
    const title = lines[0]?.replace(/^[（(]\d+[）)]\s*/, '');
    const details = lines.slice(1).flatMap(line => {
      const match = /^(教材定义|教材要点|本题应用)[\s：:]+(.+)$/u.exec(line);
      return match ? [{ label: match[1], text: match[2] }] : [];
    });
    return title && details.length ? [{ title, details }] : [];
  });
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function addStyles() {
  if (document.getElementById('knowledge-point-styles')) return;
  const style = element('style');
  style.id = 'knowledge-point-styles';
  style.textContent = `
    #knowledge-points {
      padding: 1px 0 9px;
      margin-bottom: 9px;
      border-bottom: 1px solid #d5ebd930;
      font-family: var(--font-sans, sans-serif);
    }
    #knowledge-points h3 {
      margin: 0 0 6px;
      color: #d9e7da;
      font-size: 14px;
      font-weight: 650;
    }
    .knowledge-point-list {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 6px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .knowledge-point-list button {
      padding: 4px 8px;
      border: 1px solid #ead89e68;
      border-radius: 6px;
      background: #fae2a216;
      color: #ffedbf;
      font: 600 13px/1.3 var(--font-sans, sans-serif);
      cursor: pointer;
    }
    .knowledge-point-list button:hover {
      border-color: #ffdda1;
      background: #fae2a234;
    }
    .knowledge-point-list button:focus-visible {
      outline: 2px solid #ffedbf;
      outline-offset: 2px;
    }
    @media (max-width: 600px) {
      #knowledge-points { padding: 0 0 5px; margin-bottom: 6px; }
      #knowledge-points h3 { margin-bottom: 3px; font-size: 12px; }
      .knowledge-point-list { gap: 3px 4px; }
      .knowledge-point-list button { padding: 3px 5px; font-size: 12px; }
    }
    .knowledge-note {
      box-sizing: border-box;
      width: min(31rem, calc(100% - 32px));
      max-height: min(76vh, 32rem);
      max-height: min(76dvh, 32rem);
      overflow: auto;
      margin: auto;
      padding: clamp(18px, 4vw, 30px);
      border: 1px solid #d8b876;
      border-radius: 7px 7px 16px 7px;
      color: #3b2c20;
      background:
        linear-gradient(135deg, transparent 53%, #e0be78 55%, #f0d598 100%) bottom right / 22px 22px no-repeat,
        repeating-linear-gradient(transparent 0 25px, #aa752414 25px 26px),
        linear-gradient(145deg, #fff9e4, #ffefbd);
      box-shadow: 0 16px 36px #1711085e, 0 2px 7px #1711083b;
      font: 16px/1.65 var(--font-sans, sans-serif);
      color-scheme: light;
      overscroll-behavior: contain;
    }
    .knowledge-note::backdrop { background: #14211dcc; }
    .knowledge-note-header {
      display: flex;
      align-items: start;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 10px;
      border-bottom: 1px solid #af793b64;
    }
    .knowledge-note-header h2 {
      font-size: clamp(19px, 4vw, 24px);
      line-height: 1.4;
      margin: 1px 0 0;
      overflow-wrap: anywhere;
    }
    .knowledge-note-close {
      flex: none;
      width: 32px;
      height: 32px;
      border: 1px solid #bc8f536e;
      border-radius: 50%;
      padding: 0;
      background: #fff7dc;
      color: #654625;
      font-size: 23px;
      line-height: 1;
      cursor: pointer;
    }
    .knowledge-note-close:hover { background: #f3d89d; }
    .knowledge-note-close:focus-visible { outline: 2px solid #805b2d; outline-offset: 2px; }
    .knowledge-note dl { margin: 12px 0 0; }
    .knowledge-note dt { font-weight: 700; color: #704a24; }
    .knowledge-note dd { margin: 3px 0 12px; overflow-wrap: anywhere; }
    .knowledge-note dd:last-child { margin-bottom: 0; }
  `;
  document.head.append(style);
}

export function mountKnowledgePoints(problem) {
  const header = document.querySelector('#board .board-header');
  if (!header || !problem) return;
  const old = header.querySelector('#knowledge-points');
  old?.querySelector('dialog[open]')?.close();
  if (old?.dataset.problem === problem.id) return;
  old?.remove();

  const points = readKnowledgePoints(problem);
  if (!points.length) return;
  addStyles();
  const region = element('section');
  region.id = 'knowledge-points';
  region.dataset.problem = problem.id;
  const heading = element('h3', '', '本题知识点');
  heading.id = 'knowledge-points-title';
  region.setAttribute('aria-labelledby', heading.id);
  const list = element('ul', 'knowledge-point-list');
  const note = element('dialog', 'knowledge-note');
  note.id = 'knowledge-note';
  const noteTitle = element('h2');
  noteTitle.id = 'knowledge-note-title';
  note.setAttribute('aria-labelledby', noteTitle.id);
  const noteHeader = element('div', 'knowledge-note-header');
  const close = element('button', 'knowledge-note-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', '关闭知识点');
  close.autofocus = true;
  const definitionList = element('dl');
  noteHeader.append(noteTitle, close);
  note.append(noteHeader, definitionList);

  close.addEventListener('click', () => note.close());
  note.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') event.stopPropagation();
  });
  note.addEventListener('click', event => {
    if (event.target !== note) return;
    const { left, right, top, bottom } = note.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) note.close();
  });
  for (const { title, details } of points) {
    const item = element('li');
    const button = element('button', '', title);
    button.type = 'button';
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', note.id);
    button.addEventListener('click', () => {
      noteTitle.textContent = title;
      definitionList.replaceChildren(...details.flatMap(({ label, text }) =>
        [element('dt', '', label), element('dd', '', text)]));
      renderMath(noteTitle);
      renderMath(definitionList);
      note.showModal();
    });
    item.append(button);
    list.append(item);
  }
  region.append(heading, list, note);
  header.prepend(region);
}
