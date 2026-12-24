// HealthProvider: MANUAL, CONTEXTUAL sync only (2026-12-24).
// NEVER sync automatically: no sync on app open, on return to
// foreground, on an interval/timer, in the background, on a schedule,
// or when an activity finishes. The ONLY trigger is an explicit user
// tap on that card's Sync / Attach button. This saves phone battery -
// do not re-add auto-refresh of any kind.
// Never bulk-sync all metrics. Each card syncs only its own metric:
//   syncSteps(date)        -> step_count for that date (today+yesterday max)
//   syncWeight()           -> latest body_mass only, <=30-day lookback
//   syncActivityHr(activity, hrAvg, hrMax)
//                          -> workout/HR only when the user taps Attach
//                             on ONE finished run/walk/cycling activity
// Rules: manual entries never overwritten (manual steps and manual HR are
// kept); per-metric last-sync cache, skip if fresh (<15 min) unless
// forced; in-place card update only - never renderAll()/reload on sync
// completion (preserve tab/scroll/form). Activities never write steps:
// cycling is not steps and walk/run steps must not double-count.
// Claude/browser copies have no host hooks and use manual entry instead.
// Long lookbacks (e.g. 180d) make coverage incomplete and trigger huge
// device backfills - that was the sync failure mode. Keep ranges tiny.
export const HEALTH_SYNC_MANUAL_ONLY = true;
export const SYNC_FRESH_MS = 15 * 60 * 1000;
export const WEIGHT_LOOKBACK_DAYS = 30;
export function isFresh(lastSyncAt, now = Date.now()) {
  return !!lastSyncAt && now - lastSyncAt < SYNC_FRESH_MS;
}
export function createHealthService(ctx) {
  const lastSync = { steps: 0, weight: 0, activityHr: 0, runHr: 0 };
  async function guarded(kind, force, fn) {
    if (!force && isFresh(lastSync[kind])) return { skipped: "fresh", kind };
    const result = await fn();
    if (result && result.applied !== false) lastSync[kind] = Date.now();
    return result;
  }
  function installHostHooks() {
    if (typeof window === "undefined") return;
    window.__trackerSyncWeight = (date, weightKg, force) =>
      guarded("weight", force, async () => {
        const r = ctx.bodyTracker.applyHealthWeight(date, weightKg);
        if (r.applied) { await ctx.persist(); ctx.renderWeightCard?.(); }
        return r;
      });
    window.__trackerApplyHealthWeight = window.__trackerSyncWeight;
    window.__trackerSyncSteps = (date, steps, force) =>
      guarded("steps", force, async () => {
        const r = ctx.applyHealthSteps ? ctx.applyHealthSteps(date, steps)
          : { applied: false, reason: "no-steps-handler" };
        if (r.applied) { await ctx.persist(); ctx.renderStepsCard?.(); }
        return r;
      });
    // Muse host pushes Apple Health HR for one finished activity (any of
    // run/walk/cycling) ONLY in response to the user's explicit Attach
    // tap; __trackerSyncRunHr is the legacy name. The host may instead
    // answer window.__trackerFetchActivityHr(activityWithoutRoute) on
    // that same tap - never on finish/open/foreground. That hook is
    // provided BY the host, never defined here.
    window.__trackerSyncActivityHr = (activityOrId, hrAvgBpm, hrMaxBpm, force) =>
      guarded("activityHr", force, async () => {
        const r = ctx.runTracker?.applyHealthActivityHr
          ? ctx.runTracker.applyHealthActivityHr(activityOrId, hrAvgBpm, hrMaxBpm)
          : { applied: false, reason: "no-activity-hr-handler" };
        if (r.applied) await ctx.persist();
        return r;
      });
    window.__trackerSyncRunHr = window.__trackerSyncActivityHr;
    window.__trackerHealthLastSync = () => ({ ...lastSync });
  }
  return { installHostHooks, isFresh };
}
