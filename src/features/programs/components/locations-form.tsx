import { type FormEvent, useId, useRef, useState } from "react";

import {
	defaultLocationMessage,
	formatCoordinates,
	MAX_PROGRAM_LOCATIONS,
	type ProgramLocation,
	type ProgramLocationFormRow,
	parseCoordinates,
	programLocationsFormSchema,
	roundCoordinates,
} from "#/features/programs/program-locations";
import { FormAlert } from "@/components/form-alert";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";

type RowField = keyof ProgramLocationFormRow;
type RowErrors = Partial<Record<RowField, string>>;

interface Row extends ProgramLocationFormRow {
	/** Keeps React's identity of a row while others are removed. */
	key: string;
}

/**
 * How long to wait for the browser's location. Its own timeout starts only
 * once the user allows it: a prompt left unanswered would wait forever.
 */
const LOCATE_TIMEOUT_MS = 20_000;

const LOCATION_UNAVAILABLE =
	"Your location is not available. Paste the coordinates instead.";

/** A browser position less precise than this may be another street. */
const MAX_ACCURACY_METERS = 100;

// Deterministic keys: the server renders the same rows as the browser.
function toRow(location: ProgramLocation, index: number): Row {
	return {
		key: `saved-${index}`,
		name: location.name,
		coordinates: formatCoordinates(location),
		message: location.message,
	};
}

function emptyRow(programName: string, key: string): Row {
	return {
		key,
		name: "",
		coordinates: "",
		message: defaultLocationMessage(programName),
	};
}

/** Validation messages of each row, by row key then field. */
function rowErrors(rows: Row[]): Record<string, RowErrors> | string | null {
	const result = programLocationsFormSchema.safeParse(rows);
	if (result.success) {
		return null;
	}
	const errors: Record<string, RowErrors> = {};
	for (const issue of result.error.issues) {
		const [index, field] = issue.path;
		if (typeof index !== "number" || typeof field !== "string") {
			return issue.message;
		}
		const key = rows[index].key;
		errors[key] = { [field]: issue.message, ...errors[key] };
	}
	return errors;
}

/**
 * The program's stores, edited as a list. Each store needs coordinates:
 * Google Maps copies them on right-click, or the browser reads them on site.
 */
export function LocationsForm({
	programName,
	initialLocations,
	onSubmit,
}: {
	programName: string;
	initialLocations: ProgramLocation[];
	onSubmit: (rows: ProgramLocationFormRow[]) => Promise<void>;
}) {
	const [rows, setRows] = useState<Row[]>(() => initialLocations.map(toRow));
	const [errors, setErrors] = useState<Record<string, RowErrors>>({});
	const [formError, setFormError] = useState<string | null>(null);
	const [pending, setPending] = useState(false);
	// Rows waiting for the browser's location: saving now would lose it.
	const [locatingRows, setLocatingRows] = useState<string[]>([]);
	const addedRows = useRef(0);

	// By key: a location read by the browser may arrive after rows moved.
	function updateRow(key: string, changes: Partial<ProgramLocationFormRow>) {
		setRows((current) =>
			current.map((row) => (row.key === key ? { ...row, ...changes } : row)),
		);
		setErrors((current) => {
			const rowError = { ...current[key] };
			for (const field of Object.keys(changes) as RowField[]) {
				delete rowError[field];
			}
			return { ...current, [key]: rowError };
		});
	}

	function removeRow(key: string) {
		setRows((current) => current.filter((row) => row.key !== key));
		setErrors(({ [key]: _removed, ...others }) => others);
		setLocatingRows((current) => current.filter((rowKey) => rowKey !== key));
	}

	function setLocating(key: string, locating: boolean) {
		setLocatingRows((current) =>
			locating
				? [...current.filter((rowKey) => rowKey !== key), key]
				: current.filter((rowKey) => rowKey !== key),
		);
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const validation = rowErrors(rows);
		if (typeof validation === "string") {
			setFormError(validation);
			return;
		}
		setErrors(validation ?? {});
		setFormError(null);
		if (validation) {
			return;
		}
		setPending(true);
		try {
			await onSubmit(
				rows.map(({ name, coordinates, message }) => ({
					name,
					coordinates,
					message,
				})),
			);
		} catch (error) {
			setFormError(
				error instanceof Error ? error.message : "Could not save the stores.",
			);
		} finally {
			setPending(false);
		}
	}

	return (
		<form noValidate onSubmit={handleSubmit}>
			{/* Locked while saving: the saved stores then replace the form. */}
			<fieldset disabled={pending} className="flex min-w-0 flex-col gap-6">
				<FormAlert>{formError}</FormAlert>
				{rows.length === 0 ? (
					<p className="rounded-2xl bg-muted px-4 py-3 text-muted-foreground text-sm">
						No stores yet. Add one to show the card near it.
					</p>
				) : (
					<ol className="flex flex-col gap-4">
						{rows.map((row, index) => (
							<li key={row.key}>
								<LocationFields
									index={index}
									row={row}
									errors={errors[row.key] ?? {}}
									onChange={(changes) => updateRow(row.key, changes)}
									onLocatingChange={(locating) =>
										setLocating(row.key, locating)
									}
									onRemove={() => removeRow(row.key)}
								/>
							</li>
						))}
					</ol>
				)}
				<div className="flex flex-wrap gap-2">
					<Button
						type="button"
						variant="outline"
						disabled={rows.length >= MAX_PROGRAM_LOCATIONS}
						onClick={() => {
							addedRows.current += 1;
							const key = `added-${addedRows.current}`;
							setRows((current) => [...current, emptyRow(programName, key)]);
						}}
					>
						Add a store
					</Button>
					<Button type="submit" disabled={locatingRows.length > 0}>
						{pending ? "Saving…" : "Save stores"}
					</Button>
				</div>
				{rows.length >= MAX_PROGRAM_LOCATIONS ? (
					<p className="text-muted-foreground text-sm">
						Wallets take at most {MAX_PROGRAM_LOCATIONS} stores per card.
					</p>
				) : null}
			</fieldset>
		</form>
	);
}

