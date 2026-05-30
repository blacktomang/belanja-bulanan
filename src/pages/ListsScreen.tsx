import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '../lib/db';
import { useLists } from '../hooks/useLists';
import { User, ShoppingList } from '../lib/types';
import { Button, Input } from '../components/ui';
import { Plus, ChevronRight, ShoppingBag, Trash2, UserCheck } from 'lucide-react';
import { defaultListName, formatListDate } from '../lib/listName';

// Status pill copy + colors per list state. A draft holding an invite token is
// "waiting for a shopper" (link sent); a draft with an assigned shopper_id is
// "waiting for that shopper to confirm" — both distinct from a plain draft.
function statusBadge(list: ShoppingList): { label: string; className: string } {
  if (list.status === 'active') return { label: 'Sedang belanja 🛒', className: 'bg-brand-purple/10 text-brand-purple' };
  if (list.status === 'archived') return { label: 'Selesai 🏁', className: 'bg-zinc-100 text-zinc-400' };
  if (list.inviteToken) return { label: 'Menunggu shopper ⏳', className: 'bg-brand-blue/10 text-brand-blue' };
  if (list.shopperId) return { label: 'Menunggu konfirmasi ⏳', className: 'bg-brand-blue/10 text-brand-blue' };
  return { label: 'Draft ✍️', className: 'bg-brand-yellow/15 text-yellow-700' };
}

export default function ListsScreen({ user }: { user: User }) {
  const lists = useLists(user.id);
  const navigate = useNavigate();
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  // Lists assigned to me as shopper that I haven't confirmed yet — the pending
  // invitations. They surface in a banner; the confirm dialog lives in the list
  // detail screen. Everything else renders in the normal list below.
  const pendingInvites = lists.filter(l => l.shopperId === user.id && l.status === 'draft');
  const otherLists = lists.filter(l => !(l.shopperId === user.id && l.status === 'draft'));

  const openCreate = () => {
    setNewName(defaultListName());
    setShowCreate(true);
  };

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name || isCreating) return;
    setIsCreating(true);
    try {
      const list = await db.createList(name, user.id);
      setShowCreate(false);
      setNewName('');
      navigate(`/list/${list.id}`);
    } catch (e) {
      console.error(e);
      alert('Gagal membuat daftar. Coba lagi ya! 🛡️');
    } finally {
      setIsCreating(false);
    }
  };

  const handleDelete = async (list: ShoppingList) => {
    if (!confirm(`Hapus daftar "${list.name}"? Semua barang di dalamnya ikut terhapus.`)) return;
    try {
      await db.deleteList(list.id);
    } catch (e) {
      console.error(e);
      alert('Gagal menghapus daftar. 🛡️');
    }
  };

  return (
    <div className="pb-32 px-6 pt-10 max-w-md mx-auto text-zinc-900 bg-white min-h-screen">
      <div className="flex justify-between items-center mb-10">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Belanjaan 📝</h1>
          <p className="text-zinc-400 font-bold text-xs uppercase tracking-widest mt-1">Daftar Belanja Kamu</p>
        </div>
        <Button
          size="icon"
          onClick={() => (showCreate ? setShowCreate(false) : openCreate())}
          className="w-12 h-12 rounded-[1.25rem] bg-brand-yellow hover:bg-brand-yellow/90 shadow-[0_4px_0_0_#D4AF17]"
        >
          <Plus size={24} strokeWidth={3} />
        </Button>
      </div>

      {/* Create new list — auto-named, editable */}
      {showCreate && (
        <div className="bg-brand-blue/5 p-6 rounded-[2rem] border-2 border-brand-blue/10 mb-8 space-y-4 animate-in slide-in-from-top-4 duration-300">
          <p className="text-xs font-bold text-brand-blue uppercase tracking-widest ml-1 text-center">Daftar Baru</p>
          <Input
            autoFocus
            placeholder="Belanja..."
            className="bg-white"
            value={newName}
            onChange={e => setNewName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') void handleCreate(); }}
          />
          <Button className="w-full bg-brand-green shadow-[0_4px_0_0_#1DA86D]" onClick={handleCreate} disabled={!newName.trim() || isCreating}>
            {isCreating ? 'Membuat... ✨' : 'Buat Daftar ✅'}
          </Button>
        </div>
      )}

      {/* Pending shopping invitations — someone asked ME to shop. Tapping opens
          the list detail where the confirm dialog lives. */}
      {pendingInvites.length > 0 && (
        <div className="mb-8 space-y-3 animate-in slide-in-from-top-4 duration-300">
          <p className="text-xs font-bold text-brand-purple uppercase tracking-widest ml-1">Diminta Belanja 🤝</p>
          {pendingInvites.map(list => (
            <button
              key={list.id}
              onClick={() => navigate(`/list/${list.id}`)}
              className="w-full text-left bg-brand-purple/5 border-2 border-brand-purple/20 rounded-[1.5rem] p-5 flex items-center gap-4 active:scale-[0.99] transition-transform hover:border-brand-purple/40"
            >
              <div className="w-12 h-12 bg-brand-purple rounded-2xl flex items-center justify-center text-white shrink-0 animate-pulse">
                <UserCheck size={22} strokeWidth={2.5} />
              </div>
              <div className="flex-1 min-w-0">
                <span className="font-extrabold text-lg block leading-tight truncate">{list.name}</span>
                <span className="text-[11px] font-black uppercase tracking-wider text-brand-purple">Ketuk buat konfirmasi →</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* All other lists, newest first */}
      {otherLists.length === 0 ? (
        pendingInvites.length === 0 && (
          <div className="text-center py-16 px-8 bg-zinc-50 rounded-[3rem] border-2 border-dashed border-zinc-200">
            <div className="text-4xl mb-4">🛍️</div>
            <p className="font-extrabold text-zinc-400 mb-1">Belum ada daftar belanja</p>
            <p className="text-xs font-medium text-zinc-400">Tap tombol + buat bikin yang pertama!</p>
          </div>
        )
      ) : (
        <div className="space-y-4">
          {otherLists.map(list => {
            const badge = statusBadge(list);
            const isCreator = !!list.createdBy && list.createdBy === user.id;
            return (
              <div
                key={list.id}
                className="bg-white border-2 border-zinc-100 rounded-[1.5rem] flex items-center shadow-sm hover:border-brand-blue/30 hover:shadow-md transition-all overflow-hidden"
              >
                <button
                  onClick={() => navigate(`/list/${list.id}`)}
                  className="flex-1 min-w-0 text-left p-5 flex items-center gap-4 active:scale-[0.99] transition-transform"
                >
                  <div className="w-12 h-12 bg-brand-yellow/15 rounded-2xl flex items-center justify-center text-yellow-600 shrink-0">
                    <ShoppingBag size={20} strokeWidth={2.5} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="font-extrabold text-lg block leading-tight truncate">{list.name}</span>
                    <div className="flex items-center gap-2 mt-1">
                      <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-lg ${badge.className}`}>
                        {badge.label}
                      </span>
                      <span className="text-[11px] font-bold text-zinc-300">{formatListDate(list.createdAt)}</span>
                    </div>
                  </div>
                </button>
                {isCreator ? (
                  <button
                    onClick={() => void handleDelete(list)}
                    aria-label={`Hapus ${list.name}`}
                    className="self-stretch px-4 text-zinc-300 hover:text-red-500 hover:bg-red-50 transition-colors flex items-center shrink-0"
                  >
                    <Trash2 size={18} />
                  </button>
                ) : (
                  <div className="pr-5 pl-1 text-zinc-300 shrink-0">
                    <ChevronRight size={20} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
