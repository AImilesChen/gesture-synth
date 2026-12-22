export const monthlyExportLimit = 50;

const free = Object.freeze({usage_per_month: 0, export_batches_per_month: 0});
const pro = Object.freeze({
  usage_per_month: monthlyExportLimit,
  export_batches_per_month: monthlyExportLimit,
  clips_per_batch: 5,
  seconds_per_clip: 120,
});
export const planLimits = Object.freeze({free, pro, 'pro-annual': pro});
export const currentMonth = "strftime('%Y-%m', 'now')";
export const nextReset = "strftime('%Y-%m-01T00:00:00Z','now','start of month','+1 month')";
export const monthlyUsage = `(SELECT COUNT(*) FROM export_batches WHERE account_id = ? AND quota_month = ${currentMonth})`;
export const activePro = "plan IN ('pro', 'pro-annual') AND paid_through > unixepoch()";
