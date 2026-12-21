// HealthProvider interface implementation for host-driven sync.
// Muse copies push Apple Health weight/steps in through host hooks;
// Claude/browser copies have no provider and use manual entry only.
// Rule: a manual weight is never silently overwritten by a sync.
export function createHealthService(ctx) {
  function installHostHooks() {
    if (typeof window === "undefined") return;
    window.__trackerApplyHealthWeight = async (date, weightKg) => {
      const result = ctx.bodyTracker.applyHealthWeight(date, weightKg);
      if (result.applied) { await ctx.persist(); ctx.renderAll(); }
      return result;
    };
  }
  return { installHostHooks };
}
