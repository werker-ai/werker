<script lang="ts">
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { failure_message } from '#lib/failure-message.js';
	import { observability_copy as copy } from '#lib/messaging.js';
	import {
		get_prices,
		save_prices,
	} from '#lib/observability.remote.js';
	import TrashIcon from '@lucide/svelte/icons/trash-2';
	import {
		sandbox_adapter_names,
		sandbox_default_size,
		type PriceList,
	} from '@werkerai/domain';
	import { untrack } from 'svelte';

	// Prices are typed as text, so an empty field means "no price".
	type Draft = {
		sandboxes: { adapter: string; cpu: string; gib: string }[];
		services: { service: string; per_call: string }[];
	};

	const text = (value: number | null | undefined) =>
		value === null || value === undefined ? '' : String(value);

	const from_saved = (prices: PriceList): Draft => ({
		sandboxes: sandbox_adapter_names.map((adapter) => {
			const price = prices.sandboxes.find(
				(item) => item.adapter === adapter,
			);

			return {
				adapter,
				cpu: text(price?.cpu_second),
				gib: text(price?.gib_second),
			};
		}),
		services: prices.services.map((price) => ({
			service: price.service,
			per_call: String(price.per_call),
		})),
	});

	const saved = $derived(await get_prices());
	let draft = $state<Draft>(untrack(() => from_saved(saved)));
	let saving = $state(false);
	let problem = $state<string | null>(null);
	let done = $state(false);

	/** A typed price: null when empty, NaN when not a price. */
	const price_of = (value: string) => {
		const trimmed = value.trim();

		if (!trimmed) return null;
		const parsed = Number(trimmed);

		return Number.isFinite(parsed) && parsed >= 0
			? parsed
			: Number.NaN;
	};

	const invalid = (value: string) => Number.isNaN(price_of(value));

	const has_problem = $derived(
		draft.sandboxes.some(
			(row) => invalid(row.cpu) || invalid(row.gib),
		) ||
			draft.services.some(
				(row) =>
					invalid(row.per_call) ||
					(row.service.trim() !== '' &&
						price_of(row.per_call) === null),
			),
	);

	async function save() {
		saving = true;
		problem = null;
		done = false;

		try {
			await save_prices({
				sandboxes: sandbox_adapter_names.flatMap((adapter) => {
					const row = draft.sandboxes.find(
						(item) => item.adapter === adapter,
					);

					const cpu_second = price_of(row?.cpu ?? '');
					const gib_second = price_of(row?.gib ?? '');

					return cpu_second === null && gib_second === null
						? []
						: [{ adapter, cpu_second, gib_second }];
				}),
				services: draft.services.flatMap((row) => {
					const per_call = price_of(row.per_call);

					return row.service.trim() && per_call !== null
						? [{ service: row.service.trim(), per_call }]
						: [];
				}),
			});
			draft = from_saved(await get_prices());
			done = true;
		} catch (failure) {
			problem = failure_message(failure);
		} finally {
			saving = false;
		}
	}

	const size_note = (adapter: string) => {
		const size = sandbox_adapter_names.find(
			(name) => name === adapter,
		);

		const fallback = size ? sandbox_default_size[size] : null;

		return fallback
			? copy.default_size(fallback.cpus, fallback.memory_mb)
			: copy.no_default_size;
	};
</script>

<Card.Root class="max-w-5xl">
	<Card.Header>
		<Card.Title>{copy.prices_title}</Card.Title>
		<Card.Description>{copy.prices_description}</Card.Description>
	</Card.Header>
	<Card.Content class="grid gap-6">
		<Field.Set>
			<Field.Legend>{copy.sandbox_prices}</Field.Legend>
			{#each draft.sandboxes as row (row.adapter)}
				<Field.Group class="gap-2">
					<p class="font-mono text-sm">{row.adapter}</p>
					<div class="grid gap-3 sm:grid-cols-2">
						<Field.Field data-invalid={invalid(row.cpu) || undefined}>
							<Field.Label for="cpu-{row.adapter}">
								{copy.cpu_second}
							</Field.Label>
							<Input
								id="cpu-{row.adapter}"
								inputmode="decimal"
								placeholder="0.00001"
								bind:value={row.cpu}
								aria-invalid={invalid(row.cpu)}
							/>
						</Field.Field>
						<Field.Field data-invalid={invalid(row.gib) || undefined}>
							<Field.Label for="gib-{row.adapter}">
								{copy.gib_second}
							</Field.Label>
							<Input
								id="gib-{row.adapter}"
								inputmode="decimal"
								placeholder="0.000003"
								bind:value={row.gib}
								aria-invalid={invalid(row.gib)}
							/>
						</Field.Field>
					</div>
					<Field.Description
						>{size_note(row.adapter)}</Field.Description
					>
				</Field.Group>
			{/each}
		</Field.Set>

		<Field.Set>
			<Field.Legend>{copy.service_prices}</Field.Legend>
			{#each draft.services as row, index (index)}
				<div
					class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-3"
				>
					<Field.Field>
						<Field.Label for="service-{index}"
							>{copy.service_id}</Field.Label
						>
						<Input
							id="service-{index}"
							class="font-mono"
							placeholder="tavily"
							bind:value={row.service}
						/>
					</Field.Field>
					<Field.Field
						data-invalid={invalid(row.per_call) || undefined}
					>
						<Field.Label for="per-call-{index}"
							>{copy.per_call}</Field.Label
						>
						<Input
							id="per-call-{index}"
							inputmode="decimal"
							placeholder="0.008"
							bind:value={row.per_call}
							aria-invalid={invalid(row.per_call)}
						/>
					</Field.Field>
					<Button
						variant="ghost"
						size="icon"
						aria-label={copy.remove_service(row.service)}
						onclick={() => draft.services.splice(index, 1)}
					>
						<TrashIcon />
					</Button>
				</div>
			{/each}
			<div>
				<Button
					variant="outline"
					size="sm"
					onclick={() =>
						draft.services.push({ service: '', per_call: '' })}
				>
					{copy.add_service}
				</Button>
			</div>
		</Field.Set>

		{#if has_problem}
			<p class="text-sm text-destructive">{copy.bad_price}</p>
		{/if}
		{#if problem}
			<Alert.Root variant="destructive">
				<Alert.Description>{problem}</Alert.Description>
			</Alert.Root>
		{/if}
		<div class="flex items-center gap-3">
			<Button disabled={saving || has_problem} onclick={save}>
				{saving ? copy.saving_prices : copy.save_prices}
			</Button>
			{#if done}
				<span class="text-sm text-muted-foreground"
					>{copy.prices_saved}</span
				>
			{/if}
		</div>
	</Card.Content>
</Card.Root>
