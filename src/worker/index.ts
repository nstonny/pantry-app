/**
 * Worker entrypoint (T072): pg-boss on the same Postgres (no Redis). A `tick` job every 5 minutes
 * builds the morning brief at each business's local brief time, runs the nightly estimate and
 * daily housekeeping. Each step is idempotent per local date, so missed or repeated ticks are safe.
 */
import { PgBoss } from 'pg-boss';
import { deleteExpiredUnlocks } from '../server/access/service';
import { activeBusinessIds, getBusiness } from '../server/business';
import { withBusiness } from '../server/tenant';
import { env } from '../server/env';
import { runBriefTick } from '../server/services/brief';
import { claimDaily, runNightlyEstimate } from '../server/services/estimate';

const QUEUE = 'tick';

export async function tick(now = new Date()): Promise<void> {
  // Each active business is handled on its own; a failure in one never blocks the others.
  for (const id of await activeBusinessIds()) {
    try {
      await withBusiness(id, async () => {
        const brief = await runBriefTick(now);
        if (brief.kind === 'built') console.log(`brief ${brief.localDate} built (${id})`);
        const estimate = await runNightlyEstimate(now);
        if (estimate.ran) console.log(`nightly estimate: ${estimate.changed} lowered (${id})`);
        const b = await getBusiness();
        if (await claimDaily(id, 'cleanup', now, b.timeZone)) await deleteExpiredUnlocks(now);
      });
    } catch (err) {
      console.error(`tick failed for business ${id}`, err);
    }
  }
}

async function main() {
  const boss = new PgBoss({ connectionString: env().DATABASE_URL, schema: 'pgboss' });
  boss.on('error', (err) => console.error('pg-boss error', err));
  await boss.start();
  await boss.createQueue(QUEUE);
  await boss.schedule(QUEUE, '*/5 * * * *');
  await boss.work(QUEUE, async () => {
    await tick();
  });
  console.log('Pantry worker started');
  // Run once at start so a restart right after the brief time does not wait 5 minutes.
  await tick();
  const stop = async () => {
    await boss.stop({ graceful: true });
    process.exit(0);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

if (process.argv[1]?.endsWith('worker/index.ts') || process.argv[1]?.endsWith('worker/index.js')) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
