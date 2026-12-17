import {
	createFileRoute,
	getRouteApi,
	useRouter,
} from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { LocationsForm } from "#/features/programs/components/locations-form";
import {
	retryProgramLocationsSync,
	updateProgramLocations,
} from "#/features/programs/programs.functions";
import type { ProgramView } from "#/features/programs/programs.server";
import type { WalletSyncResult } from "#/features/wallet-sync/wallet-sync";
import { FormAlert } from "@/components/form-alert";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

const programRoute = getRouteApi("/_authed/programs/$programId");

export const Route = createFileRoute("/_authed/programs/$programId/locations")({
	component: LocationsPage,
});

function LocationsPage() {
	const program = programRoute.useLoaderData();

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
			{/* One program's state never shows on another's page. */}
			<ProgramLocations key={program.id} program={program} />
		</section>
	);
}

function ProgramLocations({ program }: { program: ProgramView }) {
	const router = useRouter();
	const updateLocationsFn = useServerFn(updateProgramLocations);
	const [syncFailed, setSyncFailed] = useState(false);

	return (
		<>
			{syncFailed ? (
				<SyncFailedNotice
					programId={program.id}
					onRetried={(walletSync) => setSyncFailed(walletSync === "failed")}
				/>
			) : null}
			<LocationsForm
				// Saved stores come back rounded: the form starts again from them.
				key={JSON.stringify(program.locations)}
				programName={program.name}
				initialLocations={program.locations}
				onSubmit={async (locations) => {
					const { changed, walletSync } = await updateLocationsFn({
						data: { programId: program.id, locations },
					});
					setSyncFailed(walletSync === "failed");
					if (!changed) {
						toast.add({
							type: "info",
							title:
								walletSync === "synced"
									? "No changes: the cards were updated again."
									: "No changes to save.",
						});
						return;
					}
					toast.add({ type: "success", title: "Stores saved." });
					await router.invalidate();
				}}
			/>
		</>
	);
}

/** The stores are saved, but some wallets could not be reached. */
function SyncFailedNotice({
	programId,
	onRetried,
}: {
	programId: string;
	onRetried: (walletSync: WalletSyncResult) => void;
}) {
	const retryFn = useServerFn(retryProgramLocationsSync);
	const [pending, setPending] = useState(false);

	async function retry() {
		setPending(true);
		try {
			const { walletSync } = await retryFn({ data: { programId } });
			if (walletSync === "synced") {
				toast.add({ type: "success", title: "Cards updated." });
			}
			onRetried(walletSync);
		} catch {
			onRetried("failed");
		} finally {
			setPending(false);
		}
	}

	return (
		<div className="flex flex-col items-start gap-2">
			<FormAlert>
				The stores are saved, but some wallet cards could not be updated: they
				may not show them yet.
			</FormAlert>
			<Button variant="outline" size="sm" disabled={pending} onClick={retry}>
				{pending ? "Updating…" : "Update the cards again"}
			</Button>
		</div>
	);
}
