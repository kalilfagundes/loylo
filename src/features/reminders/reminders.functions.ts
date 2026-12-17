import { notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

import { authMiddleware } from "#/features/auth/auth.middleware";
import { updateReminderSchema } from "#/features/reminders/reminders.schemas";
import { requireProgramAdmin } from "#/features/team/team.server";
import { databaseError } from "#/lib/supabase/errors.server";

/**
 * Turns the program's return reminders on or off and sets their text. The
 * scheduled job sends them; reminders already sent keep their text.
 *
 * Saved only when changed: a program update is a new version of all its Apple
 * passes, which devices download at their next update.
 */
export const updateProgramReminder = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(updateReminderSchema)
	.handler(async ({ data, context }) => {
		await requireProgramAdmin(context.supabase, data.programId, context.userId);
		const { data: current, error: readError } = await context.supabase
			.from("programs")
			.select("reminder_days, reminder_message")
			.eq("id", data.programId)
			.maybeSingle();
		if (readError) {
			throw databaseError("load the reminder", readError);
		}
		if (!current) {
			throw notFound();
		}
		if (
			current.reminder_days === data.days &&
			current.reminder_message === data.message
		) {
			return;
		}

		const { data: row, error } = await context.supabase
			.from("programs")
			.update({ reminder_days: data.days, reminder_message: data.message })
			.eq("id", data.programId)
			.select("id")
			.maybeSingle();
		if (error) {
			throw databaseError("save the reminder", error);
		}
		if (!row) {
			throw notFound();
		}
	});
