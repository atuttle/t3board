import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { XIcon } from "lucide-react";
import { useEffect, useEffectEvent, type ReactNode } from "react";

import { toastManager } from "~/components/ui/toast";
import { SidebarInset } from "~/components/ui/sidebar";
import { useThreadActions } from "~/hooks/useThreadActions";
import { useThreadRouteRef } from "~/hooks/useThreadRouteTarget";
import { registerSettleAndAdvance, registerSnoozeAndAdvance } from "~/settleAndAdvance";

import { Board } from "./Board";
import { BoardErrorBoundary } from "./BoardErrorBoundary";
import { isBoardCloseCardEscape, isBoardCloseCardShortcut } from "./constants";
import { rememberCard } from "./lastCard";
import { QuotaMeters } from "./QuotaMeters";
import "./board.css";

/**
 * Wraps upstream's `ThreadRouteView` (passed as `children`) in a floating card over the board.
 * Closing (X, the shadow, Ctrl+Opt+Shift+Cmd+W or Shift+Esc) goes to `/`, the board, where the same
 * shortcuts reopen the last card shown. Plain Esc is
 * deliberately not bound. If the frame itself crashes, the thread view renders the stock way, full window.
 */
export function BoardCardFrame({ children }: { readonly children: ReactNode }) {
  // Not a React key: upstream keeps one unkeyed ChatView across threads. A crash falls back to
  // the full-window view only until the next navigation.
  const pathname = useLocation({ select: (location) => location.pathname });
  const navigate = useNavigate();
  // Always to `/`, the board: never back through history, which could land on another thread.
  // Out here, not in CardFrame, so it also works when the frame has crashed to the stock view.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the close-card shortcut listens only while a card is open
  useEffect(() => {
    const onChord = (event: KeyboardEvent) => {
      if (!isBoardCloseCardShortcut(event)) return;
      event.preventDefault();
      event.stopPropagation();
      void navigate({ to: "/" });
    };
    // Bubble phase, last in line: a menu, dialog, the terminal or upstream's browser page (whose
    // way out is Shift+Esc) uses the key first; only an unused Shift+Esc closes the card.
    const onEscape = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !isBoardCloseCardEscape(event)) return;
      event.preventDefault();
      void navigate({ to: "/" });
    };
    // Capture phase: the chord works while the composer or terminal has focus. It types nothing.
    window.addEventListener("keydown", onChord, true);
    window.addEventListener("keydown", onEscape);
    return () => {
      window.removeEventListener("keydown", onChord, true);
      window.removeEventListener("keydown", onEscape);
    };
  }, [navigate]);

  // Settling or snoozing the open thread (Cmd+Shift+S, the thread menu) closes the card instead of
  // advancing to the next thread, which is what upstream's sidebar would do. Upstream asks
  // whoever registered last; the frame registers after the sidebar, so this wins while a card is
  // open. Unregistering leaves nobody, and upstream then parks in place, which is right on `/`.
  const routeRef = useThreadRouteRef();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- saves the shown thread to browser storage so the board can reopen it
  useEffect(() => {
    if (routeRef !== null) rememberCard(routeRef);
  }, [routeRef]);
  const { settleThread, snoozeThread } = useThreadActions();
  const park = useEffectEvent(
    (threadRef: ScopedThreadRef, action: "settle" | "snooze", snoozedUntil = "") => {
      if (routeRef !== null && scopedThreadKey(routeRef) === scopedThreadKey(threadRef)) {
        void navigate({ to: "/" });
      }
      const done =
        action === "settle" ? settleThread(threadRef) : snoozeThread(threadRef, snoozedUntil);
      void done.then((result) => {
        if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
          console.error(`[t3board] could not ${action} thread`, squashAtomCommandFailure(result));
          toastManager.add({ type: "error", title: `Couldn't ${action} thread` });
        }
      });
    },
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers the card's park handlers in upstream's module-level settle/snooze-and-advance registry
  useEffect(() => {
    const unregisterSettle = registerSettleAndAdvance((threadRef) => park(threadRef, "settle"));
    const unregisterSnooze = registerSnoozeAndAdvance((threadRef, choice) =>
      park(threadRef, "snooze", choice.snoozedUntil),
    );
    return () => {
      unregisterSettle();
      unregisterSnooze();
    };
  }, []);
  return (
    <BoardErrorBoundary name="Card frame" fallback={children} resetKey={pathname}>
      <CardFrame>{children}</CardFrame>
    </BoardErrorBoundary>
  );
}

function CardFrame({ children }: { readonly children: ReactNode }) {
  const navigate = useNavigate();
  const close = () => {
    void navigate({ to: "/" });
  };
  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none" data-t3board-frame="">
      {/* The board stays visible behind the card but can't be clicked or focused. */}
      <div className="absolute inset-0" inert aria-hidden="true">
        <BoardErrorBoundary name="Board (behind card)" fallback={null}>
          <Board interactive={false} />
        </BoardErrorBoundary>
      </div>
      {/* Electron hit-tests the board's drag region under this regardless of z-index, so the
          shadow (and the X) must opt out, as upstream's AppRouteModal does. */}
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm surface-grain [-webkit-app-region:no-drag]"
        aria-hidden="true"
        onClick={close}
      />
      {/* No transform/filter here: the thread view's menus and drawers position against the window.
          The card starts below upstream's topbar strip, where the traffic lights sit; the X sits
          in that strip, level with them. */}
      <div
        data-t3board-card=""
        className="absolute inset-x-6 top-(--workspace-topbar-height) bottom-6 flex overflow-hidden rounded-xl border border-border bg-background shadow-2xl"
      >
        {children}
      </div>
      {/* The rail's usage bars are behind the shadow, so they show again here, on their side, centered
          between the traffic lights (16px in, about 52px wide) and the X (right-6, size-7). */}
      <div className="pointer-events-none absolute top-0 right-[calc(1.5rem+1.75rem+0.75rem)] left-[calc(16px+52px+0.75rem)] z-10 flex h-(--workspace-topbar-height) items-center justify-center *:pointer-events-auto">
        <BoardErrorBoundary name="Usage bars" fallback={null}>
          <QuotaMeters layout="strip" />
        </BoardErrorBoundary>
      </div>
      <button
        type="button"
        aria-label="Close thread"
        className="absolute top-[calc(var(--workspace-topbar-height)/2)] right-6 z-10 flex size-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white/90 [-webkit-app-region:no-drag] hover:bg-white/25 hover:text-white"
        onClick={close}
      >
        <XIcon className="size-4" />
      </button>
    </SidebarInset>
  );
}
