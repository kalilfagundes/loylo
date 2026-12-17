import {
	defaultReminderMessage,
	MAX_REMINDER_DAYS,
	MAX_REMINDER_LENGTH,
	MIN_REMINDER_DAYS,
	reminderFieldsSchema,
} from "#/features/reminders/reminders.schemas";
import { useSchemaForm } from "#/lib/forms";
import { FormAlert } from "@/components/form-alert";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";

/** Days suggested when reminders are turned on for the first time. */
const SUGGESTED_DAYS = 30;

/**
 * Return reminder settings: customers who have not visited for the chosen
 * number of days get one notification, until their next visit.
 */
export function ReminderForm({
	programName,
	days,
	message,
	onSave,
}: {
	programName: string;
	/** Null when reminders are off. */
	days: number | null;
	message: string | null;
	onSave: (settings: { days: number | null; message: string }) => Promise<void>;
}) {
	const form = useSchemaForm(reminderFieldsSchema, async (fields) => {
		await onSave({
			days: fields.enabled ? fields.days : null,
			message: fields.message,
		});
	});

	return (
		<form onSubmit={form.onSubmit} noValidate className="flex flex-col gap-4">
			<FormAlert>{form.formError}</FormAlert>
			<label className="flex items-center gap-2 text-sm">
				<input
					type="checkbox"
					name="enabled"
					defaultChecked={days !== null}
					className="size-4 accent-primary"
				/>
				Remind customers who stop coming
			</label>
			<FormField
				name="days"
				label="Days without a visit"
				type="number"
				inputMode="numeric"
				min={MIN_REMINDER_DAYS}
				max={MAX_REMINDER_DAYS}
				defaultValue={days ?? SUGGESTED_DAYS}
				error={form.fieldErrors.days}
				className="w-32"
			/>
			<FormField
				name="message"
				label="Reminder"
				maxLength={MAX_REMINDER_LENGTH}
				defaultValue={message ?? defaultReminderMessage(programName)}
				error={form.fieldErrors.message}
			/>
			<p className="text-muted-foreground text-sm">
				Each customer gets it once, then again only after another visit and
				another absence. Reminders go out during the day.
			</p>
			<Button type="submit" className="self-start" disabled={form.pending}>
				{form.pending ? "Saving…" : "Save reminder"}
			</Button>
		</form>
	);
}
