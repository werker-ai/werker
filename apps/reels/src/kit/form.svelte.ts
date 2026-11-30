import { SvelteMap } from 'svelte/reactivity';
import { ask, type Sent } from './handlers.ts';

type Submitting = {
	form: HTMLFormElement;
	data: Record<string, Sent>;
	submit: () => Promise<boolean> & {
		updates: () => Promise<boolean>;
	};
};

type Enhance = (options: Submitting) => void | Promise<void>;

/** Not sent through `oninput`: their value is not typed. */
const picked_types = new Set(['hidden', 'radio', 'checkbox']);

/** Field types whose value is fixed where the field is written. */
const fixed_types = new Set(['hidden', 'submit', 'radio']);

const submit_with = (
	name: string,
	key: string | undefined,
	event: SubmitEvent,
	enhance?: Enhance,
) => {
	event.preventDefault();
	const form = event.currentTarget;

	if (!(form instanceof HTMLFormElement)) return;

	const data = Object.fromEntries(
		new FormData(form, event.submitter),
	);

	const submit = () => {
		const done = Promise.resolve(ask(name, { ...data, key })).then(
			() => true,
		);

		return Object.assign(done, { updates: () => done });
	};

	if (enhance) void enhance({ form, data, submit });
	else void submit();
};

/** The attributes a field's `as()` spreads on its element. */
const attributes = (
	values: SvelteMap<string, Sent>,
	name: string,
	type: string,
	value?: Sent,
) => {
	if (fixed_types.has(type)) return { type, name, value };

	const typed = {
		name,
		get value() {
			return values.get(name) ?? value ?? '';
		},
	};

	// A textarea or select has no type.
	return type === 'text'
		? typed
		: Object.defineProperties(
				{ type },
				Object.getOwnPropertyDescriptors(typed),
			);
};

type FieldPart =
	| Field
	| (() => Sent)
	| ((value: Sent) => SvelteMap<string, Sent>)
	| ((type: string, value?: Sent) => ReturnType<typeof attributes>);

/** A part is a method, or the field under that name. */
interface Field {
	readonly [part: string]: FieldPart;
}

/** A field by its path: `fields.answers[0]`, `fields.model_id`. */
const field = (
	values: SvelteMap<string, Sent>,
	path: string,
): Field =>
	new Proxy<Field>(
		{},
		{
			get: (_, prop) => {
				const key = String(prop);

				if (key === 'value') return () => values.get(path) ?? '';

				if (key === 'set')
					return (value: Sent) => values.set(path, value);

				if (key === 'issues' || key === 'allIssues')
					return () => undefined;

				if (key === 'as')
					return (type: string, value?: Sent) =>
						attributes(values, path, type, value);

				if (/^\d+$/.test(key))
					return field(values, `${path}[${key}]`);

				return field(values, path ? `${path}.${key}` : key);
			},
		},
	);

const forms = new Map<string, ReturnType<typeof make_form>>();

const make_form = (name: string, key?: string): object => {
	const values = new SvelteMap<string, Sent>();

	const instance = {
		method: 'POST',
		action: '',
		onsubmit: (event: SubmitEvent) => submit_with(name, key, event),
		// As SvelteKit's form does: typing in a named field sets it.
		oninput: ({ target }: Event) => {
			if (
				target instanceof HTMLTextAreaElement ||
				(target instanceof HTMLInputElement &&
					!picked_types.has(target.type))
			)
				values.set(target.name, target.value);
		},
	};

	// Not enumerable, as in SvelteKit: the form is spread on an element.
	return Object.defineProperties(instance, {
		enhance: {
			value: (enhance: Enhance) => ({
				...instance,
				onsubmit: (event: SubmitEvent) =>
					submit_with(name, key, event, enhance),
			}),
		},
		preflight: { value: () => instance },
		validate: { value: async () => {} },
		fields: { value: field(values, '') },
		pending: { value: 0 },
		result: { value: undefined },
		for: {
			value: (id: string) => {
				const at = `${name}:${id}`;
				const form = forms.get(at) ?? make_form(name, id);
				forms.set(at, form);

				return form;
			},
		},
	});
};

export const fake_form = (name: string) => make_form(name);
