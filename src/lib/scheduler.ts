import { runScheduledAutomations } from "./automations";

type SchedulerState = {
  started: boolean;
  running: boolean;
  enabled: boolean;
  intervalMinutes: number;
  lastRunAt: string | null;
  lastDurationMs: number | null;
  lastError: string | null;
  runsCount: number;
};

const globalForScheduler = globalThis as unknown as {
  __fintechScheduler?: SchedulerState;
  __fintechSchedulerTimer?: ReturnType<typeof setInterval>;
};

function isEnabled(): boolean {
  const raw = process.env.INTERNAL_CRON_ENABLED?.toLowerCase();
  if (raw === "true") return true;
  if (raw === "false") return false;
  return process.env.NODE_ENV === "production";
}

function getIntervalMinutes(): number {
  const parsed = Number(process.env.INTERNAL_CRON_INTERVAL_MIN ?? "60");
  if (!Number.isFinite(parsed)) return 60;
  return Math.max(5, Math.min(1440, Math.round(parsed)));
}

function getState(): SchedulerState {
  if (!globalForScheduler.__fintechScheduler) {
    globalForScheduler.__fintechScheduler = {
      started: false,
      running: false,
      enabled: isEnabled(),
      intervalMinutes: getIntervalMinutes(),
      lastRunAt: null,
      lastDurationMs: null,
      lastError: null,
      runsCount: 0,
    };
  }
  return globalForScheduler.__fintechScheduler;
}

export function getSchedulerStatus(): SchedulerState {
  return { ...getState() };
}

export async function triggerScheduledRun() {
  const state = getState();
  if (state.running) return { skipped: true as const, reason: "already_running" };

  state.running = true;
  const startedAt = Date.now();
  try {
    const summary = await runScheduledAutomations();
    state.lastRunAt = new Date().toISOString();
    state.lastDurationMs = Date.now() - startedAt;
    state.lastError = null;
    state.runsCount += 1;
    return { skipped: false as const, summary };
  } catch (err) {
    state.lastRunAt = new Date().toISOString();
    state.lastDurationMs = Date.now() - startedAt;
    state.lastError = err instanceof Error ? err.message : "Scheduler error";
    console.error("[scheduler] Error ejecutando automatizaciones:", err);
    return { skipped: false as const, error: state.lastError };
  } finally {
    state.running = false;
  }
}

export function startInternalScheduler() {
  const state = getState();
  if (state.started || !state.enabled) return;
  state.started = true;

  const intervalMs = state.intervalMinutes * 60 * 1000;
  console.log(`[scheduler] Cron interno activo cada ${state.intervalMinutes} min.`);

  // Primera ejecución diferida 30s tras el arranque para no bloquear el startup
  setTimeout(() => {
    void triggerScheduledRun();
  }, 30_000).unref?.();

  globalForScheduler.__fintechSchedulerTimer = setInterval(() => {
    void triggerScheduledRun();
  }, intervalMs);
  globalForScheduler.__fintechSchedulerTimer.unref?.();
}
