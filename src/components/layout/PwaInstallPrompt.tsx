import { useEffect, useState } from 'react';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __pulseInstallPrompt?: InstallPromptEvent;
  }
}

export function PwaInstallPrompt() {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [showIosHelp, setShowIosHelp] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;

    if (window.__pulseInstallPrompt) setInstallEvent(window.__pulseInstallPrompt);

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      const promptEvent = event as InstallPromptEvent;
      window.__pulseInstallPrompt = promptEvent;
      setInstallEvent(promptEvent);
    };
    const onInstalled = () => {
      window.__pulseInstallPrompt = undefined;
      setInstallEvent(null);
      setShowIosHelp(false);
    };

    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const isSafari = /safari/i.test(navigator.userAgent) && !/crios|fxios|edgios/i.test(navigator.userAgent);
    if (isIos && isSafari) setShowIosHelp(true);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (dismissed || (!installEvent && !showIosHelp)) return null;

  const install = async () => {
    if (!installEvent) return;
    try {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      if (choice.outcome === 'accepted') {
        window.__pulseInstallPrompt = undefined;
        setInstallEvent(null);
      }
    } catch (error) {
      console.warn('Aderova Pulse installation prompt was not completed.', error);
    }
  };

  return (
    <aside className="fixed bottom-4 right-4 z-[100] w-[min(360px,calc(100vw-2rem))] rounded-2xl border border-line bg-white p-4 shadow-2xl" aria-live="polite">
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ink text-lg font-extrabold text-white">P</div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink">Install Aderova Pulse</p>
          {installEvent ? (
            <p className="mt-1 text-sm text-muted">Add Pulse to your device for a faster, app-like experience.</p>
          ) : (
            <p className="mt-1 text-sm text-muted">In Safari, tap Share, then choose “Add to Home Screen”.</p>
          )}
          <div className="mt-3 flex items-center gap-2">
            {installEvent && <button type="button" onClick={() => void install()} className="rounded-lg bg-cobalt px-3 py-2 text-sm font-semibold text-white hover:opacity-90">Install app</button>}
            <button type="button" onClick={() => setDismissed(true)} className="rounded-lg px-3 py-2 text-sm font-medium text-muted hover:bg-cloud">Not now</button>
          </div>
        </div>
        <button type="button" onClick={() => setDismissed(true)} aria-label="Dismiss install prompt" className="rounded-lg p-1 text-muted hover:bg-cloud">×</button>
      </div>
    </aside>
  );
}
