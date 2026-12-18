import { paperStage, clamp01 } from './paper-stage.js';

// The server supplies only geometry, labels and per-beat drawing counts.
export function buildGuidedSketch({ ink, focuses }) {
  const grid = n => 90 + 8 * n;
  const anchors = { focus: [90, 840] };
  ink.forEach(([, x, y], i) => { anchors['p' + i] = [grid(x), grid(y)]; });

  function draw({ acrylic, tag, anchor }, { count, step, progress }) {
    const { path, arrow, dot, circle } = acrylic;
    function caption(n, y, amount) {
      const value = focuses[n];
      const size = Math.min(59, 766 / Math.max(1, value.length));
      tag('focus' + n, value, 505, y, size, clamp01(amount * 2));
      path([[130, y + 50], [880, y + 50]], n === step ? 'amber' : 'teal', 9, amount);
      if (n === step) anchor('focus', 117, y + 50);
    }
    if (!ink.length) {
      // The current line and its premises remain visible when skipping steps.
      const start = Math.max(0, step - 3);
      for (let i = start; i <= step; ++i) {
        const y = 140 + (i - start) * 215;
        const t = i === step ? progress : 1;
        if (i > start) arrow([505, y - 133], [505, y - 62], 'teal', clamp01(t * 2), 12);
        caption(i, y, t);
      }
      return;
    }
    const pointMarks = [];
    ink.forEach(([kind, x, y, a, b], i) => {
      const t = clamp01(count - i);
      if (!t) return;
      const from = [grid(x), grid(y)];
      const color = kind === 'dash' ? 'amber' : 'blue';
      if (kind === 'text') {
        tag('name' + i, a, ...from, Math.min(48, 560 / a.length), t);
        anchor('p' + i, from[0], from[1] + 32);
      } else if (kind === 'circle') {
        circle(...from, a * 8, 'teal', 12, t);
      } else if (kind === 'dot') pointMarks.push([from, t]);
      else {
        const to = [grid(a), grid(b)];
        if (kind === 'arrow') arrow(from, to, 'teal', t, 12);
        else path([from, to], color, 12, t, kind === 'dash' ? [26, 16] : []);
        anchor('p' + i, from[0] + (to[0] - from[0]) * t * .65, from[1] + (to[1] - from[1]) * t * .65);
      }
    });
    // Keep intersection beads on top of the underlying transparent strips.
    for (const [position, amount] of pointMarks) dot(...position, 12, 'amber', amount);
    caption(step, 993, progress);
  }
  return paperStage({ name: 'guided-sketch', height: ink.length ? 1080 : 970,
    initial: { count: 0, step: 0, progress: 0 }, anchors, draw });
}
