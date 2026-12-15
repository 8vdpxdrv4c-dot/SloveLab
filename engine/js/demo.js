import { $, $all, renderMath, htmlEscape, THEME_BY_SUBJECT } from './util.js';
import { SceneApp } from './scene/SceneApp.js';
import { followBoardLine, writeWithChalk } from './components/chalk.js';
import { StepPlayer } from './player.js';
import { StepConnector } from './components/connector.js';
import { Teacher } from './components/teacher.js';
import { Narrator, stepNarrationText } from './narration.js';
import { prepareLesson } from './components/beats.js';
import { mountKnowledgePoints } from './components/knowledge-points.js';

const subtitleSegmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('zh-CN', { granularity: 'grapheme' }) : null;

export class DemoController {
  constructor() {
    // Keep the caption above any lesson-specific controls.
    const tl = document.getElementById('timeline-bar');
    const left = tl?.parentElement;
    if (tl && left) {
      const sync = () => {
        if (!tl.getClientRects().length) return;
        const top = tl.getBoundingClientRect().top - left.getBoundingClientRect().top;
        const value = Math.round(top) + 'px';
        if (left.style.getPropertyValue('--tl-top') === value) return;
        // 步骤栏换行只移动字幕，不能触发重新取景而改变用户的缩放。
        left.style.setProperty('--tl-top', value);
      };
      this.syncTimelineLayout = sync;
      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(sync);
        ro.observe(tl); ro.observe(left);
      }
      window.addEventListener('resize', sync);
      requestAnimationFrame(sync);
    }
    this._setupBoardResize();
    this.data = null;
    this.partIndex = 0;
    this.scene = null;
    this.player = new StepPlayer({
      onStep: (step, i) => this._applyStep(step, i),
      // 等当前朗读和步内演示完成，再进入下一步。
      shouldHold: () => this.narrator?.speaking || this._stepCues?.next < this._stepCues?.items.length
        || this.scene?.root?.userData.drawing?.() || (this._stepCues?.segmented && this.scene?.transitioning),
    });
    this.teacher = new Teacher($('.sub-teacher'));
    this.progressBar = $('#sub-progress');
    this.playbackButton = $('#btn-playback');
    this.narrator = new Narrator({
      onSpeech: (utterance, index, msPerChar) => {
        this._msPerChar = msPerChar;
        this._voiceAt = this.scene?.lessonTime() ?? 0;
        this.teacher.articulate(utterance, index, msPerChar);
      },
      onState: (st) => this._updateNarrateBtn(st),
      onProgress: (start, end) => this._setNarrationRange(start, end),
      onVoices: (state) => this._updateVoicePicker(state),
    });
    this._updateNarrateBtn(this.narrator);
    this._appliedKey = null;
  }

  initScene() {
    if (this.scene) return;
    this.scene = new SceneApp($('#c3d'));
  }

  load(data, { printed } = {}) {
    this.initScene();
    this.scene.setLessonPaused(false);
    this._narrationPending = false;
    this.data = prepareLesson(data);
    this.printed = printed;
    const theme = data.theme || THEME_BY_SUBJECT[data.subject] || 'gold';
    document.body.dataset.theme = theme;
    this.scene.load(data.scene, this.printed);
    mountKnowledgePoints(data);
    this.partIndex = 0;
    this._appliedKey = null;
    this.narrator.stop();
    this.connector?.setStep(null);
    this._setupPartNav();
    this._clearBoard();
    this._setupToggles(data.controls || []);
    this._setupStatus(data.statusBar);
    this.setPart(0);
    this._bindChrome();
    this.syncTimelineLayout?.();
    this.scene.fitSceneFrame();
  }

  startExplanation() {
    this._writeBoardStep();
    this._startStepCues(this.player.steps[this.player.index]);
    this._narrateCurrent();
  }

  _explanationRunning() {
    const state = this._stepCues;
    return !this.scene.lessonPaused && !!state && (state.played < 1 || state.next < state.items.length ||
      this.narrator.speaking || this.player.playing || this.scene.transitioning ||
      !!this.scene.root?.userData.drawing?.() || $('#board-body').classList.contains('writing'));
  }

  _updatePlaybackButton() {
    const running = String(this._explanationRunning());
    if (this.playbackButton.dataset.playing === running) return;
    this.playbackButton.dataset.playing = running;
    const label = running === 'true' ? '暂停讲解' : '播放讲解';
    this.playbackButton.setAttribute('aria-label', label);
    this.playbackButton.title = label;
  }

  _togglePlayback() {
    if (this.scene.preview || !this.player.steps.length) return;
    if (this.scene.lessonPaused) {
      this.scene.setLessonPaused(false);
      if (this._narrationPending) this._narrateCurrent();
      else this.narrator.resume();
      if (this._resumeAutoAdvance) this.player.play();
    } else if (this._explanationRunning()) {
      this._resumeAutoAdvance = this.player.playing;
      this.player.pause();
      this.scene.setLessonPaused(true);
      const board = $('#board-body');
      board.scrollTo({ top: board.scrollTop, behavior: 'instant' });
      this.narrator.pause();
    } else if (this.player.finished) {
      this._replayPart();
    } else {
      this._appliedKey = null;
      this.player.go(this.player.index);
    }
    this._updatePlaybackButton();
  }

  _replayPart() {
    this.scene.setLessonPaused(false);
    this._clearBoard();
    this._appliedKey = null;
    this.player.replay();
  }

  _bindChrome() {
    if (this._bound) return;
    this._bound = true;
    this.playbackButton.addEventListener('click', () => this._togglePlayback());
    $('#btn-replay')?.addEventListener('click', () => this._replayPart());
    $('#btn-prev-part')?.addEventListener('click', () => this.setPart(this.partIndex - 1));
    $('#btn-next-part')?.addEventListener('click', () => this.setPart(this.partIndex + 1));
    $('#part-select').addEventListener('change', (event) => this.setPart(Number(event.target.value)));
    $('#btn-reset-cam')?.addEventListener('click', () => this.scene.resetCamera(this.data?.scene?.camera));
    // 「重置」：回到本小问第一步并重建场景；按住 Shift 点击则只重置视角
    $('#btn-reset')?.addEventListener('click', (e) => {
      if (e.shiftKey) { this.scene.resetCamera(this.data?.scene?.camera); return; }
      this.scene.setLessonPaused(false);
      this.scene.load(this.data.scene, this.printed);
      this._clearBoard();
      this._appliedKey = null;
      this.setPart(this.partIndex);
    });
    $('#btn-prev-step')?.addEventListener('click', () => this.stepBy(-1));
    $('#btn-next-step')?.addEventListener('click', () => this.stepBy(1));
    $('#btn-narrate')?.addEventListener('click', () => this.toggleNarration());
    $('#btn-connector').addEventListener('click', () => this.connector?.toggle());
    const voiceSelect = $('#voice-select');
    voiceSelect.addEventListener('change', () => this.narrator.selectVoice(voiceSelect.value));
    voiceSelect.addEventListener('focus', () => {
      if (!this.narrator.options.length) this.narrator.refreshVoices();
    });
    // 键盘 ← → 切换上一步 / 下一步
    window.addEventListener('keydown', (e) => {
      if (this.scene?.preview || !$('#view-demo')?.classList.contains('active')) return;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); this.stepBy(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); this.stepBy(1); }
    });
  }

  // ---------- 上一步 / 下一步（跨小问） ----------
  _flatIndex(part = this.partIndex, step = this.player.index) {
    const parts = this.data?.parts || [];
    let n = 0;
    for (let i = 0; i < part; i++) n += (parts[i].steps || []).length;
    return n + step;
  }

  _totalSteps() {
    return (this.data?.parts || []).reduce((a, p) => a + (p.steps || []).length, 0);
  }

  /** 跳到全局第 g 步（跨小问），带过渡；手动切换时暂停自动播放 */
  goGlobal(g, { pause = true } = {}) {
    const parts = this.data?.parts || [];
    const total = this._totalSteps();
    if (!total) return;
    g = Math.max(0, Math.min(total - 1, g));
    let p = 0;
    while (p < parts.length - 1 && g >= (parts[p].steps || []).length) { g -= (parts[p].steps || []).length; p++; }
    if (pause) {
      this.player.pause();
      this._resumeAutoAdvance = false;
    }
    if (p !== this.partIndex) {
      this._setPartInternal(p, g);
    } else {
      this.player.go(g);
    }
    this._updateStepNav();
  }

  stepBy(delta) {
    this.goGlobal(this._flatIndex() + delta);
  }

  _updateStepNav() {
    const g = this._flatIndex();
    const total = this._totalSteps();
    const prev = $('#btn-prev-step');
    const next = $('#btn-next-step');
    if (prev) prev.disabled = g <= 0;
    if (next) next.disabled = g >= total - 1;
    const parts = this.data?.parts?.length || 0;
    const previousPart = $('#btn-prev-part');
    const nextPart = $('#btn-next-part');
    if (previousPart) previousPart.disabled = this.partIndex === 0;
    if (nextPart) nextPart.disabled = this.partIndex >= parts - 1;
  }

  // ---------- 朗读 ----------
  _updateVoicePicker({ options, selected, automatic, supported }) {
    const select = $('#voice-select');
    const current = selected || automatic;
    const autoLabel = automatic ? '自动选择 · ' + automatic.name + '（' + automatic.provider + '）' : '浏览器默认';
    select.disabled = !supported;
    select.replaceChildren(new Option(supported ? autoLabel : '无语音支持', ''));
    const groups = new Map();
    for (const item of options) {
      if (!groups.has(item.group)) groups.set(item.group, document.createElement('optgroup'));
      const option = new Option(item.label, item.id);
      option.title = item.voice.name;
      groups.get(item.group).append(option);
    }
    for (const [label, group] of groups) {
      group.label = label + '（' + group.children.length + '）';
      select.append(group);
    }
    if (supported && !options.length) {
      const pending = new Option('浏览器暂未提供可选音色', '');
      pending.disabled = true;
      select.append(pending);
    }
    select.value = selected?.id || '';
    $('#voice-current').textContent = !supported ? '不可用'
      : selected?.name || (automatic ? '自动 · ' + automatic.name : '默认');
    select.title = current ? '切换音色 · ' + current.label + '（' + current.provider + '）'
      : supported ? '切换朗读音色 · 浏览器默认' : '当前浏览器不支持语音朗读';
  }

  toggleNarration() {
    if (!this.narrator.supported) return false;
    const on = this.narrator.toggle();
    if (this.scene.lessonPaused) {
      this._narrationPending = on;
      return on;
    }
    if (on) {
      const step = this.player.steps[this.player.index];
      if (step?.cues?.length && !this.scene.preview) {
        const actions = (step.actions || []).filter((action) => action.op !== 'camera');
        this.scene.applyActions(actions, { animate: false, autoCamera: false, toggles: step.toggles });
        if (step.beats) this._writeBoardStep();
      }
      if (step && !this.scene.preview) this._startStepCues(step);
      this._narrateCurrent();
    }
    return on;
  }

  _narrateCurrent() {
    this._narrationPending = false;
    if (this.scene?.preview || !this.player.steps[this.player.index] || !this.narrator.enabled) return;
    if (this.scene.lessonPaused) {
      this._narrationPending = true;
      return;
    }
    this.narrator.speak(this.currentNarrationText);
    this.lastNarration = this.currentNarrationText;
  }

  _updateNarrateBtn({ supported, enabled, speaking }) {
    const btn = $('#btn-narrate');
    if (!btn) return;
    btn.disabled = !supported;
    btn.classList.toggle('speaking', enabled && speaking);
    btn.setAttribute('aria-pressed', String(enabled));
    btn.title = !supported ? '当前浏览器不支持语音朗读' : enabled ? '关闭朗读' : '开启朗读';
  }

  _setupPartNav() {
    const parts = this.data.parts || [];
    $('#part-nav').hidden = parts.length < 2;
    $('#part-select').replaceChildren(...parts.map((_, i) => new Option(`第 ${i + 1} 问`, String(i))));
  }

  /** 右侧黑板：拖左边缘调宽，宽度存本地，刷新后保持 */
  _setupBoardResize() {
    const KEY = 'jieti-board-width';
    const panel = document.getElementById('board-panel');
    const handle = document.getElementById('board-resizer');
    if (!panel || !handle) return;
    const gap = 14;
    const limits = () => {
      const vw = window.innerWidth;
      const min = Math.min(400, Math.max(320, vw * 0.26));
      // 最多占 46% 宽：再宽左侧可见区太窄，3D 会被横向裁切
      const max = Math.max(min, Math.min(vw * 0.46, vw - 520));
      return [min, max];
    };
    const clamp = (w) => { const [a, b] = limits(); return Math.round(Math.min(b, Math.max(a, w))); };
    const apply = (w, save) => {
      const v = clamp(w);
      document.documentElement.style.setProperty('--board-w', v + 'px');
      window.dispatchEvent(new Event('resize'));
      if (save) { try { localStorage.setItem(KEY, String(v)); } catch (_) {} }
      return v;
    };
    const current = () => panel.getBoundingClientRect().width;
    let saved = null;
    try { saved = parseFloat(localStorage.getItem(KEY)); } catch (_) {}
    const def = () => Math.round(Math.min(680, Math.max(460, window.innerWidth * 0.36)));
    apply(saved && isFinite(saved) ? saved : def(), false);
    window.addEventListener('resize', () => {
      const v = clamp(current());
      if (Math.abs(v - current()) > 1) document.documentElement.style.setProperty('--board-w', v + 'px');
    });
    let dragging = false;
    handle.addEventListener('pointerdown', (e) => {
      if (window.innerWidth <= 960) return;
      dragging = true;
      handle.setPointerCapture?.(e.pointerId);
      document.body.classList.add('board-resizing');
      e.preventDefault();
    });
    handle.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      apply(window.innerWidth - gap - e.clientX + 7, false);
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      document.body.classList.remove('board-resizing');
      apply(current(), true);
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    handle.addEventListener('dblclick', () => {
      try { localStorage.removeItem(KEY); } catch (_) {}
      apply(def(), false);
    });
  }

  _setupStatus(cfg) {
    const bar = $('#status-bar');
    if (!cfg || !cfg.items?.length) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    bar.innerHTML = cfg.items.map((t) => `<span data-k="${t.key || ''}">${t.text}</span>`).join('');
  }

  updateStatus(map = {}) {
    $all('#status-bar span').forEach((el) => {
      const k = el.dataset.k;
      if (k && map[k] != null) el.textContent = map[k];
    });
  }

  _ensureConnector() {
    if (this.connector) return;
    this.connector = new StepConnector({ sceneApp: this.scene, host: $('#view-demo'), teacher: this.teacher });
  }

  _setupToggles(controls) {
    this._ensureConnector();
    const box = $('#tl-toggles');
    box.innerHTML = '';
    for (const c of controls) {
      if (c.type === 'slider') {
        const wrap = document.createElement('label');
        wrap.className = 'tl-tog on';
        wrap.innerHTML = `${c.label || c.id} <input type="range" min="${c.min ?? -1}" max="${c.max ?? 1}" step="${c.step ?? 0.05}" value="${c.value ?? 0}" />`;
        const input = wrap.querySelector('input');
        input.addEventListener('input', () => {
          this.scene.setToggles({ [c.target || 'slice']: true, sliceD: Number(input.value) });
        });
        box.appendChild(wrap);
      } else {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tl-tog';
        b.textContent = c.label || c.id;
        b.dataset.id = c.id;
        let on = !!c.default;
        if (on) b.classList.add('on');
        b.addEventListener('click', () => {
          on = !on;
          b.classList.toggle('on', on);
          this.scene.setToggles({ [c.target || c.id]: on });
        });
        box.appendChild(b);
      }
    }
  }

  setPart(i) {
    this._setPartInternal(i, 0);
  }

  _setPartInternal(i, startStep = 0) {
    const parts = this.data.parts || [];
    if (!parts.length) return;
    this._resumeAutoAdvance = false;
    this.partIndex = Math.max(0, Math.min(parts.length - 1, i));
    $('#part-select').value = String(this.partIndex);
    const part = parts[this.partIndex];
    const steps = part.steps || [];
    this._startStep = Math.max(0, Math.min(steps.length - 1, startStep));
    this._renderTimeline(steps);
    this.player.setSteps(steps, this._startStep);
    this._updateStepNav();
  }

  _renderTimeline(steps) {
    const el = $('#tl-steps');
    el.innerHTML = '';
    const firstStepNo = this._flatIndex(this.partIndex, 0) + 1;
    const numbered = this._totalSteps() > 1;
    steps.forEach((s, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tl-step' + (i === this._startStep ? ' active' : '');
      if (i === this._startStep) b.setAttribute('aria-current','step');
      const label = s.label || '讲解';
      b.title = numbered ? `第 ${firstStepNo + i} 步 · ${label}` : label;
      b.setAttribute('aria-label', b.title);
      if (numbered) b.append(String(firstStepNo + i));
      const name = document.createElement('span');
      name.textContent = label;
      b.append(name);
      renderMath(b);
      b.addEventListener('click', () => {
        this.player.pause();
        this._resumeAutoAdvance = false;
        this.player.go(i);
      });
      el.appendChild(b);
    });
  }

  _applyStep(step, index) {
    if (!step) return;
    const key = `${this.partIndex}:${index}`;
    // 重选同一步时可回到该步板书，场景和朗读保持当前状态。
    if (key === this._appliedKey) {
      this._scrollToBoardStep(true);
      this._updateStepNav();
      return;
    }
    const animate = this._appliedKey !== null;
    this._appliedKey = key;
    if (this.scene.lessonPaused) this.narrator.stop();

    $all('.tl-step').forEach((b, i) => {
      b.classList.toggle('active', i === index);
      if (i === index) b.setAttribute('aria-current','step');
      else b.removeAttribute('aria-current');
    });
    $('.tl-step.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const stepNo = this._totalSteps() > 1 ? this._flatIndex() + 1 : undefined;
    const badge = $('#sub-badge');
    badge.hidden = stepNo === undefined;
    badge.textContent = stepNo ?? '';
    const parts = this.data.parts || [];
    this.currentNarrationText = stepNarrationText(step, {
      partCount: parts.length,
      partLabel: parts[this.partIndex]?.label || `(${this.partIndex + 1})`,
      stepNo,
    });
    this._renderSubtitle();
    this._activateBoardStep(step, animate);
    this.scene.applyActions(step.actions || [], {
      animate: animate && !step.beats && !this.scene.lessonPaused,
      toggles: step.toggles,
      focus: step.target !== undefined ? step.target : step.focus,
    });
    this.connector?.setStep(step, { animate });
    if (step.status) this.updateStatus(step.status);
    this._updateStepNav();
    this._startStepCues(step);
    this._narrateCurrent();
    this._updatePlaybackButton();
  }

  _showStepProgress(fraction) {
    const state = this._stepCues;
    if (state && fraction <= state.played) return;
    const played = Math.min(1, fraction);
    if (state) state.played = played;
    this.progressBar.style.setProperty('--played', (played * 100).toFixed(3) + '%');
    const percent = String(Math.floor(played * 100));
    if (this.progressBar.getAttribute('aria-valuenow') !== percent) {
      this.progressBar.setAttribute('aria-valuenow', percent);
    }
  }

  _startStepCues(step) {
    cancelAnimationFrame(this._cueFrame);
    this._stepCues = null;
    this._showStepProgress(0);
    if (this.scene.preview || !step) return;
    let nextTextOffset = 0;
    const items = (step.cues || [])
      .filter((cue) => Number.isFinite(cue.at) && cue.at >= 0 && (cue.actions?.length || step.beats))
      .map((cue) => {
        const spokenAt = cue.whenSaying ? this.currentNarrationText.indexOf(cue.whenSaying, nextTextOffset) : -1;
        if (spokenAt >= 0) nextTextOffset = spokenAt + cue.whenSaying.length;
        return { ...cue, spokenAt };
      });
    const duration = this.player.currentDuration;
    const length = this.currentNarrationText.length;
    const state = { items, next: 0, elapsed: 0, segmented: !!step.beats, played: 0, voiceOffset: 0, voiceEnd: 0 };
    this._stepCues = state;
    let lastTime = this.scene.lessonTime();
    const tick = (time) => {
      if (this.scene.lessonPaused) {
        this._cueFrame = requestAnimationFrame(tick);
        return;
      }
      const now = Math.max(lastTime, this.scene.lessonTime(time));
      const dt = now - lastTime;
      // Manual navigation pauses auto-advance, but the explanation still runs.
      if (this.narrator.speaking) {
        if (this._msPerChar && state.voiceOffset < state.voiceEnd) {
          // Follow the estimated characters only within the current speech range.
          const spokenMs = Math.max(0, now - Math.max(lastTime, this._voiceAt));
          state.voiceOffset = Math.min(state.voiceOffset + spokenMs / this._msPerChar, state.voiceEnd - .15);
          this._showStepProgress(state.voiceOffset / length);
          this._showSubtitle(Math.floor(state.voiceOffset), true);
        }
      } else {
        // If speech was turned off midway, continue from the last spoken position.
        state.elapsed = Math.max(state.elapsed, state.played * duration) + dt;
        this._advanceStepCues((cue) => state.elapsed >= cue.at);
        this._showStepProgress(state.elapsed / duration);
      }
      lastTime = now;
      this._updatePlaybackButton();
      if (this._explanationRunning()) this._cueFrame = requestAnimationFrame(tick);
    };
    this._cueFrame = requestAnimationFrame(tick);
  }

  _advanceStepCues(ready) {
    const state = this._stepCues;
    if (!state) return;
    const actions = [];
    while (state.next < state.items.length && ready(state.items[state.next])) {
      const cue = state.items[state.next++];
      state.elapsed = Math.max(state.elapsed, cue.at);
      if (state.segmented) this._writeBeat(cue);
      actions.push(...cue.actions);
    }
    if (actions.length) this.scene.applyActions(actions, { autoCamera: false });
  }

  _renderSubtitle() {
    const subEl = $('#sub-text');
    if (!subEl) return;
    this._subtitleCharacters = subtitleSegmenter?.segment(this.currentNarrationText);
    this._subtitleStart = this._subtitleEnd = undefined;
    this._showSubtitle(0);
    subEl.scrollTop = 0;
  }

  _setNarrationRange(start, end) {
    const state = this._stepCues;
    const text = this.currentNarrationText;
    const spokenOffset = start < end ? end - text.slice(start, end).trimStart().length : start;
    if (state && text) {
      state.voiceOffset = spokenOffset;
      state.voiceEnd = end;
      if (end > 0) this._showStepProgress(start / text.length);
      if (spokenOffset < end) {
        this._advanceStepCues((cue) => cue.spokenAt >= 0 && spokenOffset >= cue.spokenAt);
      }
    }
    this._showSubtitle(spokenOffset, spokenOffset < end);
  }

  _showSubtitle(offset, highlight = false) {
    const subEl = $('#sub-text');
    const text = this.currentNarrationText;
    if (!subEl || text === undefined) return;
    const glyph = highlight && this._subtitleCharacters?.containing(offset);
    let start = glyph?.index ?? offset;
    // Align to the start of a surrogate pair when Intl.Segmenter is unavailable.
    if (highlight && !glyph && text.charCodeAt(start) >= 0xdc00 && text.charCodeAt(start) <= 0xdfff) start--;
    const character = glyph?.segment ?? (highlight ? String.fromCodePoint(text.codePointAt(start) ?? 32) : '');
    const end = start + (character.trim() ? character.length : 0);
    if (start === this._subtitleStart && end === this._subtitleEnd) return;
    this._subtitleStart = start;
    this._subtitleEnd = end;
    const [spoken, active, remaining] = subEl.children;
    spoken.textContent = text.slice(0, start);
    active.textContent = text.slice(start, end);
    remaining.textContent = text.slice(end);
    if (start === end) return;

    const viewport = subEl.getBoundingClientRect();
    const line = active.getBoundingClientRect();
    if (line.top < viewport.top) subEl.scrollTop += Math.floor(line.top - viewport.top);
    else if (line.bottom > viewport.bottom) subEl.scrollTop += Math.ceil(line.bottom - viewport.bottom);
  }

  /**
   * 黑板行：把 content 当「带 $...$ 的纯文本」转义后写入，避免 `<`/`>` 被当成 HTML 标签吞掉；
   * 仅允许外层可选的 chalk-mark span（由 mark:'yellow' 生成）。
   */
  _makeBoardLine(line) {
    const div = document.createElement('div');
    const t = typeof line === 'string' ? { type: 'text', content: line } : line;
    div.className = 'board-line chalk';
    if (t.highlight) div.classList.add('hl');
    if (t.type === 'note' || t.circle) div.classList.add('note');
    if (t.type === 'dim') div.classList.add('dim');
    if (t.underline) div.classList.add('underline');
    if (t.circle) div.classList.add('circled');
    const raw = t.content || '';
    // 若作者已显式给出含 chalk-mark 的 HTML，只转义标记之外的文本不安全；统一按纯文本转义
    const escaped = htmlEscape(raw);
    div.innerHTML = `<span class="board-ink">${t.mark === 'yellow' ? `<span class="chalk-mark">${escaped}</span>` : escaped}</span>`;
    return div;
  }

  _clearBoard() {
    const body = $('#board-body');
    this.stopChalk?.();
    this.stopChalk = null;
    body.replaceChildren();
    body.scrollTop = 0;
  }

  _insertBoardStep(body, step, index) {
    const section = document.createElement('section');
    section.className = 'board-step';
    section.dataset.stepIndex = String(index);
    if (this._totalSteps() > 1) {
      const heading = document.createElement('h3');
      heading.className = 'board-step-heading';
      const number = document.createElement('span');
      number.className = 'board-step-number';
      number.textContent = `第 ${index + 1} 步`;
      heading.append(number);
      if (step.label) {
        const label = document.createElement('span');
        label.textContent = step.label;
        heading.append(label);
      }
      section.append(heading);
    }
    for (const line of step.board || []) section.append(this._makeBoardLine(line));
    const next = $all('.board-step', body).find((item) => Number(item.dataset.stepIndex) > index);
    body.insertBefore(section, next ?? null);
    renderMath(section);
    return section;
  }

  _activateBoardStep(step, animate) {
    const body = $('#board-body');
    const previous = body.querySelector('.board-live');
    if (previous) {
      previous.style.paddingBottom = '';
      // A visited step should not leave an empty heading if the learner skips its narration.
      for (const line of previous.querySelectorAll('.board-line[hidden]')) line.hidden = false;
    }
    previous?.classList.remove('board-live');
    previous?.removeAttribute('aria-current');
    const index = this._flatIndex();
    const current = $(`.board-step[data-step-index="${index}"]`, body) || this._insertBoardStep(body, step, index);
    current.classList.add('board-live');
    current.setAttribute('aria-current', 'step');
    this._writeBoardStep();
    this._scrollToBoardStep(animate);
  }

  _scrollToBoardStep(animate) {
    const body = $('#board-body');
    const current = body.querySelector('.board-live');
    if (!current) return;
    const smooth = animate && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    body.scrollTo({ top: current.offsetTop, behavior: smooth ? 'smooth' : 'instant' });
  }

  _writeBoardStep() {
    this.stopChalk?.();
    const body = $('#board-body');
    const current = body.querySelector('.board-live');
    if (current && this.player.steps[this.player.index]?.beats) {
      for (const line of current.querySelectorAll('.board-line')) line.hidden = true;
      return;
    }
    if (this.scene?.preview || !current) return;
    this.stopChalk = writeWithChalk(body, current, this.player.currentDuration * 0.92, this.scene);
  }

  _writeBeat(cue) {
    const board = $('#board-body');
    const live = board.querySelector('.board-live');
    if (!live) return;
    const lines = Array.from(live.querySelectorAll('.board-line'));
    const batch = lines.slice(cue.first, cue.first + cue.count);
    if (batch.length) {
      this.stopChalk?.();
      lines.forEach(line => line.classList.remove('hl'));
      batch.forEach(line => { line.hidden = false; });
      batch.at(-1).classList.add('hl');
      this.stopChalk = writeWithChalk(board, live, cue.ms * .78, this.scene, batch);
      followBoardLine(board,live,batch.at(-1));
    }
    this.connector?.setStep({ target: cue.target }, { animate: true });
  }
}
