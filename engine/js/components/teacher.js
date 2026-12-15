const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
const rad = Math.PI / 180;

// Joint centres in the original portrait's SVG viewBox.
const elbow = [212, 222], wrist = [272, 142];
const restAngle = -41, syllableMs = 215;

export class Teacher {
  constructor(frame) {
    this.svg = frame.querySelector('svg');
    this.arm = frame.querySelector('#teacher-arm');
    this.hand = frame.querySelector('#teacher-hand');
    this.grip = frame.querySelector('#teacher-grip');
    this.pen = frame.querySelector('#teacher-pointer');
    this.tip = frame.querySelector('#teacher-tip');
    this.mouth = frame.querySelector('#teacher-mouth');
    this.restPose = this.pen.getAttribute('transform');
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    this.angle = restAngle;
  }

  // The voice supplies phrase/word times, not phonemes. Interpolate the
  // syllables in between and re-anchor the animation on every real boundary.
  articulate(utterance, index = 0, msPerChar = syllableMs) {
    if (!utterance || this.reduced.matches) {
      this.lips?.cancel();
      this.lips = this.phrase = null;
      return;
    }
    if (this.phrase !== utterance) {
      this.lips?.cancel();
      this.phrase = utterance;
      const frames = [], text = utterance.text;
      const closed = 'scale(.86, 0)';
      for (let i = 0; i < text.length; i++) {
        frames.push({ transform: closed, offset: i / text.length });
        if (/[\s，。？！、；：,.!?;:]/.test(text[i])) continue;
        const width = [.98,.82,1.06,.90][i%4];
        const height = [1,.68,.84,.96,.73][i%5];
        frames.push({ transform: 'scale(' + width + ',' + height + ')', offset: (i + .43) / text.length });
      }
      frames.push({ transform: closed, offset: 1 });
      this.lips = this.mouth.animate(frames, { duration: text.length * syllableMs });
    }
    this.lips.playbackRate = syllableMs / msPerChar;
    if (index > 0) this.lips.currentTime = index * syllableMs;
  }

  rest() {
    this.arm.removeAttribute('transform');
    this.hand.removeAttribute('transform');
    this.pen.setAttribute('transform', this.restPose);
    this.angle = restAngle;
    this.lastAim = null;
    this.pose = null;
  }

  aim(ex, ey, now) {
    const screen = this.svg.getScreenCTM();
    if (!screen?.a) return null;
    const target = new DOMPoint(ex, ey).matrixTransform(screen.inverse());
    const pitch = Math.atan2(target.y - elbow[1], target.x - elbow[0]) / rad;
    const desired = clamp(pitch, -105, -9);
    const dt = this.lastAim == null ? 0 : Math.max(0, now - this.lastAim);
    this.lastAim = now;
    const k = this.reduced.matches || Math.abs(desired - this.angle) < .02 ? 1 : 1 - Math.exp(-dt / 90);
    this.angle += (desired - this.angle) * k;
    const prev = this.pose;
    if (prev && prev.ex === ex && prev.ey === ey && prev.angle === this.angle &&
        prev.screen.a === screen.a && prev.screen.e === screen.e && prev.screen.f === screen.f) {
      return prev.tip;
    }
    const arm = clamp((this.angle - restAngle) * .56, -24, 16);
    const hand = clamp((this.angle + 54 - arm) * .65, -18, 22);
    this.arm.setAttribute('transform', 'rotate(' + arm + ' ' + elbow.join(' ') + ')');
    this.hand.setAttribute('transform', 'rotate(' + hand + ' ' + wrist.join(' ') + ')');

    // Aim from the moving fingers, compensating for both parent rotations.
    // This keeps the beam perfectly straight even while the elbow eases in.
    const grip = this.grip.getScreenCTM();
    const dx = ex - grip.e, dy = ey - grip.f;
    const distance = Math.hypot(dx, dy) || 1;
    const length = this.tip.cx.baseVal.value * screen.a;
    const scale = Math.min(1, distance * .6 / length);
    const angle = Math.atan2(dy, dx) / rad - arm - hand;
    this.pen.setAttribute('transform', 'rotate(' + angle + ') scale(' + scale + ' 1)');
    const tip = { x: grip.e + dx * length * scale / distance, y: grip.f + dy * length * scale / distance };
    this.pose = { ex, ey, angle: this.angle, screen, tip };
    return tip;
  }
}
