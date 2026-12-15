import { paperStage } from './paper-stage.js';

export function buildAlgorithmTrace({ columns, rows, states, instructions = [] }) {
  const left = 178, right = 946, top = 112;
  const cellWidth = (right - left) / columns.length;
  const cellHeight = Math.min(106, 320 / rows.length);
  const bottom = top + cellHeight * rows.length;
  const lineTop = bottom + 115;
  const lineHeight = Math.min(75, (925 - lineTop) / Math.max(1, instructions.length));
  const teal = '#086f72', amber = '#ab5a21', grid = '#8ea7a5';
  const anchors = { table: [left - 16, top], note: [70, bottom + 54] };
  for (const [r] of rows.entries()) {
    for (const [c] of columns.entries()) {
      anchors[`cell-${r}-${c}`] = [left + (c + .5) * cellWidth, top + r * cellHeight + 7];
    }
  }
  for (const [i] of instructions.entries()) {
    anchors[`line-${i}`] = [67, lineTop + (i + .5) * lineHeight];
  }
  const marks = states.map(({ marks = [] }) => new Map(
    marks.map(mark => [`${mark.row}:${mark.column}`, mark.label ?? ''])
  ));

  function draw({ ctx, tag, path }, { cursor }) {
    const index = Math.floor(cursor);
    const current = states[index];
    const next = states[index + 1] ?? current;
    const progress = cursor - index;
    const active = progress ? next : current;
    const activeMarks = progress ? marks[index + 1] : marks[index];

    function label(id, value, x, y, size, width, leftAligned = false) {
      if (value == null || value === '') return;
      const text = String(value);
      ctx.font = '600 100px Arial, "Microsoft YaHei", sans-serif';
      const proportion = ctx.measureText(text).width / 100;
      const fitted = Math.min(size, width / (proportion + .55));
      tag(id, text, x + (leftAligned ? proportion * fitted / 2 : 0), y, fitted);
    }

    function sweep(x, y, width, height, changed) {
      const amount = progress || 1;
      ctx.fillStyle = changed ? '#f9e2c3' : '#d7eeeb';
      ctx.fillRect(x, y, width * amount, height);
      path([[x, y + height], [x + width, y + height]], changed ? amber : teal, 5, amount);
    }

    columns.forEach((title, c) => {
      const x = left + c * cellWidth;
      label(`column-${c}`, title, x + cellWidth / 2, 66, 47, cellWidth - 12);
      path([[x, top], [x, bottom]], grid, 3);
    });
    path([[right, top], [right, bottom]], grid, 3);

    rows.forEach((title, r) => {
      const y = top + r * cellHeight;
      label(`row-${r}`, title, 102, y + cellHeight / 2, 44, 137);
      current.cells[r].forEach((value, c) => {
        const x = left + c * cellWidth;
        const key = `${r}:${c}`;
        const changed = value !== next.cells[r][c];
        const marker = marks[index].get(key);
        if (activeMarks.has(key) || (progress > 0 && changed)) {
          sweep(x + 4, y + 4, cellWidth - 8, cellHeight - 9, progress > 0 && changed);
        }
        label(`value-${key}`, value, x + cellWidth / 2,
          y + cellHeight * (marker ? .37 : .5), Math.min(54, cellHeight * .55), cellWidth - 14);
        label(`mark-${key}`, marker, x + cellWidth / 2,
          y + cellHeight * .77, Math.min(32, cellHeight * .32), cellWidth - 14);
      });
      path([[left, y], [right, y]], grid, 3);
    });
    path([[left, bottom], [right, bottom]], grid, 3);
    label('note', current.note, 500, bottom + 54, 43, 800);

    instructions.forEach((text, i) => {
      const y = lineTop + i * lineHeight;
      if (active.activeLine === i) sweep(83, y + 5, 863, lineHeight - 9, false);
      label(`number-${i}`, i + 1, 120, y + lineHeight / 2, 37, 48);
      label(`instruction-${i}`, text, 170, y + lineHeight / 2, Math.min(51, lineHeight * .76), 754, true);
    });
  }

  return paperStage({ name: 'algorithm-trace', initial: { cursor: 0 }, anchors, draw });
}
