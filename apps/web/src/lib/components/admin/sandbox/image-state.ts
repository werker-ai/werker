import type { SandboxImage } from '@werkerai/domain';

/**
 * What the Images card says about one image: `off` when no sandbox
 * provider is set up, so nothing can be probed; `probing` while a
 * probe is due; `failed` when the last one failed; `probed` when
 * what it has is known.
 */
export type ImageState = 'off' | 'probing' | 'failed' | 'probed';

export function image_state(
	image: Pick<SandboxImage, 'probing' | 'probe_error'>,
	sandboxes_on: boolean,
): ImageState {
	if (!sandboxes_on) return 'off';

	if (image.probing) return 'probing';

	return image.probe_error ? 'failed' : 'probed';
}
