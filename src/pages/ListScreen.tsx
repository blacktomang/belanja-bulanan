import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { db } from '../lib/db';
import { useList } from '../hooks/useList';
import { useItems } from '../hooks/useItems';
import { Item, User } from '../lib/types';
import { SwipeableItem } from '../components/SwipeableItem';
import { ConfirmInviteDialog } from '../components/ConfirmInviteDialog';
import { Button, Input } from '../components/ui';
import { Plus, Image as ImageIcon, X, Play, Share2, ChevronLeft, Pencil, Check, Users, ChevronRight } from 'lucide-react';

export default function ListScreen({ user }: { user: User }) {
  const { id: listId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const list = useList(listId);
  const items = useItems(list?.id);

  const [showAdd, setShowAdd] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [newItemVariant, setNewItemVariant] = useState('');
  const [newItemQty, setNewItemQty] = useState('1');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState('');
  const [addingItem, setAddingItem] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showProblemModal, setShowProblemModal] = useState<Item | null>(null);
  const [showStartModal, setShowStartModal] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');

  // "Pick from past shoppers" sub-flow inside the start modal.
  const [pickingShopper, setPickingShopper] = useState(false);
  const [pastShoppers, setPastShoppers] = useState<{ id: string; displayName: string }[]>([]);
  const [loadingShoppers, setLoadingShoppers] = useState(false);

  // The invited-shopper confirm dialog can be dismissed locally ("Lihat Dulu")
  // so the shopper can browse before deciding.
  const [confirmDismissed, setConfirmDismissed] = useState(false);

  // Derived from list.inviteToken — Realtime keeps it in sync after
  // startTrip / cancelTrip. No local state needed.
  const inviteLink = list?.inviteToken
    ? `${window.location.origin}/join/${list.inviteToken}`
    : '';

  // Detect "the trip just went live" via Realtime state transition. We track
  // the status observed last render; when it crosses into 'active' with a
  // shopper who isn't me, someone accepted — whether by claiming the magic
  // link or confirming a direct invite. The `initializedRef` guard skips the
  // alert on initial load (an already-active trip is state, not news).
  const initializedRef = useRef(false);
  const lastStatusRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!list) return;
    const curr = list.status;
    if (!initializedRef.current) {
      initializedRef.current = true;
      lastStatusRef.current = curr;
      return;
    }
    const prev = lastStatusRef.current;
    lastStatusRef.current = curr;
    if (prev !== 'active' && curr === 'active' && list.shopperId && list.shopperId !== user.id) {
      alert('Hore! Si Belanja sudah bergabung. Trip dimulai sekarang! 🛒🚀');
    }
  }, [list, user.id]);

  const pendingItems = items.filter(i => i.status === 'pending');
  const completedItems = items.filter(i => i.status !== 'pending');
  const isTripActive = list?.status === 'active';
  const isWaitingForShopper = !!list?.inviteToken;
  // Creator's view: a draft with an assigned shopper (no token) waiting on them.
  const isWaitingForConfirm =
    !!list && list.status === 'draft' && !!list.shopperId && !list.inviteToken && list.shopperId !== user.id;

  const TRIP_MIN_ITEMS = 3;
  const canStartTrip = pendingItems.length >= TRIP_MIN_ITEMS;

  const onBought = (item: Item) => {
    if (!list) return;
    void db.updateItemStatus(item.id, 'bought');
  };

  const onProblem = (item: Item) => {
    setShowProblemModal(item);
  };

  const pickImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const clearImage = () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(null);
    setImagePreview('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleAddItem = async () => {
    if (!newItemName || !list || addingItem) return;
    setAddingItem(true);
    try {
      const referenceImageUrl = imageFile ? await db.uploadItemImage(imageFile, list.id, user.id) : undefined;
      await db.addItem({
        listId: list.id,
        category: 'Umum',
        name: newItemName,
        variant: newItemVariant || undefined,
        quantity: newItemQty,
        referenceImageUrl,
      });
      // Keep the form open so the user can add several items in a row; reset
      // the fields and refocus the name input for the next one.
      setNewItemName('');
      setNewItemVariant('');
      setNewItemQty('1');
      clearImage();
      nameInputRef.current?.focus();
    } catch (e) {
      console.error(e);
      alert('Gagal menambah barang. Coba lagi ya! 🛡️');
    } finally {
      setAddingItem(false);
    }
  };

  const handleStartTrip = async (isSelf: boolean) => {
    if (!list) return;
    const { inviteToken } = await db.startTrip(list.id, isSelf ? user.id : undefined);
    // Realtime push will update list.inviteToken; inviteLink derives from
    // that. Just close the modal regardless.
    closeStartModal();
    void inviteToken;
  };

  const closeStartModal = () => {
    setShowStartModal(false);
    setPickingShopper(false);
  };

  // "Pick from past shoppers": load the candidate pool, then show the picker.
  const openShopperPicker = async () => {
    setLoadingShoppers(true);
    try {
      const people = await db.fetchPastShoppers(user.id);
      setPastShoppers(people);
      setPickingShopper(true);
    } catch (e) {
      console.error(e);
      alert('Gagal memuat shopper. Coba lagi ya! 🛡️');
    } finally {
      setLoadingShoppers(false);
    }
  };

  // Assign a known person directly — the list stays draft as a pending invite
  // until they confirm (Realtime delivers it to them).
  const handleAssignShopper = async (shopperId: string) => {
    if (!list) return;
    try {
      await db.assignShopper(list.id, shopperId);
      closeStartModal();
    } catch (e) {
      console.error(e);
      alert('Gagal mengirim undangan belanja. 🛡️');
    }
  };

  // I'm the invited shopper on a pending (assigned, not-yet-confirmed) list.
  const isPendingShopperForMe =
    !!list && list.status === 'draft' && !!list.shopperId && list.shopperId === user.id && !list.inviteToken;

  const handleConfirmInvite = async () => {
    if (!list) return;
    try {
      await db.confirmTrip(list.id);
    } catch (e) {
      console.error(e);
      alert('Gagal memulai trip. 🛡️');
    }
  };

  const handleDeclineInvite = async () => {
    if (!list) return;
    try {
      await db.declineTrip(list.id);
      navigate('/');
    } catch (e) {
      console.error(e);
      alert('Gagal menolak undangan. 🛡️');
    }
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
        {isCreator && !isTripActive && (
          <Button size="icon" onClick={() => setShowAdd(!showAdd)} className="w-12 h-12 rounded-[1.25rem] bg-brand-yellow hover:bg-brand-yellow/90 shadow-[0_4px_0_0_#D4AF17]">
            <Plus size={24} strokeWidth={3} />
          </Button>
        )}
      </div>

      {/* Start Trip — only the list creator delegates / starts shopping */}
      {isCreator && !isTripActive && !isWaitingForShopper && !isWaitingForConfirm && (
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
            Scan QR atau kirim link ini ke Si Belanja. Akan kadaluarsa otomatis setelah dipakai.
          </p>
          <div className="flex justify-center mb-4">
            <div className="bg-white p-4 rounded-2xl border-2 border-brand-blue/10 shadow-sm">
              <QRCodeSVG value={inviteLink} size={180} level="M" />
            </div>
          </div>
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
          <Input
            ref={nameInputRef}
            autoFocus
            placeholder="Susu, Sabun, atau...?"
            className="bg-white"
            value={newItemName}
            onChange={e => setNewItemName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') void handleAddItem(); }}
          />
          <Input
            placeholder="Varian / merek (opsional)"
            className="bg-white"
            value={newItemVariant}
            onChange={e => setNewItemVariant(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') void handleAddItem(); }}
          />

          {/* Reference photo — hidden native input triggered by the tile below */}
          <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={pickImage} />
          {imagePreview ? (
            <div className="relative w-full h-40 rounded-2xl overflow-hidden border-2 border-brand-blue/10">
              <img src={imagePreview} alt="Pratinjau" className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={clearImage}
                aria-label="Hapus foto"
                className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80"
              >
                <X size={16} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full h-20 rounded-2xl border-2 border-dashed border-brand-blue/30 bg-white text-brand-blue flex flex-col items-center justify-center gap-1 hover:bg-brand-blue/5 transition-colors"
            >
              <ImageIcon size={22} />
              <span className="text-xs font-bold">Tambah Foto (opsional)</span>
            </button>
          )}

          <div className="flex gap-4">
            <Input placeholder="Qty" className="w-24 bg-white text-center" value={newItemQty} onChange={e => setNewItemQty(e.target.value)} />
            <Button className="flex-1" onClick={() => void handleAddItem()} disabled={!newItemName || addingItem}>
              {addingItem ? 'Menyimpan... ✨' : 'Simpan ✅'}
            </Button>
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
             ) : (
               <Button variant="outline" className="flex-1 border-red-200 text-red-500 hover:bg-red-50" onClick={() => {
                 if(confirm("Mau batalkan trip ini? Daftar akan terbuka kembali.")) {
                   void db.cancelTrip(list.id);
                 }
               }}>Batalkan Trip 🛑</Button>
             )}
          </div>
        </div>
      )}

      {isWaitingForShopper && (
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

      {/* Creator assigned a shopper directly — waiting on their confirmation. */}
      {isWaitingForConfirm && (
        <div className="mb-8">
          <div className="bg-brand-blue/5 p-5 rounded-[2rem] border-2 border-brand-blue/10 mb-3 flex items-center gap-3">
            <div className="w-2 h-8 bg-brand-blue rounded-full animate-pulse" />
            <p className="text-xs font-bold text-brand-blue uppercase tracking-widest">Menunggu Konfirmasi Shopper ⏳</p>
          </div>
          <Button variant="outline" className="w-full border-red-200 text-red-500 hover:bg-red-50 h-14" onClick={() => {
            if(confirm("Batalkan undangan ke shopper ini?")) {
              void db.cancelTrip(list.id);
            }
          }}>
            <X size={18} className="mr-2" /> Batalkan Undangan
          </Button>
        </div>
      )}

      {/* Invited shopper dismissed the dialog to browse — give them a way back. */}
      {isPendingShopperForMe && confirmDismissed && (
        <div className="mb-8 flex gap-3">
          <Button className="flex-1 bg-brand-green shadow-[0_4px_0_0_#1DA86D] h-14" onClick={() => void handleConfirmInvite()}>
            Terima Belanja 🚀
          </Button>
          <Button variant="outline" className="flex-1 border-red-200 text-red-500 hover:bg-red-50 h-14" onClick={() => void handleDeclineInvite()}>
            Tolak 🛑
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
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-12 bg-zinc-50 rounded-2xl flex items-center justify-center text-zinc-300 overflow-hidden shrink-0">
                  {item.referenceImageUrl ? (
                    <img src={item.referenceImageUrl} alt={item.name} className="w-full h-full object-cover" />
                  ) : (
                    <ImageIcon size={20} />
                  )}
                </div>
                <div className="min-w-0">
                  <span className="font-extrabold text-lg block leading-tight truncate">{item.name}</span>
                  {item.variant && (
                    <span className="text-zinc-400 font-bold text-xs block leading-tight truncate">{item.variant}</span>
                  )}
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
            {pickingShopper ? (
              <>
                <div className="text-center mb-8">
                  <div className="inline-flex items-center justify-center w-16 h-16 bg-brand-purple/10 rounded-3xl mb-4 text-brand-purple">
                    <Users size={32} strokeWidth={3} />
                  </div>
                  <h3 className="font-extrabold text-2xl tracking-tight mb-2">Pilih Shopper</h3>
                  <p className="text-sm font-medium text-zinc-400">Yang pernah bantu belanja kamu</p>
                </div>

                {pastShoppers.length === 0 ? (
                  <div className="text-center py-10 px-4 bg-zinc-50 rounded-[2rem] border-2 border-dashed border-zinc-200">
                    <div className="text-3xl mb-3">🫥</div>
                    <p className="font-extrabold text-zinc-400 text-sm">Belum ada shopper sebelumnya</p>
                    <p className="text-xs font-medium text-zinc-400 mt-1">Pakai magic link buat ngajak orang baru ya!</p>
                  </div>
                ) : (
                  <div className="space-y-3 max-h-72 overflow-y-auto">
                    {pastShoppers.map(person => (
                      <button
                        key={person.id}
                        onClick={() => void handleAssignShopper(person.id)}
                        className="w-full text-left bg-white border-2 border-zinc-100 hover:border-brand-purple/40 rounded-2xl p-4 flex items-center gap-3 active:scale-[0.99] transition-all"
                      >
                        <div className="w-10 h-10 bg-brand-purple/10 rounded-xl flex items-center justify-center text-brand-purple font-extrabold shrink-0">
                          {person.displayName.charAt(0).toUpperCase()}
                        </div>
                        <span className="font-extrabold flex-1 min-w-0 truncate">{person.displayName}</span>
                        <ChevronRight size={18} className="text-zinc-300 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}

                <Button variant="ghost" className="w-full mt-8 text-zinc-400 font-bold" onClick={() => setPickingShopper(false)}>← Kembali</Button>
              </>
            ) : (
              <>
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
                  <Button className="w-full justify-start p-6 text-left border-brand-purple bg-white hover:bg-brand-purple/5 text-brand-purple h-auto" variant="outline" disabled={loadingShoppers} onClick={() => void openShopperPicker()}>
                    <div>
                      <div className="font-extrabold text-lg">{loadingShoppers ? 'Memuat... ✨' : 'Pilih Shopper Sebelumnya 👥'}</div>
                      <div className="text-xs font-bold text-zinc-400 mt-0.5">Ajak orang yang pernah bantu</div>
                    </div>
                  </Button>
                  <Button className="w-full justify-start p-6 text-left border-brand-purple bg-white hover:bg-brand-purple/5 text-brand-purple h-auto" variant="outline" onClick={() => handleStartTrip(false)}>
                    <div>
                      <div className="font-extrabold text-lg">Minta Tolong Orang 🤝</div>
                      <div className="text-xs font-bold text-zinc-400 mt-0.5">Bagikan link / QR ke shopper</div>
                    </div>
                  </Button>
                </div>

                <Button variant="ghost" className="w-full mt-8 text-zinc-400 font-bold" onClick={closeStartModal}>GA JADI</Button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Invited shopper: confirm/decline dialog (dismissable to browse first) */}
      {isPendingShopperForMe && !confirmDismissed && (
        <ConfirmInviteDialog
          listName={list.name}
          onConfirm={() => void handleConfirmInvite()}
          onDecline={() => void handleDeclineInvite()}
          onDismiss={() => setConfirmDismissed(true)}
        />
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
