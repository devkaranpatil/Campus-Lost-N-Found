import Claim from '../models/Claim.model';
import Item from '../models/Item.model';
import { getExpiryReminderDays, getReportTtlDays } from '../config/env';
import { notify } from './notification.service';

const DAY_MS = 86_400_000;
const HOUR_MS = 60 * 60 * 1000;

/** A report's expiry clock starts at creation and restarts on renew/reopen. */
const activeSinceBefore = (cutoff: Date) => ({
  $expr: { $lt: [{ $ifNull: ['$lastActiveAt', '$createdAt'] }, cutoff] },
});

/**
 * Archives open reports with no activity for REPORT_TTL_DAYS, and reminds
 * owners REPORT_REMINDER_DAYS beforehand. Reports with a pending claim are
 * left alone - someone is actively trying to get the item back.
 */
export const runExpirySweep = async (now = new Date()) => {
  const ttlDays = getReportTtlDays();
  const reminderDays = Math.min(getExpiryReminderDays(), ttlDays - 1);
  const archiveCutoff = new Date(now.getTime() - ttlDays * DAY_MS);
  const reminderCutoff = new Date(now.getTime() - (ttlDays - reminderDays) * DAY_MS);

  let reminded = 0;
  let archived = 0;

  const toArchive = await Item.find({ status: 'OPEN', ...activeSinceBefore(archiveCutoff) });
  for (const item of toArchive) {
    if (await Claim.exists({ item: item._id, status: 'PENDING' })) continue;

    const updated = await Item.findOneAndUpdate(
      { _id: item._id, status: 'OPEN' },
      { $set: { status: 'ARCHIVED', archivedAt: now } },
      { returnDocument: 'after' }
    );
    if (!updated) continue;
    archived += 1;
    await notify({
      recipient: item.reporter,
      type: 'REPORT_ARCHIVED',
      title: 'Report archived',
      message: `"${item.title}" had no activity for ${ttlDays} days and was archived. You can reopen it from the manage page.`,
      link: `/items/${String(item._id)}/manage`,
      sourceItem: item._id,
    });
  }

  const toRemind = await Item.find({
    status: 'OPEN',
    expiryReminderSentAt: { $exists: false },
    ...activeSinceBefore(reminderCutoff),
  });
  for (const item of toRemind) {
    const updated = await Item.findOneAndUpdate(
      { _id: item._id, expiryReminderSentAt: { $exists: false } },
      { $set: { expiryReminderSentAt: now } }
    );
    if (!updated) continue;
    reminded += 1;
    await notify({
      recipient: item.reporter,
      type: 'REPORT_EXPIRING',
      title: 'Report expiring soon',
      message: `"${item.title}" will be archived in about ${reminderDays} days. Keep it open if you're still looking.`,
      link: `/items/${String(item._id)}/manage`,
      sourceItem: item._id,
      email: true,
    });
  }

  return { reminded, archived };
};

/** Runs the sweep now and then every hour. */
export const startExpiryScheduler = () => {
  const run = () => {
    runExpirySweep().catch((error: unknown) => {
      console.error('Expiry sweep failed:', (error as Error).message);
    });
  };
  run();
  const timer = setInterval(run, HOUR_MS);
  timer.unref();
  return timer;
};
