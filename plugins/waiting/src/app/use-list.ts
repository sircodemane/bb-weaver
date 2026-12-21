import { useRealtime, useRealtimeConnectionState, useRpc } from "@get-bb/plugin-sdk/app";
import { useEffect, useRef, useState } from "react";
import { LIST_CHANNEL } from "../channel.js";
import type { Item } from "../item.js";
import type { rpcContract } from "../rpc.js";

/**
 * Gives the items to the views (design/interaction-list.md, "The app part").
 * It reads the items with the RPC `items` when it mounts, and again after a
 * reconnect: bb does not keep a signal that it sent while the window was
 * disconnected. Between these, it takes each list from the realtime channel.
 *
 * Returns `null` until the first list arrives.
 */
export function useList(): Item[] | null {
  const rpc = useRpc<typeof rpcContract>();
  const connection = useRealtimeConnectionState();
  const [items, setItems] = useState<Item[] | null>(null);
  // Goes up at each list from the channel. A read that started before a
  // newer list arrived does not replace it.
  const version = useRef(0);
  const rpcRef = useRef(rpc);
  rpcRef.current = rpc;

  useRealtime(LIST_CHANNEL, (payload) => {
    if (!Array.isArray(payload)) return;
    version.current += 1;
    setItems(payload as Item[]);
  });

  // The read at the mount, and a read at each return to "connected".
  const wasDisconnected = useRef(false);
  const [reads, setReads] = useState(0);
  useEffect(() => {
    if (connection !== "connected") {
      wasDisconnected.current = true;
      return;
    }
    if (!wasDisconnected.current) return;
    wasDisconnected.current = false;
    setReads((count) => count + 1);
  }, [connection]);

  useEffect(() => {
    let cancelled = false;
    const started = version.current;
    rpcRef.current.call("items").then(
      (result) => {
        if (!cancelled && version.current === started) setItems(result);
      },
      // The list keeps what it has. The next list from the channel, or the
      // next reconnect, brings the items.
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [reads]);

  return items;
}
