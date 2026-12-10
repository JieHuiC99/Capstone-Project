/**
 * Supabase Realtime broadcast as the live-room signal channel (ADR-031). Only "changed" and
 * "typing" are sent; messages themselves are always fetched from Django (lib/live-socket.ts).
 */
import type { RealtimeChannel } from "@supabase/supabase-js";

import type { Signal, Transport } from "./live-socket";
import { supabase } from "./supabase";

const EVENT = "signal";

export function supabaseTransport(): Transport {
  const channels = new Map<string, RealtimeChannel>();
  return {
    subscribe(name, onSignal, onOpen) {
      const channel = supabase.channel(name, { config: { broadcast: { self: false, ack: false } } });
      channel.on("broadcast", { event: EVENT }, ({ payload }) => {
        const s = (payload as { s?: Signal } | undefined)?.s;
        if (s === "changed" || s === "typing") onSignal(s);
      });
      channel.subscribe((status) => onOpen(status === "SUBSCRIBED"));
      channels.set(name, channel);
      return () => {
        channels.delete(name);
        void supabase.removeChannel(channel);
      };
    },
    broadcast(name, s) {
      void channels.get(name)?.send({ type: "broadcast", event: EVENT, payload: { s } });
    },
  };
}
