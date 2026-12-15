import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const legacyMatchstick = {
  radius: 0.032,
  woodColor: 0xe8b778,
  woodRoughness: 0.83,
  headRadiusRatio: 1.52,
  headColor: 0xa62e24,
  highlightHeadColor: 0xcc5733,
  headMetalness: 0,
  headRoughness: 0.86,
};

export const GEOMETRY_LINE_STYLE = {
  matchstick: {
    ...legacyMatchstick,
    woodColor: 0xf0c48a,
    headRadiusRatio: legacyMatchstick.headRadiusRatio * 1.3,
    headColor: 0xce4c3c,
    highlightHeadColor: 0xe1684a,
    headMetalness: 0.38,
    headRoughness: 0.3,
  },
  auxiliary: {
    solidColor: 0x158ccd,
    dashedColor: 0xbb4b26,
    saturation: 0.88,
    lightness: 0.52,
    glowOpacity: 0.46,
    glowScale: 3,
  },
};

const shaftWidth = radius => radius * 1.8;

function withHeadRadius(style) {
  return { ...style, headRadius: style.headRadius ?? style.radius * style.headRadiusRatio };
}

export function resolveGeometryLineStyle(params, figure) {
  const defaults = GEOMETRY_LINE_STYLE;
  return {
    matchstick: withHeadRadius({
      ...defaults.matchstick,
      radius: figure?.tubeRadius ?? params.tubeRadius ?? defaults.matchstick.radius,
      ...params.lineStyle?.matchstick,
      ...figure?.lineStyle?.matchstick,
    }),
    auxiliary: {
      ...defaults.auxiliary,
      ...params.lineStyle?.auxiliary,
      ...figure?.lineStyle?.auxiliary,
    },
  };
}

export function matchstickClearance(style) {
  return Math.max(style.headRadius, shaftWidth(style.radius) / Math.SQRT2);
}

export function matchstickWoodMaterial(style) {
  return new THREE.MeshStandardMaterial({ color: style.woodColor, roughness: style.woodRoughness });
}

export function addMatchstickFrame(sticks, vertices, edges, {
  radius = legacyMatchstick.radius,
  style = withHeadRadius({ ...legacyMatchstick, radius }),
  joints = sticks,
  jointNames,
  pointName = (name) => `pt-${name}`,
  highlighted = [],
} = {}) {
  const connected = new Set();
  const endpoints = new Map();
  const emphasized = new Set(highlighted);
  const direction = new THREE.Vector3();

  for (const [from, to] of edges) {
    const a = vertices[from], b = vertices[to];
    if (!a || !b) continue;
    const length = direction.subVectors(b, a).length();
    if (length < 1e-6) continue;
    const inset = joints ? Math.min(style.radius * 0.6, style.headRadius * 0.55, length * 0.2) : 0;
    const width = shaftWidth(style.radius);
    const shaft = new THREE.Mesh(
      new THREE.BoxGeometry(width, length - inset * 2, width), matchstickWoodMaterial(style),
    );
    shaft.position.copy(a).lerp(b, 0.5);
    shaft.quaternion.setFromUnitVectors(UP, direction.normalize());
    shaft.name = 'matchstick';
    shaft.userData.ends = [from,to];
    sticks.add(shaft);

    for (const [name, position] of [[from, a], [to, b]]) {
      if (connected.has(name)) continue;
      connected.add(name);
      if (!joints || (jointNames && !jointNames.includes(name))) continue;
      // Edge buffers and custom figures can repeat a vertex under different names.
      const key = position.toArray().map((coordinate) => Math.round(coordinate * 1e6)).join(',');
      const endpoint = endpoints.get(key) || { name, position, highlight: false };
      endpoint.highlight ||= emphasized.has(name);
      endpoints.set(key, endpoint);
    }
  }

  if (endpoints.size) {
    const shape = new THREE.SphereGeometry(style.headRadius, 16, 12);
    for (const { name, position, highlight } of endpoints.values()) {
      const material = new THREE.MeshStandardMaterial({
        color: highlight ? style.highlightHeadColor : style.headColor,
        metalness: style.headMetalness,
        roughness: style.headRoughness,
      });
      const head = new THREE.Mesh(shape, material);
      head.position.copy(position);
      head.name = pointName(name);
      head.userData.matchJoint = true;
      joints.add(head);
    }
  }
  return connected;
}

// Only dim the portion of a foreground edge that would hide a constructed point.
export function revealBehindEdge(shaft, point) {
  const fade = { value: 0 };
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  const material = shaft.material;
  material.transparent = true;
  material.depthWrite = false;
  material.onBeforeCompile = shader => {
    shader.uniforms.fade = fade;
    shader.vertexShader = 'varying float along;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nalong = uv.y - 0.5;');
    shader.fragmentShader = 'varying float along; uniform float fade;\n' + shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      'diffuseColor.a *= 1.0 - fade * (1.0-smoothstep(.11,.24,abs(along)));\n#include <opaque_fragment>');
  };
  shaft.onBeforeRender = (_renderer,_scene,camera) => {
    shaft.getWorldPosition(a).project(camera);
    point.getWorldPosition(b).project(camera);
    const gap = Math.hypot((a.x-b.x)*camera.aspect,a.y-b.y);
    fade.value = point.parent.visible && a.z < b.z ?
      .9 * (1-THREE.MathUtils.smoothstep(gap,.045,.13)) : 0;
  };
}

