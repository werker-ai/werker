import type {
	PreviewPlan,
	ProjectPreview,
	ProjectPreviewView,
} from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import PreviewPanel from './preview-panel.svelte';

const own_origin = 'https://werker.example';

const plan: PreviewPlan = {
	source: 'static',
	install: null,
	start: 'node serve.js',
	port: 8080,
	assumed:
		'Assumed a site of plain files: the project’s files served as they are on port 8080.',
};

const preview = (part: Partial<ProjectPreview>): ProjectPreview => ({
	id: 'preview-1',
	project_id: 'project-1',
	commit_id: 'a'.repeat(40),
	status: 'queued',
	stopping: false,
	plan: null,
	url: null,
	error: null,
	output: null,
	created_at: '2026-11-27 12:00:00+00',
	expires_at: '2026-11-27 12:30:00+00',
	...part,
});

const shown = async (
	part: Partial<ProjectPreview> | null,
	props: { can_start?: boolean; busy?: boolean } = {},
) => {
	const view: ProjectPreviewView = {
		support: { available: true },
		preview: part && preview(part),
	};

	const onstart = vi.fn();
	const onstop = vi.fn();

	const rendered = await render(PreviewPanel, {
		view,
		own_origin,
		can_start: props.can_start ?? true,
		busy: props.busy ?? false,
		onstart,
		onstop,
	});

	return { onstart, onstop, rendered };
};

test('a version never previewed offers to run it', async () => {
	const { onstart } = await shown(null);

	await page.getByRole('button', { name: 'Run it' }).click();
	expect(onstart).toHaveBeenCalledOnce();
	await expect
		.element(page.getByText(/runs in the sandbox, not on Werker/))
		.toBeVisible();
});

test.each([
	['queued', 'Waiting for a worker…'],
	['sandbox', 'Starting a sandbox…'],
	['installing', 'Installing…'],
	['starting', 'Starting the project…'],
] as const)(
	'a preview being started says where it is (%s) and can be stopped',
	async (status, said) => {
		const { onstop } = await shown({ status, plan });

		await expect
			.element(page.getByRole('status'))
			.toHaveTextContent(said);
		// What was assumed is said while it starts.
		await expect
			.element(page.getByText(/Assumed a site of plain files/))
			.toBeVisible();
		await expect
			.element(page.getByRole('button', { name: 'Run it' }))
			.not.toBeInTheDocument();
		await page.getByRole('button', { name: 'Stop' }).click();
		expect(onstop).toHaveBeenCalledExactlyOnceWith('preview-1');
	},
);

test('a running preview links to the provider’s address in a new tab, and says when it stops', async () => {
	await shown({
		status: 'running',
		plan: { ...plan, source: 'file', assumed: null },
		url: 'https://8080-abc.sbx.provider.example',
	});

	const link = page.getByRole('link', {
		name: 'Open the running site',
	});

	await expect
		.element(link)
		.toHaveAttribute(
			'href',
			'https://8080-abc.sbx.provider.example/',
		);
	await expect.element(link).toHaveAttribute('target', '_blank');
	await expect
		.element(link)
		.toHaveAttribute('rel', 'noopener noreferrer');
	await expect
		.element(page.getByText(/Stops by itself at/))
		.toBeVisible();
	await expect
		.element(
			page.getByText(
				/From werker\.preview\.json: “node serve\.js” on port 8080\./,
			),
		)
		.toBeVisible();
	await expect
		.element(page.getByRole('button', { name: 'Stop' }))
		.toBeEnabled();
});

test('an address on Werker’s own origin, or one that is no web address, is never a link', async () => {
	const { rendered } = await shown({
		status: 'running',
		url: 'https://werker.example/files',
	});

	await expect
		.element(page.getByText(/cannot be opened safely/))
		.toBeVisible();
	await expect
		.element(page.getByRole('link'))
		.not.toBeInTheDocument();

	await rendered.rerender({
		view: {
			support: { available: true },
			preview: preview({
				status: 'running',
				url: 'javascript:alert(1)',
			}),
		},
	});
	await expect
		.element(page.getByRole('link'))
		.not.toBeInTheDocument();
});

test('a failure says why, shows the last lines printed, and offers to run it again', async () => {
	const { onstart } = await shown({
		status: 'failed',
		plan,
		error:
			'The project stopped before anything listened on port 4000.',
		output: 'Error: Cannot find module missing.js\n',
	});

	await expect
		.element(page.getByText(/It could not be started\./))
		.toBeVisible();
	await expect
		.element(page.getByText(/stopped before anything listened/))
		.toBeVisible();
	await expect
		.element(page.getByText(/Cannot find module missing\.js/))
		.toBeVisible();
	await page.getByRole('button', { name: 'Run it again' }).click();
	expect(onstart).toHaveBeenCalledOnce();
});

test('a stopped or expired preview says its sandbox is gone', async () => {
	const { rendered } = await shown({ status: 'stopped' });

	await expect
		.element(page.getByText(/Stopped\. Its sandbox was deleted\./))
		.toBeVisible();

	await rendered.rerender({
		view: {
			support: { available: true },
			preview: preview({ status: 'expired' }),
		},
	});
	await expect
		.element(page.getByText(/Its time ran out/))
		.toBeVisible();
});

test('a stop that was asked for shows as stopping and cannot be asked again', async () => {
	await shown({
		status: 'running',
		stopping: true,
		url: 'https://x.example',
	});

	await expect
		.element(page.getByRole('button', { name: 'Stopping…' }))
		.toBeDisabled();
});

test('an instance that cannot preview says why and offers nothing to press', async () => {
	await render(PreviewPanel, {
		view: {
			support: { available: false, reason: 'adapter' },
			preview: null,
		},
		own_origin,
		can_start: true,
		onstart: vi.fn(),
		onstop: vi.fn(),
	});

	await expect
		.element(page.getByText(/run on a Docker host/))
		.toBeVisible();
	await expect
		.element(page.getByRole('button', { name: 'Run it' }))
		.toBeDisabled();
});

test('a role that cannot start runs cannot start or stop a preview', async () => {
	const { rendered } = await shown(null, { can_start: false });

	await expect
		.element(page.getByText(/Your role cannot start runs/))
		.toBeVisible();
	await expect
		.element(page.getByRole('button', { name: 'Run it' }))
		.toBeDisabled();

	await rendered.rerender({
		view: {
			support: { available: true },
			preview: preview({
				status: 'running',
				url: 'https://x.example',
			}),
		},
	});
	await expect
		.element(page.getByRole('button', { name: 'Stop' }))
		.toBeDisabled();
});
