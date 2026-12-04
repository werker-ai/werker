import { expect, test } from 'vitest';
import { media_type_for } from './media-types.ts';

test('names media types by extension, binary when unknown', () => {
	expect(media_type_for('report.CSV')).toBe('text/csv');
	expect(media_type_for('chart.png')).toBe('image/png');
	expect(media_type_for('data.bin')).toBe('application/octet-stream');
	expect(media_type_for('README')).toBe('application/octet-stream');
});
