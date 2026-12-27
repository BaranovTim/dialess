// Dialess server: one service between the app and Claude, Twilio, ElevenLabs and Supabase.
import { checkConfig, config } from './config.ts';
import { createServer, Router } from './http.ts';
import { log } from './log.ts';
import { registerAdminRoutes, startTwilioDailyReport } from './routes/admin.ts';
import { registerAppRoutes } from './routes/app.ts';
import { registerBillingRoutes } from './routes/billing.ts';
import { registerBusinessRoutes } from './routes/business.ts';
import { sweepStuckReceptionCalls } from './core/reception.ts';
import { registerElevenLabsRoutes } from './routes/elevenlabs.ts';
import { registerTwilioRoutes } from './routes/twilio.ts';
import { registerTtsRoutes } from './routes/tts.ts';
import { runScheduledCalls, sweepStuckCalls } from './core/calls.ts';
import { handleUpgrade } from './core/listen.ts';

const missing = checkConfig();
if (missing.length) {
  log.error(`Missing settings: ${missing.join(', ')}. Copy .env.example to .env and fill them in.`);
  process.exit(1);
}

const router = new Router();
router.get('/health', () => ({
  json: { ok: true, mode: config.simulateCalls ? 'simulate' : 'live', time: new Date().toISOString() },
}));
// Public settings for the website. Only values that are safe to show in a browser.
router.get('/app-config.json', () => ({
  json: {
    supabaseUrl: config.supabase.url,
    supabaseAnonKey: config.supabase.anonKey,
    simulate: config.simulateCalls,
    takeover: !!(config.twilio.apiKeySid && config.twilio.twimlAppSid),
    billing: config.billing.enabled,
    reception: config.reception.enabled,
  },
  headers: { 'cache-control': 'no-store' },
}));
registerAppRoutes(router);
registerBillingRoutes(router);
registerBusinessRoutes(router);
registerAdminRoutes(router);
registerTwilioRoutes(router);
registerElevenLabsRoutes(router);
registerTtsRoutes(router);

const server = createServer(router, { staticDir: config.webDir });
server.requestTimeout = 60_000; // ask_user long-polls for up to ~20 s
server.on('upgrade', handleUpgrade); // WebSockets: live call audio (core/listen.ts)
server.listen(config.port, () => {
  log.info(`Dialess server on :${config.port} (${config.simulateCalls ? 'SIMULATED calls, nothing is dialled' : 'live calls'})`);
  log.info(`Website: http://localhost:${config.port}/ (from ${config.webDir})`);
  if (!config.supabase.anonKey) log.warn('SUPABASE_ANON_KEY is not set: the website will run in demo mode only.');
  if (config.callAllowlist.length) log.info(`Call allowlist on: ${config.callAllowlist.length} number(s)`);
  if (config.skipSignatureChecks) log.warn('SKIP_SIGNATURE_CHECKS is on. Never use this in production.');
});

setTimeout(sweepStuckCalls, 5_000);
setInterval(sweepStuckCalls, 60_000).unref();
setInterval(sweepStuckReceptionCalls, 120_000).unref();
startTwilioDailyReport();
setInterval(runScheduledCalls, Number(process.env.SCHEDULE_SWEEP_MS) || 30_000).unref();

process.on('unhandledRejection', (e) => log.error('Unhandled promise rejection:', e));
process.on('uncaughtException', (e) => {
  log.error('Uncaught exception, restarting:', e);
  setTimeout(() => process.exit(1), 1_000);
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    log.info(`${sig}: shutting down`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5_000).unref();
  });
}
