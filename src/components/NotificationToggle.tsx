import { useEffect, useState } from 'react';
import { Bell, BellOff, Loader2 } from 'lucide-react';
import {
  disablePush,
  enablePush,
  getActiveSubscription,
  isPushSupported,
  pushPermission,
} from '../lib/push';

// Settings card that lets the user opt into / out of Web Push notifications.
// Reflects the live PushManager state, not just a stored flag.
export default function NotificationToggle({ userId }: { userId: string }) {
  const [supported] = useState(isPushSupported);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(pushPermission() === 'denied');

  useEffect(() => {
    let cancelled = false;
    void getActiveSubscription().then(sub => {
      if (!cancelled) setEnabled(!!sub);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggle() {
    if (busy) return;
    setBusy(true);
    try {
      if (enabled) {
        await disablePush();
        setEnabled(false);
      } else {
        const ok = await enablePush(userId);
        setEnabled(ok);
        setDenied(pushPermission() === 'denied');
      }
    } catch (e) {
      console.error('Push toggle failed:', e);
    } finally {
      setBusy(false);
    }
  }

  if (!supported) {
    return (
      <div className="mt-6 bg-zinc-50 p-5 rounded-3xl border-2 border-zinc-100">
        <p className="font-bold text-zinc-700 flex items-center gap-2">
          <BellOff size={18} /> Notifikasi
        </p>
        <p className="text-[13px] text-zinc-400 mt-1">
          Browser ini belum mendukung notifikasi. Buka lewat aplikasi yang sudah
          dipasang (Tambahkan ke Layar Utama) di HP.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-6 bg-zinc-50 p-5 rounded-3xl border-2 border-zinc-100">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-bold text-zinc-800 flex items-center gap-2">
            {enabled ? <Bell size={18} className="text-brand-purple" /> : <BellOff size={18} />}
            Notifikasi
          </p>
          <p className="text-[13px] text-zinc-400 mt-1">
            {enabled
              ? 'Aktif — kamu akan diberi tahu saat ada update belanja.'
              : 'Nyalakan biar dapat kabar saat belanja dimulai atau selesai.'}
          </p>
        </div>
        <button
          onClick={() => void toggle()}
          disabled={busy || denied}
          aria-pressed={enabled}
          className={`shrink-0 w-14 h-8 rounded-full transition-all relative disabled:opacity-50 ${
            enabled ? 'bg-brand-purple' : 'bg-zinc-300'
          }`}
        >
          <span
            className={`absolute top-1 w-6 h-6 bg-white rounded-full shadow transition-all flex items-center justify-center ${
              enabled ? 'left-7' : 'left-1'
            }`}
          >
            {busy && <Loader2 size={14} className="animate-spin text-zinc-400" />}
          </span>
        </button>
      </div>
      {denied && (
        <p className="text-[12px] text-red-500 font-medium mt-3">
          Notifikasi diblokir di pengaturan browser. Izinkan dulu lewat setelan
          situs untuk mengaktifkan.
        </p>
      )}
    </div>
  );
}
