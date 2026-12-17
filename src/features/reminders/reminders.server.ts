import { sendDueReminders } from "#/features/reminders/send-reminders";
import { pushApplePasses } from "#/features/wallet-sync/apple-wallet-sync.server";
import { sendGooglePassMessages } from "#/features/wallet-sync/google-wallet-sync.server";
import { getRemindersConfig } from "#/lib/config.server";
import { createAdminClient } from "#/lib/supabase/admin-client.server";

/**
 * One run of the scheduled job (cron triggers in `wrangler.jsonc`): reminds
 * the members due for it, as many as `REMINDER_REQUESTS_PER_RUN` wallet
 * requests reach. Members left over wait for the next run, and so do members
 * whose Apple passes are downloaded again first to get the reminder field.
 */
export async function runReminderJob(now = new Date()) {
	const supabase = createAdminClient();
	const result = await sendDueReminders(
		{
			async claim(maxRequests) {
				const { data, error } = await supabase.rpc("claim_due_reminders", {
					max_requests: maxRequests,
				});
				if (error) {
					console.error(
						"Could not claim the due reminders",
						error.code,
						error.message,
					);
					return null;
				}
				return data;
			},
			pushApplePasses,
			sendGoogleMessages: sendGooglePassMessages,
		},
		{ maxRequests: getRemindersConfig().requestsPerRun, now },
	);
	console.log("Return reminders", result);
	return result;
}
