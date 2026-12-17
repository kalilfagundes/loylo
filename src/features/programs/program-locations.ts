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

/**
 * The stores saved on a program. A store the wallets could not show is
 * skipped: it must not break every page that reads the program.
 */
export function readProgramLocations(value: unknown): ProgramLocation[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value
		.flatMap((store) => {
			const parsed = programLocationSchema.safeParse(store);
			return parsed.success ? [parsed.data] : [];
		})
		.slice(0, MAX_PROGRAM_LOCATIONS);
}

/** Whether both lists hold the same stores, in the same order. */
export function sameLocations(
	a: ProgramLocation[],
	b: ProgramLocation[],
): boolean {
	return (
		a.length === b.length &&
		a.every(
			(store, index) =>
				store.name === b[index].name &&
				store.latitude === b[index].latitude &&
				store.longitude === b[index].longitude &&
				store.message === b[index].message,
		)
	);
}

/** Six decimals place a point within about 10 cm. */
function roundCoordinate(value: number): number {
	// `+ 0` turns -0 into 0.
	return Math.round(value * 1e6) / 1e6 + 0;
}

/** A point rounded like pasted coordinates, or `null` off the globe. */
export function roundCoordinates(
	latitude: number,
	longitude: number,
): { latitude: number; longitude: number } | null {
	if (
		!Number.isFinite(latitude) ||
		!Number.isFinite(longitude) ||
		Math.abs(latitude) > 90 ||
		Math.abs(longitude) > 180
	) {
		return null;
	}
	return {
		latitude: roundCoordinate(latitude),
		longitude: roundCoordinate(longitude),
	};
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
	return roundCoordinates(Number(match[1]), Number(match[2]));
}

/** Six decimals at most, never in exponent notation ("1e-7"). */
function formatCoordinate(value: number): string {
	return String(Number(value.toFixed(6)) + 0);
}

/** "latitude, longitude", the way the form shows a saved store. */
export function formatCoordinates(location: {
	latitude: number;
	longitude: number;
}): string {
	return `${formatCoordinate(location.latitude)}, ${formatCoordinate(location.longitude)}`;
}

const MAX_MESSAGE_LENGTH = 60;

/**
 * The lock screen text a new store starts with. A program name too long for
 * it gives a generic text: a cut name would reach customers.
 */
export function defaultLocationMessage(programName: string): string {
	const message = `${programName} is nearby.`;
	return Array.from(message).length <= MAX_MESSAGE_LENGTH
		? message
		: "Your loyalty card is nearby.";
}

const COORDINATES_EXAMPLE = "-12.9981, -38.4561";

/**
 * Text Postgres can store: no NUL character and no half of an emoji, which
 * the database would refuse with an unhelpful error.
 */
function storable(text: string): boolean {
	return (
		!text.includes("\u0000") &&
		!/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(
			text,
		)
	);
}

const UNSTORABLE_MESSAGE = "Remove the invisible characters from this text.";

/** One row of the locations form. */
export const programLocationFormSchema = z
	.object({
		name: z
			.string()
			.trim()
			.min(1, "Enter a name for this store.")
			.max(40, "Use at most 40 characters.")
			.refine(storable, UNSTORABLE_MESSAGE),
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
			.max(60, "Use at most 60 characters.")
			.refine(storable, UNSTORABLE_MESSAGE),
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
