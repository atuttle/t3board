import { useAtomValue } from "@effect/atom-react";
import {
  PROVIDER_DISPLAY_NAMES,
  type EnvironmentId,
  type ServerProviderUsageWindow,
} from "@t3tools/contracts";
import {
  collectLimitAccounts,
  elapsedShare,
  type LimitAccount,
  type LimitPresentations,
} from "@t3tools/shared/usageLimits";
import type { ServerSettings } from "@t3tools/contracts";
import { formatResetsIn } from "@t3tools/shared/usageLimitsCopy";
import { useNavigate } from "@tanstack/react-router";

import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { barColor } from "~/components/usage/UsageLimits";
import { usePrimarySettings } from "~/hooks/useSettings";
import {
  deriveProviderInstanceEntries,
  normalizeProviderAccentColor,
  resolveProviderInstanceInitials,
} from "~/providerInstances";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { environmentPresentations } from "~/state/presentation";

import { useMinuteClock } from "./useBoardData";

const OVER_PACE_COLOR = "#e5484d";

interface Bar {
  readonly title: string;
  readonly window: ServerProviderUsageWindow | null;
}

/**
 * One pair of bars per subscription account, above the update button: 5-hour on the left,
 * weekly on the right. An account with neither (a monthly-only plan) shows what it reports. Usage fills from the bottom; the white line is how far through the
 * window we are. Usage above the line is red; unused room below it is a tint of the account color.
 */
export function QuotaRail() {
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  const now = useMinuteClock();
  const navigate = useNavigate();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const instanceSettings = usePrimarySettings((settings) => settings.providerInstances);
  // An account set up on several machines is merged into one, named after the machine read
  // first; reading this one first makes that this machine's instance.
  const accounts = collectLimitAccounts(primaryFirst(presentations, primaryEnvironmentId)).flatMap(
    (account) => {
      const bars = accountBars(account);
      return bars.length > 0 ? [{ account, bars }] : [];
    },
  );
  if (accounts.length === 0) return null;
  return (
    <ul aria-label="Subscription usage" className="flex w-8 flex-col items-center gap-2">
      {accounts.map(({ account, bars }) => {
        const instance = accountInstance(
          account,
          presentations,
          primaryEnvironmentId === null ? null : { primaryEnvironmentId, instanceSettings },
        );
        const color =
          normalizeProviderAccentColor(
            instance ? instance.entry.accentColor : account.accentColor,
          ) ?? barColor(account.driver);
        const name = instance?.entry.displayName ?? accountName(account);
        const initials = instance
          ? resolveProviderInstanceInitials(instance.entry, instance.siblings)
          : name.charAt(0).toUpperCase();
        return (
          <li key={account.key}>
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label={`${name} usage`}
                    className="flex w-8 flex-col items-center gap-1 rounded-md py-1.5 outline-hidden hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                    onClick={() => void navigate({ to: "/usage" })}
                  />
                }
              >
                <span className="flex gap-1">
                  {bars.map((bar) => (
                    <QuotaBar key={bar.title} window={bar.window} color={color} now={now} />
                  ))}
                </span>
                <span aria-hidden className="text-2xs leading-none font-semibold" style={{ color }}>
                  {initials}
                </span>
              </TooltipTrigger>
              <TooltipPopup side="right">
                <div className="flex flex-col gap-1 py-0.5">
                  <div className="font-medium">{name}</div>
                  {bars.map((bar) => (
                    <WindowLine key={bar.title} title={bar.title} window={bar.window} now={now} />
                  ))}
                </div>
              </TooltipPopup>
            </Tooltip>
          </li>
        );
      })}
    </ul>
  );
}

function QuotaBar({
  window,
  color,
  now,
}: {
  readonly window: ServerProviderUsageWindow | null;
  readonly color: string;
  readonly now: number;
}) {
  if (window === null) {
    return <span className="h-16 w-2.5 rounded-xs border border-dashed border-border" />;
  }
  const used = clamp(window.usedPercent);
  const elapsed = elapsedPercent(window, now);
  const solidTop = elapsed === null ? used : Math.min(used, elapsed);
  return (
    <span className="relative h-16 w-2.5 overflow-hidden rounded-xs bg-muted">
      <Segment from={0} to={solidTop} color={color} />
      {elapsed !== null && used > elapsed ? (
        <Segment from={elapsed} to={used} color={OVER_PACE_COLOR} />
      ) : null}
      {elapsed !== null && elapsed > used ? (
        <Segment
          from={used}
          to={elapsed}
          color={`color-mix(in oklab, ${color} 35%, transparent)`}
        />
      ) : null}
      {elapsed !== null ? (
        <span
          className="absolute inset-x-0 h-0.5 -translate-y-1/2 bg-foreground"
          style={{ bottom: `${elapsed}%` }}
        />
      ) : null}
    </span>
  );
}

