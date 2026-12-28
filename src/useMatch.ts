import { groupMode, connectGroup } from "./telegram";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getAvatars,
  listenMatchRevisions,
  matchRoute,
  requestGame,
  requestRematch,
} from "../network.js";
import { fresh, fromServer, isDone, type Match, type Move } from "./match";

type Profiles = {
  clocks?: number[];
  self?: string;
  opponent?: string;
  self_username?: string;
  opponent_username?: string;
};
export type Command =
  "status" | "cancel" | "roll" | "leave" | "move" | "offer" | "decline";
export function useMatch(
  online: boolean,
  back: () => void,
  assignedId?: string,
) {
  const [game, setGame] = useState(fresh);
  const [profiles, setProfiles] = useState<Profiles>({});
  const [warning, warn] = useState("");
  const [busy, lock] = useState(false);
  const [rematch, offer] = useState("");
  const callback = useRef(back);
  useEffect(() => {
    callback.current = back;
  }, [back]);
  const send = useRef<(command: Command, move?: Move) => void>(() => {});
  const act = useCallback(
    (command: Command, move?: Move) => send.current(command, move),
    [],
  );
  useEffect(() => {
    if (!online) return;
    if (groupMode) return connectGroup(setGame, setProfiles, warn, lock, send);
    let alive = true,
      active = false,
      cancel = false,
      connected = false,
      pending = false,
      closed = false;
    let current: Match | undefined,
      subscription: ReturnType<typeof listenMatchRevisions> | undefined;
    let timer: number;
    function schedule(delay: number) {
      window.clearTimeout(timer);
      if (alive && !closed && !document.hidden)
        timer = window.setTimeout(() => void request("status"), delay);
    }
    function refresh() {
      if (active) pending = true;
      else schedule(0);
    }
    function visibility() {
      if (document.hidden) {
        subscription?.pause();
        window.clearTimeout(timer);
      } else {
        subscription?.resume();
        refresh();
      }
    }
    function accept(next: Match) {
      const prev = current;
      current = fromServer(next, prev);
      const id = current.id;
      if (
        current.phase === "left" &&
        !current.winner &&
        (prev?.phase === "waiting" || !prev)
      ) {
        closed = true;
        callback.current();
        return;
      }
      if (!prev || prev.id !== id) {
        subscription?.close();
        subscription = listenMatchRevisions(
          id,
          (revision: number) => {
            if (current?.id === id && (!revision || revision > current.version))
              refresh();
          },
          (joined: boolean) => {
            connected = joined;
            if (joined) refresh();
          },
        );
        offer("");
        setProfiles({});
      }
      if (
        current.phase !== "waiting" &&
        (!prev || prev.id !== id || prev.phase === "waiting")
      ) {
        void getAvatars(id)
          .then((p: Profiles) => {
            if (alive && current?.id === id) setProfiles(p);
          })
          .catch(() => {});
      }
      if (isDone(current)) {
        subscription?.close();
        if (assignedId || current.tournament_id) closed = true;
      }
      setGame(current);
    }
    async function request(command: Command, step?: Move) {
      if (!alive || closed) return;
      if (active) {
        if (command === "status") {
          pending = true;
          return;
        }
        if (command === "cancel") {
          cancel = true;
          return;
        }
        // User input while a background read is pending is retried only
        // against the same authoritative revision.
        const version = current?.version;
        const id = current?.id;
        if (!queued)
          queued = () => {
            if (current?.id === id && current?.version === version)
              void request(command, step);
          };
        return;
      }
      active = true;
      window.clearTimeout(timer);
      if (command !== "status") lock(true);
      let failed = false;
      try {
        if (!current) {
          if (cancel) {
            closed = true;
            callback.current();
            return;
          }
          const route = assignedId
            ? { game_id: assignedId }
            : await matchRoute();

          if (!alive) return;
          const state = route?.game_id
            ? await requestGame("arrive", { game_id: route.game_id })
            : await requestGame("join");
          if (!alive) {
            if (state.phase === "waiting")
              void requestGame("cancel", { game_id: state.id }).catch(() => {});
            return;
          }
          accept(state);
        } else if (isDone(current)) {
          const result = await requestRematch(
            current.id,
            command === "offer"
              ? "offer"
              : command === "decline"
                ? "decline"
                : "status",
          );
          if (!alive) return;
          if (result.state === "matched" && result.id) {
            const next = await requestGame("status", { game_id: result.id });
            if (alive) accept(next);
          } else if (command === "decline") {
            closed = true;
            callback.current();
          } else if (result.state === "open")
            offer(
              result.self
                ? "در انتظار پاسخ حریف"
                : result.opponent
                  ? "حریف درخواست بازی مجدد دارد"
                  : "",
            );
          else {
            offer("فرصت بازی مجدد پایان یافت");
            closed = true;
          }
        } else {
          const { id, version } = current;
          const args =
            command === "status" || command === "cancel"
              ? { game_id: id }
              : {
                  game_id: id,
                  revision: version,
                  ...(step
                    ? {
                        source_point: step.from,
                        target_point: step.to,
                        die: step.d,
                      }
                    : {}),
                };
          const next = await requestGame(
            command === "status" && current.tournament_waiting
              ? "arrive"
              : command,
            args,
          );
          if (!alive) return;
          // Ranked matchmaking can redirect a waiting ticket to the
          // opponent's game. Only follow the server's status response.
          if (
            next.id !== id &&
            !(
              command === "status" &&
              current.phase === "waiting" &&
              !current.tournament_waiting &&
              !current.tournament_id &&
              (next.phase === "roll" || next.phase === "move")
            )
          )
            throw Error("Unexpected game");
          accept(next);
        }
        if (alive) warn("");
      } catch {
        failed = true;
        if (alive) warn("ارتباط با سرور برقرار نشد. تلاش دوباره…");
      } finally {
        active = false;
        if (alive && !closed) {
          lock(false);
          if (cancel && current?.phase === "waiting" && !failed) {
            cancel = false;
            void request("cancel");
          } else {
            const waiting = current?.phase === "waiting";
            const delay = failed
              ? 2400
              : pending
                ? 0
                : !current ||
                    current.tournament_waiting ||
                    waiting ||
                    isDone(current) ||
                    !connected
                  ? 1600
                  : 9000;
            pending = false;
            schedule(delay);
            const resume = queued;
            queued = undefined;
            if (!failed) resume?.();
          }
        } else if (alive) lock(false);
      }
    }
    let queued: (() => void) | undefined;
    send.current = (cmd, step) => {
      if (closed || (cmd === "cancel" && !current && !active)) {
        closed = true;
        callback.current();
        return;
      }
      if (cmd === "cancel" && !current) {
        cancel = true;
        return;
      }
      void request(cmd, step);
    };
    schedule(0);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      alive = false;
      if (current?.phase === "waiting")
        void requestGame("cancel", { game_id: current.id }).catch(() => {});
      subscription?.close();
      window.clearTimeout(timer);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [online, assignedId]);
  return { game, setGame, busy, warning, rematch, profiles, act };
}
