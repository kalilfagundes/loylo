import { z } from "zod";

import {
	MAX_WALLET_LOCATIONS,
	walletLocationSchema,
} from "#/lib/wallet/locations";

/**
 * A program's stores. Wallets show the pass when its holder is near one:
 * Apple suggests it on the lock screen with the store's message, Android
 * sends its own notification. The phone decides when, if ever.
 */

export const MAX_PROGRAM_LOCATIONS = MAX_WALLET_LOCATIONS;

/** A store as saved in `programs.locations`. */
export const programLocationSchema = walletLocationSchema.extend({
	/** Tells the stores apart in the dashboard; customers never see it. */
	name: z.string().trim().min(1).max(40),
});

export const programLocationsSchema = z
	.array(programLocationSchema)
	.max(MAX_PROGRAM_LOCATIONS);

export type ProgramLocation = z.output<typeof programLocationSchema>;

/** Six decimals place a point within about 10 cm. */
function roundCoordinate(value: number): number {
	return Math.round(value * 1e6) / 1e6;
}

/**
 * Reads "latitude, longitude", as Google Maps copies them when you
 * right-click a place. `null` when the text is not a point on the globe.
 */
export function parseCoordinates(
	text: string,
): { latitude: number; longitude: number } | null {
	const match = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text);
	if (!match) {
		return null;
	}
	const latitude = Number(match[1]);
	const longitude = Number(match[2]);
	if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
		return null;
	}
	return {
		latitude: roundCoordinate(latitude),
		longitude: roundCoordinate(longitude),
	};
}

/** "latitude, longitude", the way the form shows a saved store. */
export function formatCoordinates(location: {
	latitude: number;
	longitude: number;
}): string {
	return `${location.latitude}, ${location.longitude}`;
}

const COORDINATES_EXAMPLE = "-12.9981, -38.4561";

/** One row of the locations form. */
export const programLocationFormSchema = z
	.object({
		name: z
			.string()
			.trim()
			.min(1, "Enter a name for this store.")
			.max(40, "Use at most 40 characters."),
		coordinates: z
			.string()
			.refine(
				(text) => parseCoordinates(text) !== null,
				`Paste the coordinates, like ${COORDINATES_EXAMPLE}.`,
			),
		message: z
			.string()
			.trim()
			.min(1, "Enter the text shown near this store.")
			.max(60, "Use at most 60 characters."),
	})
	.transform(({ name, coordinates, message }) => {
		// Checked above: the coordinates are a point.
		const point = parseCoordinates(coordinates) as NonNullable<
			ReturnType<typeof parseCoordinates>
		>;
		return { name, ...point, message };
	});

export type ProgramLocationFormRow = z.input<typeof programLocationFormSchema>;

export const programLocationsFormSchema = z
	.array(programLocationFormSchema)
	.max(
		MAX_PROGRAM_LOCATIONS,
		`Add at most ${MAX_PROGRAM_LOCATIONS} stores: wallets ignore the others.`,
	);
