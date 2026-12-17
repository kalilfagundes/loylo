import { describe, expect, it } from "vitest";

import {
	parseCoordinates,
	programLocationsFormSchema,
} from "#/features/programs/program-locations";

describe("parseCoordinates", () => {
	it("reads the coordinates Google Maps copies on right-click", () => {
		expect(parseCoordinates("-12.98123456789, -38.4512345678")).toEqual({
			latitude: -12.981235,
			longitude: -38.451235,
		});
	});

	it("accepts them without the space", () => {
		expect(parseCoordinates("48.8566,2.3522")).toEqual({
			latitude: 48.8566,
			longitude: 2.3522,
		});
	});

	it("refuses points off the globe and anything else", () => {
		expect(parseCoordinates("91, 10")).toBeNull();
		expect(parseCoordinates("10, 181")).toBeNull();
		expect(parseCoordinates("Rua Chile, 22")).toBeNull();
		expect(parseCoordinates("")).toBeNull();
	});
});

describe("programLocationsFormSchema", () => {
	const store = {
		name: "Pituba",
		coordinates: "-12.9981, -38.4561",
		message: "Your barber is around the corner.",
	};

	it("turns the form rows into the stored locations", () => {
		expect(programLocationsFormSchema.parse([store])).toEqual([
			{
				name: "Pituba",
				latitude: -12.9981,
				longitude: -38.4561,
				message: "Your barber is around the corner.",
			},
		]);
	});

	it("explains what is wrong with a row", () => {
		const result = programLocationsFormSchema.safeParse([
			{ name: "", coordinates: "here", message: "" },
		]);

		expect(result.error?.issues.map((issue) => issue.message)).toEqual([
			"Enter a name for this store.",
			"Paste the coordinates, like -12.9981, -38.4561.",
			"Enter the text shown near this store.",
		]);
	});

	it("keeps at most 10 stores, the limit of both wallets", () => {
		expect(
			programLocationsFormSchema.safeParse(Array(11).fill(store)).success,
		).toBe(false);
		expect(programLocationsFormSchema.safeParse([]).success).toBe(true);
	});
});
