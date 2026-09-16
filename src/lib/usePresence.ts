"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabase } from "./supabase";
import type { Peer } from "./types";
import type { Identity } from "./identity";
import { parseLook } from "./look";

export interface PresenceState {
  activeThreadId: string | null;
  activeThreadTitle: string | null;
  activeGroupName: string | null;
  typing: boolean;
}

export interface PresenceApi {
  /** Roster for React UI. Changes only when someone joins, leaves, or switches thread. */
  peers: Peer[];
  /** Live positions for the render loop — mutated in place, never triggers a render. */
  peersRef: React.RefObject<Peer[]>;
  connected: boolean;
  move: (x: number, y: number) => void;
  /** Position broadcasts sent / received since mount, for the inspector. */
  stats: () => { sent: number; received: number };
}

/**
 * Two channels of information over one Realtime socket:
 *   presence  — who is here, and which thread they have open (low frequency)
 *   broadcast — avatar positions at ~16Hz (high frequency, never persisted)
 */
export function usePresence(
  roomId: string | null,
  me: Identity,
  state: PresenceState,
): PresenceApi {
  const [peers, setPeers] = useState<Peer[]>([]);
  const [connected, setConnected] = useState(false);
  const peersRef = useRef<Peer[]>([]);
  const chanRef = useRef<RealtimeChannel | null>(null);
  // Positions only go out over the socket once the channel has joined.
  // Before that, send() silently falls back to one HTTP request per call.
  const joinedRef = useRef(false);
  const posRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  // Floor tiles in the HQ; the lounge is where people arrive.
  const selfPos = useRef({ x: 5, y: 12 });
  const sentRef = useRef(0);
  const receivedRef = useRef(0);
  const stateRef = useRef(state);

  useEffect(() => void (stateRef.current = state), [state]);

  useEffect(() => {
    if (!roomId) return;
    const sb = getSupabase();
    const channel = sb.channel(`room-live-${roomId}`, {
      config: { presence: { key: me.id } },
    });

    const rebuild = () => {
      const raw = channel.presenceState<Record<string, unknown>>();
      const list: Peer[] = [];
      for (const entries of Object.values(raw)) {
        const e = (entries as unknown as Record<string, unknown>[])[0];
        if (!e || typeof e.id !== "string") continue;
        const pos = posRef.current.get(e.id);
        list.push({
          id: e.id as string,
          name: (e.name as string) ?? "Someone",
          accent: (e.accent as Peer["accent"]) ?? "violet",
          look: parseLook(e.look) ?? undefined,
          x: pos?.x ?? (e.x as number) ?? 5,
          y: pos?.y ?? (e.y as number) ?? 12,
          activeThreadId: (e.activeThreadId as string | null) ?? null,
          activeThreadTitle: (e.activeThreadTitle as string | null) ?? null,
          activeGroupName: (e.activeGroupName as string | null) ?? null,
          typing: Boolean(e.typing),
          at: Date.now(),
        });
      }
      peersRef.current = list;
      setPeers(list);
    };

    channel
      .on("presence", { event: "sync" }, rebuild)
      .on("presence", { event: "join" }, rebuild)
      .on("presence", { event: "leave" }, rebuild)
      .on("broadcast", { event: "pos" }, ({ payload }) => {
        const p = payload as { id: string; x: number; y: number };
        if (!p?.id || p.id === me.id) return;
        receivedRef.current++;
        posRef.current.set(p.id, { x: p.x, y: p.y });
        // Mutate in place: the canvas reads this every frame, React does not.
        const peer = peersRef.current.find((q) => q.id === p.id);
        if (peer) {
          peer.x = p.x;
          peer.y = p.y;
        }
      })
      .subscribe(async (s) => {
        if (s === "SUBSCRIBED") {
          joinedRef.current = true;
          setConnected(true);
          await channel.track({
            id: me.id,
            name: me.name,
            accent: me.accent,
            look: me.look,
            x: selfPos.current.x,
            y: selfPos.current.y,
            ...stateRef.current,
          });
        } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED") {
          joinedRef.current = false;
          setConnected(false);
        }
      });

    chanRef.current = channel;
    return () => {
      joinedRef.current = false;
      setConnected(false);
      chanRef.current = null;
      sb.removeChannel(channel);
    };
    // Look re-tracks below without tearing the socket down.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, me.id, me.name, me.accent]);

  // Re-track when identity or the thread being read changes, so teammates see
  // "they're in this thread" without any extra plumbing.
  useEffect(() => {
    const ch = chanRef.current;
    if (!ch || !connected) return;
    void ch.track({
      id: me.id,
      name: me.name,
      accent: me.accent,
      look: me.look,
      x: selfPos.current.x,
      y: selfPos.current.y,
      ...stateRef.current,
    });
    // Depends on the primitive fields only: `state` is a fresh object each
    // render, and including it would re-track on every render.
  }, [
    connected,
    me.id,
    me.name,
    me.accent,
    me.look,
    state.activeThreadId,
    state.activeThreadTitle,
    state.activeGroupName,
    state.typing,
  ]);

  const move = useCallback(
    (x: number, y: number) => {
      selfPos.current = { x, y };
      const ch = chanRef.current;
      if (!ch || !joinedRef.current) return;
      sentRef.current++;
      void ch.send({ type: "broadcast", event: "pos", payload: { id: me.id, x, y } });
    },
    [me.id],
  );

  const stats = useCallback(() => ({ sent: sentRef.current, received: receivedRef.current }), []);

  return { peers, peersRef, connected, move, stats };
}
