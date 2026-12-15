const MAP_CORE_WIDTH = 2048;
const MAP_CORE_HEIGHT = 1152;
const DEFAULT_ASSET_ROOT = '/assets/scenes/map-style-c054/fx/';
const FRAME_INTERVAL_MS = 1000 / 30;

const VERTEX_SHADER = `#version 300 es
precision highp float;
in vec2 a_position;
out vec2 v_uv;

void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 out_color;

uniform sampler2D u_mask;
uniform sampler2D u_flow;
uniform float u_time;
uniform float u_intensity;
uniform float u_debug;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2d(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 4; i++) {
    value += noise2d(p) * amplitude;
    p = p * 2.03 + vec2(17.1, 9.2);
    amplitude *= 0.5;
  }
  return value;
}

void main() {
  vec4 flow = texture(u_flow, v_uv);
  float mask = texture(u_mask, v_uv).r;

  // Flow Map +Y points down in image coordinates; texture space +Y points up.
  vec2 direction = vec2(flow.r * 2.0 - 1.0, -(flow.g * 2.0 - 1.0));
  float directionLength = length(direction);
  direction = directionLength > 0.08
    ? direction / directionLength
    : vec2(1.0, 0.0);

  float maskCoverage = smoothstep(0.30, 0.88, mask)
                     * smoothstep(0.25, 0.88, flow.b);

  if (maskCoverage < 0.003) {
    out_color = vec4(0.0);
    return;
  }

  if (u_debug > 0.5) {
    out_color = vec4(0.04, 0.78, 0.86, maskCoverage * 0.62);
    return;
  }

  float softEdge = smoothstep(0.02, 0.90, flow.a);
  float coverage = maskCoverage * softEdge;

  vec2 normal = vec2(-direction.y, direction.x);
  vec2 mapPosition = v_uv * vec2(2048.0, 1152.0);
  float along = dot(mapPosition, direction);
  float across = dot(mapPosition, normal);

  // Slow distortion gives the bands a natural, slightly wandering shape.
  float broad = fbm(vec2(
    along * 0.006 - u_time * 0.30,
    across * 0.025 + 4.0
  ));
  float detail = fbm(vec2(
    along * 0.017 - u_time * 0.78 + 13.0,
    across * 0.11 + 8.0
  ));
  float warp = (broad - 0.5) * 16.0 + (detail - 0.5) * 5.5;

  // Long streaks are aligned with the river's local direction.
  // Their along-river envelope moves downstream, so the animation is
  // legible even in a still glance rather than only as a tiny color shimmer.
  float streakBand = 0.5 + 0.5 * sin(
    (across + warp) * 0.235 + broad * 1.8
  );
  float streakNarrow = pow(max(streakBand, 0.0), 13.0);

  float segmentA = fbm(vec2(
    along * 0.014 - u_time * 1.05,
    (across + warp) * 0.045 + 17.0
  ));
  float segmentB = fbm(vec2(
    along * 0.026 - u_time * 1.42 + 31.0,
    (across + warp) * 0.075 + 6.0
  ));
  float breakup = fbm(vec2(
    along * 0.0048 - u_time * 0.38 + 51.0,
    (across + warp) * 0.052 + 23.0
  ));

  float movingSegments = smoothstep(0.43, 0.66, segmentA)
                       * smoothstep(0.40, 0.67, segmentB)
                       * smoothstep(0.30, 0.60, breakup);

  float longGlints = streakNarrow * movingSegments;

  // A second layer creates shorter, faster glints with a different phase.
  float shortBand = 0.5 + 0.5 * sin(
    (across + warp * 0.65) * 0.39 - u_time * 0.08 + detail
  );
  float shortSegments = smoothstep(0.48, 0.70, fbm(vec2(
    along * 0.034 - u_time * 1.72 + 83.0,
    (across + warp) * 0.12 + 2.0
  )));
  float shortGlints = pow(max(shortBand, 0.0), 16.0)
                    * shortSegments
                    * smoothstep(0.33, 0.63, breakup);

  // Moving dark-gold troughs make the bright streaks read as moving water,
  // while remaining restrained enough to preserve the painted river artwork.
  float troughField = fbm(vec2(
    along * 0.012 - u_time * 0.82 + 101.0,
    (across + warp) * 0.10 + 29.0
  ));
  float darkTroughs = smoothstep(0.60, 0.76, troughField)
                    * smoothstep(0.34, 0.63, breakup);

  float highlight = clamp(longGlints * 0.92 + shortGlints * 0.58, 0.0, 1.0);

  vec3 warmBase = vec3(0.78, 0.57, 0.34);
  vec3 brightFoam = vec3(1.00, 0.94, 0.80);
  vec3 darkCurrent = vec3(0.43, 0.28, 0.15);

  vec3 tint = mix(warmBase, brightFoam, highlight);
  tint = mix(tint, darkCurrent, darkTroughs * 0.48);

  // The peak highlight is intentionally stronger than V2. The mask is
  // unchanged; only the moving contrast inside it is increased.
  float alpha = coverage * u_intensity * (
    0.020
    + longGlints * 0.30
    + shortGlints * 0.16
    + darkTroughs * 0.075
  );

  out_color = vec4(tint, clamp(alpha, 0.0, 0.46));
}`;

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`地图特效素材加载失败：${url}`));
    image.src = url;
  });
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('无法创建 WebGL Shader');

  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) || '未知 Shader 编译错误';
    gl.deleteShader(shader);
    throw new Error(message);
  }

  return shader;
}

