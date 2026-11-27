/** Why a preview could not be started, with what was printed. */
export class PreviewFailure extends Error {
	readonly output: string | null;

	constructor(message: string, output: string | null = null) {
		super(message);
		this.name = 'PreviewFailure';
		this.output = output;
	}
}
