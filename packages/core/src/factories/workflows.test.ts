import {
	attach_factory_workflow,
	factory_workflow_attach_input,
	factory_workflow_input,
	factory_workflow_text_limit,
	list_factory_workflows,
} from '@werkerai/core';
import {
	insert_factory_workflow,
	list_factory_workflows as db_list_factory_workflows,
	type Db,
} from '@werkerai/db';
import * as v from 'valibot';
import { expect, test, vi } from 'vitest';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	insert_factory_workflow: vi.fn(),
	list_factory_workflows: vi.fn(async () => []),
}));

// SAFETY: validation paths don't access the DB; the insert test mocks it.
const db = {} as Db;
const factory_id = '00000000-0000-4000-8000-000000000001';
const workflow_id = '00000000-0000-4000-8000-000000000002';

test('a workflow can be attached as available, with no kind of work', () => {
	const parsed = v.parse(factory_workflow_input, {
		workflow_id,
		requirement: 'available',
	});

	expect(parsed.requirement).toBe('available');
	expect(parsed.kind_of_work).toBeUndefined();
});

test('a workflow can be attached as required for a named kind of work', () => {
	const parsed = v.parse(factory_workflow_input, {
		workflow_id,
		requirement: 'required',
		kind_of_work: 'every article it delivers',
		applies_when: 'before delivery',
	});

	expect(parsed.requirement).toBe('required');
	expect(parsed.kind_of_work).toBe('every article it delivers');
	expect(parsed.applies_when).toBe('before delivery');
});

test('a required attachment must name the kind of work it is for', () => {
	expect(() =>
		v.parse(factory_workflow_input, {
			workflow_id,
			requirement: 'required',
		}),
	).toThrow();

	expect(() =>
		v.parse(factory_workflow_input, {
			workflow_id,
			requirement: 'required',
			kind_of_work: '   ',
		}),
	).toThrow();
});

test('the requirement is stored on the attachment, not the workflow', async () => {
	const insert = vi.mocked(insert_factory_workflow);

	await attach_factory_workflow(db, 'workspace', factory_id, {
		workflow_id,
		requirement: 'available',
	});
	await attach_factory_workflow(db, 'workspace', factory_id, {
		workflow_id,
		requirement: 'required',
		kind_of_work: 'every article it delivers',
	});

	expect(insert).toHaveBeenCalledTimes(2);
	// The same workflow, the same factory: the terms differ per call.
	expect(insert.mock.calls[0]?.[3]).toEqual({
		workflow_id,
		requirement: 'available',
	});
	expect(insert.mock.calls[1]?.[3]).toEqual({
		workflow_id,
		requirement: 'required',
		kind_of_work: 'every article it delivers',
	});
});

test("listing a factory's attachments is scoped by workspace and factory", async () => {
	const list = vi.mocked(db_list_factory_workflows);

	list.mockResolvedValueOnce([
		{
			id: 'attachment',
			factory_id,
			workflow_id,
			workflow_name: 'Editorial review',
			requirement: 'required',
			kind_of_work: 'every article it delivers',
			applies_when: '',
			created_at: '2026-01-01T00:00:00Z',
		},
	]);

	const attachments = await list_factory_workflows(
		db,
		'workspace',
		factory_id,
	);

	expect(attachments).toHaveLength(1);
	expect(attachments[0]?.requirement).toBe('required');
	expect(attachments[0]?.kind_of_work).toBe(
		'every article it delivers',
	);
	expect(list).toHaveBeenCalledWith(db, 'workspace', factory_id);
});

// The write path is the operation's input schema: it is what the app's
// remote command and the HTTP/MCP operations both validate against.
const attach_path = factory_workflow_attach_input;
const long = 'x'.repeat(factory_workflow_text_limit + 1);

test('the write path accepts a valid available attachment', () => {
	const parsed = v.parse(attach_path, {
		factory_id,
		workflow_id,
		requirement: 'available',
	});

	expect(parsed.requirement).toBe('available');
});

test('the write path accepts a valid required attachment', () => {
	const parsed = v.parse(attach_path, {
		factory_id,
		workflow_id,
		requirement: 'required',
		kind_of_work: 'every article it delivers',
		applies_when: 'before delivery',
	});

	expect(parsed.kind_of_work).toBe('every article it delivers');
});

test('the write path rejects a required attachment with no kind of work', () => {
	expect(() =>
		v.parse(attach_path, {
			factory_id,
			workflow_id,
			requirement: 'required',
		}),
	).toThrow();

	expect(() =>
		v.parse(attach_path, {
			factory_id,
			workflow_id,
			requirement: 'required',
			kind_of_work: '   ',
		}),
	).toThrow();
});

test('the write path rejects over-limit text before it is saved', () => {
	expect(() =>
		v.parse(attach_path, {
			factory_id,
			workflow_id,
			requirement: 'required',
			kind_of_work: long,
		}),
	).toThrow();

	expect(() =>
		v.parse(attach_path, {
			factory_id,
			workflow_id,
			requirement: 'available',
			applies_when: long,
		}),
	).toThrow();
});

test('a valid attachment saves through the real write path', async () => {
	const insert = vi.mocked(insert_factory_workflow);

	insert.mockResolvedValueOnce('attachment');

	const parsed = v.parse(attach_path, {
		factory_id,
		workflow_id,
		requirement: 'required',
		kind_of_work: 'every article it delivers',
	});

	const { factory_id: id, ...attachment } = parsed;

	const saved = await attach_factory_workflow(
		db,
		'workspace',
		id,
		attachment,
	);

	expect(saved).toBe('attachment');
	expect(insert).toHaveBeenCalledWith(db, 'workspace', factory_id, {
		workflow_id,
		requirement: 'required',
		kind_of_work: 'every article it delivers',
		applies_when: undefined,
	});
});
