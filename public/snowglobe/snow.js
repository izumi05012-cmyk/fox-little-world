// The parent may be the globe's centre group, or a scene with a centreY offset.
// floorY is the snow surface in world coordinates at construction time.
export function createSnow(parent, radius = 2.25, {
  THREE = globalThis.THREE,
  centerY = parent.isScene ? 1.35 : 0,
  floorY = 0.15
} = {}) {
  const count = 360;
  const step = 1 / 60;
  const inner = radius * 0.97;
  const innerSq = inner * inner;
  const center = parent.localToWorld(new THREE.Vector3(0, centerY, 0));
  center.y = floorY;
  const floor = Math.max(-inner, parent.worldToLocal(center).y - centerY);
  if (!(inner > 0 && floor < inner)) {
    throw new RangeError('Snow needs a positive radius and a floor below the top of the globe.');
  }

  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const speeds = new Float32Array(count);
  const sizes = new Float32Array(count);
  const tau = 2 * Math.PI;

  function place(i, atTop) {
    const j = i * 3;
    const angle = Math.random() * tau;
    let y, r;
    if (atTop) {
      // Sprinkle returning flakes across the dome, including its shoulders.
      const maxR = Math.sqrt(innerSq - Math.max(0, floor) ** 2);
      r = maxR * Math.sqrt(Math.random()) * 0.985;
      y = Math.sqrt(innerSq - r * r);
      y -= (y - floor) * Math.random() * 0.06;
    } else {
      // Weight each horizontal slice by its area for an even initial snowfall.
      const widestSq = innerSq - Math.max(0, floor) ** 2;
      do {
        y = floor + Math.random() * (inner - floor);
      } while (Math.random() * widestSq > innerSq - y * y);
      r = Math.sqrt(Math.random() * (innerSq - y * y));
    }
    positions[j] = Math.cos(angle) * r;
    positions[j + 1] = y;
    positions[j + 2] = Math.sin(angle) * r;
    velocities[j] = velocities[j + 1] = velocities[j + 2] = 0;
  }
  for (let i = 0; i < count; i++) {
    place(i, false);
    phases[i] = Math.random() * tau;
    speeds[i] = radius * (0.033 + Math.random() * 0.055);
    sizes[i] = radius * (0.0085 + Math.random() ** 1.8 * 0.017);
  }

  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(positions, 3);
  position.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('flakeSize', new THREE.BufferAttribute(sizes, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), inner);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      viewportHeight: { value: 640 },
      floorHeight: { value: floor },
      globeRadius: { value: radius }
    },
    vertexShader: `
      uniform float viewportHeight, floorHeight, globeRadius;
      attribute float flakeSize;
      varying float opacity;
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        float diameter = flakeSize * 0.5 * viewportHeight * projectionMatrix[1][1];
        gl_PointSize = clamp(diameter / gl_Position.w, 1.0, 28.0);
        float edge = smoothstep(0.0, globeRadius * 0.065, position.y - floorHeight);
        opacity = edge * (0.55 + 13.0 * flakeSize / globeRadius);
      }
    `,
    fragmentShader: `
      varying float opacity;
      void main() {
        float r = length(gl_PointCoord * 2.0 - 1.0);
        float alpha = (1.0 - smoothstep(0.19, 1.0, r)) * opacity;
        if (alpha < 0.012) discard;
        gl_FragColor = vec4(0.94, 0.98, 1.0, alpha);
      }
    `
  });
  const flakes = new THREE.Points(geometry, material);
  flakes.name = 'Falling snow';
  flakes.position.y = centerY;
  const bufferSize = new THREE.Vector2();
  flakes.onBeforeRender = renderer => {
    material.uniforms.viewportHeight.value = renderer.getDrawingBufferSize(bufferSize).y;
  };
  parent.add(flakes);

  let time = 0;
  let remaining = 0;
  let spin = 0;
  const damping = Math.exp(-1.35 * step);
  const spinDamping = Math.exp(-0.95 * step);

  function advance() {
    time += step;
    const cos = Math.cos(spin * step);
    const sin = Math.sin(spin * step);
    spin *= spinDamping;
    for (let i = 0; i < count; i++) {
      const j = 3 * i;
      const oldX = positions[j], oldZ = positions[j + 2];
      const phase = phases[i];
      let x = cos * oldX - sin * oldZ
        + step * (velocities[j] + radius * 0.023 * Math.sin(time * 0.62 + phase));
      let z = sin * oldX + cos * oldZ
        + step * (velocities[j + 2] + radius * 0.018 * Math.cos(time * 0.46 + phase));
      let y = positions[j + 1] + step * (velocities[j + 1] - speeds[i]);
      const lengthSq = x * x + y * y + z * z;
      if (lengthSq > innerSq) {
        const scale = inner / Math.sqrt(lengthSq);
        x *= scale;
        y *= scale;
        z *= scale;
        // Deflect the burst along the inside of the glass.
        const outward = velocities[j] * x + velocities[j + 1] * y + velocities[j + 2] * z;
        const k = 1.3 * Math.max(0, outward) / innerSq;
        velocities[j] -= k * x;
        velocities[j + 1] -= k * y;
        velocities[j + 2] -= k * z;
      }
      if (y <= floor) {
        place(i, true);
        continue;
      }
      positions[j] = x;
      positions[j + 1] = y;
      positions[j + 2] = z;
      velocities[j] *= damping;
      velocities[j + 1] *= damping;
      velocities[j + 2] *= damping;
    }
  }

  return {
    update(dt) {
      if (!Number.isFinite(dt) || dt <= 0) return;
      // The fixed step gives the same drift and impulse decay at 30, 60 and 120 Hz.
      // Drop background-tab time so returning to the page preserves the scene.
      remaining += Math.min(dt, 0.25);
      const steps = Math.floor((remaining + 1e-9) / step);
      remaining = Math.max(0, remaining - steps * step);
      for (let n = 0; n < steps; n++) advance();
      if (steps) position.needsUpdate = true;
    },
    shake() {
      spin = (Math.random() < 0.5 ? -1 : 1) * 1.95;
      for (let i = 0; i < count; i++) {
        const j = 3 * i;
        const angle = Math.random() * tau;
        const push = radius * (0.16 + Math.random() * 0.53);
        velocities[j] = push * Math.cos(angle);
        velocities[j + 1] = radius * (0.45 + Math.random() * 0.92);
        velocities[j + 2] = push * Math.sin(angle);
      }
    },
    dispose() {
      parent.remove(flakes);
      material.dispose();
      geometry.dispose();
    }
  };
}
