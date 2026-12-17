import { describe, expect, it } from "vitest";

import { stampCardLayout } from "#/features/programs/stamp-card";

describe("stampCardLayout", () => {
	it("keeps the original 5 × 2 grid for a card of 10", () => {
		const layout = stampCardLayout(10);

		expect(layout.cellSize).toBe(240);
		expect(layout.slots).toHaveLength(10);
		expect(layout.slots[0]).toEqual({ x: 270, y: 168 });
		expect(layout.slots[4]).toEqual({ x: 1230, y: 168 });
		expect(layout.slots[9]).toEqual({ x: 1230, y: 408 });
	});

	it("puts a short card on a single row, vertically centered", () => {
		const layout = stampCardLayout(6);

		expect(layout.cellSize).toBe(200);
		expect(layout.slots[0]).toEqual({ x: 250, y: 288 });
		expect(layout.slots[5]).toEqual({ x: 1250, y: 288 });
	});

	it("keeps slots at their full size on a tiny card, centered", () => {
		const layout = stampCardLayout(3);

		expect(layout.cellSize).toBe(240);
		expect(layout.slots).toEqual([
			{ x: 510, y: 288 },
			{ x: 750, y: 288 },
			{ x: 990, y: 288 },
		]);
	});

	it("centers the shorter second row of an odd card", () => {
		const layout = stampCardLayout(7);

		expect(layout.cellSize).toBe(240);
		expect(layout.slots[0]).toEqual({ x: 390, y: 168 });
		expect(layout.slots.slice(4)).toEqual([
			{ x: 510, y: 408 },
			{ x: 750, y: 408 },
			{ x: 990, y: 408 },
		]);
	});
});
