import { supabase } from './supabase';
import { Household, ShoppingList, Item, Message, ItemStatus } from './types';
import { v4 as uuidv4 } from 'uuid';

// ---------------------------------------------------------------------------
// Stateless data access. Caching + reactivity live in React hooks (useAuth,
// useLists, useList, useItems, useMessages) — not here.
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
// itemFromRow and messageFromRow are exported because Realtime payloads in the
// hooks (`postgres_changes`) deliver raw rows that need conversion.
// ---------------------------------------------------------------------------

type Row = Record<string, any>;

function householdToRow(h: Household): Row {
  return { id: h.id, name: h.name, created_at: h.createdAt };
}

function listFromRow(r: Row): ShoppingList {
  return {
    id: r.id,
    householdId: r.household_id,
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
    household_id: l.householdId,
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
    householdId: r.household_id,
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
    household_id: i.householdId,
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

export function messageFromRow(r: Row): Message {
  return {
    id: r.id,
    householdId: r.household_id,
    senderUserId: r.sender_user_id,
    body: r.body,
    createdAt: r.created_at,
  };
}
function messageToRow(m: Message): Row {
  return {
    id: m.id,
    household_id: m.householdId,
    sender_user_id: m.senderUserId,
    body: m.body,
    created_at: m.createdAt,
  };
}

// ---------------------------------------------------------------------------
// Public db API — async queries + mutations only. No state, no events.
// ---------------------------------------------------------------------------

export const db = {
  // --- HOUSEHOLDS ---
  async createHousehold(name: string): Promise<Household> {
    const householdId = uuidv4();
    const hh: Household = { id: householdId, name, createdAt: Date.now() };
    const { error } = await supabase.from('households').insert(householdToRow(hh));
    if (error) handleDbError(error, OperationType.WRITE, `households/${householdId}`);
    return hh;
  },

  // --- LISTS ---
  // Every list the household owns, newest first. The home screen renders these
  // and lets the user open one or create a new one.
  async fetchLists(householdId: string): Promise<ShoppingList[]> {
    const { data, error } = await supabase
      .from('lists')
      .select('*')
      .eq('household_id', householdId)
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

  async createList(householdId: string, name: string, createdBy: string): Promise<ShoppingList> {
    const listId = uuidv4();
    const newList: ShoppingList = {
      id: listId,
      householdId,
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

  // --- ITEMS ---
  async fetchItems(listId: string): Promise<Item[]> {
    const { data, error } = await supabase
      .from('items')
      .select('*')
      .eq('list_id', listId);
    if (error) handleDbError(error, OperationType.LIST, 'items');
    return (data ?? []).map(itemFromRow);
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

  // --- MESSAGES ---
  async fetchMessages(householdId: string): Promise<Message[]> {
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .eq('household_id', householdId)
      .order('created_at', { ascending: true });
    if (error) handleDbError(error, OperationType.LIST, 'messages');
    return (data ?? []).map(messageFromRow);
  },

  async addMessage(householdId: string, senderUserId: string, body: string): Promise<Message> {
    const messageId = uuidv4();
    const msg: Message = { id: messageId, householdId, senderUserId, body, createdAt: Date.now() };
    const { error } = await supabase.from('messages').insert(messageToRow(msg));
    if (error) handleDbError(error, OperationType.WRITE, `messages/${messageId}`);
    return msg;
  },
};
