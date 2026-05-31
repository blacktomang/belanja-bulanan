import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/auth';
import { Button } from '../components/ui';
import { ShoppingBag } from 'lucide-react';

function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true" className="shrink-0">
      <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z" />
      <path fill="#FF3D00" d="m6.306 14.691 6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z" />
      <path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z" />
      <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z" />
    </svg>
  );
}

export default function Onboarding() {
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();
  const { authUser, user, authResolved, upsertProfile, signInWithGoogle } = useAuth();
  const registering = useRef(false);

  // Google handles sign-in AND registration — there's no separate flow. When we
  // come back from OAuth with a session but no profile row yet (a brand-new
  // account), create the profile from the Google name and head straight in.
  useEffect(() => {
    let cancelled = false;
    if (!authResolved || !authUser || user || registering.current) return;
    registering.current = true;
    (async () => {
      try {
        await upsertProfile({
          id: authUser.id,
          displayName: authUser.fullName || 'User',
        });
        if (!cancelled) navigate('/');
      } catch (e) {
        console.error(e);
        registering.current = false;
        if (!cancelled) alert('Gagal masuk. Coba lagi ya! 🛡️');
      }
    })();
    return () => { cancelled = true; };
  }, [authResolved, authUser, user, upsertProfile, navigate]);

  const handleStart = async () => {
    setIsLoading(true);
    try {
      await signInWithGoogle(window.location.origin + '/');
      // Browser is now redirecting to Google; nothing else to do.
    } catch (e) {
      console.error(e);
      alert('Gagal masuk dengan Google. 🛡️');
      setIsLoading(false);
    }
  };

  // After OAuth we briefly have a session but no profile while it's being created.
  const finishing = !!authUser && !user;

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-[#FDFDFD] text-zinc-900 p-8 font-sans">
      <div className="w-full max-w-sm">
        <div className="mb-12 text-center">
          <div className="inline-flex items-center justify-center w-20 h-20 bg-brand-yellow rounded-4xl shadow-lg mb-6 rotate-3">
            <ShoppingBag size={40} className="text-white" strokeWidth={2.5} />
          </div>
          <h1 className="text-4xl font-extrabold tracking-tight mb-2">Belanja Bulanan</h1>
          <p className="text-zinc-400 font-medium tracking-tight">Tracking belanjaan jadi satset! ✨</p>
        </div>

        <div className="space-y-8 bg-white p-8 rounded-[2.5rem] shadow-xl border-2 border-zinc-50 relative">
          <div className="absolute -top-3 -right-3 w-12 h-12 bg-brand-blue rounded-full border-4 border-white shadow-lg flex items-center justify-center text-white font-bold rotate-12">
            Go!
          </div>

          <p className="text-center text-zinc-400 font-medium tracking-tight">
            Login pakai Google dan mulai belanjaan. 🛒
          </p>

          <div className="pt-2">
            <Button
              variant="outline"
              className="w-full text-base py-5 gap-3"
              onClick={handleStart}
              disabled={isLoading || finishing}
            >
              <GoogleMark />
              {isLoading || finishing ? 'Menghubungkan... 🔌' : 'Mulai Belanja'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
