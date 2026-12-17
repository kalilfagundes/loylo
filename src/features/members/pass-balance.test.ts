import { describe, expect, it } from "vitest";

import { toPassBalance } from "#/features/members/pass-balance";
import { buildApplePassJson } from "#/lib/wallet/apple/pass-json";
import { buildLoyaltyBalance } from "#/lib/wallet/google/objects";

const member = { points: 0, stamps: 4 };

describe("toPassBalance", () => {
	it("shows the stamps out of the program's own card size", () => {
		expect(
			toPassBalance({ kind: "stamps", stamp_card_size: 6 }, member),
		).toEqual({ kind: "stamps", stamps: 4, cardSize: 6 });
	});

	it("puts that card size on both wallets", () => {
		const balance = toPassBalance(
			{ kind: "stamps", stamp_card_size: 6 },
			member,
		);

		const applePass = buildApplePassJson(
			{
				program: {
					name: "Corner Café",
					backgroundColor: "#0f766e",
					message: null,
					stampReward: "A free coffee",
				},
				member: { name: "Jane Doe", balance },
				pass: {
					serialNumber: "0123456789abcdef0123456789abcdef",
					authenticationToken: "a".repeat(64),
				},
			},
			{
				teamId: "ABCDE12345",
				passTypeId: "pass.com.example.loyalty",
				webServiceUrl: "https://loyalty.example.com/api/apple",
			},
		);
		const stampsField = applePass.storeCard.secondaryFields.find(
			(field) => field.key === "stamps",
		);

		expect(stampsField?.value).toBe("4/6");
		expect(buildLoyaltyBalance(balance).loyaltyPoints.balance).toEqual({
			string: "4/6",
		});
	});
});
