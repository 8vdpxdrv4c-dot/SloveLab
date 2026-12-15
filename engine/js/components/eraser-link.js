import * as THREE from 'three';

// Project the top and sides. Clipping the native link to their outline leaves
// the rest of the canvas available to the magnifier and OrbitControls.
function outline(points) {
  const cross = (a, b, p) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  function half(sorted) {
    const path = [];
    for (const p of sorted) {
      while (path.length > 1 && cross(path.at(-2), path.at(-1), p) <= 0) path.pop();
      path.push(p);
    }
    path.pop();
    return path;
  }
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  return half(points).concat(half(points.reverse()));
}

export function bindEraserLink(scene, link) {
  const matrix = new THREE.Matrix4(), previous = new THREE.Matrix4();
  const corners = [];
  let root, rubber, hovered = false;
  function highlight() {
    rubber?.userData.setHovered(hovered || link.matches(':focus-visible'));
    scene.requestRender();
  }
  link.addEventListener('pointerenter', () => { hovered = true; highlight(); });
  link.addEventListener('pointerleave', () => { hovered = false; highlight(); });
  link.addEventListener('focus', highlight);
  link.addEventListener('blur', highlight);

  return () => {
    const changed = root !== scene.root;
    if (changed) {
      root = scene.root;
      rubber = root?.getObjectByName('eraser-rubber');
      link.hidden = !rubber;
      if (rubber) {
        corners.length = 0;
        rubber.geometry.computeBoundingBox();
        const { min, max } = rubber.geometry.boundingBox;
        for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
          corners.push(new THREE.Vector3(x, y, z));
        }
        highlight();
      }
    }
    if (!rubber) return;
    const camera = scene.camera;
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(rubber.matrixWorld);
    if (!changed && matrix.equals(previous)) return;
    previous.copy(matrix);
    const points = corners.map(p => p.clone().applyMatrix4(matrix));
    const { min, max } = new THREE.Box3().setFromPoints(points);
    const w = max.x - min.x, h = max.y - min.y;
    link.hidden = min.z < -1 || max.z > 1 || max.x < -1 || min.x > 1 || max.y < -1 || min.y > 1 || !w || !h;
    if (link.hidden) return;
    const polygon = outline(points).map(p => ((p.x - min.x) / w * 100) + '% ' + ((max.y - p.y) / h * 100) + '%');
    Object.assign(link.style, {
      left: (1 + min.x) * 50 + '%', top: (1 - max.y) * 50 + '%',
      width: w * 50 + '%', height: h * 50 + '%',
      clipPath: 'polygon(' + polygon.join(',') + ')',
    });
  };
}
