const $ = (selector) => document.querySelector(selector);
const canvas = $('#previewCanvas');

const formats = {
  '9:16': [1080, 1920],
  '1:1': [1080, 1080],
  '16:9': [1920, 1080],
};

const state = {
  text: $('#textInput').value,
  fontFamily: 'DM Sans',
  fontWeight: 800,
  fontSize: 74,
  letterSpacing: 0,
  innerPadding: 20,
  textColor: '#50596e',
  cardColor: '#f3f4f7',
  padding: 30,
  radius: 16,
  lineGap: -8,
  shadow: 9,
  backgroundColor: '#15120f',
  format: '9:16',
  position: { x: .5, y: .5 },
};

let drag = null;
const numericFields = new Set([
  'fontWeight', 'fontSize', 'letterSpacing', 'innerPadding',
  'padding', 'radius', 'lineGap', 'shadow'
]);

const WEIGHT_LABELS = {
  400: 'Regular',
  500: 'Medium',
  600: 'Semibold',
  700: 'Bold',
  800: 'Extra Bold',
};

function hex(value) { return value.toUpperCase(); }

function setupCanvas(target = canvas, resolution = 1) {
  const [width, height] = formats[state.format];
  target.width = width * resolution;
  target.height = height * resolution;
  target.style.aspectRatio = `${width} / ${height}`;
}

