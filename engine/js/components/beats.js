// A single ordered list supplies the text, drawing cues and chalk groups. Old
// lessons that already supply board/narration/cues pass through unchanged.
export function prepareLesson(data) {
  const constructions = Object.keys(data.scene?.params?.constructions || {});
  for (const part of data.parts || []) for (const step of part.steps || []) {
    if (!step.beats?.length) continue;
    const fail = message => { throw new Error([data.id, step.id, message].join(' / ')); };
    const initial = [];
    if (step.frame) initial.push({ op: 'frame', state: step.frame });
    if (step.keep) {
      for (const name of step.keep) if (!constructions.includes(name)) fail('未知构造 ' + name);
      initial.push({ op: 'hide', targets: constructions.filter(name => !step.keep.includes(name)) },
        { op: 'show', targets: step.keep });
    }
    step.actions = initial.length ? initial : step.actions || [];
    let time = 0, speech = '';
    const board = [], cues = [];
    for (const beat of step.beats) {
      const say = beat.say?.trim();
      if (!say) fail('缺少讲解短句');
      const phrase = /[。！？]$/.test(say) ? say : say + '。';
      const lines = [].concat(beat.write || []);
      const first = board.length;
      for (const line of lines) board.push(typeof line === 'string' ? { content: line } : line);
      const actions = [...(beat.actions || [])];
      for (const op of ['hide', 'show']) {
        if (!beat[op]) continue;
        const targets = [].concat(beat[op]);
        if (step.keep) for (const name of targets) if (!constructions.includes(name)) fail('未知构造 ' + name);
        actions.push({ op, targets });
      }
      const drawMs = beat.drawMs ?? 950;
      if (beat.to) actions.push({ op: 'tween', to: beat.to, ms: drawMs });
      const ms = Math.max(beat.ms ?? phrase.length * 182, 1900, beat.to ? drawMs + 360 : 0);
      cues.push({ at: time, whenSaying: phrase, actions, target: beat.target ?? step.target, first, count: lines.length, ms });
      time += ms;
      speech += phrase;
    }
    step.narration = speech;
    step.duration = time;
    step.board = board;
    step.cues = cues;
  }
  return data;
}
