import { useEffect, type ReactNode } from "react";

import { SidebarInset, useSidebar } from "~/components/ui/sidebar";
import { useAllEnvironmentShellsBootstrapped, useProjects } from "~/state/entities";

import { Board } from "./Board";
import { BoardErrorBoundary } from "./BoardErrorBoundary";
import { STORAGE_KEYS } from "./constants";
import "./board.css";

/**
 * The home screen (`/`). `stock` is upstream's own home screen, shown if the board crashes.
 */
export function BoardHome({ stock }: { readonly stock: ReactNode }) {
  return (
    <BoardErrorBoundary name="Board" fallback={stock}>
      <BoardOrWelcome stock={stock} />
    </BoardErrorBoundary>
  );
}

/** With no projects at all, upstream's home screen shows its welcome; keep that. */
function BoardOrWelcome({ stock }: { readonly stock: ReactNode }) {
  const projects = useProjects();
  const bootstrapped = useAllEnvironmentShellsBootstrapped();
  if (bootstrapped && projects.every((project) => project.archivedAt != null)) return stock;
  return (
    <SidebarInset role="main" className="h-dvh min-h-0 overflow-hidden overscroll-y-none">
      <SidebarClosedByDefault />
      <Board interactive />
    </SidebarInset>
  );
}

/**
 * The board wants T3's sidebar closed. Upstream remembers the sidebar's open state, so closing it
 * once on the board's first run is enough; after that Cmd+B and the rail decide, as usual.
 */
function SidebarClosedByDefault() {
  const { setOpen } = useSidebar();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- one-time default: closes the sidebar on the board's first run, then upstream's own persistence takes over
  useEffect(() => {
    try {
      if (window.localStorage.getItem(STORAGE_KEYS.sidebarDefaultApplied) !== null) return;
      window.localStorage.setItem(STORAGE_KEYS.sidebarDefaultApplied, "1");
    } catch {
      return;
    }
    setOpen(false);
  }, [setOpen]);
  return null;
}
