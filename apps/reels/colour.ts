/**
 * Browsers read an HD video as limited-range BT.709. Screenshots are
 * full-range, so without this the app's colours come out wrong.
 */
export const colour_filter = (size: string) =>
	`scale=${size}:out_range=tv:out_color_matrix=bt709,format=yuv420p`;

export const colour_flags: readonly string[] = [
	'-color_range',
	'tv',
	'-colorspace',
	'bt709',
	'-color_primaries',
	'bt709',
	'-color_trc',
	'bt709',
];
