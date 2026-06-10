import { useEffect, useState } from 'react';
import { Share, Smartphone } from 'lucide-react';
import { Button } from './ui';

const SKIP_KEY = 'bb-pwa-install-skipped';

// Chrome/Edge fire this non-standard event when the app is installable.
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function alreadyHandled() {
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return standalone || localStorage.getItem(SKIP_KEY) !== null;
}

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

// Prompts the user to install the PWA. On Chromium we defer the native
// `beforeinstallprompt` and show our own dialog first; on iOS (no install
// API) we show "Tambahkan ke Layar Utama" instructions instead. "Lewati"
// writes a localStorage flag so the dialog never comes back.
export default function InstallPwaDialog() {
  // Computed lazily at first render so there's no setState inside an effect.
  const [iosOpen, setIosOpen] = useState(() => !alreadyHandled() && isIos());
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (alreadyHandled() || isIos()) return;
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const skip = () => {
    localStorage.setItem(SKIP_KEY, String(Date.now()));
    setInstallEvent(null);
    setIosOpen(false);
  };

  const install = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    // Treat dismissing the native prompt as a skip so we don't nag.
    if (choice.outcome === 'dismissed') localStorage.setItem(SKIP_KEY, String(Date.now()));
    setInstallEvent(null);
  };

  if (!installEvent && !iosOpen) return null;

  return (
    <div className="fixed inset-0 bg-brand-blue/20 backdrop-blur-md z-[100] flex items-end sm:items-center justify-center p-6">
      <div className="bg-white w-full max-w-sm rounded-[3rem] p-10 shadow-2xl animate-in slide-in-from-bottom-12 duration-300">
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-brand-blue/10 rounded-3xl mb-4 text-brand-blue">
            <Smartphone size={32} strokeWidth={3} />
          </div>
          <h3 className="font-extrabold text-2xl tracking-tight mb-2">Pasang Aplikasinya 📲</h3>
          {installEvent ? (
            <p className="text-sm font-medium text-zinc-400">
              Pasang <span className="font-bold text-zinc-600">Belanja Bulanan</span> di layar
              utama biar lebih cepat dibuka dan bisa dapat notifikasi.
            </p>
          ) : (
            <p className="text-sm font-medium text-zinc-400">
              Ketuk tombol{' '}
              <span className="font-bold text-zinc-600 inline-flex items-center gap-1">
                Bagikan <Share size={14} strokeWidth={3} />
              </span>{' '}
              di Safari, lalu pilih{' '}
              <span className="font-bold text-zinc-600">"Tambahkan ke Layar Utama"</span>.
            </p>
          )}
        </div>

        <div className="space-y-4">
          {installEvent ? (
            <Button
              className="w-full bg-brand-green shadow-[0_4px_0_0_#1DA86D] h-14 text-lg"
              onClick={() => { void install(); }}
            >
              Pasang Sekarang 🚀
            </Button>
          ) : (
            <Button className="w-full h-14 text-lg" onClick={skip}>
              Oke, Mengerti 👍
            </Button>
          )}
          <Button variant="ghost" className="w-full text-zinc-400 font-bold" onClick={skip}>
            Lewati Dulu
          </Button>
        </div>
      </div>
    </div>
  );
}
