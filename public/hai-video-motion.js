const WIDTH = 520;
const HEIGHT = 695;
const COLUMNS = 6;
const GAITS = {
  hai: {walkFrames: 25, runFrames: 20, walkStride: 90, runStride: 143},
  zi: {walkFrames: 28, runFrames: 16, walkStride: 140, runStride: 160},
};

export function createVideoMotion(layer, fallback, role, onReady = () => {}) {
  const gait = GAITS[role];
  if (!gait) return fallback;
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  canvas.style.cssText = 'display:block;width:100%;height:100%';
  const context = canvas.getContext('2d');
  if (!context) return fallback;

  const atlas = new Image();
  const idle = new Image();
  let ready = false;
  let disposed = false;
  let phase = 0;

  function draw(sprinting) {
    const count = sprinting ? gait.runFrames : gait.walkFrames;
    const frame = (sprinting ? gait.walkFrames : 0) + Math.floor(phase * count);
    context.clearRect(0, 0, WIDTH, HEIGHT);
    context.drawImage(atlas, (frame % COLUMNS) * WIDTH, Math.floor(frame / COLUMNS) * HEIGHT,
      WIDTH, HEIGHT, 0, 0, WIDTH, HEIGHT);
  }

  atlas.src = `/assets/room/actors/${role}-video-gaits.webp`;
  const idleUrl = `/assets/room/actors/${role}-video-idle.webp`;
  idle.src = idleUrl;
  Promise.all([atlas.decode(), idle.decode()]).then(() => {
    if (disposed) return;
    fallback.dispose();
    ready = true;
    layer.append(canvas);
    draw(false);
    layer.dataset.skeletonReady = 'true';
    onReady(idleUrl);
  }, () => {});

  return {
    update(distance, sprinting, delta) {
      if (!ready) {
        fallback.update(distance, sprinting, delta);
        return;
      }
      const stride = sprinting ? gait.runStride : gait.walkStride;
      phase = (phase + Math.abs(distance) / stride) % 1;
      draw(sprinting);
    },
    dispose() {
      disposed = true;
      if (ready) canvas.remove();
      else fallback.dispose();
    },
  };
}
