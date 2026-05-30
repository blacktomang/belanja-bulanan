export interface Household {
  id: string;
  name: string;
  createdAt: number;
}

export type Role = 'sender' | 'shopper' | 'helper';

export interface User {
  id: string;
  displayName: string;
  householdId: string;
  role: Role;
}

export interface ShoppingList {
  id: string;
  householdId: string;
  name: string;
  status: 'draft' | 'active' | 'archived';
  createdAt: number;
  startedAt?: number;
  shopperId?: string;
  inviteToken?: string;
  createdBy?: string;
}

export type ItemStatus = 'pending' | 'bought' | 'substituted' | 'oos' | 'skipped';

export interface Item {
  id: string;
  listId: string;
  householdId: string;
  category: string;
  name: string;
  brand?: string;
  variant?: string;
  size?: string;
  quantity: string;
  notes?: string;
  referenceImageUrl?: string;
  status: ItemStatus;
  substitute?: {
    photoUrl: string;
    note: string;
    approvedBySender: boolean | null;
  };
}

export interface Message {
  id: string;
  householdId: string;
  senderUserId: string;
  body: string;
  createdAt: number;
}
