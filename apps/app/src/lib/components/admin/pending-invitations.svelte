<script lang="ts">
	import { failure_message } from '#lib/failure-message.js';
	import { invite_copy as copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import {
		get_invitations,
		send_invitation,
		withdraw_invitation,
	} from '#lib/remote/invitations.remote.js';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';
	import { toast } from 'svelte-sonner';

	let {
		invitations,
		grantable,
	}: {
		invitations: Awaited<ReturnType<typeof get_invitations>>;
		grantable: readonly string[];
	} = $props();

	async function update(id: string, resend: boolean) {
		try {
			if (resend) await send_invitation({ id });
			else await withdraw_invitation(id);
			toast.success(resend ? copy.queued : copy.canceled);
		} catch (cause) {
			toast.error(failure_message(cause));
		}
	}
</script>

{#if invitations.pending.length}
	<div transition:slide_open>
		<Card.Root>
			<Card.Header>
				<Card.Title>{copy.pending}</Card.Title>
			</Card.Header>
			<Card.Content class="grid gap-3">
				{#each invitations.pending as row (row.id)}
					<div
						class="flex flex-wrap items-center gap-2"
						transition:slide_open
					>
						<span class="break-all">{row.email}</span><span
							class="text-muted-foreground"
						>
							{row.role} ·
							{#if row.expired}
								{copy.expired}
							{:else if row.delivery}
								{copy.delivery[row.delivery]}
							{:else}
								{copy.pending}
							{/if}
						</span>
						{#if grantable.includes(row.role)}
							{#if invitations.email_enabled}
								<Button
									size="sm"
									variant="outline"
									disabled={send_invitation.pending > 0}
									onclick={() => update(row.id, true)}
								>
									{copy.resend}
								</Button>
							{/if}
							<Button
								size="sm"
								variant="ghost"
								disabled={withdraw_invitation.pending > 0}
								onclick={() => update(row.id, false)}
							>
								{copy.cancel}
							</Button>
						{/if}
					</div>
				{/each}
				<Button
					variant="outline"
					onclick={() => get_invitations().refresh()}
				>
					{copy.refresh}
				</Button>
			</Card.Content>
		</Card.Root>
	</div>
{/if}
