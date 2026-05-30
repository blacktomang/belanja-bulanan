import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { db } from '../lib/db';
import { useList } from '../hooks/useList';
import { useItems } from '../hooks/useItems';
import { Item, User } from '../lib/types';
import { SwipeableItem } from '../components/SwipeableItem';
import { Button, Input } from '../components/ui';
import { Plus, Image as ImageIcon, X, Play, Share2, ChevronLeft, Pencil, Trash2, Check } from 'lucide-react';

export default function ListScreen({ user }: { user: User }) {
  const { id: listId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const list = useList(listId);
  const items = useItems(list?.id);

  const [showAdd, setShowAdd] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [newItemQty, setNewItemQty] = useState('1');
  const [showProblemModal, setShowProblemModal] = useState<Item | null>(null);
  const [showStartModal, setShowStartModal] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');

  // Derived from list.inviteToken — Realtime keeps it in sync after
  // startTrip / cancelTrip. No local state needed.
  const inviteLink = list?.inviteToken
    ? `${window.location.origin}/join/${list.inviteToken}`
    : '';

  // Detect "shopper just joined" via Realtime state transition. We track the
  // shopperId observed last render; when it goes from unset to set-by-someone-
  // else, the shopper just hit /join/<token>. The `initializedRef` guard skips
  // the alert on initial load (when the screen first sees an already-joined
  // trip — that's state, not news).
  const initializedRef = useRef(false);
  const lastShopperIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!list) return;
    const curr = list.shopperId;
    if (!initializedRef.current) {
      initializedRef.current = true;
      lastShopperIdRef.current = curr;
      return;
    }
    const prev = lastShopperIdRef.current;
    lastShopperIdRef.current = curr;
    if (!prev && curr && curr !== user.id) {
      alert('Hore! Si Belanja sudah bergabung. Trip dimulai sekarang! 🛒🚀');
    }
  }, [list, user.id]);

  const pendingItems = items.filter(i => i.status === 'pending');
  const completedItems = items.filter(i => i.status !== 'pending');
  const isTripActive = list?.status === 'active';
  const isWaitingForShopper = !!list?.inviteToken;

  const TRIP_MIN_ITEMS = 3;
  const canStartTrip = pendingItems.length >= TRIP_MIN_ITEMS;

  const onBought = (item: Item) => {
    if (!list) return;
    void db.updateItemStatus(item.id, 'bought');
  };

  const onProblem = (item: Item) => {
    setShowProblemModal(item);
  };

  const handleAddItem = () => {
    if (!newItemName || !list) return;
    db.addItem({
      listId: list.id,
      householdId: user.householdId,
      category: 'Umum',
      name: newItemName,
      quantity: newItemQty,
    });
    setNewItemName('');
    setNewItemQty('1');
    setShowAdd(false);
  };

  const handleStartTrip = async (isSelf: boolean) => {
    if (!list) return;
    const { inviteToken } = await db.startTrip(list.id, isSelf ? user.id : undefined);
    // Realtime push will update list.inviteToken; inviteLink derives from
    // that. Just close the modal regardless.
    setShowStartModal(false);
    void inviteToken;
  };

  const markProblem = (status: 'oos' | 'skipped') => {
    if (!showProblemModal || !list) return;
    void db.updateItemStatus(showProblemModal.id, status);
    setShowProblemModal(null);
  };

  // Rename + delete are creator-only (also enforced server-side).
  const isCreator = !!list?.createdBy && list.createdBy === user.id;

  const startEditingName = () => {
    if (!list) return;
    setNameDraft(list.name);
    setEditingName(true);
  };

  const saveName = async () => {
    if (!list) return;
    const next = nameDraft.trim();
    setEditingName(false);
    if (!next || next === list.name) return;
    try {
      await db.renameList(list.id, next);
    } catch (e) {
      console.error(e);
      alert('Gagal mengganti nama daftar. 🛡️');
    }
  };

  const handleDeleteList = async () => {
    if (!list) return;
    if (!confirm(`Hapus daftar "${list.name}"? Semua barang di dalamnya ikut terhapus.`)) return;
    try {
      await db.deleteList(list.id);
      navigate('/');
    } catch (e) {
      console.error(e);
      alert('Gagal menghapus daftar. 🛡️');
    }
  };

  // listId present but no row yet: either still loading or it doesn't exist.
  if (!list) {
    return (
      <div className="px-6 pt-10 max-w-md mx-auto text-zinc-900 bg-white min-h-screen">
        <button onClick={() => navigate('/')} className="flex items-center gap-1 text-zinc-400 font-bold text-sm mb-10 hover:text-zinc-600">
          <ChevronLeft size={18} /> Daftar
        </button>
        <div className="text-center py-24 text-zinc-300 font-bold animate-pulse">Memuat... ⏳</div>
      </div>
    );
  }

  return (
    <div className="pb-32 px-6 pt-10 max-w-md mx-auto text-zinc-900 bg-white min-h-screen">
      <button onClick={() => navigate('/')} className="flex items-center gap-1 text-zinc-400 font-bold text-sm mb-6 hover:text-zinc-600">
        <ChevronLeft size={18} /> Daftar
      </button>

      <div className="flex justify-between items-center mb-10 gap-3">
        <div className="min-w-0 flex-1">
          {editingName ? (
            <div className="flex items-center gap-2">
              <Input
                autoFocus
                value={nameDraft}
                onChange={e => setNameDraft(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') void saveName();
                  if (e.key === 'Escape') setEditingName(false);
                }}
                className="text-xl font-extrabold h-12"
              />
              <Button size="icon" onClick={saveName} className="w-12 h-12 shrink-0 bg-brand-green shadow-[0_4px_0_0_#1DA86D]">
                <Check size={22} strokeWidth={3} />
              </Button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <h1 className="text-3xl font-extrabold tracking-tight truncate">{list.name}</h1>
                {isCreator && (
                  <button onClick={startEditingName} aria-label="Ganti nama daftar" className="text-zinc-300 hover:text-brand-blue shrink-0 p-1">
                    <Pencil size={18} />
                  </button>
                )}
              </div>
              <p className="text-zinc-400 font-bold text-xs uppercase tracking-widest mt-1">
                {isTripActive ? 'Trip Sedang Berjalan 🚀' : 'Daftar Belanja'}
              </p>
            </>
          )}
        </div>
        {!editingName && (
          <div className="flex items-center gap-2 shrink-0">
            {isCreator && (
              <button onClick={() => void handleDeleteList()} aria-label="Hapus daftar" className="w-12 h-12 rounded-[1.25rem] flex items-center justify-center text-red-400 hover:text-red-500 hover:bg-red-50 transition-colors">
                <Trash2 size={20} />
              </button>
            )}
            {user.role === 'sender' && !isTripActive && (
              <Button size="icon" onClick={() => setShowAdd(!showAdd)} className="w-12 h-12 rounded-[1.25rem] bg-brand-yellow hover:bg-brand-yellow/90 shadow-[0_4px_0_0_#D4AF17]">
                <Plus size={24} strokeWidth={3} />
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Start Trip Logic for Senders */}
      {!isTripActive && !isWaitingForShopper && user.role === 'sender' && !inviteLink && (
        <div className="mb-8 space-y-2">
          <Button
            className={`w-full bg-brand-green h-16 text-lg ${canStartTrip ? 'shadow-[0_4px_0_0_#1DA86D]' : 'opacity-50 grayscale cursor-not-allowed bg-zinc-200 text-zinc-400 shadow-none'}`}
            onClick={() => setShowStartModal(true)}
            disabled={!canStartTrip}
          >
            <Play size={20} className="mr-2" fill="currentColor" /> Mulai Belanja
          </Button>
          {!canStartTrip && (
            <p className="text-[10px] text-zinc-400 font-bold text-center uppercase tracking-widest animate-pulse">
              Tambahin {TRIP_MIN_ITEMS - pendingItems.length} barang lagi buat bisa belanja! 🛒
            </p>
          )}
        </div>
      )}

      {/* Link Sharing UI */}
      {inviteLink && (
        <div className="bg-brand-blue/5 p-6 rounded-[2rem] border-2 border-brand-blue/10 mb-8 animate-in zoom-in-95 duration-300">
          <div className="flex items-center gap-3 mb-4">
            <Share2 className="text-brand-blue" size={24} />
            <p className="font-extrabold text-brand-blue">Bagikan Link Belanja</p>
          </div>
          <p className="text-xs font-medium text-zinc-500 mb-4 leading-relaxed">
            Kirim link ini ke Si Belanja. Link akan kadaluarsa otomatis setelah dipakai.
          </p>
          <div className="flex flex-col gap-3">
            <div className="flex gap-2">
              <Input readOnly value={inviteLink} className="bg-white text-[10px] h-10 flex-1" />
              <Button size="sm" onClick={() => {
                navigator.clipboard.writeText(inviteLink);
                alert('Link disalin! 📋');
              }} className="h-10 px-4">Salin</Button>
            </div>
            <a
              href={inviteLink}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-2 w-full py-3 bg-brand-blue text-white rounded-2xl font-bold text-xs shadow-sm hover:opacity-90 transition-opacity"
            >
              <Play size={14} fill="currentColor" /> Buka Link (Cek Sendiri)
            </a>
          </div>
        </div>
      )}

      {showAdd && !isTripActive && (
        <div className="bg-brand-blue/5 p-6 rounded-[2rem] border-2 border-brand-blue/10 mb-8 space-y-4 animate-in slide-in-from-top-4 duration-300">
          <p className="text-xs font-bold text-brand-blue uppercase tracking-widest ml-1 text-center">Tambah Barang Baru</p>
          <Input placeholder="Susu, Sabun, atau...?" className="bg-white" value={newItemName} onChange={e => setNewItemName(e.target.value)} />
          <div className="flex gap-4">
            <Input placeholder="Qty" className="w-24 bg-white text-center" value={newItemQty} onChange={e => setNewItemQty(e.target.value)} />
            <Button className="flex-1" onClick={handleAddItem}>Simpan ✅</Button>
          </div>
        </div>
      )}

      {isTripActive && (
        <div className="bg-brand-purple/5 p-5 rounded-[2rem] mb-8 border-2 border-brand-purple/10">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-2 h-8 bg-brand-purple rounded-full animate-pulse" />
            <p className="text-xs font-bold text-brand-purple uppercase tracking-widest">Daftar Terkunci Saat Belanja 🔒</p>
          </div>

          <div className="flex gap-3">
             {user.id === list.shopperId ? (
               <Button className="flex-1 bg-brand-green shadow-[0_4px_0_0_#1DA86D]" onClick={() => {
                 if(confirm("Semua sudah terlanjur dibeli? Trip akan diarsipkan.")) {
                   db.finishTrip(list.id);
                 }
               }}>Selesaikan Belanja 🏁</Button>
             ) : user.role === 'sender' ? (
               <Button variant="outline" className="flex-1 border-red-200 text-red-500 hover:bg-red-50" onClick={() => {
                 if(confirm("Mau batalkan trip ini? Daftar akan terbuka kembali.")) {
                   void db.cancelTrip(list.id);
                 }
               }}>Batalkan Trip 🛑</Button>
             ) : null}
          </div>
        </div>
      )}

      {isWaitingForShopper && user.role === 'sender' && (
        <div className="mb-8">
           <Button variant="outline" className="w-full border-red-200 text-red-500 hover:bg-red-50 h-14" onClick={() => {
             if(confirm("Batal cari shopper? Link yang sudah dikirim tidak akan bisa dipakai lagi.")) {
               void db.cancelTrip(list.id);
             }
           }}>
             <X size={18} className="mr-2" /> Batal Cari Shopper
           </Button>
        </div>
      )}

      {/* Item List */}
      <div className="mb-12">
        <div className="flex items-center gap-2 mb-6">
          <div className="w-2 h-6 bg-brand-blue rounded-full" />
          <h3 className="text-[13px] font-extrabold text-zinc-400 uppercase tracking-widest">Harus Dibeli ({pendingItems.length})</h3>
        </div>

        {pendingItems.map(item => (
          isTripActive && user.id === list.shopperId ? (
            <SwipeableItem key={item.id} item={item} onBought={onBought} onProblem={onProblem} />
          ) : (
            <div key={item.id} className="bg-white border-2 border-zinc-100 p-5 rounded-[1.5rem] mb-4 flex items-center justify-between group shadow-sm">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-zinc-50 rounded-2xl flex items-center justify-center text-zinc-300">
                  <ImageIcon size={20} />
                </div>
                <div>
                  <span className="font-extrabold text-lg block leading-tight">{item.name}</span>
                  <span className="text-brand-blue font-bold text-xs uppercase tracking-widest">Qty {item.quantity}</span>
                </div>
              </div>
              {isTripActive && (
                 <div className="text-[10px] bg-zinc-100 px-2 py-1 rounded-lg text-zinc-400 font-bold uppercase tracking-tighter">🔒 LOCKED</div>
              )}
            </div>
          )
        ))}
        {pendingItems.length === 0 && (
          <div className="text-center py-16 px-8 bg-zinc-50 rounded-[3rem] border-2 border-dashed border-zinc-200">
            <div className="text-4xl mb-4">{isTripActive ? '🥳' : '🛒'}</div>
            <p className="font-extrabold text-zinc-400">
              {isTripActive ? 'Mantap! Semua sudah kebeli!' : 'Belum ada barang. Tambahin yuk!'}
            </p>
          </div>
        )}
      </div>

      {/* Start Modal */}
      {showStartModal && (
        <div className="fixed inset-0 bg-brand-blue/20 backdrop-blur-md z-[100] flex items-end sm:items-center justify-center p-6">
          <div className="bg-white w-full max-w-sm rounded-[3rem] p-10 shadow-2xl animate-in slide-in-from-bottom-12 duration-300">
            <div className="text-center mb-10">
              <div className="inline-flex items-center justify-center w-16 h-16 bg-brand-green/10 rounded-3xl mb-4 text-brand-green">
                <Play size={32} strokeWidth={3} fill="currentColor" />
              </div>
              <h3 className="font-extrabold text-2xl tracking-tight mb-2">Mulai Belanja?</h3>
              <p className="text-sm font-medium text-zinc-400">Siapa yang mau belanja hari ini?</p>
            </div>

            <div className="space-y-4">
              <Button className="w-full justify-start p-6 text-left bg-brand-blue shadow-[0_4px_0_0_#2B76E0] h-auto" onClick={() => handleStartTrip(true)}>
                <div>
                  <div className="font-extrabold text-lg">Aku Sendiri 🧑‍🛒</div>
                  <div className="text-xs font-bold text-white/70 mt-0.5">Buka mode belanja sekarang</div>
                </div>
              </Button>
              <Button className="w-full justify-start p-6 text-left border-brand-purple bg-white hover:bg-brand-purple/5 text-brand-purple h-auto" variant="outline" onClick={() => handleStartTrip(false)}>
                <div>
                  <div className="font-extrabold text-lg">Minta Tolong Orang 🤝</div>
                  <div className="text-xs font-bold text-zinc-400 mt-0.5">Bagikan magic link ke shopper</div>
                </div>
              </Button>
            </div>

            <Button variant="ghost" className="w-full mt-8 text-zinc-400 font-bold" onClick={() => setShowStartModal(false)}>GA JADI</Button>
          </div>
        </div>
      )}

      {/* Completed Items Section */}
      {completedItems.length > 0 && (
        <div className="opacity-60 grayscale-[50%] mt-12">
          <div className="flex items-center gap-2 mb-6">
            <div className="w-2 h-6 bg-zinc-200 rounded-full" />
            <h3 className="text-[13px] font-extrabold text-zinc-300 uppercase tracking-widest">Sudah Selesai ({completedItems.length})</h3>
          </div>
          <div className="space-y-3">
            {completedItems.map(item => (
              <div key={item.id} className="flex justify-between items-center p-4 bg-zinc-50 rounded-2xl border-2 border-zinc-100">
                <span className={`font-bold text-zinc-400 ${item.status === 'bought' ? 'line-through' : ''}`}>
                  {item.name}
                </span>
                <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded-lg ${item.status === 'bought' ? 'bg-zinc-200 text-zinc-400' : 'bg-orange-100 text-orange-500'}`}>
                  {item.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Problem Modal */}
      {showProblemModal && (
        <div className="fixed inset-0 bg-brand-blue/20 backdrop-blur-md z-[100] flex items-end sm:items-center justify-center p-6">
          <div className="bg-white w-full max-w-sm rounded-[3rem] p-10 shadow-2xl animate-in slide-in-from-bottom-12 duration-300">
            <div className="text-center mb-8">
              <div className="inline-flex items-center justify-center w-16 h-16 bg-red-100 rounded-3xl mb-4">
                <X size={32} className="text-red-500" />
              </div>
              <h3 className="font-extrabold text-2xl tracking-tight mb-2">{showProblemModal.name}</h3>
              <p className="text-sm font-medium text-zinc-400">Aduh, ada masalah apa nih?</p>
            </div>

            <div className="space-y-4">
              <Button className="w-full justify-start p-6 text-left h-auto" variant="outline" onClick={() => markProblem('oos')}>
                <div>
                  <div className="font-extrabold text-lg text-zinc-900">Barang Kosong 🚫</div>
                  <div className="text-xs font-bold text-zinc-400 mt-0.5">Stoknya lagi abis nih</div>
                </div>
              </Button>
              <Button className="w-full justify-start p-6 text-left border-brand-yellow bg-white hover:bg-brand-yellow/5 h-auto" variant="outline" onClick={() => {
                alert('Sabar ya! Fitur foto pengganti segera hadir! ✨');
                setShowProblemModal(null);
              }}>
                <div>
                  <div className="font-extrabold text-lg text-brand-yellow">Cari Gantinya 🔄</div>
                  <div className="text-xs font-bold text-zinc-400 mt-0.5">Kirim foto pilihan lain</div>
                </div>
              </Button>
              <Button className="w-full justify-start p-6 text-left h-auto" variant="outline" onClick={() => markProblem('skipped')}>
                <div className="font-extrabold text-lg text-zinc-400">Lewati Dulu ⏭️</div>
              </Button>
            </div>

            <Button variant="ghost" className="w-full mt-6 text-zinc-400 font-bold" onClick={() => setShowProblemModal(null)}>GA JADI</Button>
          </div>
        </div>
      )}
    </div>
  );
}
