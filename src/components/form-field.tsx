import type { ComponentProps, ReactNode } from "react";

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
	/** Help shown under the input, read with it by screen readers. */
	description?: ReactNode;
	error?: string;
}

/**
 * Labelled input with its help and validation message, both tied to the
 * input for screen readers. The ID defaults to `field-{name}`: pass one when
 * two forms of a page share a field name.
 */
export function FormField({
	name,
	label,
	description,
	error,
	id = `field-${name}`,
	...inputProps
}: FormFieldProps) {
	const descriptionId = `${id}-description`;
	const errorId = `${id}-error`;
	const describedBy =
		[description ? descriptionId : null, error ? errorId : null]
			.filter(Boolean)
			.join(" ") || undefined;

	return (
		<Field data-invalid={error ? true : undefined}>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			<Input
				id={id}
				name={name}
				aria-invalid={error ? true : undefined}
				aria-describedby={describedBy}
				{...inputProps}
			/>
			{description ? (
				<FieldDescription id={descriptionId}>{description}</FieldDescription>
			) : null}
			<FieldError id={errorId}>{error}</FieldError>
		</Field>
	);
}
