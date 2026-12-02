const ornamentWidth = 172;
const ornamentHeight = 108;

const compact = {
  wash: 'M-10 -1 C-13 -6 -7 -11 1 -11 C5 -11 9 -9 11 -6 M11 1 C13 6 7 11 0 11 C-5 11 -9 8 -10 6',
  ridges: 'M-11 -3 Q-14 -6 -10 -9 M5 -10 Q10 -9 12 -5 M11 4 Q10 9 5 11 M-7 9 Q-11 8 -12 4',
  veins: 'M-5 -12 Q-2 -13 2 -12 M7 10 Q9 8 10 7',
};

const expanded = {
  wash:
    'M-7 1 C-14 -1 -18 -9 -29 -12 C-41 -15 -56 -4 -64 -11 C-71 -17 -62 -26 -52 -24 ' +
    'M-3 -6 C-10 -13 -5 -25 -16 -32 C-22 -36 -35 -35 -42 -24 ' +
    'M7 -4 C16 -9 21 -24 32 -31 C43 -37 54 -32 55 -25 C56 -17 44 -15 42 -21 ' +
    'M7 3 C17 4 23 14 34 14 C45 14 54 5 65 8 C76 10 77 20 70 24 ' +
    'M0 7 C-1 18 5 29 0 37 C-6 47 -19 45 -24 38 C-29 31 -23 25 -17 27 ' +
    'M-7 6 C-17 9 -24 20 -40 21 C-52 22 -62 16 -68 20 C-74 24 -71 30 -64 29',
  ridges:
    'M-7 -2 C-20 -2 -19 -13 -31 -15 C-43 -17 -55 -8 -63 -13 C-67 -17 -59 -22 -54 -20 ' +
    'M-13 -10 C-22 -22 -33 -24 -43 -19 C-51 -15 -54 -15 -57 -17 ' +
    'M-4 -7 C-12 -17 -8 -25 -18 -30 C-24 -33 -31 -31 -35 -26 ' +
    'M-22 -33 C-28 -40 -39 -39 -48 -30 C-53 -25 -59 -24 -63 -27 ' +
    'M0 -7 C2 -18 6 -24 13 -30 C22 -39 31 -37 38 -38 C44 -40 46 -43 43 -46 ' +
    'M7 -5 C15 -13 20 -26 31 -33 C44 -41 59 -33 58 -24 C57 -18 50 -14 44 -17 ' +
    'M22 -19 C30 -28 42 -30 48 -26 C51 -23 47 -20 44 -23 ' +
    'M9 1 C17 0 24 10 33 11 C44 13 56 2 65 5 C79 9 81 23 70 27 ' +
    'M30 17 C44 20 55 9 65 11 C73 13 71 20 66 21 C63 22 61 20 62 17 ' +
    'M8 7 C17 14 17 24 29 29 C41 35 53 29 57 23 C60 19 61 14 66 15 ' +
    'M1 7 C2 18 9 30 2 40 C-7 51 -23 47 -27 38 C-29 32 -25 24 -19 25 ' +
    'M-4 17 C-2 24 0 34 -7 38 C-12 41 -19 37 -17 33 ' +
    'M-8 7 C-18 11 -24 21 -38 24 C-49 26 -61 19 -67 23 C-71 26 -68 29 -65 27 ' +
    'M-13 10 C-20 18 -22 27 -35 29 C-46 31 -55 26 -59 29 C-61 32 -57 33 -54 32',
  veins:
    'M-37 -8 C-45 -9 -54 -4 -61 -7 M-29 -19 C-37 -26 -47 -23 -52 -20 ' +
    'M-8 -19 C-10 -27 -16 -31 -20 -31 M-21 -39 Q-32 -45 -42 -36 ' +
    'M4 -22 C7 -31 20 -38 27 -40 M38 -34 Q46 -34 51 -30 ' +
    'M58 -32 Q66 -25 60 -19 M17 1 Q24 3 31 7 M40 8 Q53 2 59 2 ' +
    'M39 25 C47 26 54 23 58 18 M68 30 Q76 28 79 22 ' +
    'M8 17 Q17 32 26 33 M11 36 Q9 45 2 48 ' +
    'M-23 42 Q-32 34 -27 29 M-45 32 Q-54 31 -57 34 ' +
    'M-50 16 C-57 15 -60 12 -67 14 M-76 24 Q-75 18 -70 17',
};
const pigmentFlecks = [
  [-64, -23], [-57, -28], [-49, -26], [-38, -41], [-24, -36], [-7, -36], [10, -42],
  [36, -44], [51, -36], [61, -26], [65, -17], [58, 3], [71, 2], [80, 13], [76, 29],
  [55, 34], [35, 36], [21, 40], [12, 46], [-9, 48], [-28, 43], [-40, 35], [-49, 29],
  [-67, 32], [-77, 17], [-68, 8], [-55, 9], [-38, 15],
];

