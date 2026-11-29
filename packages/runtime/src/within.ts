/** The promise, or a rejection once `ms` have passed. */
export async function within<T>(work: Promise<T>, ms: number) {
	let timer: ReturnType<typeof setTimeout> | undefined;

	const late = new Promise<never>((_, reject) => {
		timer = setTimeout(
			() => reject(new Error(`no answer in ${ms / 1000} s`)),
			ms,
		);
	});

	try {
		return await Promise.race([work, late]);
	} finally {
		clearTimeout(timer);
	}
}