function linesForCanvas(context, maxWidth) {
  const manualLines = state.text.replace(/\r/g, '').split('\n');
  const lines = [];
  context.font = `${state.fontWeight} ${state.fontSize}px "${state.fontFamily}"`;
  context.letterSpacing = `${state.letterSpacing}px`;
  for (const sourceLine of manualLines) {
    if (!sourceLine.trim()) { lines.push(' '); continue; }
    let line = '';
    for (const word of sourceLine.trim().split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && context.measureText(candidate).width > maxWidth) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

function createLayout(context, logicalWidth, logicalHeight) {
  const maxTextWidth = Math.min(940, logicalWidth - 110) - state.padding * 2;
  const textLines = linesForCanvas(context, maxTextWidth);
  const cardHeight = Math.round(state.fontSize + state.innerPadding * 2);
  const linePitch = cardHeight + state.lineGap;
  const bandHeight = Math.max(cardHeight, linePitch);
  const totalHeight = bandHeight + linePitch * (textLines.length - 1);
  const firstCenter = logicalHeight * state.position.y - totalHeight / 2 + bandHeight / 2;
  return {
    centerX: logicalWidth / 2,
    bandHeight,
    linePitch,
    lines: textLines.map((text, index) => ({
      text,
      width: context.measureText(text).width + state.padding * 2,
      y: firstCenter + index * linePitch,
    })),
  };
}

function drawSteppedBacking(context, layout) {
  const { centerX, bandHeight, linePitch, lines } = layout;
  const left = (line) => centerX - line.width / 2;
  const right = (line) => centerX + line.width / 2;
  const top = lines[0].y - bandHeight / 2;
  const bottom = lines.at(-1).y + bandHeight / 2;
  const r = state.radius;

  // When radius is 0, draw a pure sharp-cornered path
  if (r === 0) {
    context.beginPath();
    context.moveTo(left(lines[0]), top);
    context.lineTo(right(lines[0]), top);

    for (let i = 0; i < lines.length - 1; i++) {
      const seam = (lines[i].y + lines[i + 1].y) / 2;
      context.lineTo(right(lines[i]), seam);
      context.lineTo(right(lines[i + 1]), seam);
    }

    const last = lines.at(-1);
    context.lineTo(right(last), bottom);
    context.lineTo(left(last), bottom);

    for (let i = lines.length - 1; i > 0; i--) {
      const seam = (lines[i].y + lines[i - 1].y) / 2;
      context.lineTo(left(lines[i]), seam);
      context.lineTo(left(lines[i - 1]), seam);
    }

    context.lineTo(left(lines[0]), top);
    context.closePath();
    context.fill();
    return;
  }

  // Rounded path — radius applies equally to outer corners AND inner steps
  const outerRadius = Math.min(r, bandHeight / 2, lines[0].width / 2);
  const stepRadius = (from, to) => {
    const widthLimit = Math.abs(to - from) / 2;
    const heightLimit = Math.abs(linePitch) / 2;
    return Math.min(r, widthLimit, heightLimit);
  };

  context.beginPath();
  context.moveTo(left(lines[0]) + outerRadius, top);
  context.lineTo(right(lines[0]) - outerRadius, top);
  context.quadraticCurveTo(right(lines[0]), top, right(lines[0]), top + outerRadius);

  for (let index = 0; index < lines.length - 1; index++) {
    const current = lines[index];
    const next = lines[index + 1];
    const seam = (current.y + next.y) / 2;
    const currentX = right(current);
    const nextX = right(next);
    const corner = stepRadius(currentX, nextX);
    if (corner === 0) {
      context.lineTo(currentX, seam);
      context.lineTo(nextX, seam);
      continue;
    }
    const direction = Math.sign(nextX - currentX);
    context.lineTo(currentX, seam - corner);
    context.quadraticCurveTo(currentX, seam, currentX + direction * corner, seam);
    context.lineTo(nextX - direction * corner, seam);
    context.quadraticCurveTo(nextX, seam, nextX, seam + corner);
  }

  const last = lines.at(-1);
  const lastOuterRadius = Math.min(r, bandHeight / 2, last.width / 2);
  context.lineTo(right(last), bottom - lastOuterRadius);
  context.quadraticCurveTo(right(last), bottom, right(last) - lastOuterRadius, bottom);
  context.lineTo(left(last) + lastOuterRadius, bottom);
  context.quadraticCurveTo(left(last), bottom, left(last), bottom - lastOuterRadius);

  for (let index = lines.length - 1; index > 0; index--) {
    const current = lines[index];
    const previous = lines[index - 1];
    const seam = (current.y + previous.y) / 2;
    const currentX = left(current);
    const previousX = left(previous);
    const corner = stepRadius(currentX, previousX);
    if (corner === 0) {
      context.lineTo(currentX, seam);
      context.lineTo(previousX, seam);
      continue;
    }
    const direction = Math.sign(previousX - currentX);
    context.lineTo(currentX, seam + corner);
    context.quadraticCurveTo(currentX, seam, currentX + direction * corner, seam);
    context.lineTo(previousX - direction * corner, seam);
    context.quadraticCurveTo(previousX, seam, previousX, seam - corner);
  }

  context.lineTo(left(lines[0]), top + outerRadius);
  context.quadraticCurveTo(left(lines[0]), top, left(lines[0]) + outerRadius, top);
  context.closePath();
  context.fill();
}

function draw(target = canvas, resolution = 1, transparent = false) {
  setupCanvas(target, resolution);
  const targetContext = target.getContext('2d');
  const [width, height] = formats[state.format];
  const scale = (width / 1080) * resolution;
  const logicalWidth = 1080;
  const logicalHeight = height / (width / 1080);
  targetContext.save();
  targetContext.scale(scale, scale);

  if (!transparent) {
    const gradient = targetContext.createRadialGradient(logicalWidth * .5, logicalHeight * .36, 5, logicalWidth * .5, logicalHeight * .42, logicalWidth * .78);
    gradient.addColorStop(0, state.backgroundColor);
    gradient.addColorStop(1, shadeColor(state.backgroundColor, -15));
    targetContext.fillStyle = gradient;
    targetContext.fillRect(0, 0, logicalWidth, logicalHeight);
    addGrain(targetContext, logicalWidth, logicalHeight);
  }

  targetContext.letterSpacing = `${state.letterSpacing}px`;
  const layout = createLayout(targetContext, logicalWidth, logicalHeight);
  targetContext.shadowColor = `rgba(0, 0, 0, ${state.shadow / 100})`;
  targetContext.shadowBlur = 16;
  targetContext.shadowOffsetY = 8;
  targetContext.fillStyle = state.cardColor;
  drawSteppedBacking(targetContext, layout);

  targetContext.shadowColor = 'transparent';
  targetContext.fillStyle = state.textColor;
  targetContext.font = `${state.fontWeight} ${state.fontSize}px "${state.fontFamily}"`;
  targetContext.letterSpacing = `${state.letterSpacing}px`;
  targetContext.textAlign = 'center';
  targetContext.textBaseline = 'middle';
  for (const line of layout.lines) targetContext.fillText(line.text, layout.centerX, line.y + 1);
  targetContext.restore();
}

function cropToVisiblePixels(source, margin = 36) {
  const sourceContext = source.getContext('2d', { willReadFrequently: true });
  const { width, height } = source;
  const pixels = sourceContext.getImageData(0, 0, width, height).data;
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] > 1) {
        left = Math.min(left, x); right = Math.max(right, x);
        top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
    }
  }
  if (right < left || bottom < top) return source;
  left = Math.max(0, left - margin); top = Math.max(0, top - margin);
  right = Math.min(width - 1, right + margin); bottom = Math.min(height - 1, bottom + margin);
  const cropped = document.createElement('canvas');
  cropped.width = right - left + 1;
  cropped.height = bottom - top + 1;
  cropped.getContext('2d').drawImage(source, left, top, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height);
  return cropped;
}