function inkWash(brush, spread) {
  const pigment = brush.createRadialGradient(-2, -2, 3, 0, 0, spread ? 86 : 17);
  pigment.addColorStop(0, spread ? '#f17a5bef' : '#b84e3ee9');
  pigment.addColorStop(.45, spread ? '#ef9675f5' : '#d08069e6');
  pigment.addColorStop(.8, spread ? '#f2aa89ee' : '#dd997fc7');
  pigment.addColorStop(1, spread ? '#e7a68cb0' : '#cd8d786e');
  return pigment;
}

function measureStroke(source) {
  // Use a detached path for measuring arcs. Canvas renders the visible ink.
  const guide = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  guide.setAttribute('d', source);
  const length = guide.getTotalLength();
  const origin = guide.getPointAtLength(0);
  const start = Math.min(.58, Math.max(0, Math.hypot(origin.x, origin.y) - 8) / 105);
  const end = Math.min(1, start + .28 + length / 175);
  return {path: new Path2D(source), guide, length, start, end};
}

function inkPaths(lines, measured = false) {
  return Object.fromEntries(Object.entries(lines).map(([name, source]) => [name, {
    whole: new Path2D(source),
    strokes: measured ? source.match(/M[^M]+/g).map(measureStroke) : [],
  }]));
}

function strokeExtent(brush, paths, extent) {
  if (extent === 1) {
    brush.stroke(paths.whole);
    return;
  }
  for (const stroke of paths.strokes) {
    const fraction = Math.min(1, (extent - stroke.start) / (stroke.end - stroke.start));
    if (fraction <= 0) continue;
    const length = stroke.length * fraction;
    brush.globalAlpha = Math.min(1, length / 4);
    brush.setLineDash(fraction === 1 ? [] : [length, stroke.length + 4]);
    brush.stroke(stroke.path);
  }
  brush.globalAlpha = 1;
  brush.setLineDash([]);
}

function drawInk(brush, paths, pigment, spread, extent = 1) {
  const {wash, ridges, veins} = paths;
  brush.strokeStyle = '#65302764';
  brush.lineWidth = spread ? 1.48 : 1.04;
  brush.save();
  brush.translate(0, .65);
  strokeExtent(brush, wash, extent);
  strokeExtent(brush, ridges, extent);
  brush.restore();
  if (spread) {
    brush.strokeStyle = '#251614dc';
    brush.lineWidth = 1.95;
    strokeExtent(brush, wash, extent);
    brush.lineWidth = 1.55;
    strokeExtent(brush, ridges, extent);
    brush.strokeStyle = '#2d1b18b0';
    brush.lineWidth = 1.07;
    strokeExtent(brush, veins, extent);
  }
  brush.strokeStyle = pigment;
  brush.lineWidth = spread ? .96 : .84;
  strokeExtent(brush, wash, extent);
  brush.lineWidth = spread ? .66 : .64;
  strokeExtent(brush, ridges, extent);
  brush.strokeStyle = spread ? '#ffd0b2d2' : '#e6ac9296';
  brush.lineWidth = .51;
  strokeExtent(brush, veins, extent);
  if (spread) {
    pigmentFlecks.forEach(([x, y], index) => {
      const start = Math.min(.86, .18 + Math.hypot(x, y) / 120);
      brush.globalAlpha = Math.max(0, Math.min(1, (extent - start) / .14));
      brush.fillStyle = index % 3 ? '#f0ab938b' : '#cc6d5cb6';
      brush.beginPath();
      brush.ellipse(x, y, .42 + index % 4 * .11, .37, .23, 0, 2 * Math.PI);
      brush.fill();
    });
    brush.globalAlpha = 1;
  }
}

function inkCanvas(state) {
  const canvas = document.createElement('canvas');
  canvas.className = `story-location-ornament__state story-location-ornament__state--${state}`;
  canvas.width = ornamentWidth * 3;
  canvas.height = ornamentHeight * 3;
  const brush = canvas.getContext?.('2d');
  if (brush) {
    brush.scale(3, 3);
    brush.translate(ornamentWidth / 2, ornamentHeight / 2);
    brush.lineCap = 'round';
    brush.lineJoin = 'round';
  }
  return {canvas, brush};
}

