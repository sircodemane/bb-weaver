/**
 * The one realtime channel of the list. The server part publishes the full
 * list of items on it at each change, and `useList()` in the app part reads
 * it (design/interaction-list.md, "The other adapters" and "The app part").
 */
export const LIST_CHANNEL = "items";
