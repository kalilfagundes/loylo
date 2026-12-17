import { type FormEvent, useId, useRef, useState } from "react";

import {
	formatCoordinates,
	MAX_PROGRAM_LOCATIONS,
	type ProgramLocation,
	type ProgramLocationFormRow,
	parseCoordinates,
	programLocationsFormSchema,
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
		message: `${programName} is nearby.`.slice(0, 60),
	};
}

/** Validation messages of each row, by row index then field. */
function rowErrors(rows: Row[]): RowErrors[] | string | null {
	const result = programLocationsFormSchema.safeParse(rows);
	if (result.success) {
		return null;
	}
	const errors: RowErrors[] = rows.map(() => ({}));
	for (const issue of result.error.issues) {
		const [index, field] = issue.path;
		if (typeof index !== "number" || typeof field !== "string") {
			return issue.message;
		}
		errors[index][field as RowField] ??= issue.message;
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
	const [errors, setErrors] = useState<RowErrors[]>([]);
	const [formError, setFormError] = useState<string | null>(null);
	const [pending, setPending] = useState(false);
	const addedRows = useRef(0);

	function updateRow(index: number, changes: Partial<ProgramLocationFormRow>) {
		setRows((current) =>
			current.map((row, rowIndex) =>
				rowIndex === index ? { ...row, ...changes } : row,
			),
		);
		setErrors((current) =>
			current.map((rowError, rowIndex) => (rowIndex === index ? {} : rowError)),
		);
	}

	function removeRow(index: number) {
		setRows((current) => current.filter((_, rowIndex) => rowIndex !== index));
		setErrors((current) => current.filter((_, rowIndex) => rowIndex !== index));
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const validation = rowErrors(rows);
		if (typeof validation === "string") {
			setFormError(validation);
			return;
		}
		setErrors(validation ?? []);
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
		<form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6">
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
								errors={errors[index] ?? {}}
								onChange={(changes) => updateRow(index, changes)}
								onRemove={() => removeRow(index)}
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
				<Button type="submit" disabled={pending}>
					{pending ? "Saving…" : "Save stores"}
				</Button>
			</div>
			{rows.length >= MAX_PROGRAM_LOCATIONS ? (
				<p className="text-muted-foreground text-sm">
					Wallets take at most {MAX_PROGRAM_LOCATIONS} stores per card.
				</p>
			) : null}
		</form>
	);
}

function LocationFields({
	index,
	row,
	errors,
	onChange,
	onRemove,
}: {
	index: number;
	row: Row;
	errors: RowErrors;
	onChange: (changes: Partial<ProgramLocationFormRow>) => void;
	onRemove: () => void;
}) {
	const [locating, setLocating] = useState(false);
	const [locateError, setLocateError] = useState<string | null>(null);
	const point = parseCoordinates(row.coordinates);
	const fieldId = useId();

	function readCurrentLocation() {
		if (!("geolocation" in navigator)) {
			setLocateError("This browser cannot read your location.");
			return;
		}
		setLocating(true);
		setLocateError(null);
		navigator.geolocation.getCurrentPosition(
			({ coords }) => {
				setLocating(false);
				// Rounded like pasted coordinates.
				const point = parseCoordinates(
					`${coords.latitude}, ${coords.longitude}`,
				);
				if (point) {
					onChange({ coordinates: formatCoordinates(point) });
				}
			},
			() => {
				setLocating(false);
				setLocateError(
					"Your location is not available. Paste the coordinates instead.",
				);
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
					inputMode="decimal"
					value={row.coordinates}
					error={errors.coordinates ?? locateError ?? undefined}
					onChange={(event) => onChange({ coordinates: event.target.value })}
				/>
				<p className="text-muted-foreground text-sm">
					In Google Maps, right-click the store and click the coordinates to
					copy them.
				</p>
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