function LocationFields({
	index,
	row,
	errors,
	onChange,
	onLocatingChange,
	onRemove,
}: {
	index: number;
	row: Row;
	errors: RowErrors;
	onChange: (changes: Partial<ProgramLocationFormRow>) => void;
	onLocatingChange: (locating: boolean) => void;
	onRemove: () => void;
}) {
	const [locating, setLocatingState] = useState(false);

	function setLocating(value: boolean) {
		setLocatingState(value);
		onLocatingChange(value);
	}
	const [locateError, setLocateError] = useState<string | null>(null);
	const [accuracy, setAccuracy] = useState<number | null>(null);
	const point = parseCoordinates(row.coordinates);
	const fieldId = useId();

	function readCurrentLocation() {
		if (!("geolocation" in navigator)) {
			setLocateError("This browser cannot read your location.");
			return;
		}
		setLocating(true);
		setLocateError(null);
		setAccuracy(null);
		// The first of the answer and the timeout wins; the other is ignored.
		let settled = false;
		function settle(): boolean {
			if (settled) {
				return false;
			}
			settled = true;
			clearTimeout(timeout);
			setLocating(false);
			return true;
		}
		const timeout = setTimeout(() => {
			if (settle()) {
				setLocateError(LOCATION_UNAVAILABLE);
			}
		}, LOCATE_TIMEOUT_MS);
		navigator.geolocation.getCurrentPosition(
			({ coords }) => {
				if (!settle()) {
					return;
				}
				// Rounded like pasted coordinates.
				const point = roundCoordinates(coords.latitude, coords.longitude);
				if (!point) {
					setLocateError(LOCATION_UNAVAILABLE);
					return;
				}
				onChange({ coordinates: formatCoordinates(point) });
				setAccuracy(
					coords.accuracy > MAX_ACCURACY_METERS
						? Math.round(coords.accuracy)
						: null,
				);
			},
			() => {
				if (settle()) {
					setLocateError(LOCATION_UNAVAILABLE);
				}
			},
			{ enableHighAccuracy: true, timeout: 15_000 },
		);
	}

	return (
		<fieldset className="flex flex-col gap-4 rounded-2xl border p-4">
			<legend className="sr-only">Store {index + 1}</legend>
			<FormField
				id={`${fieldId}-name`}
				name="name"
				label="Store name"
				placeholder="Downtown"
				maxLength={40}
				value={row.name}
				error={errors.name}
				onChange={(event) => onChange({ name: event.target.value })}
			/>
			<div className="flex flex-col gap-2">
				<FormField
					id={`${fieldId}-coordinates`}
					name="coordinates"
					label="Coordinates"
					placeholder="-12.9981, -38.4561"
					description={
						accuracy
							? `Your browser placed you within about ${accuracy} m: check the point on the map.`
							: "In Google Maps, right-click the store and click the coordinates to copy them."
					}
					value={row.coordinates}
					error={errors.coordinates ?? locateError ?? undefined}
					onChange={(event) => {
						setLocateError(null);
						setAccuracy(null);
						onChange({ coordinates: event.target.value });
					}}
				/>
				<div className="flex flex-wrap items-center gap-3">
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={locating}
						onClick={readCurrentLocation}
					>
						{locating ? "Locating…" : "Use my current location"}
					</Button>
					{point ? (
						<a
							className="text-sm underline underline-offset-4"
							href={`https://www.google.com/maps/search/?api=1&query=${point.latitude},${point.longitude}`}
							target="_blank"
							rel="noreferrer"
						>
							Check on the map
						</a>
					) : null}
				</div>
			</div>
			<FormField
				id={`${fieldId}-message`}
				name="message"
				label="Text on the lock screen"
				maxLength={60}
				value={row.message}
				error={errors.message}
				onChange={(event) => onChange({ message: event.target.value })}
			/>
			<Button
				type="button"
				variant="ghost"
				size="sm"
				className="self-start"
				onClick={onRemove}
			>
				Remove this store
			</Button>
		</fieldset>
	);
}
