import type { ComponentProps } from "react";

import {
	Field,
	FieldDescription,
	FieldError,
	FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";

interface FormFieldProps extends ComponentProps<typeof Input> {
	name: string;
	label: string;
	/** Help shown under the input. */
	description?: string;
	error?: string;
}

/**
 * Labelled input with its validation message. The ID defaults to
 * `field-{name}`: pass one when two forms of a page share a field name.
 */
export function FormField({
	name,
	label,
	description,
	error,
	id = `field-${name}`,
	...inputProps
}: FormFieldProps) {
	const descriptionId = description ? `${id}-description` : undefined;
	return (
		<Field data-invalid={error ? true : undefined}>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			<Input
				id={id}
				name={name}
				aria-invalid={error ? true : undefined}
				aria-describedby={descriptionId}
				{...inputProps}
			/>
			{description ? (
				<FieldDescription id={descriptionId}>{description}</FieldDescription>
			) : null}
			<FieldError>{error}</FieldError>
		</Field>
	);
}
