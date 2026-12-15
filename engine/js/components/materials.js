import * as THREE from 'three';

export function brassMaterial(opts = {}) {
  return new THREE.MeshStandardMaterial({
    color: opts.color ?? 0xc9a227,
    metalness: opts.metalness ?? 0.9,
    roughness: opts.roughness ?? 0.22,
    emissive: opts.emissive ?? 0x3a2808,
    emissiveIntensity: opts.emissiveIntensity ?? 0.12,
  });
}

export function wireBrass(opts = {}) {
  return new THREE.LineBasicMaterial({
    color: opts.color ?? 0xf0c14b,
    transparent: true,
    opacity: opts.opacity ?? 0.95,
  });
}

export function glassPlane(color = 0xf0c14b, opacity = 0.28) {
  return new THREE.MeshPhysicalMaterial({
    color,
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    roughness: 0.28,
    metalness: 0.18,
    transmission: 0.02,
    emissive: color,
    emissiveIntensity: 0.18,
    depthWrite: false,
  });
}

export function glowingSolid({ color, opacity, glow, faceEdges = 0, side = THREE.DoubleSide, roughness = 0.36 }) {
  const material = new THREE.MeshPhysicalMaterial({
    color, opacity, side, roughness,
    clearcoat: 0.48,
    clearcoatRoughness: 0.26,
    transparent: true,
    depthWrite: false,
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.solidGlow = { value: glow };
    shader.uniforms.solidFaceEdges = { value: faceEdges };
    shader.vertexShader = 'varying vec2 vSolidUv;\n' + shader.vertexShader.replace(
      '#include <uv_vertex>',
      '#include <uv_vertex>\nvSolidUv = uv;',
    );
    shader.fragmentShader = `
      varying vec2 vSolidUv;
      uniform float solidGlow;
      uniform float solidFaceEdges;
    ` + shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      float facing = clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0);
      float rim = pow(1.0 - facing, 1.6);
      // The flat faces of a box also brighten near their joints.
      vec2 faceMargin = min(vSolidUv, vec2(1.0) - vSolidUv);
      float faceRim = 1.0 - smoothstep(0.025, 0.23, min(faceMargin.x, faceMargin.y));
      rim = max(rim, solidFaceEdges * faceRim);

      // A broad reflection across the shell makes curvature visible within the rim.
      float reflection = smoothstep(-0.65, 0.85, dot(normal, normalize(vec3(-0.74, 0.26, 0.5))));
      vec3 glowTint = mix(diffuseColor.rgb, vec3(1.0), 0.16);
      diffuseColor.rgb *= mix(0.58, 1.08, reflection);
      totalEmissiveRadiance += glowTint * solidGlow * (0.08 + 0.32 * reflection + 0.86 * rim);
      diffuseColor.a = min(diffuseColor.a * (1.0 + solidGlow * (0.26 + 1.4 * rim)), 0.48);
    `);
  };
  return material;
}

export function chalkLine(color = 0xf5e6a3) {
  return new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95 });
}

export function softPaper() {
  return new THREE.MeshStandardMaterial({
    color: 0xf3ebdc,
    roughness: 0.92,
    metalness: 0.02,
  });
}

export function highlightEdge(color = 0xffcc33) {
  return new THREE.MeshStandardMaterial({
    color,
    metalness: 0.85,
    roughness: 0.25,
    emissive: color,
    emissiveIntensity: 0.35,
  });
}
