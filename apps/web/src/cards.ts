import {
  createClassicQr,
  decodeClassicQr,
  rasterizeQr,
  utf8ByteLength,
  MAX_SINGLE_QR_BYTES,
  CLASSIC_BYTE_CAPACITY,
} from '@omniqr/core';
import { triggerDownload } from './lib/download';
import { registerServiceWorker } from './lib/pwa';
import { readTemplate, templateHash, locales } from './cardLocales';

const palettes = [
  ['#292060', '#6645ef', '#91ecff'],
  ['#822816', '#e35022', '#ffe476'],
  ['#073733', '#00796b', '#a8ffba'],
  ['#681639', '#cb296a', '#ffc6a1'],
  ['#101217', '#39404c', '#cedce6'],
] as const;
const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const content = get<HTMLTextAreaElement>('content'),
  caption = get<HTMLInputElement>('caption'),
  language = get<HTMLSelectElement>('language');
const canvas = get<HTMLCanvasElement>('card'),
  save = get<HTMLButtonElement>('save'),
  share = get<HTMLButtonElement>('share');
const status = get('status');
let preferred = '';
try {
  preferred = localStorage.getItem('omniqr-language') ?? '';
} catch {
  /* Storage is optional. */
}
let { locale, theme } = readTemplate(
  location.hash,
  [preferred, ...navigator.languages],
  palettes.length,
);
const link = get<HTMLInputElement>('style-url');
const template = get<HTMLButtonElement>('template');
let labels = locales[locale]!;

let file: File | undefined;
let revision = 0;
let timer = 0;
let lastPayload = '',
  lastRaster: ImageData | undefined;

