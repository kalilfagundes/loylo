import { describe, expect, it } from "vitest";

import { reminderFieldsSchema } from "#/features/reminders/reminders.schemas";

describe("reminderFieldsSchema", () => {
	it("turns reminders off whatever the days field holds", () => {
		expect(
			reminderFieldsSchema.parse({ days: "", message: "We miss you!" }),
		).toEqual({ days: null, message: "We miss you!" });
	});

	it("asks for the days when reminders are on", () => {
		const result = reminderFieldsSchema.safeParse({
			enabled: "on",
			days: "",
			message: "We miss you!",
		});

		expect(result.error?.issues.map((issue) => issue.message)).toEqual([
			"Enter a number of days.",
		]);
	});
});
