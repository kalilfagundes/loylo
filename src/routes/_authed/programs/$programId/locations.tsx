import {
	createFileRoute,
	getRouteApi,
	useRouter,
} from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { LocationsForm } from "#/features/programs/components/locations-form";
import { updateProgramLocations } from "#/features/programs/programs.functions";
import { FormAlert } from "@/components/form-alert";
import { toast } from "@/components/ui/toast";

const programRoute = getRouteApi("/_authed/programs/$programId");

export const Route = createFileRoute("/_authed/programs/$programId/locations")({
	component: LocationsPage,
});

function LocationsPage() {
	const program = programRoute.useLoaderData();
	const router = useRouter();
	const updateLocationsFn = useServerFn(updateProgramLocations);
	const [syncFailed, setSyncFailed] = useState(false);

	if (program.role !== "admin") {
		return (
			<p className="text-muted-foreground">
				Only the program's admins can change its stores.
			</p>
		);
	}

	return (
		<section className="flex max-w-xl flex-col gap-6">
			<div className="flex flex-col gap-2">
				<h2 className="font-semibold text-lg">Stores</h2>
				<p className="text-muted-foreground text-sm">
					When customers are near one of your stores, their phone can bring the
					card forward. On iPhone it appears on the lock screen with your text.
					On Android, Google Wallet sends its own notification.
				</p>
				<p className="text-muted-foreground text-sm">
					The phone decides whether to show it, depending on its settings and
					location permissions: treat it as a bonus, not a guaranteed message.
				</p>
			</div>
			<FormAlert>
				{syncFailed
					? "The stores are saved, but some wallet cards could not be updated. Save again to retry."
					: null}
			</FormAlert>
			<LocationsForm
				// Saved stores come back rounded: the form starts again from them.
				key={`${program.id}:${JSON.stringify(program.locations)}`}
				programName={program.name}
				initialLocations={program.locations}
				onSubmit={async (locations) => {
					const { walletSync } = await updateLocationsFn({
						data: { programId: program.id, locations },
					});
					await router.invalidate();
					setSyncFailed(walletSync === "failed");
					toast.add({ type: "success", title: "Stores saved." });
				}}
			/>
		</section>
	);
}
