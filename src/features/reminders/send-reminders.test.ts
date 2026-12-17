import { describe, expect, it } from "vitest";

import {
	type DueReminder,
	type ReminderSenders,
	sendDueReminders,
} from "#/features/reminders/send-reminders";

const now = new Date("2026-12-17T13:00:00Z");

function reminder(memberId: string, changes: Partial<DueReminder> = {}) {
	return {
		member_id: memberId,
		program_name: "GEN Barber",
		reminder: "We miss you at GEN Barber!",
		apple_pass_ids: [`apple-${memberId}`],
		google_pass_ids: [`google-${memberId}`],
		...changes,
	};
}

/** Senders that record their calls and answer `synced`. */
function fakeSenders(due: DueReminder[]) {
	const calls = {
		claimed: [] as number[],
		apple: [] as string[][],
		google: [] as { passIds: string[]; id: string; body: string }[],
	};
	const senders: ReminderSenders = {
		async claim(maxMembers) {
			calls.claimed.push(maxMembers);
			return due;
		},
		async pushApplePasses(passIds) {
			calls.apple.push(passIds);
			return "synced";
		},
		async sendGoogleMessage(passIds, message) {
			calls.google.push({ passIds, id: message.id, body: message.body });
			return "synced";
		},
	};
	return { senders, calls };
}

describe("sendDueReminders", () => {
	it("notifies a batch's Apple passes in one push run and each Google pass", async () => {
		const { senders, calls } = fakeSenders([
			reminder("a"),
			reminder("b", { google_pass_ids: [] }),
		]);

		const result = await sendDueReminders(senders, { maxMembers: 20, now });

		expect(calls.claimed).toEqual([20]);
		expect(calls.apple).toEqual([["apple-a", "apple-b"]]);
		expect(calls.google).toEqual([
			{
				passIds: ["google-a"],
				id: "reminder-20261217",
				body: "We miss you at GEN Barber!",
			},
		]);
		expect(result).toEqual({ reminded: 2, walletSync: "synced" });
	});

	it("reaches no wallet when nobody is due", async () => {
		const { senders, calls } = fakeSenders([]);

		const result = await sendDueReminders(senders, { maxMembers: 20, now });

		expect(calls.apple).toEqual([]);
		expect(calls.google).toEqual([]);
		expect(result).toEqual({ reminded: 0, walletSync: "skipped" });
	});
});