function Segment({
  from,
  to,
  color,
}: {
  readonly from: number;
  readonly to: number;
  readonly color: string;
}) {
  if (to <= from) return null;
  return (
    <span
      className="absolute inset-x-0"
      style={{ bottom: `${from}%`, height: `${to - from}%`, background: color }}
    />
  );
}

function WindowLine({
  title,
  window,
  now,
}: {
  readonly title: string;
  readonly window: ServerProviderUsageWindow | null;
  readonly now: number;
}) {
  if (window === null) {
    return <div className="text-muted-foreground">{title}: not reported</div>;
  }
  const used = Math.round(clamp(window.usedPercent));
  const elapsed = elapsedPercent(window, now);
  const resets = formatResetsIn(window, now);
  const pace =
    elapsed === null
      ? null
      : used > elapsed
        ? `${Math.round(used - elapsed)} pts ahead of pace`
        : `${Math.round(elapsed - used)} pts to spare`;
  return (
    <div>
      <span className="font-medium">{title}:</span> {used}% used
      {elapsed === null ? "" : `, ${Math.round(elapsed)}% through`}
      {pace ? <span className="text-muted-foreground"> · {pace}</span> : null}
      {resets ? <span className="text-muted-foreground"> · {resets}</span> : null}
    </div>
  );
}

/** 5-hour and weekly when the account has either; otherwise its first two windows, whatever they are. */
function accountBars(account: LimitAccount): readonly Bar[] {
  const { windows } = account.limits;
  const session = windows.find((window) => window.kind === "session") ?? null;
  const weekly = windows.find((window) => window.kind === "weekly") ?? null;
  if (session || weekly) {
    return [
      { title: "5-hour", window: session },
      { title: "Weekly", window: weekly },
    ];
  }
  return windows.slice(0, 2).map((window) => ({ title: window.label, window }));
}

/**
 * The provider instance behind a native account, for its name, color and badge initials. On this
 * machine those come from Settings → Providers, read live, because the provider's own report can
 * lag an edit. Siblings get the same treatment so initials match the Settings badges.
 */
function accountInstance(
  account: LimitAccount,
  presentations: LimitPresentations,
  local: {
    readonly primaryEnvironmentId: EnvironmentId;
    readonly instanceSettings: ServerSettings["providerInstances"];
  } | null,
) {
  // A provider's own account is keyed `<environment>:<instance>` after the first machine that
  // reported it, which is also first in `environments`. Accounts from a usage hub have neither.
  const environmentId = account.environments[0]?.environmentId;
  const prefix = `${environmentId}:`;
  if (environmentId === undefined || !account.key.startsWith(prefix)) return null;
  const instanceId = account.key.slice(prefix.length);
  const reported = deriveProviderInstanceEntries(
    presentations.get(environmentId)?.serverConfig?.providers ?? [],
  );
  const saved = local?.primaryEnvironmentId === environmentId ? local.instanceSettings : null;
  const siblings = saved
    ? reported.map((entry) => {
        const config = saved[entry.instanceId];
        return {
          ...entry,
          displayName: config?.displayName?.trim() || entry.displayName,
          accentColor: normalizeProviderAccentColor(config?.accentColor),
        };
      })
    : reported;
  const entry = siblings.find((candidate) => candidate.instanceId === instanceId);
  return entry ? { environmentId, entry, siblings } : null;
}

function primaryFirst(
  presentations: LimitPresentations,
  primaryEnvironmentId: EnvironmentId | null,
): LimitPresentations {
  const primary =
    primaryEnvironmentId === null ? undefined : presentations.get(primaryEnvironmentId);
  if (primaryEnvironmentId === null || primary === undefined) return presentations;
  return new Map([
    [primaryEnvironmentId, primary],
    ...[...presentations].filter(([id]) => id !== primaryEnvironmentId),
  ]);
}

function accountName(account: LimitAccount): string {
  return (
    account.displayName ??
    account.email ??
    PROVIDER_DISPLAY_NAMES[account.driver] ??
    String(account.driver)
  );
}

function elapsedPercent(window: ServerProviderUsageWindow, now: number): number | null {
  const share = elapsedShare(window, now);
  return share === null ? null : share * 100;
}

function clamp(percent: number): number {
  return Math.max(0, Math.min(100, percent));
}
