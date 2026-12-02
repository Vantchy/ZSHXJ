// Contrast is recovered from the painting itself. Keeping a common RGB
// offset preserves the hue of the ink, roofs and river.
export function sharpenMapPixels(pixels, width, height) {
  const luma = new Float32Array(width * height);
  for (let i = 0; i < luma.length; i++) {
    const k = i * 4;
    luma[i] = pixels[k] * .22 + pixels[k + 1] * .67 + pixels[k + 2] * .11;
  }
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const i = y * width + x, k = i * 4;
      const center = luma[i];
      const near = (luma[i - 1] + luma[i + 1] + luma[i - width] + luma[i + width]) * .25;
      const wide = (luma[i - 2] + luma[i + 2] + luma[i - width * 2] + luma[i + width * 2]) * .25;
      const detail = (center - near) * .62 + (center - wide) * .15;
      // Leave flat paint undisturbed, and bound bright/dark halos at hard edges.
      const amount = Math.max(0, Math.min(13, Math.abs(detail) - .9));
      const tone = Math.min(1, center / 30, (255 - center) / 27);
      const change = Math.sign(detail) * amount * tone;
      pixels[k] += change;
      pixels[k + 1] += change;
      pixels[k + 2] += change;
    }
  }
}

function sinc(distance) {
  if (Math.abs(distance) < 1e-7) return 1;
  const angle = Math.PI * distance;
  return Math.sin(angle) / angle;
}

function samplingAxis(inputLength, outputLength) {
  const scale = inputLength / outputLength;
  return Array.from({length: outputLength}, (_, pixel) => {
    const center = (pixel + .5) * scale - .5;
    const first = Math.floor(center) - 1;
    const indices = [0, 1, 2, 3].map(step => Math.max(0, Math.min(inputLength - 1, first + step)));
    const weights = [0, 1, 2, 3].map(step => {
      const delta = center - (first + step);
      return sinc(delta) * sinc(delta / 2);
    });
    const sum = weights[0] + weights[1] + weights[2] + weights[3];
    return { indices, weights: weights.map(weight => weight / sum) };
  });
}

function limit(value, left, right) {
  return Math.max(Math.min(left, right), Math.min(Math.max(left, right), value));
}

// Separable four-tap windowed sinc, with local bounds to suppress ringing
// next to dark roofs and light paths. Four cached rows bound worker memory.
export function reconstructMapPixels(source, sourceWidth, sourceHeight, output, width, height) {
  const columns = samplingAxis(sourceWidth, width);
  const lines = samplingAxis(sourceHeight, height);
  const stride = width * 4;
  const rows = Array.from({length: 4}, () => new Float32Array(stride));
  const stored = [-1, -1, -1, -1];

  function horizontal(line) {
    const slot = line % rows.length;
    const row = rows[slot];
    if (stored[slot] === line) return row;
    stored[slot] = line;
    const base = line * sourceWidth * 4;
    for (let x = 0; x < width; x++) {
      const {indices: [a, b, c, d], weights: [u, v, w, z]} = columns[x];
      for (let channel = 0; channel < 4; channel++) {
        const k = base + channel;
        const left = source[k + b * 4], right = source[k + c * 4];
        const value = source[k + a * 4] * u + left * v + right * w + source[k + d * 4] * z;
        row[x * 4 + channel] = limit(value, left, right);
      }
    }
    return row;
  }

  for (let y = 0; y < height; y++) {
    const {indices, weights: [u, v, w, z]} = lines[y];
    const [a, b, c, d] = indices.map(horizontal);
    const offset = y * stride;
    for (let i = 0; i < stride; i++) {
      output[offset + i] = limit(a[i] * u + b[i] * v + c[i] * w + d[i] * z, b[i], c[i]);
    }
  }
}

if (typeof self !== 'undefined' && typeof document === 'undefined') {
  self.onmessage = ({data: {image: input, width}}) => {
    try {
      const canvas = new OffscreenCanvas(input.width, input.height);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(input, 0, 0);
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
      sharpenMapPixels(image.data, canvas.width, canvas.height);
      let drawn = canvas;
      if (width === image.width) {
        ctx.putImageData(image, 0, 0);
      } else {
        const height = Math.round(width * image.height / image.width);
        drawn = new OffscreenCanvas(width, height);
        const dest = drawn.getContext('2d');
        const raster = dest.createImageData(width, height);
        reconstructMapPixels(image.data, image.width, image.height, raster.data, width, height);
        dest.putImageData(raster, 0, 0);
      }
      const result = drawn.transferToImageBitmap();
      self.postMessage(result, [result]);
    } catch {
      self.postMessage(null);
    } finally {
      input.close();
    }
  };
}
