// Project the same soft window frame onto both surfaces in desk coordinates.
// The low contrast on paper leaves the print readable even near the window.
function windowLight(shader, span, onPaper) {
  shader.uniforms.deskSpan = { value: span };
  shader.fragmentShader = 'uniform vec2 deskSpan;\n' + shader.fragmentShader.replace(
    '#include <opaque_fragment>', `
      vec2 deskUV = (vMapUv - .5) * deskSpan + .5;
      float u = deskUV.x - .46 * (1. - deskUV.y);
      float v = 1. - deskUV.y + .19 * deskUV.x;
      float sun = (1. - smoothstep(.49,.58,u)) * (1. - smoothstep(.84,1.08,v));
      sun *= smoothstep(-.32,-.22,u);
      sun *= smoothstep(.004,.046,abs(u-.146));
      sun *= smoothstep(.001,.038,abs(u-.332));
      sun *= smoothstep(.008,.052,abs(v-.29));
      float falloff = 1. - smoothstep(.12, .84, distance(deskUV,vec2(.23,.88)));
      outgoingLight *= ${onPaper
        ? 'vec3(.945,.982,1.02) + vec3(.048,.033,.013)*sun'
        : 'vec3(.71,.745,.815) + vec3(.19,.16,.11)*falloff + vec3(.74,.63,.46)*sun'};
      #include <opaque_fragment>
    `);
}

export function prepareDeskShader(desk) {
  desk.material.onBeforeCompile = shader => windowLight(shader,[1,1],false);
}

export function preparePaperShader(paper) {
  const uniforms = { paperScan: { value: 0 }, paperTech: { value: 0 }, diagramOnly: { value: 0 } };
  paper.material.onBeforeCompile = (shader) => {
    windowLight(shader,paper.userData.deskSpan ?? [1,1],true);
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = `
      uniform float paperScan;
      uniform float paperTech;
      uniform float diagramOnly;
    ` + shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      if (diagramOnly > .5 && vMapUv.x < .465) diffuseColor.rgb = vec3(.959,.964,.949);
      if (paperTech > 0.001) {
        vec2 uv = vMapUv;
        float distanceToFront = (1.0 - uv.y + uv.x * .10) - paperScan;
        float converted = 1.0 - smoothstep(-.035, .045, distanceToFront);
        float scan = 1.0 - smoothstep(.004, .048, abs(distanceToFront));
        vec2 cell = uv * vec2(39.0, 31.0);
        vec2 gridDist = abs(fract(cell + .5) - .5);
        vec2 gridLines = 1.0 - smoothstep(vec2(.014), vec2(.066), gridDist);
        float grid = max(gridLines.x, gridLines.y);
        float nodes = 1.0 - smoothstep(.03, .16, length(gridDist));
        float pulse = .5 + .5 * sin(cell.x * .65 + cell.y * .4 - paperScan * 11.0);
        float border = 1.0 - smoothstep(.002, .010,
          min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)));
        vec3 ink = diffuseColor.rgb;
        vec3 blueprint = ink * vec3(.16, .53, .64) + vec3(.005, .055, .089);
        blueprint += vec3(.016, .28, .39) * (grid * .46 + nodes * pulse + border * .7);
        diffuseColor.rgb = mix(ink, blueprint, converted * paperTech);
        diffuseColor.rgb += vec3(.16, .95, 1.0) * scan * paperTech;
      }
    `);
  };
  return uniforms;
}

/** Sweep the ink on the existing desk sheet without changing its mesh or pose. */
export function createPaperScan(uniforms) {
  let previous = performance.now();
  let elapsed = 0;
  return (now) => {
    elapsed += Math.max(0, Math.min(65, now - previous));
    previous = now;
    uniforms.paperScan.value = -0.10 + 1.29 * Math.min(1, elapsed / 470);
    uniforms.paperTech.value = Math.max(0, Math.min(1, (650 - elapsed) / 160));
    return elapsed >= 650;
  };
}
