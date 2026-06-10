import { supabase } from './supabase';
import { ShoppingList, Item, ItemStatus } from './types';
import { v4 as uuidv4 } from 'uuid';

// ---------------------------------------------------------------------------
// Stateless data access. Caching + reactivity live in React hooks (useAuth,
// useLists, useList, useItems) — not here.
// ---------------------------------------------------------------------------

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
  DELETE = 'delete',
}

interface DbErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
}

function handleDbError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: DbErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
  };
  console.error('Supabase Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// ---------------------------------------------------------------------------
// snake_case <-> camelCase row mappers
// itemFromRow is exported because Realtime payloads in the hooks
// (`postgres_changes`) deliver raw rows that need conversion.
// ---------------------------------------------------------------------------

type Row = Record<string, any>;

function listFromRow(r: Row): ShoppingList {
  return {
    id: r.id,
    name: r.name ?? 'Belanja',
    status: r.status,
    createdAt: r.created_at,
    startedAt: r.started_at ?? undefined,
    shopperId: r.shopper_id ?? undefined,
    inviteToken: r.invite_token ?? undefined,
    createdBy: r.created_by ?? undefined,
  };
}
function listToRow(l: ShoppingList): Row {
  return {
    id: l.id,
    name: l.name,
    status: l.status,
    created_at: l.createdAt,
    started_at: l.startedAt ?? null,
    shopper_id: l.shopperId ?? null,
    invite_token: l.inviteToken ?? null,
    created_by: l.createdBy ?? null,
  };
}

export function itemFromRow(r: Row): Item {
  return {
    id: r.id,
    listId: r.list_id,
    category: r.category,
    name: r.name,
    brand: r.brand ?? undefined,
    variant: r.variant ?? undefined,
    size: r.size ?? undefined,
    quantity: r.quantity,
    notes: r.notes ?? undefined,
    referenceImageUrl: r.reference_image_url ?? undefined,
    status: r.status,
    substitute: r.substitute ?? undefined,
  };
}
function itemToRow(i: Item): Row {
  return {
    id: i.id,
    list_id: i.listId,
    category: i.category,
    name: i.name,
    brand: i.brand ?? null,
    variant: i.variant ?? null,
    size: i.size ?? null,
    quantity: i.quantity,
    notes: i.notes ?? null,
    reference_image_url: i.referenceImageUrl ?? null,
    status: i.status,
    substitute: i.substitute ?? null,
  };
}

// item-images is a private bucket, so referenceImageUrl as fetched holds the
// storage PATH. Swap each in place for a short-lived signed URL the <img> can
// load. Minting a signed URL is itself gated by the bucket's SELECT policy
// (creator or shopper), so paths the caller can't access resolve to undefined.
const SIGNED_URL_TTL_SECONDS = 60 * 60; // 1 hour; refreshed on every refetch.

async function signItemImages(items: Item[]): Promise<void> {
  const paths = items
    .map(i => i.referenceImageUrl)
    .filter((p): p is string => !!p);
  if (paths.length === 0) return;

  const { data, error } = await supabase.storage
    .from('item-images')
    .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
  if (error) {
    // Don't fail the whole fetch over images; just drop them.
    for (const it of items) it.referenceImageUrl = undefined;
    return;
  }

  const signed = new Map((data ?? []).map(d => [d.path, d.signedUrl ?? undefined]));
  for (const it of items) {
    if (it.referenceImageUrl) it.referenceImageUrl = signed.get(it.referenceImageUrl) ?? undefined;
  }
}

// ---------------------------------------------------------------------------
// Public db API — async queries + mutations only. No state, no events.
// ---------------------------------------------------------------------------

export const db = {
  // --- LISTS ---
  // Every list the user is involved in (created OR shopping for), newest first.
  // The home screen renders these and lets the user open one or create a new one.
  async fetchLists(userId: string): Promise<ShoppingList[]> {
    const { data, error } = await supabase
      .from('lists')
      .select('*')
      .or(`created_by.eq.${userId},shopper_id.eq.${userId}`)
      .order('created_at', { ascending: false });
    if (error) handleDbError(error, OperationType.LIST, 'lists');
    return (data ?? []).map(listFromRow);
  },

  async fetchList(listId: string): Promise<ShoppingList | null> {
    const { data, error } = await supabase
      .from('lists')
      .select('*')
      .eq('id', listId)
      .maybeSingle();
    if (error) handleDbError(error, OperationType.GET, `lists/${listId}`);
    return data ? listFromRow(data) : null;
  },

  async createList(name: string, createdBy: string): Promise<ShoppingList> {
    const listId = uuidv4();
    const newList: ShoppingList = {
      id: listId,
      name,
      status: 'draft',
      createdAt: Date.now(),
      createdBy,
    };
    const { error } = await supabase.from('lists').insert(listToRow(newList));
    if (error) handleDbError(error, OperationType.WRITE, `lists/${listId}`);
    return newList;
  },

  // Rename + delete are creator-only — enforced server-side by the
  // lists_restrict_update_cols trigger (rename) and lists_delete_creator RLS
  // policy (delete). The UI also gates these to the creator.
  async renameList(listId: string, name: string) {
    const { error } = await supabase
      .from('lists')
      .update({ name })
      .eq('id', listId);
    if (error) handleDbError(error, OperationType.UPDATE, `lists/${listId}`);
  },

  async deleteList(listId: string) {
    const { error } = await supabase
      .from('lists')
      .delete()
      .eq('id', listId);
    if (error) handleDbError(error, OperationType.DELETE, `lists/${listId}`);
  },

  async startTrip(listId: string, shopperId?: string): Promise<{ inviteToken?: string }> {
    const isSelf = !!shopperId;
    const inviteToken = isSelf ? null : uuidv4().slice(0, 8);
    const { error } = await supabase
      .from('lists')
      .update({
        status: isSelf ? 'active' : 'draft',
        shopper_id: shopperId ?? null,
        started_at: Date.now(),
        invite_token: inviteToken,
      })
      .eq('id', listId);
    if (error) handleDbError(error, OperationType.UPDATE, `lists/${listId}`);
    return { inviteToken: inviteToken ?? undefined };
  },

  async joinTrip(inviteToken: string, userId: string): Promise<ShoppingList | null> {
    const { data: found, error: lookupErr } = await supabase
      .from('lists')
      .select('*')
      .eq('invite_token', inviteToken)
      .maybeSingle();
    if (lookupErr) handleDbError(lookupErr, OperationType.GET, 'joinTrip');
    if (!found) return null;

    const { error: updateErr } = await supabase
      .from('lists')
      .update({ status: 'active', shopper_id: userId, invite_token: null })
      .eq('id', found.id);
    if (updateErr) handleDbError(updateErr, OperationType.UPDATE, `lists/${found.id}`);

    return {
      ...listFromRow(found),
      status: 'active',
      shopperId: userId,
      inviteToken: undefined,
    };
  },

  async finishTrip(listId: string) {
    const { error } = await supabase
      .from('lists')
      .update({ status: 'archived' })
      .eq('id', listId);
    if (error) handleDbError(error, OperationType.UPDATE, `lists/${listId}`);
  },

  async cancelTrip(listId: string) {
    const { error } = await supabase
      .from('lists')
      .update({
        status: 'draft',
        shopper_id: null,
        invite_token: null,
        started_at: null,
      })
      .eq('id', listId);
    if (error) handleDbError(error, OperationType.UPDATE, `lists/${listId}`);
  },

  // --- DIRECT SHOPPER DELEGATION ---
  // The creator assigns a known person (e.g. a past shopper) directly. The list
  // stays 'draft' as a *pending invitation* (shopper_id set, no token); the
  // shopper sees it via Realtime and confirms/declines.
  async assignShopper(listId: string, shopperId: string) {
    const { error } = await supabase
      .from('lists')
      .update({ shopper_id: shopperId, started_at: Date.now(), invite_token: null, status: 'draft' })
      .eq('id', listId);
    if (error) handleDbError(error, OperationType.UPDATE, `lists/${listId}`);
  },

  // The invited shopper accepts: the trip goes active.
  async confirmTrip(listId: string) {
    const { error } = await supabase
      .from('lists')
      .update({ status: 'active' })
      .eq('id', listId);
    if (error) handleDbError(error, OperationType.UPDATE, `lists/${listId}`);
  },

  // The invited shopper declines: clear themselves so the creator can reassign.
  // Nulling shopper_id removes the shopper's own row visibility, so a direct
  // UPDATE fails the SELECT policy — this goes through a security-definer RPC.
  async declineTrip(listId: string) {
    const { error } = await supabase.rpc('decline_trip', { p_list_id: listId });
    if (error) handleDbError(error, OperationType.UPDATE, `lists/${listId}`);
  },

  // People who have shopped the user's lists before — the candidate pool for
  // the "pick from past shoppers" flow. Two-step: distinct shopper ids from my
  // lists, then their profiles (visible via the users_select / shares_list_with
  // RLS policy).
  async fetchPastShoppers(userId: string): Promise<{ id: string; displayName: string }[]> {
    const { data, error } = await supabase
      .from('lists')
      .select('shopper_id')
      .eq('created_by', userId)
      .not('shopper_id', 'is', null);
    if (error) handleDbError(error, OperationType.LIST, 'pastShoppers');
    const ids = [...new Set((data ?? []).map(r => r.shopper_id as string).filter(id => id !== userId))];
    if (ids.length === 0) return [];
    const { data: people, error: peopleErr } = await supabase
      .from('users')
      .select('id, display_name')
      .in('id', ids);
    if (peopleErr) handleDbError(peopleErr, OperationType.LIST, 'pastShoppers/users');
    return (people ?? []).map(p => ({ id: p.id, displayName: p.display_name }));
  },

  // --- ITEMS ---
  async fetchItems(listId: string): Promise<Item[]> {
    const { data, error } = await supabase
      .from('items')
      .select('*')
      .eq('list_id', listId);
    if (error) handleDbError(error, OperationType.LIST, 'items');
    const items = (data ?? []).map(itemFromRow);
    await signItemImages(items);
    return items;
  },

  // Upload a reference photo to the private item-images bucket and return its
  // STORAGE PATH (stored on the item as referenceImageUrl). The path encodes
  // <creatorUid>/<listId>/... so the storage RLS policies can authorize reads
  // (creator or shopper) and writes (creator only). Display URLs are minted as
  // short-lived signed URLs in fetchItems.
  async uploadItemImage(file: File, listId: string, userId: string): Promise<string> {
    const ext = file.name.includes('.') ? file.name.split('.').pop() : 'jpg';
    const path = `${userId}/${listId}/${uuidv4()}.${ext}`;
    const { error } = await supabase.storage
      .from('item-images')
      .upload(path, file, { contentType: file.type || undefined });
    if (error) handleDbError(error, OperationType.WRITE, `item-images/${path}`);
    return path;
  },

  async addItem(itemData: Omit<Item, 'id' | 'status'>): Promise<Item> {
    const itemId = uuidv4();
    const it: Item = { ...itemData, id: itemId, status: 'pending' };
    const { error } = await supabase.from('items').insert(itemToRow(it));
    if (error) handleDbError(error, OperationType.WRITE, `items/${itemId}`);
    return it;
  },

  async updateItemStatus(itemId: string, status: ItemStatus, substituteDetails?: unknown) {
    const { error } = await supabase
      .from('items')
      .update({ status, substitute: substituteDetails ?? null })
      .eq('id', itemId);
    if (error) handleDbError(error, OperationType.UPDATE, `items/${itemId}`);
  },

  // --- PUSH SUBSCRIPTIONS (Web Push / VAPID) ---
  // Upsert on endpoint: the browser may hand back the same endpoint across
  // sign-ins, and re-subscribing must not 409 on the unique constraint.
  async savePushSubscription(sub: {
    userId: string;
    endpoint: string;
    p256dh: string;
    auth: string;
  }) {
    const { error } = await supabase
      .from('push_subscriptions')
      .upsert(
        {
          id: uuidv4(),
          user_id: sub.userId,
          endpoint: sub.endpoint,
          p256dh: sub.p256dh,
          auth: sub.auth,
          created_at: Date.now(),
        },
        { onConflict: 'endpoint' },
      );
    if (error) handleDbError(error, OperationType.WRITE, 'push_subscriptions');
  },

  async deletePushSubscription(endpoint: string) {
    const { error } = await supabase
      .from('push_subscriptions')
      .delete()
      .eq('endpoint', endpoint);
    if (error) handleDbError(error, OperationType.DELETE, 'push_subscriptions');
  },
};
