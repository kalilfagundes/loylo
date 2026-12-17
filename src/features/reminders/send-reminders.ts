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

type ClaimedRow =
	Database["public"]["Functions"]["claim_due_reminders"]["Returns"][number];

/**
 * A member claimed by `claim_due_reminders`. With `prepare`, only Apple passes
 * that lack the reminder field, to download again before the reminder: no
 * program name nor reminder.
 */
export type DueReminder = Omit<ClaimedRow, "program_name" | "reminder"> & {
	program_name: string | null;
	reminder: string | null;
};

/** What sending reminders needs: the database and each wallet. */
export interface ReminderSenders {
	/**
	 * Claims due members, as many as `maxRequests` wallet requests reach (one
	 * per Apple device and per Google pass); `null` on failure.
	 */
	claim(maxRequests: number): Promise<DueReminder[] | null>;
	/** Tells the devices holding these passes to download them again. */
	pushApplePasses(passIds: string[]): Promise<WalletSyncResult>;
	/** Adds each message to its Google passes, which notifies their holders. */
	sendGoogleMessages(
		messages: { passIds: string[]; message: GoogleMessage }[],
	): Promise<WalletSyncResult>;
}

/**
 * Sends one batch. Every request counts toward the Worker's subrequest limit:
 * `maxRequests` bounds the wallet requests, and each wallet gets one run for
 * the whole batch.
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
	const googleMessages = due.flatMap((member) =>
		!member.prepare &&
		member.program_name !== null &&
		member.reminder !== null &&
		member.google_pass_ids.length > 0
			? [
					{
						passIds: member.google_pass_ids,
						message: buildReminderMessage(
							member.program_name,
							member.reminder,
							now,
						),
					},
				]
			: [],
	);
	const results = await Promise.all([
		applePassIds.length > 0
			? senders.pushApplePasses(applePassIds)
			: Promise.resolve<WalletSyncResult>("skipped"),
		googleMessages.length > 0
			? senders.sendGoogleMessages(googleMessages)
			: Promise.resolve<WalletSyncResult>("skipped"),
	]);
	return {
		reminded: due.filter((member) => !member.prepare).length,
		walletSync: combineSyncResults(results),
	};
}
