import { notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

import { authMiddleware } from "#/features/auth/auth.middleware";
import { updateReminderSchema } from "#/features/reminders/reminders.schemas";
import { requireProgramAdmin } from "#/features/team/team.server";
import { appleWalletSync } from "#/features/wallet-sync/apple-wallet-sync.server";
import {
	PROGRAM_TO_SYNC_COLUMNS,
	type WalletSyncResult,
} from "#/features/wallet-sync/wallet-sync";
import { databaseError } from "#/lib/supabase/errors.server";

/**
 * Turns the program's return reminders on or off and sets their text. The
 * scheduled job sends them; reminders already sent keep their text.
 *
 * With reminders on, Apple devices download the passes again: Wallet only
 * notifies a change to a field the pass already has, so every pass needs its
 * reminder field before the first reminder.
 */
export const updateProgramReminder = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(updateReminderSchema)
	.handler(async ({ data, context }) => {
		await requireProgramAdmin(context.supabase, data.programId, context.userId);
		const { data: program, error } = await context.supabase
			.from("programs")
			.update({ reminder_days: data.days, reminder_message: data.message })
			.eq("id", data.programId)
			.select(PROGRAM_TO_SYNC_COLUMNS)
			.maybeSingle();
		if (error) {
			throw databaseError("save the reminder", error);
		}
		if (!program) {
			throw notFound();
		}
		const walletSync: WalletSyncResult =
			data.days === null
				? "skipped"
				: await appleWalletSync.syncProgramPasses(context.supabase, program);
		return { walletSync };
	});
