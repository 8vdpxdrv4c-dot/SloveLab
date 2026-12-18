import { renderMath } from './util.js';

function makeQuestionSource(data) {
  const body = document.createElement('div');
  const exam = data.exam || {};
  const paper = data.paper || {};
  if (paper.bodyHtml) {
    body.innerHTML = paper.bodyHtml;
  } else {
    const parts = (exam.parts || []).map((p) =>
      `<div class="part"><strong>${p.label || ''}</strong> ${p.text || ''}</div>`
    ).join('');
    body.innerHTML = `
      <p><span class="q-no">${exam.number || '18.'}</span>${exam.stem || ''}</p>
      ${paper.figureHtml || ''}
      ${parts}
    `;
  }
  renderMath(body);
  return body;
}

const SCRIPT_CHARS = '0123456789+-=()';

function printScript(value, glyphs, prefix) {
  const letters = [...value.replaceAll('−', '-')].map((char) => glyphs[SCRIPT_CHARS.indexOf(char)]);
  return letters.every(Boolean) ? letters.join('') : `${prefix}(${value})`;
}

function printMath(node) {
  if (node.nodeType === Node.TEXT_NODE) return node.data;
  if (node.localName === 'annotation') return '';
  const parts = Array.from(node.childNodes, printMath);
  const [base = '', first = '', second = ''] = parts;
  const sub = (value) => printScript(value, '₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎', '_');
  const sup = (value) => printScript(value, '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾', '^');
  switch (node.localName) {
    case 'msub': return base + sub(first);
    case 'msup': return base + sup(first);
    case 'msubsup': return base ? base + sub(first) + sup(second) : sup(second) + sub(first);
    case 'mfrac': return `(${base})/(${first})`;
    case 'msqrt': return `√(${parts.join('')})`;
    case 'mroot': return `${sup(first)}√(${base})`;
    case 'mover': return first === '→' ? `${base}⃗` : `${base}[${first}]`;
    case 'mspace': return ' ';
    default: return parts.join('');
  }
}

/** Read the question and its inline figure for the one shared physical sheet. */
export async function readPrintedQuestion(data) {
  const body = makeQuestionSource(data);
  const copy = body.cloneNode(true);
  copy.querySelectorAll('.src, .fig').forEach((part) => part.remove());
  copy.querySelectorAll('.katex').forEach((formula) => {
    const math = formula.querySelector('math');
    if (math) formula.replaceWith(document.createTextNode(printMath(math)));
  });
  const lines = Array.from(copy.childNodes).flatMap((part) => {
    if (part.localName === 'pre') {
      return part.textContent.replace(/\r\n?/g, '\n').replace(/^\n|\n$/g, '')
        .split('\n').map(text => ({ code: text.replaceAll('\t', '    ') }));
    }
    const text = part.textContent.replace(/[ \t\n\r]+/g, ' ').trim();
    return text.split(/　+(?=[A-H][.．、])/u).filter(Boolean);
  });
  const print = {};
  if (lines.length) {
    print.lines = lines;
    print.diagram = 'none';
  }
  if (data.exam?.tag || data.paper?.org) print.org = data.exam?.tag || data.paper.org;
  if (data.exam?.title || data.paper?.title) print.title = data.exam?.title || data.paper.title;

  const svg = body.querySelector('.fig svg');
  if (!svg) return print;
  const figure = svg.cloneNode(true);
  const { width, height } = svg.viewBox.baseVal;
  if (width > 0 && height > 0) {
    const scale = Math.min(3, 1200 / Math.max(width, height));
    figure.setAttribute('width', Math.max(1, Math.round(width * scale)));
    figure.setAttribute('height', Math.max(1, Math.round(height * scale)));
  }
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(figure)], { type: 'image/svg+xml' }));
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    print.figure = image;
    if (data.paper?.figureSize === 'large') print.figureSize = 'large';
  } catch {
    delete print.diagram;
  } finally {
    URL.revokeObjectURL(url);
  }
  return print;
}
