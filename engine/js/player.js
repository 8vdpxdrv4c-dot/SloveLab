import { clamp } from './util.js';

const stepDuration = (step) => Number(step?.duration) > 0 ? Number(step.duration) : 4000;

export class StepPlayer {
  constructor({ onStep, shouldHold }) {
    this.steps = [];
    this.index = 0;
    this.playing = false;
    this.finished = false;
    this.t0 = 0;
    this.elapsedInStep = 0;
    this.raf = 0;
    this.onStep = onStep;
    /** 返回 true 时，本步时间到了也暂不进入下一步（用于等朗读结束） */
    this.shouldHold = shouldHold;
    this.holdSince = 0;
    this.pausedAt = null;
  }

  setSteps(steps, index = 0) {
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.steps = steps || [];
    if (this.steps.length) this.go(index);
    else {
      this.index = 0;
      this.elapsedInStep = 0;
      this.finished = false;
    }
  }

  get currentDuration() {
    return stepDuration(this.steps[this.index]);
  }

  play() {
    if (!this.steps.length || this.finished || this.playing) return;
    this.playing = true;
    const started = performance.now();
    if (this.holdSince && this.pausedAt !== null) this.holdSince += started - this.pausedAt;
    this.pausedAt = null;
    this.t0 = started - this.elapsedInStep;
    const tick = (now) => {
      if (!this.playing) return;
      this.elapsedInStep = now - this.t0;
      const dur = this.currentDuration;
      if (this.elapsedInStep >= dur) {
        let hold = false;
        if (this.shouldHold) {
          if (!this.holdSince) this.holdSince = now;
          // 最多多等 45 秒，防止语音事件丢失导致卡住
          hold = !!this.shouldHold() && (now - this.holdSince) < 45000;
        }
        if (hold) {
          this.elapsedInStep = dur;
        } else if (this.index < this.steps.length - 1) {
          this.holdSince = 0;
          this.index += 1;
          this.elapsedInStep = 0;
          this.t0 = now;
          this.onStep?.(this.steps[this.index], this.index);
        } else {
          this.elapsedInStep = dur;
          this.finished = true;
          this.pause();
          return;
        }
      }
      this.raf = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(tick);
  }

  pause() {
    if (this.playing) this.pausedAt = performance.now();
    this.playing = false;
    cancelAnimationFrame(this.raf);
  }

  go(i) {
    if (!this.steps.length) return;
    this.index = clamp(i, 0, this.steps.length - 1);
    this.finished = false;
    this.elapsedInStep = 0;
    this.holdSince = 0;
    this.pausedAt = null;
    this.t0 = performance.now();
    this.onStep?.(this.steps[this.index], this.index);
  }

  next() { this.go(this.index + 1); }
  prev() { this.go(this.index - 1); }

  replay() {
    this.go(0);
    this.play();
  }
}
