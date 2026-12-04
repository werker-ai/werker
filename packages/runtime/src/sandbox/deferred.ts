import {
	write_sandbox_file,
	type Sandbox,
	type SandboxGrant,
} from '@werkerai/connections';

/**
 * A run's sandbox whose image is read only when the sandbox is first
 * used: a run that plans its own work picks the image while it runs,
 * after its tools were given the sandbox. `open` is the adapter's
 * `open` for an image; like it, it creates nothing by itself.
 *
 * Deleting never reads the image: a sandbox is found by its run, so
 * one a restarted worker never used is still deleted, opened with
 * `default_image` only to name it in the audit log.
 */
export function deferred_sandbox(
	run_id: string,
	image: () => Promise<string>,
	open: (image: string) => Sandbox,
	default_image: string,
): Sandbox {
	let inner: Sandbox | undefined;
	let opening: Promise<Sandbox> | undefined;
	// A grant refreshed before the sandbox was opened.
	let waiting_grant: SandboxGrant | undefined;
	let destroyed = false;

	const opened = (from: string) => {
		inner ??= open(from);

		return inner;
	};

	/** The sandbox, opened from the run's image on first use. */
	const used = async () => {
		if (inner) return inner;

		opening ??= image()
			.then(async (from) => {
				const sandbox = opened(from);

				if (waiting_grant && !destroyed) {
					await sandbox.refresh_grant(waiting_grant);
					waiting_grant = undefined;
				}

				return sandbox;
			})
			.catch((cause: unknown) => {
				opening = undefined;
				throw cause;
			});

		return opening;
	};

	return {
		// The run's ID until the sandbox has a name, as the audit log has it.
		get name() {
			return inner?.name ?? run_id;
		},
		async refresh_grant(grant) {
			if (destroyed) return;

			if (inner) return inner.refresh_grant(grant);
			waiting_grant = grant;
		},
		async upload(path, content) {
			const sandbox = await used();

			return sandbox.upload
				? sandbox.upload(path, content)
				: write_sandbox_file(sandbox, path, content);
		},
		async shell(command, signal) {
			return (await used()).shell(command, signal);
		},
		async read_file(path, max_bytes) {
			return (await used()).read_file(path, max_bytes);
		},
		async preview(port, seconds) {
			return (await used()).preview(port, seconds);
		},
		async stop() {
			// A sandbox never used by this worker has nothing to stop.
			await inner?.stop();
		},
		async destroy() {
			destroyed = true;
			// One being opened is deleted once it is open.
			await opening?.catch(() => {});
			await opened(default_image).destroy();
		},
	};
}