export function addMatchstickEdges(mesh, radius) {
  const edges = new THREE.EdgesGeometry(mesh.geometry);
  const points = edges.getAttribute('position');
  const vertices = Array.from({ length: points.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(points, i));
  const segments = Array.from({ length: points.count / 2 }, (_, i) => [i * 2, i * 2 + 1]);
  addMatchstickFrame(mesh, vertices, segments, { radius });
  edges.dispose();
}

/** Solid or dashed construction line with a colored core and a soft halo. */
export function glowLine(points, {
  color = 0x158ccd, dashed = false, radius = 0.018, progressive = false, glowOpacity = 0.38, glowScale = 3,
} = {}) {
  const line = new THREE.Group();
  line.name = dashed ? 'glow-dashed' : 'glow-solid';
  const core = new THREE.MeshBasicMaterial({ color });
  const halo = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { tint: { value: new THREE.Color(color) }, strength: { value: 1 }, glowOpacity: { value: glowOpacity } },
    vertexShader: `
      varying vec3 viewNormal;
      varying vec3 eye;
      void main() {
        vec4 point = modelViewMatrix * vec4(position, 1.0);
        viewNormal = normalMatrix * normal;
        eye = -point.xyz;
        gl_Position = projectionMatrix * point;
      }
    `,
    fragmentShader: `
      uniform vec3 tint;
      uniform float strength;
      uniform float glowOpacity;
      varying vec3 viewNormal;
      varying vec3 eye;
      void main() {
        float facing = max(0.0, dot(normalize(viewNormal), normalize(eye)));
        gl_FragColor = vec4(tint, strength * glowOpacity * facing * facing);
        #include <colorspace_fragment>
      }
    `,
  });
  const strokes = [];
  let pathLength = 0;
  const segment = (a, b, distance) => {
    const delta = b.clone().sub(a);
    const len = delta.length();
    if (len < 1e-6) return;
    const rotation = new THREE.Quaternion().setFromUnitVectors(UP, delta.clone().normalize());
    const center = a.clone().lerp(b, 0.5);
    const piece = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 8), core);
    const outerRadius = radius * glowScale;
    const bloom = new THREE.Mesh(new THREE.CylinderGeometry(outerRadius, outerRadius, len, 12, 1, true), halo);
    if (progressive) strokes.push({ piece, bloom, a, delta, len, distance });
    for (const mesh of [piece, bloom]) {
      mesh.position.copy(center);
      mesh.quaternion.copy(rotation);
      mesh.userData.noShadow = true;
      line.add(mesh);
    }
    bloom.onBeforeRender = (_renderer, _scene, _camera, _geometry, material) => {
      material.uniforms.strength.value = material.opacity;
      material.uniformsNeedUpdate = true;
    };
  };
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const length = a.distanceTo(b);
    const offset = pathLength;
    pathLength += length;
    if (!dashed) {
      segment(a, b, offset);
      continue;
    }
    const count = Math.max(1, Math.round(length / 0.26));
    const gap = 0.32 / Math.max(1, count - 1);
    for (let j = 0; j < count; j++) {
      const start = j / count + gap * j / count;
      segment(a.clone().lerp(b, start), a.clone().lerp(b, start + (1 - (count - 1) * gap) / count), offset + start * length);
    }
  }
  if (progressive) {
    // Keep the start of each cylinder fixed, including both ends of a dash gap.
    line.userData.setDrawProgress = (progress) => {
      const tip = progress * pathLength;
      for (const { piece, bloom, a, delta, len, distance } of strokes) {
        const amount = THREE.MathUtils.clamp((tip - distance) / len, 0, 1);
        piece.position.copy(a).addScaledVector(delta, amount / 2);
        bloom.position.copy(piece.position);
        piece.scale.set(amount > 0 ? 1 : 0, amount, amount > 0 ? 1 : 0);
        bloom.scale.copy(piece.scale);
      }
    };
  }
  if (!line.children.length) {
    core.dispose();
    halo.dispose();
  }
  return line;
}

export function geometryGlowLine(points, options = {}, style = GEOMETRY_LINE_STYLE.auxiliary) {
  const color = new THREE.Color(options.color ?? (options.dashed ? style.dashedColor : style.solidColor));
  const { h, s } = color.getHSL({}, THREE.SRGBColorSpace);
  color.setHSL(h, s > 0 ? style.saturation : 0, style.lightness, THREE.SRGBColorSpace);
  return glowLine(points, { ...options, color, glowOpacity: style.glowOpacity, glowScale: style.glowScale });
}

export function addAuxiliaryLines(group, segments, vertices, style) {
  for (const segment of segments || []) {
    const [from, to] = Array.isArray(segment) ? segment : [segment.from, segment.to];
    if (vertices[from] && vertices[to]) {
      group.add(geometryGlowLine([vertices[from], vertices[to]], {
        dashed: segment.dashed,
        color: segment.color,
        radius: segment.radius,
      }, style));
    }
  }
}
