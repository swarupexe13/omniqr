import { readImageCode } from './lib/imageLink';
import { registerServiceWorker } from './lib/pwa';

const picture = document.getElementById('picture') as HTMLImageElement;
const save = document.getElementById('save') as HTMLAnchorElement;
const message = document.getElementById('message')!;
let revision = 0;
let activeUrl = '';
async function showImage() {
  const id = ++revision;
  picture.hidden = save.hidden = true;
  message.textContent = 'Checking the image…';
  if (activeUrl) URL.revokeObjectURL(activeUrl);
  try {
    const file = await readImageCode(location.hash.slice(1));
    if (id !== revision) return;
    if (!file) throw new Error();
    activeUrl = URL.createObjectURL(file);
    picture.src = activeUrl;
    await picture.decode();
    if (id !== revision) return;
    save.href = activeUrl;
    save.download = file.name;
    picture.hidden = save.hidden = false;
    message.textContent =
      picture.naturalWidth + ' × ' + picture.naturalHeight + ' px · Image stored in the QR code';
  } catch {
    if (id === revision)
      message.textContent =
        'This image link is incomplete or unreadable. Scan the original QR code again.';
  }
}
window.addEventListener('hashchange', () => void showImage());
void showImage();
registerServiceWorker();
