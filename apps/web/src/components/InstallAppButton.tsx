import { useEffect, useState } from 'react';

import { DownloadIcon, XIcon } from './icons';

type InstallChoice = { readonly outcome: 'accepted' | 'dismissed'; readonly platform: string };
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<InstallChoice>;
};

function isAppleMobile(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function InstallAppButton() {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(isStandalone);
  const [showAppleHelp, setShowAppleHelp] = useState(false);

  useEffect(() => {
    function onBeforeInstallPrompt(event: Event) {
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
    }

    function onAppInstalled() {
      setInstalled(true);
      setPrompt(null);
    }

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  if (installed || (!prompt && !isAppleMobile())) return null;

  async function install() {
    if (!prompt) {
      setShowAppleHelp(true);
      return;
    }
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === 'accepted') setInstalled(true);
      setPrompt(null);
    } catch {
      setPrompt(null);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void install()}
        className="rail-item install-app-button"
        aria-label="Install OmniQR as an app"
      >
        <DownloadIcon className="size-4" />
        <span>Install app</span>
      </button>
      {showAppleHelp && (
        <div
          className="modal-layer"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-help-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowAppleHelp(false);
          }}
        >
          <section className="dialog-card install-help-card">
            <div className="dialog-head">
              <div>
                <p className="eyebrow">Take OmniQR with you</p>
                <h2 className="dialog-title" id="install-help-title">
                  Add OmniQR to your Home Screen
                </h2>
              </div>
              <button
                type="button"
                className="icon-btn icon-btn--sm"
                aria-label="Close install instructions"
                onClick={() => setShowAppleHelp(false)}
              >
                <XIcon className="size-4" />
              </button>
            </div>
            <ol className="install-help-steps">
              <li>In Safari, tap the Share button.</li>
              <li>Choose “Add to Home Screen”.</li>
              <li>Tap Add to finish installing.</li>
            </ol>
          </section>
        </div>
      )}
    </>
  );
}
