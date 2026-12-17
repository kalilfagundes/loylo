import { sendDueReminders } from "#/features/reminders/send-reminders";
import { pushApplePasses } from "#/features/wallet-sync/apple-wallet-sync.server";
import { sendGooglePassMessage } from "#/features/wallet-sync/google-wallet-sync.server";
import { getRemindersConfig } from "#/lib/config.server";
import { createAdminClient } from "#/lib/supabase/admin-client.server";

/**
 * One run of the scheduled job (cron triggers in `wrangler.jsonc`): reminds
 * the members due for it, `REMINDERS_PER_RUN` at most. Members left over wait
 * for the next run.
 */
export async function runReminderJob(now = new Date()) {
	const supabase = createAdminClient();
	const result = await sendDueReminders(
		{
			async claim(maxMembers) {
				const { data, error } = await supabase.rpc("claim_due_reminders", {
					max_members: maxMembers,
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
			sendGoogleMessage: sendGooglePassMessage,
		},
		{ maxMembers: getRemindersConfig().perRun, now },
	);
	console.log("Return reminders", result);
	return result;
}