function shadeColor(color, amount) {
  const value = color.replace('#', '');
  const number = parseInt(value, 16);
  const channels = [number >> 16, (number >> 8) & 255, number & 255].map(channel => Math.max(0, Math.min(255, channel + amount)));
  return `rgb(${channels.join(',')})`;
}

function addGrain(context, width, height) {
  context.save();
  context.globalAlpha = .035;
  for (let index = 0; index < 1400; index++) {
    context.fillStyle = Math.random() > .5 ? '#fff' : '#000';
    context.fillRect(Math.random() * width, Math.random() * height, 1.2, 1.2);
  }
  context.restore();
}

function fitPreview() {
  const [naturalWidth, naturalHeight] = formats[state.format];
  const frame = $('#canvasWrap').getBoundingClientRect();
  const scale = Math.min(Math.max(1, frame.width - 48) / naturalWidth, Math.max(1, frame.height - 42) / naturalHeight);
  canvas.style.width = `${Math.floor(naturalWidth * scale)}px`;
  canvas.style.height = `${Math.floor(naturalHeight * scale)}px`;
}

function render() { draw(); fitPreview(); }
function updateReadout(id, value) { $(id).textContent = value; }
function syncControls() {
  updateReadout('#fontSizeOutput', `${state.fontSize} px`);
  updateReadout('#letterSpacingOutput', `${state.letterSpacing} px`);
  updateReadout('#innerPaddingOutput', `${state.innerPadding} px`);
  updateReadout('#paddingOutput', `${state.padding} px`);
  updateReadout('#radiusOutput', `${state.radius} px`);
  updateReadout('#lineGapOutput', `${state.lineGap} px`);
  updateReadout('#shadowOutput', `${state.shadow}%`);
  updateReadout('#textColorValue', hex(state.textColor));
  updateReadout('#cardColorValue', hex(state.cardColor));
  updateReadout('#backgroundColorValue', hex(state.backgroundColor));
  const size = formats[state.format];
  $('#canvasSize').textContent = `${size[0]} × ${size[1]}`;
}

// ─── Dynamic Weight Dropdown ───
function updateWeightDropdown(availableWeights) {
  const select = $('#fontWeight');
  const currentWeight = state.fontWeight;
  select.innerHTML = '';
  // Show weights in descending order (heaviest first)
  const sorted = [...availableWeights].sort((a, b) => b - a);
  for (const w of sorted) {
    const opt = document.createElement('option');
    opt.value = String(w);
    opt.textContent = WEIGHT_LABELS[w] || `Weight ${w}`;
    select.appendChild(opt);
  }
  // Set the select to current weight (or snapped)
  const snapped = snapWeight(currentWeight, availableWeights);
  select.value = String(snapped);
  if (snapped !== currentWeight) {
    state.fontWeight = snapped;
  }
}

