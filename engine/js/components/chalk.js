const graphemes = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh') : null;

// Start a scroll on a complete row so the pinned heading never cuts through a fraction.
export function followBoardLine(board, live, line) {
  const viewport = board.getBoundingClientRect();
  const heading = live.querySelector('.board-step-heading')?.offsetHeight ?? 0;
  const end = line.getBoundingClientRect().bottom;
  if (end <= viewport.top + board.clientHeight - 6) return;
  const room = board.clientHeight - heading - 12;
  let first = line;
  while (first.previousElementSibling?.matches('.board-line:not([hidden])')) {
    const previous = first.previousElementSibling;
    if (end - previous.getBoundingClientRect().top > room) break;
    first = previous;
  }
  const firstY = first.getBoundingClientRect().top;
  const top = Math.max(live.offsetTop, board.scrollTop + firstY - viewport.top - heading - 4);
  // Allow enough bottom space to align the last batch even at the end of the board.
  live.style.paddingBottom = Math.max(0,Math.ceil(room - (end - firstY))) + 'px';
  board.scrollTo({top, behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
}

/** Keep the final layout while revealing individual glyphs and intact KaTeX formulas. */
export function writeWithChalk(board, live, duration, clock, lines = live.querySelectorAll('.board-line')) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const strokes = [];
  const visit = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const fragment = document.createDocumentFragment();
      const text = node.data;
      const glyphs = graphemes ? Array.from(graphemes.segment(text), ({ segment }) => segment) : Array.from(text);
      for (const glyph of glyphs) {
        if (!glyph.trim()) {
          fragment.append(glyph);
          continue;
        }
        const ink = document.createElement('span');
        ink.className = 'chalk-glyph';
        ink.textContent = glyph;
        fragment.append(ink);
        strokes.push({ ink });
      }
      node.replaceWith(fragment);
      return;
    }
    if (node.classList?.contains('katex')) {
      const ink = node.querySelector('.katex-html') || node;
      ink.style.clipPath = 'inset(-.45em 100% -.45em -.15em)';
      strokes.push({ ink, math: true });
      return;
    }
    Array.from(node.childNodes).forEach(visit);
  };
  for (const line of lines) {
    const first = strokes.length;
    visit(line.querySelector('.board-ink'));
    if (strokes.length > first) {
      line.classList.add('chalk-pending');
      strokes[strokes.length - 1].lineEnd = line;
    }
  }
  if (!strokes.length) return () => {};
  let totalWidth = 0;
  for (const stroke of strokes) {
    stroke.start = totalWidth;
    stroke.width = Math.max(1, stroke.ink.getBoundingClientRect().width);
    totalWidth += stroke.width;
  }

  const chalk = document.createElement('span');
  chalk.className = 'chalk-stick chalk-moving';
  chalk.setAttribute('aria-hidden', 'true');
  chalk.hidden = true;
  board.append(chalk);
  board.classList.add('writing');
  let cursor = 0;
  let activeLine;
  let distance = 0;
  let frame;
  let start;
  let finished = false;
  const cleanup = () => {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(frame);
    chalk.remove();
    board.classList.remove('writing');
    for (const { ink, math, lineEnd } of strokes) {
      if (math) ink.style.clipPath = '';
      else ink.replaceWith(ink.textContent);
      if (lineEnd) {
        lineEnd.classList.remove('chalk-pending');
        lineEnd.normalize();
      }
    }
  };

  function reveal({ ink, math }, fraction) {
    ink.style.clipPath = fraction >= 1 ? '' : `inset(-.45em ${(1 - fraction) * 100}% -.45em -.15em)`;
    if (!math && fraction > 0) ink.classList.add('written');
  }

  function draw(time) {
    if (clock.lessonPaused) {
      frame = requestAnimationFrame(draw);
      return;
    }
    const now = clock.lessonTime(time);
    start ??= now;
    const elapsed = now - start;
    distance = Math.max(distance, Math.min(1, elapsed / duration) * totalWidth);
    if (distance >= totalWidth) { cleanup(); return; }

    while (distance >= strokes[cursor].start + strokes[cursor].width) {
      const complete = strokes[cursor++];
      reveal(complete, 1);
      complete.lineEnd?.classList.remove('chalk-pending');
    }

    const stroke = strokes[cursor];
    const row = stroke.ink.closest('.board-line');
    if (row && row !== activeLine) {
      activeLine = row;
      followBoardLine(board,live,row);
    }
    const fraction = (distance - stroke.start) / stroke.width;
    reveal(stroke, fraction);
    const rect = stroke.ink.getBoundingClientRect();
    const origin = board.getBoundingClientRect();
    const x = rect.left - origin.left - board.clientLeft + board.scrollLeft + rect.width * fraction;
    const y = rect.top - origin.top - board.clientTop + board.scrollTop + rect.height * 0.73;
    chalk.style.transform = `translate(${x}px, ${y}px) rotate(${-29 + Math.sin((cursor + fraction) * 0.72) * 7}deg)`;
    chalk.hidden = false;
    frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(draw);
  return cleanup;
}
