const cache = new Map();
const maxStoredMaps = 3;
const maxRasterWidth = 3840;

export function mountMapDetail(art) {
  if (typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined' ||
      typeof createImageBitmap !== 'function') return null;
  const layer = document.createElement('canvas');
  const ctx = layer.getContext('2d');
  if (!ctx) return null;
  layer.className = 'map-camera-detail';
  layer.setAttribute('aria-hidden', 'true');
  layer.style.cssText = art.style.cssText;
  art.after(layer);

  let job = null;
  let preparing = false;
  let drawnWidth = 0;
  let requestedWidth = 0;
  let frame = 0;
  let disposed = false;

  function draw(bitmap) {
    layer.width = bitmap.width;
    layer.height = bitmap.height;
    ctx.drawImage(bitmap, 0, 0);
    drawnWidth = bitmap.width;
    layer.classList.add('is-ready');
  }

  function finishJob() {
    job?.terminate();
    job = null;
  }

  async function prepare(width, key) {
    preparing = true;
    let input;
    try {
      input = await createImageBitmap(art);
      if (disposed) return;
      job = new Worker(new URL('./map-art-detail-worker.js?v=map-focus-1', import.meta.url), { type: 'module' });
      job.onmessage = ({data: result}) => {
        finishJob();
        if (disposed || !result) {
          result?.close();
          return;
        }
        draw(result);
        cache.get(key)?.close();
        cache.delete(key);
        cache.set(key, result);
        if (cache.size > maxStoredMaps) {
          const oldest = cache.keys().next().value;
          cache.get(oldest).close();
          cache.delete(oldest);
        }
        layout();
      };
      job.onerror = finishJob;
      job.postMessage({image: input, width}, [input]);
      input = null;
    } catch {
      finishJob();
    } finally {
      preparing = false;
      input?.close();
    }
  }

  function render() {
    frame = 0;
    if (disposed || !art.complete || !art.naturalWidth || preparing || job) return;
    const physicalWidth = art.getBoundingClientRect().width * (window.devicePixelRatio || 1);
    // Group nearby resize requests so the same painting can be reused.
    const width = Math.max(art.naturalWidth, Math.min(maxRasterWidth, Math.ceil(physicalWidth / 64) * 64));
    if (width === drawnWidth || width === requestedWidth) return;
    requestedWidth = width;
    const source = art.currentSrc || art.src;
    const key = source + ':' + width;
    const cached = cache.get(key);
    if (cached) {
      cache.delete(key);
      cache.set(key, cached);
      draw(cached);
      return;
    }
    void prepare(width, key);
  }

  function layout() {
    if (!disposed && !frame) frame = requestAnimationFrame(render);
  }

  art.addEventListener('load', layout);
  if (art.complete) layout();
  return {
    layout,
    dispose() {
      disposed = true;
      art.removeEventListener('load', layout);
      finishJob();
      if (frame) cancelAnimationFrame(frame);
    },
  };
}
