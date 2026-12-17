import {
	combineSyncResults,
	type WalletSyncResult,
} from "#/features/wallet-sync/wallet-sync";
import type { Database } from "#/lib/supabase/database.types";
import {
	buildReminderMessage,
	type GoogleMessage,
} from "#/lib/wallet/google/objects";

/**
 * Return reminders: the scheduled job claims the members due for one, then
 * notifies their passes. A claimed member stays reminded even when a wallet
 * cannot be reached: a missed reminder is better than a duplicate.
 */

export type DueReminder =
	Database["public"]["Functions"]["claim_due_reminders"]["Returns"][number];

/** What sending reminders needs: the database and each wallet. */
export interface ReminderSenders {
	/**
	 * Marks due members as reminded, as many as `maxRequests` wallet requests
	 * reach (one per Apple device and per Google pass); `null` on failure.
	 */
	claim(maxRequests: number): Promise<DueReminder[] | null>;
	/** Tells the devices holding these passes to download them again. */
	pushApplePasses(passIds: string[]): Promise<WalletSyncResult>;
	/** Adds the message to these Google passes, which notifies their holders. */
	sendGoogleMessage(
		passIds: string[],
		message: GoogleMessage,
	): Promise<WalletSyncResult>;
}

/**
 * Sends one batch. Every request counts toward the Worker's subrequest limit:
 * `maxRequests` bounds the wallet requests, and the Apple passes of the whole
 * batch share one device lookup.
 */
export async function sendDueReminders(
	senders: ReminderSenders,
	{ maxRequests, now }: { maxRequests: number; now: Date },
): Promise<{ reminded: number; walletSync: WalletSyncResult }> {
	const due = await senders.claim(maxRequests);
	if (!due) {
		return { reminded: 0, walletSync: "failed" };
	}

	const applePassIds = due.flatMap((member) => member.apple_pass_ids);
	const results = await Promise.all([
		applePassIds.length > 0
			? senders.pushApplePasses(applePassIds)
			: Promise.resolve<WalletSyncResult>("skipped"),
		...due
			.filter((member) => member.google_pass_ids.length > 0)
			.map((member) =>
				senders.sendGoogleMessage(
					member.google_pass_ids,
					buildReminderMessage(member.program_name, member.reminder, now),
				),
			),
	]);
	return { reminded: due.length, walletSync: combineSyncResults(results) };
}
