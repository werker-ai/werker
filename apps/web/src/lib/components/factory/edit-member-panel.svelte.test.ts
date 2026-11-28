import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';

const update_factory_member = vi.fn().mockResolvedValue(undefined);
const refresh = vi.fn().mockResolvedValue(undefined);

vi.mock('#lib/factories.remote.js', () => ({
	get_builtin_room_settings: async () => ({
		conversation_prompt: 'Built-in prompt',
		turn_limit: 6,
	}),
	get_factory: () => ({ refresh }),
	update_factory_member,
}));

vi.mock('#lib/runs.remote.js', () => ({
	get_run_models: async () => [
		{ id: 'model', label: 'First', adapter: 'test' },
		{ id: 'other', label: 'Other', adapter: 'test' },
	],
	get_capabilities: async () => ['shell@1', 'classify@1'],
}));

const member = {
	id: 'member',
	agent_id: 'agent',
	team_id: null,
	name: 'Lead',
	instructions: 'Lead the team',
	role: 'lead' as const,
	responsibilities: 'Coordinate',
	model_id: 'model',
	allowed_tools: ['shell' as const],
};

test('saves the edited member to the factory and closes', async () => {
	const { default: panel } =
		await import('./edit-member-panel.svelte');

	const done = vi.fn();
	await render(panel, {
		factory_id: 'factory',
		member,
		prompt: null,
		done,
	});
	await page.getByRole('textbox', { name: 'Name' }).fill('Scout');
	await page.getByRole('button', { name: 'Save' }).click();
	await vi.waitFor(() => expect(done).toHaveBeenCalled());
	expect(update_factory_member).toHaveBeenCalledWith({
		factory_id: 'factory',
		member_id: 'member',
		agent: { name: 'Scout', instructions: 'Lead the team' },
		model_id: 'model',
		responsibilities: 'Coordinate',
		allowed_tools: ['shell'],
	});
	expect(refresh).toHaveBeenCalled();
});