function createProgram(gl) {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  const program = gl.createProgram();

  if (!program) {
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    throw new Error('无法创建 WebGL Program');
  }

  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(program) || '未知 Program 链接错误';
    gl.deleteProgram(program);
    throw new Error(message);
  }

  return program;
}

function createTexture(gl, image) {
  const texture = gl.createTexture();
  if (!texture) throw new Error('无法创建地图特效纹理');

  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA8,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    image
  );
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

  return texture;
}

/**
 * Mounts a click-through WebGL2 river layer inside the map camera scene.
 * The canvas uses the same 2048x1152 core coordinates as the original artwork.
 */
export function mountMapFx({
  scene,
  width,
  height,
  contentBounds,
  assetRoot = DEFAULT_ASSET_ROOT,
}) {
  if (!scene || width <= 0 || height <= 0 || !contentBounds) return null;

  const core = contentBounds;
  if (core.width !== MAP_CORE_WIDTH || core.height !== MAP_CORE_HEIGHT) {
    // Keep chapter maps and any future non-world map untouched.
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.className = 'map-fx-canvas map-fx-canvas--river';
  canvas.width = MAP_CORE_WIDTH;
  canvas.height = MAP_CORE_HEIGHT;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.mapFx = 'river';

  Object.assign(canvas.style, {
    position: 'absolute',
    left: `${core.x / width * 100}%`,
    top: `${core.y / height * 100}%`,
    width: `${core.width / width * 100}%`,
    height: `${core.height / height * 100}%`,
    display: 'block',
    zIndex: '2',
    opacity: '0',
    pointerEvents: 'none',
    userSelect: 'none',
    WebkitUserSelect: 'none',
  });

  // Appended after the artwork and before the location buttons.
  // CSS z-index keeps markers above this canvas; pointer-events is disabled too.
  scene.append(canvas);

  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
    powerPreference: 'low-power',
  });

  if (!gl) {
    console.warn('[map-fx] WebGL2 is unavailable; river effect is disabled.');
    canvas.remove();
    return null;
  }

  const debugMode = new URLSearchParams(window.location.search).get('mapFxDebug') === '1';
  let disposed = false;
  let ready = false;
  let contextLost = false;
  let program = null;
  let vao = null;
  let buffer = null;
  let maskTexture = null;
  let flowTexture = null;
  let uniforms = null;
  let animationFrame = null;
  let lastTimestamp = null;
  let lastDrawTimestamp = 0;
  let simulationTime = 0;
  let windowFocused = typeof document.hasFocus === 'function'
    ? document.hasFocus()
    : true;
  const suspendedReasons = new Set();

  const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)') || null;
  let reducedMotion = Boolean(motionQuery?.matches);

  function stopLoop() {
    if (animationFrame !== null) cancelAnimationFrame(animationFrame);
    animationFrame = null;
    lastTimestamp = null;
  }

  function canAnimate() {
    return !disposed && ready && !contextLost && !document.hidden
      && windowFocused && !reducedMotion && suspendedReasons.size === 0;
  }

  function clearResources() {
    if (!gl || gl.isContextLost()) {
      program = null;
      vao = null;
      buffer = null;
      maskTexture = null;
      flowTexture = null;
      uniforms = null;
      return;
    }

    if (maskTexture) gl.deleteTexture(maskTexture);
    if (flowTexture) gl.deleteTexture(flowTexture);
    if (buffer) gl.deleteBuffer(buffer);
    if (vao) gl.deleteVertexArray(vao);
    if (program) gl.deleteProgram(program);

    program = null;
    vao = null;
    buffer = null;
    maskTexture = null;
    flowTexture = null;
    uniforms = null;
  }

  function setupResources(images) {
    if (disposed || gl.isContextLost()) return false;

    clearResources();
    program = createProgram(gl);
    vao = gl.createVertexArray();
    buffer = gl.createBuffer();

    if (!vao || !buffer) throw new Error('无法创建地图特效顶点缓冲区');

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW
    );

    const positionLocation = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(positionLocation);
    gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    maskTexture = createTexture(gl, images.mask);
    flowTexture = createTexture(gl, images.flow);

    uniforms = {
      mask: gl.getUniformLocation(program, 'u_mask'),
      flow: gl.getUniformLocation(program, 'u_flow'),
      time: gl.getUniformLocation(program, 'u_time'),
      intensity: gl.getUniformLocation(program, 'u_intensity'),
      debug: gl.getUniformLocation(program, 'u_debug'),
    };

    gl.useProgram(program);
    gl.uniform1i(uniforms.mask, 0);
    gl.uniform1i(uniforms.flow, 1);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(
      gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA
    );
    gl.clearColor(0, 0, 0, 0);

    return true;
  }

  function drawFrame(timeSeconds) {
    if (disposed || contextLost || !ready || !program) return;

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program);
    gl.bindVertexArray(vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, maskTexture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, flowTexture);

    gl.uniform1f(uniforms.time, timeSeconds);
    gl.uniform1f(uniforms.intensity, 1.12);
    gl.uniform1f(uniforms.debug, debugMode ? 1.0 : 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindVertexArray(null);
  }

  function render(timestamp) {
    animationFrame = null;
    if (!canAnimate()) return;

    if (lastTimestamp !== null) {
      const delta = Math.min((timestamp - lastTimestamp) / 1000, 0.05);
      simulationTime += Math.max(0, delta);
    }
    lastTimestamp = timestamp;

    if (timestamp - lastDrawTimestamp >= FRAME_INTERVAL_MS) {
      drawFrame(simulationTime);
      lastDrawTimestamp = timestamp;
    }

    animationFrame = requestAnimationFrame(render);
  }

  function schedule() {
    if (canAnimate() && animationFrame === null) {
      lastTimestamp = null;
      animationFrame = requestAnimationFrame(render);
    }
  }

  function refreshMotionPreference() {
    reducedMotion = Boolean(motionQuery?.matches);
    stopLoop();

    if (!ready || disposed || contextLost) return;
    if (reducedMotion) {
      console.info('[map-fx] reduced-motion is enabled; river is rendered as a static frame.');
      // Keep a quiet, non-moving water highlight for reduced-motion users,
      // but do not trigger a draw while hidden, blurred, or manually suspended.
      if (!document.hidden && windowFocused && suspendedReasons.size === 0) {
        drawFrame(0);
      }
    } else {
      schedule();
    }
  }

  function suspend(reason = 'manual') {
    suspendedReasons.add(reason);
    stopLoop();
  }

  function resume(reason = 'manual') {
    suspendedReasons.delete(reason);
    schedule();
  }

  function onVisibilityChange() {
    if (document.hidden) stopLoop();
    else if (reducedMotion) drawFrame(0);
    else schedule();
  }

  function onWindowBlur() {
    windowFocused = false;
    stopLoop();
  }

  function onWindowFocus() {
    windowFocused = true;
    if (reducedMotion) {
      if (!document.hidden && suspendedReasons.size === 0) drawFrame(0);
    } else {
      schedule();
    }
  }

  function onContextLost(event) {
    event.preventDefault();
    contextLost = true;
    stopLoop();
  }

  function onContextRestored() {
    contextLost = false;
    try {
      if (setupResources(loadedImages)) {
        ready = true;
        canvas.style.opacity = '0.94';
        refreshMotionPreference();
      }
    } catch (error) {
      console.warn('[map-fx] WebGL context restore failed:', error);
      canvas.style.opacity = '0';
    }
  }

  canvas.addEventListener('webglcontextlost', onContextLost, false);
  canvas.addEventListener('webglcontextrestored', onContextRestored, false);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('blur', onWindowBlur);
  window.addEventListener('focus', onWindowFocus);

  if (motionQuery?.addEventListener) {
    motionQuery.addEventListener('change', refreshMotionPreference);
  } else {
    motionQuery?.addListener?.(refreshMotionPreference);
  }

  let loadedImages = null;

  Promise.all([
    loadImage(`${assetRoot}river-mask-core.png?v=river-fx-1`),
    loadImage(`${assetRoot}river-flow.png?v=river-fx-1`),
  ]).then(([mask, flow]) => {
    if (disposed) return;
    loadedImages = {mask, flow};

    try {
      if (!setupResources(loadedImages)) return;
      ready = true;
      canvas.dataset.ready = 'true';
      canvas.dataset.debug = debugMode ? 'true' : 'false';
      canvas.style.opacity = '1';
      console.info('[map-fx] river renderer ready', {
        debugMode,
        reducedMotion,
        canvas: `${canvas.width}x${canvas.height}`,
      });

      if (reducedMotion) drawFrame(0);
      else schedule();
    } catch (error) {
      console.warn('[map-fx] River renderer initialization failed:', error);
      canvas.style.opacity = '0';
      canvas.remove();
    }
  }).catch(error => {
    console.warn('[map-fx] River assets could not be loaded:', error);
    canvas.remove();
  });

  return {
    suspend,
    resume,
    dispose() {
      if (disposed) return;
      disposed = true;
      stopLoop();

      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('focus', onWindowFocus);
      canvas.removeEventListener('webglcontextlost', onContextLost, false);
      canvas.removeEventListener('webglcontextrestored', onContextRestored, false);

      if (motionQuery?.removeEventListener) {
        motionQuery.removeEventListener('change', refreshMotionPreference);
      } else {
        motionQuery?.removeListener?.(refreshMotionPreference);
      }

      clearResources();
      canvas.remove();
    },
  };
}
