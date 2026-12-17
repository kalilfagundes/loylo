import { z } from "zod";

/** Same limits as the database: Apple shows the text on the pass, Google in its messages. */
export const MAX_REMINDER_LENGTH = 100;
export const MIN_REMINDER_DAYS = 7;
export const MAX_REMINDER_DAYS = 365;

/** The admin's text, starting from this one. */
export function defaultReminderMessage(programName: string): string {
	const message = `We miss you at ${programName}!`;
	return message.length <= MAX_REMINDER_LENGTH ? message : "We miss you!";
}

const reminderMessageSchema = z
	.string()
	.trim()
	.min(1, "Write the reminder.")
	.max(MAX_REMINDER_LENGTH, `Use at most ${MAX_REMINDER_LENGTH} characters.`);

const reminderDaysSchema = z
	.number()
	.int("Use a whole number of days.")
	.min(MIN_REMINDER_DAYS, `Use at least ${MIN_REMINDER_DAYS} days.`)
	.max(MAX_REMINDER_DAYS, `Use at most ${MAX_REMINDER_DAYS} days.`);

/** The form's fields, as `FormData` gives them. */
export const reminderFieldsSchema = z.object({
	enabled: z
		.literal("on")
		.optional()
		.transform((value) => value === "on"),
	days: z.coerce
		.number({ error: "Enter a number of days." })
		.pipe(reminderDaysSchema),
	message: reminderMessageSchema,
});

/** `days` is null when reminders are off; the text is kept either way. */
export const updateReminderSchema = z.object({
	programId: z.uuid(),
	days: reminderDaysSchema.nullable(),
	message: reminderMessageSchema,
});