function flowingPigment(brush, strokes, time) {
  brush.lineWidth = .92;
  for (const [index, stroke] of strokes.entries()) {
    const phase = (time / (2550 + index * 210) + index * .172) % 1;
    const point = stroke.guide.getPointAtLength(stroke.length * phase);
    const tint = brush.createRadialGradient(point.x, point.y, 0, point.x, point.y, 11);
    tint.addColorStop(0, '#ffdbbba3');
    tint.addColorStop(.38, '#fcb88e67');
    tint.addColorStop(1, '#f7a38600');
    brush.globalAlpha = Math.sin(Math.PI * phase) * .83;
    brush.strokeStyle = tint;
    brush.stroke(stroke.path);
  }
  brush.globalAlpha = 1;
}

function bindInkMotion(ornament, button, brush) {
  const paths = inkPaths(expanded, true);
  const pigment = inkWash(brush, true);
  const still = inkCanvas('expanded');
  drawInk(still.brush, paths, pigment, true);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const viewport = button.closest('.map-viewport');
  let frame = 0;
  let from = 0;
  let target = 0;
  let started = 0;
  let duration = 1;

  function extentAt(time) {
    const t = Math.max(0, Math.min(1, (time - started) / duration));
    return from + (target - from) * t * t * (3 - 2 * t);
  }

  function paint(extent, time) {
    brush.clearRect(-ornamentWidth / 2, -ornamentHeight / 2, ornamentWidth, ornamentHeight);
    if (!extent) return;
    if (extent < 1) {
      drawInk(brush, paths, pigment, true, extent);
      return;
    }
    brush.drawImage(still.canvas, -ornamentWidth / 2, -ornamentHeight / 2, ornamentWidth, ornamentHeight);
    if (!reducedMotion.matches) flowingPigment(brush, paths.wash.strokes, time);
  }

  function animate(time) {
    frame = 0;
    const extent = extentAt(time);
    paint(extent, time);
    if (extent > 0 || target > 0) frame = requestAnimationFrame(animate);
  }

  function sync() {
    const next = Number(getComputedStyle(ornament).getPropertyValue('--story-ink-open'));
    const now = performance.now();
    if (reducedMotion.matches) {
      cancelAnimationFrame(frame);
      frame = 0;
      from = target = next;
      paint(next, now);
      return;
    }
    if (next !== target) {
      from = extentAt(now);
      target = next;
      started = now;
      duration = (target ? 890 : 800) * (.36 + Math.abs(target - from) * .64);
    }
    if (!frame && (target > 0 || from > 0)) frame = requestAnimationFrame(animate);
  }

  const observer = new MutationObserver(sync);
  const options = {attributeFilter: ['class']};
  observer.observe(button, options);
  if (viewport) observer.observe(viewport, options);
  const events = ['pointerenter', 'pointerleave', 'focus', 'blur'];
  for (const event of events) button.addEventListener(event, sync);
  reducedMotion.addEventListener('change', sync);
  sync();

  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    for (const event of events) button.removeEventListener(event, sync);
    reducedMotion.removeEventListener('change', sync);
  };
}

// The existing pin remains the map anchor and the only interactive target.
export function mountActiveStoryLocators(host, markers, disposers = []) {
  if (!host || !Array.isArray(markers)) return 0;
  const buttons = Array.from(host.querySelectorAll('.map-camera-scene .scene-gate'));
  let attached = 0;
  for (const marker of markers) {
    if (!marker.currentLocator) continue;
    const button = buttons.find(node => node.dataset?.markerId === marker.id ||
      node.getAttribute?.('data-marker-id') === marker.id);
    const dot = button?.querySelector?.('.scene-gate__dot');
    if (!dot || dot.querySelector('.story-location-ornament')) continue;
    const ornament = document.createElement('span');
    ornament.className = 'story-location-ornament';
    ornament.setAttribute('aria-hidden', 'true');
    const idle = inkCanvas('compact');
    if (idle.brush) drawInk(idle.brush, inkPaths(compact), inkWash(idle.brush, false), false);
    const motion = inkCanvas('expanded');
    ornament.append(idle.canvas, motion.canvas);
    dot.append(ornament);
    button.classList.add('has-story-location-ornament');
    button.setAttribute('aria-current', 'location');
    if (motion.brush) disposers.push(bindInkMotion(ornament, button, motion.brush));
    attached += 1;
  }
  return attached;
}
