import { describe, expect, it } from "vitest";

import {
	applePassJsonSchema,
	buildApplePassJson,
} from "#/lib/wallet/apple/pass-json";

const options = {
	teamId: "ABCDE12345",
	passTypeId: "pass.org.loylo.test",
	webServiceUrl: "https://loylo.example.org/api/apple",
};

const pass = {
	serialNumber: "3f8a1c2e9b7d4f60a5e1c3b2d4f6a8c0",
	authenticationToken: "b1946ac92492d2347c6235b4d2611184",
};

describe("buildApplePassJson", () => {
	it("shows a stamp card's count and reward below the strip", () => {
		const passJson = applePassJsonSchema.parse(
			buildApplePassJson(
				{
					program: {
						name: "Café de la Place",
						backgroundColor: "#1d4fd7",
						message: null,
						stampReward: "A free coffee",
					},
					member: {
						name: "Ada Lovelace",
						balance: { kind: "stamps", stamps: 7, cardSize: 10 },
					},
					pass,
				},
				options,
			),
		);

		// Primary fields would cover the strip image that shows the stamps.
		expect(passJson.storeCard.primaryFields).toEqual([]);
		expect(passJson.storeCard.secondaryFields).toEqual([
			{
				key: "stamps",
				label: "STAMPS",
				value: "7/10",
				changeMessage: "Stamps: %@",
			},
			{ key: "reward", label: "REWARD", value: "A free coffee" },
		]);
		expect(passJson.storeCard.auxiliaryFields).toEqual([
			{ key: "member", label: "MEMBER", value: "Ada Lovelace" },
		]);
	});

	it("lists the stores, with the text Wallet shows when the pass is nearby", () => {
		const passJson = applePassJsonSchema.parse(
			buildApplePassJson(
				{
					program: {
						name: "Café de la Place",
						backgroundColor: "#1d4fd7",
						message: null,
						locations: [
							{
								latitude: 48.8566,
								longitude: 2.3522,
								message: "Your coffee is around the corner.",
							},
						],
					},
					member: {
						name: "Ada Lovelace",
						balance: { kind: "points", points: 120 },
					},
					pass,
				},
				options,
			),
		);

		expect(passJson.locations).toEqual([
			{
				latitude: 48.8566,
				longitude: 2.3522,
				relevantText: "Your coffee is around the corner.",
			},
		]);
	});

	it("has no locations when the program has no stores", () => {
		const passJson = buildApplePassJson(
			{
				program: {
					name: "Café de la Place",
					backgroundColor: "#1d4fd7",
					message: null,
				},
				member: {
					name: "Ada Lovelace",
					balance: { kind: "points", points: 120 },
				},
				pass,
			},
			options,
		);

		// Wallet rejects an empty array.
		expect(passJson).not.toHaveProperty("locations");
	});

	it("notifies a member who has not come back, then keeps the text on the back", () => {
		const passJson = applePassJsonSchema.parse(
			buildApplePassJson(
				{
					program: {
						name: "GEN Barber",
						backgroundColor: "#1d4fd7",
						message: null,
					},
					member: {
						name: "Ada Lovelace",
						balance: { kind: "points", points: 40 },
						reminder: "We miss you at GEN Barber!",
					},
					pass,
				},
				options,
			),
		);

		expect(passJson.storeCard.backFields).toContainEqual({
			key: "reminder",
			label: "Reminder",
			value: "We miss you at GEN Barber!",
			changeMessage: "%@",
		});
	});

	it("keeps the reminder field without a reminder, so a reminder changes it", () => {
		const passJson = applePassJsonSchema.parse(
			buildApplePassJson(
				{
					program: {
						name: "GEN Barber",
						backgroundColor: "#1d4fd7",
						message: null,
					},
					member: {
						name: "Ada Lovelace",
						balance: { kind: "points", points: 40 },
						reminder: null,
					},
					pass,
				},
				options,
			),
		);

		// Wallet only notifies a change to a field the pass already had, and
		// clearing the reminder at the next visit must not notify.
		expect(passJson.storeCard.backFields).toContainEqual({
			key: "reminder",
			label: "Reminder",
			value: "None",
		});
	});
});
