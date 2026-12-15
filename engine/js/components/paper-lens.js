import * as THREE from 'three';
import { $ } from '../util.js';

export function bindPaperLens(scene, onOpen) {
  const canvas = scene.canvas;
  const lens = $('#paper-lens');
  const glass = $('.paper-lens-glass', lens);
  const handle = $('.paper-lens-handle', lens);
  const sample = $('.paper-lens-sample', glass);
  const ink = sample.getContext('2d');
  const zoom = 1.9;
  const tilt = 31 * Math.PI / 180;
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let pointer;

  function hitPaper(x, y, rect) {
    const paper = scene.root?.getObjectByName('paper-base');
    if (!paper) return false;
    ndc.set((x - rect.left) / rect.width * 2 - 1, 1 - (y - rect.top) / rect.height * 2);
    ray.setFromCamera(ndc, scene.camera);
    return ray.intersectObject(paper, false).length > 0;
  }

  function hide() {
    pointer = null;
    lens.hidden = true;
    canvas.classList.remove('paper-hover');
  }

  // Sample the WebGL frame before its drawing buffer is cleared by the browser.
  function update() {
    if (!scene.preview || !pointer) return;
    lens.hidden = false;
    const radius = lens.offsetWidth / 2;
    const handleStart = radius - 10;
    const gripDistance = handleStart + handle.offsetHeight * 0.72;
    const reachX = gripDistance * Math.sin(tilt);
    const reachY = gripDistance * Math.cos(tilt);
    const { x, y } = pointer;
    const gripX = x < radius + reachX && x < window.innerWidth / 2 ? -reachX : reachX;
    const gripY = y < radius + reachY && y < window.innerHeight / 2 ? -reachY : reachY;
    const centerX = x - gripX;
    const centerY = y - gripY;
    const rect = canvas.getBoundingClientRect();
    const abovePaper = hitPaper(x, y, rect) || hitPaper(centerX, centerY, rect);
    canvas.classList.toggle('paper-hover', abovePaper);
    if (!abovePaper) { lens.hidden = true; return; }

    const angle = Math.atan2(-gripX, gripY);
    lens.style.transform = `translate3d(${centerX}px, ${centerY}px, 0)`;
    handle.style.transform = `translateX(-50%) rotate(${angle}rad) translateY(${handleStart}px)`;
    const size = glass.clientWidth;
    const pixels = Math.round(size * Math.min(devicePixelRatio, 2));
    if (sample.width !== pixels) { sample.width = pixels; sample.height = pixels; }
    const sx = canvas.width / rect.width;
    const sy = canvas.height / rect.height;
    const area = size / zoom;
    ink.clearRect(0, 0, pixels, pixels);
    ink.drawImage(canvas, (centerX - rect.left - area / 2) * sx, (centerY - rect.top - area / 2) * sy,
      area * sx, area * sy, 0, 0, pixels, pixels);
  }

  canvas.addEventListener('pointermove', (event) => {
    if (!scene.preview || event.pointerType !== 'mouse') return;
    pointer = { x: event.clientX, y: event.clientY };
    scene.requestRender();
  });
  canvas.addEventListener('pointerleave', hide);
  canvas.addEventListener('pointercancel', hide);
  window.addEventListener('blur', hide);
  canvas.addEventListener('click', (event) => {
    if (!scene.preview) return;
    if (!lens.hidden || hitPaper(event.clientX, event.clientY, canvas.getBoundingClientRect())) onOpen();
  });
  canvas.addEventListener('keydown', (event) => {
    if (scene.preview && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      onOpen();
    }
  });
  return { hide, update };
}