// ─── Input Bindings ───
[
  ['#textInput', 'text'], ['#fontWeight', 'fontWeight'], ['#fontSize', 'fontSize'],
  ['#letterSpacing', 'letterSpacing'], ['#innerPadding', 'innerPadding'],
  ['#textColor', 'textColor'], ['#cardColor', 'cardColor'], ['#padding', 'padding'], ['#radius', 'radius'],
  ['#lineGap', 'lineGap'], ['#shadow', 'shadow'], ['#backgroundColor', 'backgroundColor'],
].forEach(([selector, key]) => {
  $(selector).addEventListener('input', (event) => {
    state[key] = numericFields.has(key) ? Number(event.target.value) : event.target.value;
    syncControls(); render();
  });
});

$('#formatGrid').addEventListener('click', (event) => {
  const button = event.target.closest('[data-format]');
  if (!button) return;
  state.format = button.dataset.format;
  document.querySelectorAll('.format').forEach(item => item.classList.toggle('active', item === button));
  syncControls(); render();
});

canvas.addEventListener('pointerdown', (event) => {
  canvas.setPointerCapture(event.pointerId);
  drag = { y: event.clientY, positionY: state.position.y };
  canvas.classList.add('dragging');
});
canvas.addEventListener('pointermove', (event) => {
  if (!drag) return;
  const rect = canvas.getBoundingClientRect();
  state.position.y = Math.max(.08, Math.min(.92, drag.positionY + (event.clientY - drag.y) / rect.height));
  render();
});
canvas.addEventListener('pointerup', () => { drag = null; canvas.classList.remove('dragging'); });
canvas.addEventListener('pointercancel', () => { drag = null; canvas.classList.remove('dragging'); });
$('#resetPosition').addEventListener('click', () => { state.position = { x: .5, y: .5 }; render(); });

$('#exportButton').addEventListener('click', () => {
  const source = document.createElement('canvas');
  draw(source, 2, true);
  const cropped = cropToVisiblePixels(source, 36);
  const link = document.createElement('a');
  link.download = 'tiktok-classic-text.png';
  link.href = cropped.toDataURL('image/png');
  link.click();
  $('#toast').classList.add('show');
  window.setTimeout(() => $('#toast').classList.remove('show'), 2600);
});

new ResizeObserver(fitPreview).observe($('#canvasWrap'));
document.fonts.ready.then(() => { syncControls(); render(); });

/* ═══════════════════════════════════════════════════════
   Google Fonts Picker
   ═══════════════════════════════════════════════════════ */

