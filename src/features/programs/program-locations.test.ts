import { describe, expect, it } from "vitest";

import {
	defaultLocationMessage,
	formatCoordinates,
	parseCoordinates,
	programLocationsFormSchema,
	readProgramLocations,
	roundCoordinates,
	sameLocations,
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

	it("refuses invisible characters the database cannot store", () => {
		const result = programLocationsFormSchema.safeParse([
			{ name: "Pi\u0000tuba", coordinates: "1, 2", message: "Hi \ud83c" },
		]);

		expect(result.error?.issues.map((issue) => issue.path)).toEqual([
			[0, "name"],
			[0, "message"],
		]);
	});

	it("keeps at most 10 stores, the limit of both wallets", () => {
		expect(
			programLocationsFormSchema.safeParse(Array(11).fill(store)).success,
		).toBe(false);
		expect(programLocationsFormSchema.safeParse([]).success).toBe(true);
	});
});

describe("readProgramLocations", () => {
	const store = {
		name: "Pituba",
		latitude: -12.9981,
		longitude: -38.4561,
		message: "Your barber is around the corner.",
	};

	it("reads the saved stores", () => {
		expect(readProgramLocations([store])).toEqual([store]);
	});

	it("skips a store the wallets could not show, instead of failing every page", () => {
		expect(
			readProgramLocations([{ ...store, name: "\t" }, store, { latitude: 1 }]),
		).toEqual([store]);
	});

	it("reads anything but a list as no stores", () => {
		expect(readProgramLocations({ name: "Pituba" })).toEqual([]);
		expect(readProgramLocations(null)).toEqual([]);
	});

	it("keeps at most 10 stores", () => {
		expect(readProgramLocations(Array(12).fill(store))).toHaveLength(10);
	});
});

describe("formatCoordinates", () => {
	it("never writes a coordinate in exponent notation", () => {
		expect(formatCoordinates({ latitude: 1e-7, longitude: -0.000001 })).toBe(
			"0, -0.000001",
		);
	});

	it("drops trailing zeros", () => {
		expect(formatCoordinates({ latitude: -12.998, longitude: 2.5 })).toBe(
			"-12.998, 2.5",
		);
	});
});

describe("roundCoordinates", () => {
	it("rounds a browser position like pasted coordinates", () => {
		expect(roundCoordinates(4.2e-7, -38.45612345)).toEqual({
			latitude: 0,
			longitude: -38.456123,
		});
	});
});

describe("defaultLocationMessage", () => {
	it("names the program when it fits on the lock screen", () => {
		expect(defaultLocationMessage("GEN Barber")).toBe("GEN Barber is nearby.");
	});

	it("counts an emoji as one character, like the form", () => {
		const message = defaultLocationMessage(`${"a".repeat(48)}🍕`);

		expect(message).toBe(`${"a".repeat(48)}🍕 is nearby.`);
		expect(
			programLocationsFormSchema.safeParse([
				{ name: "Pituba", coordinates: "1, 2", message },
			]).success,
		).toBe(true);
	});

	it("falls back to a generic text instead of cutting the name", () => {
		const message = defaultLocationMessage(`${"a".repeat(59)}🍕`);

		expect(message).toBe("Your loyalty card is nearby.");
	});
});

describe("sameLocations", () => {
	const pituba = {
		name: "Pituba",
		latitude: -12.9981,
		longitude: -38.4561,
		message: "Your barber is around the corner.",
	};

	it("finds saved stores unchanged when the form sends them back", () => {
		const saved = readProgramLocations(JSON.parse(JSON.stringify([pituba])));
		const sent = programLocationsFormSchema.parse([
			{
				name: ` ${pituba.name} `,
				coordinates: formatCoordinates(saved[0]),
				message: pituba.message,
			},
		]);

		expect(sameLocations(saved, sent)).toBe(true);
	});

	it("tells a changed or reordered list apart", () => {
		const barra = { ...pituba, name: "Barra" };

		expect(sameLocations([pituba], [{ ...pituba, latitude: -12.9982 }])).toBe(
			false,
		);
		expect(sameLocations([pituba, barra], [barra, pituba])).toBe(false);
		expect(sameLocations([pituba], [])).toBe(false);
	});
});
