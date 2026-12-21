// HealthProvider: CONTEXTUAL sync only (2026-12-21).
// Never bulk-sync all metrics. Each card syncs only its own metric:
//   syncSteps(date)  -> step_count for that date (today+yesterday max)
//   syncWeight()     -> latest body_mass only, <=30-day lookback
//   syncRunHr(run)   -> workout/HR only when attaching to a finished run
// Rules: manual entries never overwritten; per-metric last-sync cache,
// skip if fresh (<15 min) unless forced; in-place card update only -
// never renderAll()/reload on sync completion (preserve tab/scroll/form).
// Long lookbacks (e.g. 180d) make coverage incomplete and trigger huge
// device backfills - that was the sync failure mode. Keep ranges tiny.
export const SYNC_FRESH_MS = 15 * 60 * 1000;
export const WEIGHT_LOOKBACK_DAYS = 30;
export function isFresh(lastSyncAt, now = Date.now()) {
  return !!lastSyncAt && now - lastSyncAt < SYNC_FRESH_MS;
}
export function createHealthService(ctx) {
  const lastSync = { steps: 0, weight: 0, runHr: 0 };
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
    window.__trackerHealthLastSync = () => ({ ...lastSync });
  }
  return { installHostHooks, isFresh };
}
