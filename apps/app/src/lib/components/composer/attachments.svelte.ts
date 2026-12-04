import type { AttachmentLimits } from '@werkerai/domain';
import {
	attachment_image_edge,
	attachment_problem,
	long_paste_chars,
	pasted_file_name,
} from '@werkerai/rules';

/** Images the browser can shrink; a GIF may move, so it is kept. */
const shrinkable = new Set(['image/png', 'image/jpeg', 'image/webp']);

/**
 * The image at most `edge` pixels on its longer side, as WebP. The
 * file itself when it is already small enough, is not an image the
 * browser can shrink, or cannot be read.
 */
export async function shrink_image(
	file: File,
	edge = attachment_image_edge,
): Promise<File> {
	if (!shrinkable.has(file.type)) return file;

	try {
		const bitmap = await createImageBitmap(file);
		const scale = edge / Math.max(bitmap.width, bitmap.height);

		if (scale >= 1) {
			bitmap.close();

			return file;
		}

		const canvas = new OffscreenCanvas(
			Math.round(bitmap.width * scale),
			Math.round(bitmap.height * scale),
		);

		canvas
			.getContext('2d')
			?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		bitmap.close();

		const blob = await canvas.convertToBlob({
			type: 'image/webp',
			quality: 0.85,
		});

		const name = file.name.replace(/\.[^.]+$/, '') + '.webp';

		return new File([blob], name, { type: 'image/webp' });
	} catch {
		return file;
	}
}

/** One attached file, with a preview address for an image. */
export type Attached = {
	key: number;
	file: File;
	preview: string | null;
};

/**
 * The files attached on /new: added by picking, pasting or dropping,
 * images shrunk first, and kept in the form's file input so they are
 * sent with it. `limits` is null where nothing can be attached.
 */
export class Attachments {
	list = $state<Attached[]>([]);
	/** Images still being shrunk. */
	adding = $state(0);
	#next = 0;
	#limits: () => AttachmentLimits | null;
	#input: () => HTMLInputElement | null;

	constructor(
		limits: () => AttachmentLimits | null,
		input: () => HTMLInputElement | null,
	) {
		this.#limits = limits;
		this.#input = input;
	}

	get enabled() {
		return this.#limits() !== null;
	}

	/** What may be attached; null where nothing can be. */
	get limits() {
		return this.#limits();
	}

	/** Whether what is attached can be sent now. */
	get ready() {
		return !this.problem && this.adding === 0;
	}

	/** Why the files cannot be sent, or null. */
	get problem() {
		const limits = this.#limits();

		return limits
			? attachment_problem(
					this.list.map(({ file }) => file),
					limits,
				)
			: null;
	}

	async add(files: Iterable<File>) {
		if (!this.enabled) return;
		const given = [...files];

		this.adding += given.length;

		try {
			const shrunk = await Promise.all(
				given.map((f) => shrink_image(f)),
			);

			this.list = [
				...this.list,
				...shrunk.map((file) => ({
					key: this.#next++,
					file,
					preview: file.type.startsWith('image/')
						? URL.createObjectURL(file)
						: null,
				})),
			];
		} finally {
			this.adding -= given.length;
		}

		this.#sync();
	}

	remove(key: number) {
		const gone = this.list.find((item) => item.key === key);

		if (gone?.preview) URL.revokeObjectURL(gone.preview);
		this.list = this.list.filter((item) => item.key !== key);
		this.#sync();
	}

	/**
	 * A paste of files attaches them; a paste of long text becomes a
	 * file instead of filling the box. True when it was taken.
	 */
	paste(event: ClipboardEvent) {
		const data = event.clipboardData;

		if (!this.enabled || !data) return false;

		if (data.files.length) {
			event.preventDefault();
			void this.add(data.files);

			return true;
		}

		const text = data.getData('text/plain');

		if (text.length <= long_paste_chars) return false;
		event.preventDefault();
		void this.add([
			new File([text], pasted_file_name, { type: 'text/plain' }),
		]);

		return true;
	}

	/**
	 * Files are being dragged over the page. Entering and leaving each
	 * element underneath fires again, so a count says when they left.
	 */
	dragging = $state(false);
	#depth = 0;

	#carries_files(event: DragEvent) {
		return (
			this.enabled &&
			(event.dataTransfer?.types.includes('Files') ?? false)
		);
	}

	dragenter(event: DragEvent) {
		if (!this.#carries_files(event)) return;
		event.preventDefault();
		this.#depth++;
		this.dragging = true;
	}

	/** Lets files be dropped anywhere on the page. */
	dragover(event: DragEvent) {
		if (this.#carries_files(event)) event.preventDefault();
	}

	dragleave() {
		this.#depth = Math.max(0, this.#depth - 1);

		if (this.#depth === 0) this.dragging = false;
	}

	drop(event: DragEvent) {
		this.#depth = 0;
		this.dragging = false;

		if (!this.enabled || !event.dataTransfer?.files.length) return;
		event.preventDefault();
		void this.add(event.dataTransfer.files);
	}

	/** Puts the list in the form's file input, which is what is sent. */
	#sync() {
		const input = this.#input();

		if (!input) return;
		const transfer = new DataTransfer();

		for (const { file } of this.list) transfer.items.add(file);
		input.files = transfer.files;
		// So the form sees the change, as it would a person's.
		input.dispatchEvent(new Event('input', { bubbles: true }));
	}
}
