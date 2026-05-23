# Security Specification for Belanja Bulanan

## 1. Data Invariants
- A `User` can only join one `Household`.
- A `ShoppingList` belongs to a `Household`.
- An `Item` belongs to a `ShoppingList`.
- Only members of a `Household` can read/write lists, items, and messages for that household.
- `ShoppingList` draft status: only `Household` members can edit.
- `ShoppingList` active status: items are locked for editing/adding, only the `shopper` can update item statuses.

## 2. Dirty Dozen Payloads (Target: Permission Denied)
1. Unauthorized User tries to read a Household.
2. User tries to create a User profile for a different UID.
3. User tries to change their own role to 'admin' (if one existed) or spoof role.
4. User tries to read ShoppingList of another Household.
5. User tries to add an Item to a ShoppingList they don't have access to.
6. User tries to delete a ShoppingList they don't own.
7. Shopper tries to update Item quantity while trip is active (locked).
8. Sender tries to update Item status while trip is active (only shopper should).
9. User tries to inject a 1MB string into Item name.
10. User tries to join a trip with an invalid/expired token.
11. User tries to read chat messages of another household.
12. User tries to spoof `createdAt` timestamp (must use request.time).

## 3. Test Runner (Conceptual)
I will implement rules that handle these cases.