const FONT_CATALOGUE = [
  // ─── Sans Serif ───
  { name: 'Inter', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Roboto', cat: 'sans-serif', weights: [400, 500, 700] },
  { name: 'Open Sans', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Montserrat', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Poppins', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Lato', cat: 'sans-serif', weights: [400, 700] },
  { name: 'Nunito', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Raleway', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Work Sans', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Rubik', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Outfit', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Nunito Sans', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Manrope', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'DM Sans', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Figtree', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Source Sans 3', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Mulish', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Cabin', cat: 'sans-serif', weights: [400, 500, 600, 700] },
  { name: 'Quicksand', cat: 'sans-serif', weights: [400, 500, 600, 700] },
  { name: 'Lexend', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Sora', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Albert Sans', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Plus Jakarta Sans', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Space Grotesk', cat: 'sans-serif', weights: [400, 500, 600, 700] },
  { name: 'Karla', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Josefin Sans', cat: 'sans-serif', weights: [400, 500, 600, 700] },
  { name: 'Overpass', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Barlow', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Barlow Condensed', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Libre Franklin', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Red Hat Display', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Urbanist', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Exo 2', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'IBM Plex Sans', cat: 'sans-serif', weights: [400, 500, 600, 700] },
  { name: 'Archivo', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Noto Sans', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Signika', cat: 'sans-serif', weights: [400, 500, 600, 700] },
  { name: 'Kanit', cat: 'sans-serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Oxygen', cat: 'sans-serif', weights: [400, 700] },
  { name: 'Titillium Web', cat: 'sans-serif', weights: [400, 600, 700] },

  // ─── Serif ───
  { name: 'Playfair Display', cat: 'serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Merriweather', cat: 'serif', weights: [400, 700] },
  { name: 'Lora', cat: 'serif', weights: [400, 500, 600, 700] },
  { name: 'EB Garamond', cat: 'serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Libre Baskerville', cat: 'serif', weights: [400, 700] },
  { name: 'Source Serif 4', cat: 'serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Cormorant Garamond', cat: 'serif', weights: [400, 500, 600, 700] },
  { name: 'Bitter', cat: 'serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Crimson Text', cat: 'serif', weights: [400, 600, 700] },
  { name: 'DM Serif Display', cat: 'serif', weights: [400] },
  { name: 'DM Serif Text', cat: 'serif', weights: [400] },
  { name: 'Vollkorn', cat: 'serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Spectral', cat: 'serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Noto Serif', cat: 'serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Frank Ruhl Libre', cat: 'serif', weights: [400, 500, 600, 700, 800] },
  { name: 'IBM Plex Serif', cat: 'serif', weights: [400, 500, 600, 700] },
  { name: 'Cardo', cat: 'serif', weights: [400, 700] },
  { name: 'Alegreya', cat: 'serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Cormorant', cat: 'serif', weights: [400, 500, 600, 700] },
  { name: 'Fraunces', cat: 'serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Bodoni Moda', cat: 'serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Brygada 1918', cat: 'serif', weights: [400, 500, 600, 700] },
  { name: 'Newsreader', cat: 'serif', weights: [400, 500, 600, 700, 800] },
  { name: 'Young Serif', cat: 'serif', weights: [400] },
  { name: 'Instrument Serif', cat: 'serif', weights: [400] },

  // ─── Display ───
  { name: 'Bebas Neue', cat: 'display', weights: [400] },
  { name: 'Oswald', cat: 'display', weights: [400, 500, 600, 700] },
  { name: 'Anton', cat: 'display', weights: [400] },
  { name: 'Abril Fatface', cat: 'display', weights: [400] },
  { name: 'Righteous', cat: 'display', weights: [400] },
  { name: 'Staatliches', cat: 'display', weights: [400] },
  { name: 'Bungee', cat: 'display', weights: [400] },
  { name: 'Black Ops One', cat: 'display', weights: [400] },
  { name: 'Archivo Black', cat: 'display', weights: [400] },
  { name: 'Teko', cat: 'display', weights: [400, 500, 600, 700] },
  { name: 'Fredoka', cat: 'display', weights: [400, 500, 600, 700] },
  { name: 'Comfortaa', cat: 'display', weights: [400, 500, 600, 700] },
  { name: 'Lilita One', cat: 'display', weights: [400] },
  { name: 'Dela Gothic One', cat: 'display', weights: [400] },
  { name: 'Nabla', cat: 'display', weights: [400] },
  { name: 'Syne', cat: 'display', weights: [400, 500, 600, 700, 800] },
  { name: 'Passion One', cat: 'display', weights: [400, 700] },
  { name: 'Russo One', cat: 'display', weights: [400] },
  { name: 'Bungee Shade', cat: 'display', weights: [400] },
  { name: 'Monoton', cat: 'display', weights: [400] },
  { name: 'Chonburi', cat: 'display', weights: [400] },
  { name: 'Modak', cat: 'display', weights: [400] },
  { name: 'Bungee Inline', cat: 'display', weights: [400] },
  { name: 'Protest Guerrilla', cat: 'display', weights: [400] },
  { name: 'Silkscreen', cat: 'display', weights: [400, 700] },
  { name: 'Faster One', cat: 'display', weights: [400] },
  { name: 'Honk', cat: 'display', weights: [400] },
  { name: 'Rampart One', cat: 'display', weights: [400] },
  { name: 'Climate Crisis', cat: 'display', weights: [400] },
  { name: 'Emblema One', cat: 'display', weights: [400] },

  // ─── Handwriting ───
  { name: 'Dancing Script', cat: 'handwriting', weights: [400, 500, 600, 700] },
  { name: 'Pacifico', cat: 'handwriting', weights: [400] },
  { name: 'Caveat', cat: 'handwriting', weights: [400, 500, 600, 700] },
  { name: 'Satisfy', cat: 'handwriting', weights: [400] },
  { name: 'Great Vibes', cat: 'handwriting', weights: [400] },
  { name: 'Indie Flower', cat: 'handwriting', weights: [400] },
  { name: 'Shadows Into Light', cat: 'handwriting', weights: [400] },
  { name: 'Kalam', cat: 'handwriting', weights: [400, 700] },
  { name: 'Permanent Marker', cat: 'handwriting', weights: [400] },
  { name: 'Sacramento', cat: 'handwriting', weights: [400] },
  { name: 'Patrick Hand', cat: 'handwriting', weights: [400] },
  { name: 'Architects Daughter', cat: 'handwriting', weights: [400] },
  { name: 'Amatic SC', cat: 'handwriting', weights: [400, 700] },
  { name: 'Homemade Apple', cat: 'handwriting', weights: [400] },
  { name: 'Yellowtail', cat: 'handwriting', weights: [400] },
  { name: 'Marck Script', cat: 'handwriting', weights: [400] },
  { name: 'Cookie', cat: 'handwriting', weights: [400] },
  { name: 'Handlee', cat: 'handwriting', weights: [400] },
  { name: 'Covered By Your Grace', cat: 'handwriting', weights: [400] },
  { name: 'Leckerli One', cat: 'handwriting', weights: [400] },
  { name: 'Gloria Hallelujah', cat: 'handwriting', weights: [400] },
  { name: 'Rock Salt', cat: 'handwriting', weights: [400] },
  { name: 'Courgette', cat: 'handwriting', weights: [400] },
  { name: 'Playpen Sans', cat: 'handwriting', weights: [400, 500, 600, 700, 800] },
  { name: 'Sue Ellen Francisco', cat: 'handwriting', weights: [400] },

  // ─── Monospace ───
  { name: 'JetBrains Mono', cat: 'monospace', weights: [400, 500, 600, 700, 800] },
  { name: 'Fira Code', cat: 'monospace', weights: [400, 500, 600, 700] },
  { name: 'Source Code Pro', cat: 'monospace', weights: [400, 500, 600, 700, 800] },
  { name: 'Space Mono', cat: 'monospace', weights: [400, 700] },
  { name: 'IBM Plex Mono', cat: 'monospace', weights: [400, 500, 600, 700] },
  { name: 'DM Mono', cat: 'monospace', weights: [400, 500] },
  { name: 'Roboto Mono', cat: 'monospace', weights: [400, 500, 600, 700] },
  { name: 'Inconsolata', cat: 'monospace', weights: [400, 500, 600, 700, 800] },
  { name: 'Ubuntu Mono', cat: 'monospace', weights: [400, 700] },
  { name: 'Red Hat Mono', cat: 'monospace', weights: [400, 500, 600, 700] },
];

const loadedFontLinks = new Set();
const loadedFontPreviews = new Set();

// ─── Load a Google Font via CSS2 API ───
function loadGoogleFont(family, weights) {
  if (loadedFontLinks.has(family)) return Promise.resolve();
  loadedFontLinks.add(family);

  const weightParam = weights.join(';');
  const url = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@${weightParam}&display=swap`;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = url;
  document.head.appendChild(link);

  // Wait for the font at the actual weight we'll use on canvas
  const probeWeight = snapWeight(state.fontWeight, weights);
  const probe = `${probeWeight} ${state.fontSize}px "${family}"`;
  return document.fonts.load(probe).then(() => { });
}

// ─── Snap weight to nearest available ───
function snapWeight(current, availableWeights) {
  if (availableWeights.includes(current)) return current;
  return availableWeights.reduce((best, w) =>
    Math.abs(w - current) < Math.abs(best - current) ? w : best
  );
}

// ─── Font Picker DOM refs ───
const fontOverlay = $('#fontModalOverlay');
const fontListWrap = $('#fontListWrap');
const fontSearch = $('#fontSearch');
const fontCountEl = $('#fontCount');
const fontTrigger = $('#fontPickerTrigger');

let pickerCategory = 'all';
let pickerQuery = '';

// ─── Build font list items ───
function getFilteredFonts() {
  return FONT_CATALOGUE.filter(f => {
    if (pickerCategory !== 'all' && f.cat !== pickerCategory) return false;
    if (pickerQuery && !f.name.toLowerCase().includes(pickerQuery.toLowerCase())) return false;
    return true;
  });
}

function renderFontList() {
  const filtered = getFilteredFonts();
  fontCountEl.textContent = `${filtered.length} font${filtered.length !== 1 ? 's' : ''}`;

  if (filtered.length === 0) {
    fontListWrap.innerHTML = `<div class="font-list-empty"><span>¯\\_(ツ)_/¯</span>No fonts match your search.</div>`;
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const font of filtered) {
    const isCustom = font.cat === 'custom';
    const item = document.createElement('div');
    item.className = 'font-item' + (font.name === state.fontFamily ? ' selected' : '');
    item.dataset.font = font.name;
    item.innerHTML = `
      <div class="font-item-left">
        <div class="font-item-name">${font.name}</div>
        <div class="font-item-preview${isCustom ? '' : ' loading'}" data-family="${font.name}">${isCustom ? 'The quick brown fox' : 'Loading preview…'}</div>
      </div>
      <div class="font-item-right">
        <span class="font-item-badge${isCustom ? ' uploaded' : ''}">${isCustom ? 'UPLOADED' : font.cat}</span>
        <span class="font-item-check">✓</span>
      </div>
    `;
    // Apply custom font immediately for preview
    if (isCustom) {
      const preview = item.querySelector('.font-item-preview');
      preview.style.fontFamily = `"${font.name}", sans-serif`;
    }
    fragment.appendChild(item);
  }
  fontListWrap.innerHTML = '';
  fontListWrap.appendChild(fragment);

  // Set up lazy loading for previews
  observeFontPreviews();
}

// ─── Lazy font preview loading via IntersectionObserver ───
let fontObserver = null;

function observeFontPreviews() {
  if (fontObserver) fontObserver.disconnect();

  fontObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const el = entry.target;
      const family = el.dataset.family;
      if (loadedFontPreviews.has(family)) {
        applyPreviewFont(el, family);
        fontObserver.unobserve(el);
        continue;
      }

      const font = FONT_CATALOGUE.find(f => f.name === family);
      if (!font || font.cat === 'custom') {
        fontObserver.unobserve(el);
        continue;
      }

      loadGoogleFont(family, font.weights).then(() => {
        loadedFontPreviews.add(family);
        if (el.isConnected) applyPreviewFont(el, family);
      });

      fontObserver.unobserve(el);
    }
  }, {
    root: fontListWrap,
    rootMargin: '80px 0px',
  });

  for (const el of fontListWrap.querySelectorAll('.font-item-preview[data-family]')) {
    const family = el.dataset.family;
    const font = FONT_CATALOGUE.find(f => f.name === family);
    if (font && font.cat === 'custom') continue; // custom fonts already styled
    if (loadedFontPreviews.has(family)) {
      applyPreviewFont(el, family);
    } else {
      fontObserver.observe(el);
    }
  }
}

function applyPreviewFont(el, family) {
  el.style.fontFamily = `"${family}", sans-serif`;
  el.textContent = 'The quick brown fox';
  el.classList.remove('loading');
}

// ─── Open / Close ───
function openFontPicker() {
  pickerQuery = '';
  fontSearch.value = '';
  renderFontList();
  fontOverlay.classList.add('open');
  requestAnimationFrame(() => fontSearch.focus());
}

function closeFontPicker() {
  fontOverlay.classList.remove('open');
}

fontTrigger.addEventListener('click', openFontPicker);
$('#fontModalClose').addEventListener('click', closeFontPicker);
fontOverlay.addEventListener('click', (e) => {
  if (e.target === fontOverlay) closeFontPicker();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && fontOverlay.classList.contains('open')) closeFontPicker();
});

// ─── Search ───
let searchTimeout = null;
fontSearch.addEventListener('input', () => {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => {
    pickerQuery = fontSearch.value.trim();
    renderFontList();
  }, 150);
});

// ─── Category Tabs ───
$('#fontCategories').addEventListener('click', (e) => {
  const tab = e.target.closest('.font-cat-tab');
  if (!tab) return;
  pickerCategory = tab.dataset.cat;
  document.querySelectorAll('.font-cat-tab').forEach(t => t.classList.toggle('active', t === tab));
  renderFontList();
});

// ─── Font Selection ───
fontListWrap.addEventListener('click', (e) => {
  const item = e.target.closest('.font-item');
  if (!item) return;

  const family = item.dataset.font;
  const font = FONT_CATALOGUE.find(f => f.name === family);
  if (!font) return;

  const applyFont = () => {
    state.fontFamily = family;
    updateWeightDropdown(font.weights);
    fontTrigger.textContent = family;

    // Wait for the font at the actual weight/size used on canvas before rendering
    const probe = `${state.fontWeight} ${state.fontSize}px "${family}"`;
    document.fonts.load(probe).then(() => {
      syncControls();
      render();
    });
    closeFontPicker();
  };

  if (font.cat === 'custom') {
    // Custom fonts are already loaded via FontFace API
    applyFont();
  } else {
    loadGoogleFont(family, font.weights).then(applyFont);
  }
});

/* ═══════════════════════════════════════════════════════
   Custom Font Upload
   ═══════════════════════════════════════════════════════ */

$('#fontUploadBtn').addEventListener('click', () => {
  $('#fontFileInput').click();
});

$('#fontFileInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;

  // Derive a clean display name from the filename
  const rawName = file.name.replace(/\.(ttf|otf|woff2?)/i, '');
  const displayName = rawName.replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

  try {
    const arrayBuffer = await file.arrayBuffer();
    const fontFace = new FontFace(displayName, arrayBuffer);
    await fontFace.load();
    document.fonts.add(fontFace);

    // Add to catalogue (at the beginning, so custom fonts show first)
    const existing = FONT_CATALOGUE.find(f => f.name === displayName);
    if (!existing) {
      FONT_CATALOGUE.unshift({
        name: displayName,
        cat: 'custom',
        weights: [400],
      });
    }

    // Mark font as loaded
    loadedFontLinks.add(displayName);
    loadedFontPreviews.add(displayName);

    // Show the Custom tab
    $('#customFontTab').classList.remove('hidden');

    // Auto-select the uploaded font
    state.fontFamily = displayName;
    state.fontWeight = 400;
    updateWeightDropdown([400]);
    fontTrigger.textContent = displayName;
    syncControls();
    render();

    // Refresh the font list to show the new font
    renderFontList();
  } catch (err) {
    console.error('Failed to load font:', err);
    alert('Could not load that font file. Please try a different .ttf, .otf, .woff, or .woff2 file.');
  }

  // Reset file input so the same file can be re-uploaded
  e.target.value = '';
});
