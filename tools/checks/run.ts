import { fileURLToPath } from 'node:url';
import { inspect_boundaries } from './boundaries.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const { issues, source_count } = inspect_boundaries(root);

for (const issue of issues) {
	console.error(`${issue.file}:${issue.line}: ${issue.message}`);
}

console.log(
	`Boundary checks: ${issues.length} violations in ${source_count} source files.`,
);

if (issues.length) process.exitCode = 1;
