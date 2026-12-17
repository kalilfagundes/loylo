import { describe, expect, it } from "vitest";

import { programFieldsSchema } from "#/features/programs/programs.schemas";

function stampProgram(fields: Record<string, unknown>) {
	return programFieldsSchema.safeParse({
		name: "Corner Café",
		backgroundColor: "#1a1a1a",
		kind: "stamps",
		initialStamps: "0",
		stampReward: "A free coffee",
		stampIcon: "cup",
		...fields,
	});
}

describe("programFieldsSchema, stamp programs", () => {
	it("accepts a card of 6 stamps whose new members start with 5", () => {
		const result = stampProgram({ cardSize: "6", initialStamps: "5" });

		expect(result.success).toBe(true);
		expect(result.data).toMatchObject({ cardSize: 6, initialStamps: 5 });
	});

	it("refuses welcome stamps that would fill the card", () => {
		const result = stampProgram({ cardSize: "6", initialStamps: "6" });

		expect(result.success).toBe(false);
		expect(result.error?.issues[0]?.path).toEqual(["initialStamps"]);
	});

	it.each(["2", "21"])("refuses a card of %s stamps", (cardSize) => {
		const result = stampProgram({ cardSize });

		expect(result.success).toBe(false);
		expect(result.error?.issues[0]?.path).toEqual(["cardSize"]);
	});
});