function paint(text: string) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error();
  const [ink, base, highlight] = palettes[theme]!;
  const gradient = ctx.createLinearGradient(100, 0, 900, 1350);
  gradient.addColorStop(0, base);
  gradient.addColorStop(1, ink);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1080, 1350);
  // Contour lines wrap around the white print area without crossing the quiet zone.
  ctx.save();
  ctx.strokeStyle = highlight;
  ctx.lineWidth = 3;
  for (let i = 0; i < 42; i++) {
    ctx.globalAlpha = 0.14 + i * 0.012;
    ctx.beginPath();
    ctx.ellipse(95, 1150, 220 + i * 22, 320 + i * 21, -0.75 + i * 0.016, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.roundRect(110, 110, 860, 860, 65);
  ctx.fill();
  if (lastPayload !== text || !lastRaster) {
    const matrix = createClassicQr(text, {
      errorCorrectionLevel: utf8ByteLength(text) <= CLASSIC_BYTE_CAPACITY.M ? 'M' : 'L',
    });
    const raster = rasterizeQr(matrix, { targetSize: 820, margin: 4, foreground: '#101624' });
    lastRaster = new ImageData(raster.data, 820, 820);
    lastPayload = text;
  }
  ctx.putImageData(lastRaster, 130, 130);
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.roundRect(80, 1040, 920, 206, 103);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 86px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = caption.value.trim()
    ? (getComputedStyle(caption).direction as CanvasDirection)
    : locale === 'ar'
      ? 'rtl'
      : 'ltr';
  ctx.fillText(caption.value.trim() || labels.scan, 540, 1138, 800);
  ctx.fillStyle = highlight;
  for (const x of [42, 1038]) {
    ctx.beginPath();
    ctx.arc(x, 540, 11, 0, Math.PI * 2);
    ctx.fill();
  }
}

function update(delay = 0) {
  const id = ++revision;
  clearTimeout(timer);
  save.disabled = share.disabled = true;
  file = undefined;
  const text = content.value;
  const bytes = utf8ByteLength(text);
  get('count').textContent = bytes + ' / ' + MAX_SINGLE_QR_BYTES + ' B';
  status.classList.remove('error');
  status.textContent = '…';
  canvas.classList.add('updating');
  get('input-error').textContent = '';
  content.removeAttribute('aria-invalid');
  const fail = (message: string) => {
    canvas.style.visibility = 'hidden';
    status.textContent = message;
    status.classList.add('error');
  };
  if (bytes > MAX_SINGLE_QR_BYTES) {
    content.setAttribute('aria-invalid', 'true');
    get('input-error').textContent = labels.long;
    fail(labels.long);
    return;
  }
  timer = window.setTimeout(() => {
    try {
      const sample = !text.trim();
      const payload = sample
        ? location.protocol === 'https:'
          ? location.origin + '/cards.html' + templateHash(locale, theme)
          : 'https://example.com'
        : text;
      paint(payload);
      const pixels = canvas.getContext('2d')!.getImageData(0, 0, 1080, 1350);
      if (decodeClassicQr(pixels.data, 1080, 1350)?.text !== payload) throw new Error();
      canvas.classList.remove('updating');
      canvas.style.visibility = 'visible';
      if (sample) {
        status.textContent = labels.empty;
        return;
      }
      canvas.toBlob((blob) => {
        if (id !== revision) return;
        if (!blob) {
          fail(labels.error);
          return;
        }
        file = new File([blob], 'omniqr-card.png', { type: 'image/png' });
        status.textContent = labels.ready + ' · 1080 × 1350';
        save.disabled = false;
        share.hidden = !(
          typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })
        );
        share.disabled = false;
      }, 'image/png');
    } catch {
      fail(labels.error);
    }
  }, delay);
}
function translate() {
  labels = locales[locale]!;
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
  document.title = labels.title + ' | OmniQR Cards';
  for (const key of [
    'studio',
    'title',
    'intro',
    'contentLabel',
    'captionLabel',
    'styleLabel',
    'saveLabel',
    'share',
  ] as const)
    get(key).textContent = labels[key];
  language.setAttribute('aria-label', labels.languageLabel);
  resetLink();
  language.value = locale;
  caption.placeholder = labels.scan;
  canvas.setAttribute('aria-label', labels.title);
  get('themes').replaceChildren(
    ...palettes.map(([ink, base, highlight], index) => {
      const button = document.createElement('button');
      button.title = labels.colors[index]!;
      button.setAttribute('aria-label', button.title);
      button.setAttribute('aria-pressed', String(theme === index));
      button.style.background =
        'linear-gradient(135deg,' + ink + ',' + base + ' 64%,' + highlight + ' 65%)';
      button.onclick = () => {
        theme = index;
        resetLink();
        for (const item of get('themes').children)
          item.setAttribute('aria-pressed', String(item === button));
        update();
      };
      return button;
    }),
  );
  update();
}
function resetLink() {
  template.textContent = labels.template;
  link.hidden = true;
  link.setAttribute('aria-label', labels.template);
}
template.onclick = async () => {
  const hash = templateHash(locale, theme);
  const url = location.origin + '/cards.html' + hash;
  try {
    await navigator.clipboard.writeText(url);
    if (hash === templateHash(locale, theme)) template.textContent = labels.copied;
  } catch {
    if (hash !== templateHash(locale, theme)) return;
    link.value = url;
    link.hidden = false;
    link.select();
  }
};
for (const [code, copy] of Object.entries(locales)) language.add(new Option(copy.language, code));
language.onchange = () => {
  locale = language.value;
  preferred = locale;
  try {
    localStorage.setItem('omniqr-language', locale);
  } catch {
    /* Use in-memory preference. */
  }
  translate();
};
save.onclick = () => {
  if (file) triggerDownload(file, file.name);
};
share.onclick = async () => {
  if (!file) return;
  try {
    await navigator.share({ files: [file] });
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'AbortError'))
      status.textContent = labels.error;
  }
};
for (const field of [content, caption]) field.oninput = () => update(180);
window.addEventListener('hashchange', () => {
  ({ locale, theme } = readTemplate(
    location.hash,
    [preferred, ...navigator.languages],
    palettes.length,
  ));
  translate();
});
translate();
registerServiceWorker();
