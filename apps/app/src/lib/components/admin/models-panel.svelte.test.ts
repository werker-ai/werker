import {
	allow_all_models,
	set_allowed_models,
} from '#lib/remote/admin.remote.js';
import type {
	WorkspaceModel,
	WorkspaceModels,
} from '@werkerai/domain';
import * as Tooltip from '@werkerai/ui/tooltip';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import ModelsPanel from './models-panel.svelte';

vi.mock('#lib/remote/admin.remote.js', () => ({
	allow_all_models: vi.fn(),
	check_models: vi.fn(),
	get_models: vi.fn(),
	set_allowed_models: vi.fn(),
}));

const model = (
	id: string,
	label: string,
	state: Pick<WorkspaceModel, 'available' | 'allowed'>,
): WorkspaceModel => ({
	id,
	label,
	adapter: 'openai',
	connection_id: 'connection',
	...state,
});

const restricted: WorkspaceModels = {
	checks: [
		{
			connection_id: 'connection',
			adapter: 'openai',
			checked_at: null,
			error: null,
		},
	],
	models: [
		model('fast', 'Fast', { available: true, allowed: true }),
		model('deep', 'Deep', { available: true, allowed: false }),
		model('retired', 'Retired', { available: false, allowed: true }),
	],
	restricted: true,
};

const save = () =>
	page.getByRole('button', { name: 'Save', exact: true });

const allow = (label: string) =>
	page.getByRole('switch', { name: `Allow ${label}` });

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(allow_all_models).mockResolvedValue(undefined);
	vi.mocked(set_allowed_models).mockResolvedValue(undefined);
});

test('shows what is allowed, each check and a switch per model, with nothing to save until one changes', async () => {
	await render(
		ModelsPanel,
		{ settings: restricted },
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(page.getByText('Only the 1 allowed model can be used.'))
		.toBeVisible();
	await expect
		.element(page.getByText('openai: not checked yet'))
		.toBeVisible();
	await expect.element(allow('Fast')).toBeChecked();
	await expect.element(allow('Deep')).not.toBeChecked();
	// A model the provider's key cannot use is off and cannot be switched.
	await expect.element(allow('Retired')).not.toBeChecked();
	await expect.element(allow('Retired')).toBeDisabled();
	await expect.element(save()).not.toBeInTheDocument();
});

test('switching a model off saves the models still on, then has nothing left to save', async () => {
	await render(
		ModelsPanel,
		{
			settings: {
				...restricted,
				models: [
					model('fast', 'Fast', { available: true, allowed: true }),
					model('deep', 'Deep', { available: true, allowed: true }),
				],
				restricted: false,
			},
		},
		{ wrapper: Tooltip.Provider },
	);

	await expect
		.element(page.getByText('Every available model is allowed.'))
		.toBeVisible();
	await allow('Deep').click();
	await expect.element(allow('Deep')).not.toBeChecked();
	await save().click();

	expect(set_allowed_models).toHaveBeenCalledWith(['fast']);
	expect(allow_all_models).not.toHaveBeenCalled();
	await expect.element(save()).not.toBeInTheDocument();
});

test('switching the last available model on saves as allow all', async () => {
	await render(
		ModelsPanel,
		{ settings: restricted },
		{ wrapper: Tooltip.Provider },
	);

	await allow('Deep').click();
	await save().click();

	expect(allow_all_models).toHaveBeenCalledOnce();
	expect(set_allowed_models).not.toHaveBeenCalled();
});

test('All on switches every available model on and saves as allow all', async () => {
	await render(
		ModelsPanel,
		{ settings: restricted },
		{ wrapper: Tooltip.Provider },
	);

	await page.getByRole('button', { name: 'All on' }).click();

	await expect.element(allow('Deep')).toBeChecked();
	await expect.element(allow('Retired')).not.toBeChecked();
	await expect
		.element(page.getByRole('button', { name: 'All on' }))
		.not.toBeInTheDocument();
	await save().click();

	expect(allow_all_models).toHaveBeenCalledOnce();
	expect(set_allowed_models).not.toHaveBeenCalled();
});

test('All off cannot be saved, and Cancel puts the switches back', async () => {
	await render(
		ModelsPanel,
		{ settings: restricted },
		{ wrapper: Tooltip.Provider },
	);

	await page.getByRole('button', { name: 'All off' }).click();

	await expect.element(allow('Fast')).not.toBeChecked();
	await expect
		.element(page.getByText('Switch on at least one model to save.'))
		.toBeVisible();
	await expect.element(save()).toBeDisabled();
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect.element(allow('Fast')).toBeChecked();
	await expect.element(save()).not.toBeInTheDocument();
	expect(set_allowed_models).not.toHaveBeenCalled();
});

test('a failed save shows why and keeps the change', async () => {
	vi.mocked(set_allowed_models).mockRejectedValueOnce({
		body: { message: 'Only an admin can change models.' },
	});
	await render(
		ModelsPanel,
		{
			settings: {
				...restricted,
				models: [
					model('fast', 'Fast', { available: true, allowed: true }),
					model('deep', 'Deep', { available: true, allowed: true }),
				],
			},
		},
		{ wrapper: Tooltip.Provider },
	);

	await allow('Deep').click();
	await save().click();

	await expect
		.element(page.getByRole('alert'))
		.toHaveTextContent('Only an admin can change models.');
	await expect.element(allow('Deep')).not.toBeChecked();
	await expect.element(save()).toBeEnabled();
});
