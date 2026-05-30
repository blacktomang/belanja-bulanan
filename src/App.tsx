import { BrowserRouter, Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import { ShoppingBag, MessageCircle, Settings, LogOut } from 'lucide-react';
import { useAuth } from './contexts/auth';
import { User } from './lib/types';
import Onboarding from './pages/Onboarding';
import ListsScreen from './pages/ListsScreen';
import ListScreen from './pages/ListScreen';
import ChatScreen from './pages/ChatScreen';
import JoinTrip from './pages/JoinTrip';

function AppLayout({ user }: { user: User }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { signOut } = useAuth();
  // The "Daftar" tab covers both the overview ("/") and any list detail ("/list/:id").
  const onListTab = location.pathname === '/' || location.pathname.startsWith('/list');

  return (
    <div className="min-h-screen bg-[#FDFDFD] flex justify-center font-sans text-zinc-900 selection:bg-brand-yellow/30">
      <div className="w-full max-w-md bg-white min-h-screen relative flex flex-col md:shadow-2xl md:my-4 md:rounded-[3rem] overflow-hidden border-8 border-white">
        <main className="flex-1 overflow-y-auto">
          <Routes>
            <Route path="/" element={<ListsScreen user={user} />} />
            <Route path="/list/:id" element={<ListScreen user={user} />} />
            <Route path="/chat" element={<ChatScreen user={user} />} />
            <Route path="/settings" element={
              <div className="p-8">
                <h1 className="text-3xl font-extrabold tracking-tight mb-8">Pengaturan ⚙️</h1>
                <div className="bg-zinc-50 p-6 rounded-4xl border-2 border-zinc-100">
                  <p className="text-[12px] font-bold text-zinc-400 uppercase tracking-wider mb-2">Profil Kamu</p>
                  <p className="font-extrabold text-2xl mb-1">{user.displayName}</p>
                  <div className="flex gap-2 items-center mt-3">
                    <span className="bg-brand-purple text-white px-3 py-1 text-[11px] font-bold rounded-full">
                      {user.role === 'sender' ? 'Pembuat Daftar' : 'Si Belanja'}
                    </span>
                  </div>

                  <button
                    onClick={() => { void signOut(); }}
                    className="mt-12 flex items-center justify-center w-full text-red-500 bg-red-50 px-6 py-4 rounded-2xl font-bold transition-all hover:bg-red-100 active:scale-[0.98]"
                  >
                    <LogOut size={18} className="mr-2" /> Keluar Akun
                  </button>
                </div>
              </div>
            } />
          </Routes>
        </main>

        {/* Bottom Tab Bar */}
        <nav className="border-t-2 border-zinc-100 bg-white/80 backdrop-blur-xl pb-safe-area z-50">
          <div className="flex justify-around items-center h-20 px-4">
            <button
              onClick={() => navigate('/')}
              className={`flex flex-col items-center justify-center w-full h-full rounded-2xl transition-all ${onListTab ? 'text-brand-blue bg-brand-blue/5' : 'text-zinc-400 hover:text-zinc-600'}`}
            >
              <div className={`p-2 rounded-xl transition-all ${onListTab ? 'bg-brand-blue text-white shadow-lg' : ''}`}>
                <ShoppingBag size={24} strokeWidth={2.5} />
              </div>
              <span className={`text-[11px] font-bold mt-1 ${onListTab ? 'opacity-100' : 'opacity-0'}`}>Daftar</span>
            </button>
            <button
              onClick={() => navigate('/chat')}
              className={`flex flex-col items-center justify-center w-full h-full rounded-2xl transition-all ${location.pathname === '/chat' ? 'text-brand-pink bg-brand-pink/5' : 'text-zinc-400 hover:text-zinc-600'}`}
            >
              <div className={`p-2 rounded-xl transition-all ${location.pathname === '/chat' ? 'bg-brand-pink text-white shadow-lg' : ''}`}>
                <MessageCircle size={24} strokeWidth={2.5} />
              </div>
              <span className={`text-[11px] font-bold mt-1 ${location.pathname === '/chat' ? 'opacity-100' : 'opacity-0'}`}>Chat</span>
            </button>
            <button
              onClick={() => navigate('/settings')}
              className={`flex flex-col items-center justify-center w-full h-full rounded-2xl transition-all ${location.pathname === '/settings' ? 'text-brand-purple bg-brand-purple/5' : 'text-zinc-400 hover:text-zinc-600'}`}
            >
              <div className={`p-2 rounded-xl transition-all ${location.pathname === '/settings' ? 'bg-brand-purple text-white shadow-lg' : ''}`}>
                <Settings size={24} strokeWidth={2.5} />
              </div>
              <span className={`text-[11px] font-bold mt-1 ${location.pathname === '/settings' ? 'opacity-100' : 'opacity-0'}`}>Akun</span>
            </button>
          </div>
        </nav>
      </div>
    </div>
  );
}

export default function App() {
  const { user, authResolved } = useAuth();

  if (!authResolved) {
    return (
      <div className="min-h-screen bg-brand-blue flex items-center justify-center p-12">
        <div className="w-16 h-16 border-8 border-white/20 border-t-white rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/join/:token" element={<JoinTrip />} />
        <Route path="/*" element={user ? <AppLayout user={user} /> : <Onboarding />} />
      </Routes>
    </BrowserRouter>
  );
}
