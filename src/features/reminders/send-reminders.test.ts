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
		prepare: false,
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
		google: [] as { passIds: string[]; id: string; body: string }[][],
	};
	const senders: ReminderSenders = {
		async claim(maxRequests) {
			calls.claimed.push(maxRequests);
			return due;
		},
		async pushApplePasses(passIds) {
			calls.apple.push(passIds);
			return "synced";
		},
		async sendGoogleMessages(messages) {
			calls.google.push(
				messages.map(({ passIds, message }) => ({
					passIds,
					id: message.id,
					body: message.body,
				})),
			);
			return "synced";
		},
	};
	return { senders, calls };
}

describe("sendDueReminders", () => {
	it("notifies a batch's Apple passes in one push run and its Google passes in one run", async () => {
		const { senders, calls } = fakeSenders([
			reminder("a"),
			reminder("b", { google_pass_ids: [] }),
			reminder("c", { apple_pass_ids: [], reminder: "Come back soon" }),
		]);

		const result = await sendDueReminders(senders, { maxRequests: 40, now });

		expect(calls.claimed).toEqual([40]);
		expect(calls.apple).toEqual([["apple-a", "apple-b"]]);
		expect(calls.google).toEqual([
			[
				{
					passIds: ["google-a"],
					id: "reminder-20261217",
					body: "We miss you at GEN Barber!",
				},
				{
					passIds: ["google-c"],
					id: "reminder-20261217",
					body: "Come back soon",
				},
			],
		]);
		expect(result).toEqual({ reminded: 3, walletSync: "synced" });
	});

	it("only downloads again the Apple passes of members being prepared", async () => {
		const { senders, calls } = fakeSenders([
			reminder("a"),
			reminder("b", {
				prepare: true,
				program_name: null,
				reminder: null,
				google_pass_ids: [],
			}),
		]);

		const result = await sendDueReminders(senders, { maxRequests: 40, now });

		expect(calls.apple).toEqual([["apple-a", "apple-b"]]);
		expect(calls.google).toEqual([
			[
				{
					passIds: ["google-a"],
					id: "reminder-20261217",
					body: "We miss you at GEN Barber!",
				},
			],
		]);
		expect(result).toEqual({ reminded: 1, walletSync: "synced" });
	});

	it("reaches no wallet when nobody is due", async () => {
		const { senders, calls } = fakeSenders([]);

		const result = await sendDueReminders(senders, { maxRequests: 40, now });

		expect(calls.apple).toEqual([]);
		expect(calls.google).toEqual([]);
		expect(result).toEqual({ reminded: 0, walletSync: "skipped" });
	});

	it("reports a failure when the due members cannot be claimed", async () => {
		const { senders, calls } = fakeSenders([]);
		senders.claim = async () => null;

		const result = await sendDueReminders(senders, { maxRequests: 40, now });

		expect(calls.apple).toEqual([]);
		expect(result).toEqual({ reminded: 0, walletSync: "failed" });
	});

	it("reports a failure when one wallet fails", async () => {
		const { senders } = fakeSenders([reminder("a")]);
		senders.sendGoogleMessages = async () => "failed";

		const result = await sendDueReminders(senders, { maxRequests: 40, now });

		expect(result).toEqual({ reminded: 1, walletSync: "failed" });
	});
});
