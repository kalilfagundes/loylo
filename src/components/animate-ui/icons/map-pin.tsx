"use client";

import {
	getVariants,
	type IconProps,
	IconWrapper,
	useAnimateIconContext,
} from "@animate-ui/react/icons";
import { motion, type Variants } from "motion/react";

type MapPinProps = IconProps<keyof typeof animations>;

// The pin drops and settles, as if placed on a map.
const animations = {
	default: {
		group: {
			initial: { y: 0 },
			animate: {
				y: [0, -3, 0, -1, 0],
				transition: { duration: 0.8, ease: "easeInOut" },
			},
		},
	} satisfies Record<string, Variants>,
} as const;

function IconComponent({ size, ...props }: MapPinProps) {
	const { controls } = useAnimateIconContext();
	const variants = getVariants(animations);

	return (
		<motion.svg
			xmlns="http://www.w3.org/2000/svg"
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth={2}
			strokeLinecap="round"
			strokeLinejoin="round"
			{...props}
		>
			<motion.g variants={variants.group} initial="initial" animate={controls}>
				<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" />
				<circle cx="12" cy="10" r="3" />
			</motion.g>
		</motion.svg>
	);
}

function MapPin(props: MapPinProps) {
	return <IconWrapper icon={IconComponent} {...props} />;
}

export {
	animations,
	MapPin,
	MapPin as MapPinIcon,
	type MapPinProps,
	type MapPinProps as MapPinIconProps,
};
