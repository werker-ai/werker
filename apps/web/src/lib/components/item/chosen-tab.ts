export type ItemTab = {
	readonly value: string;
	readonly label: string;
	/** Stays mounted while another tab shows, so its edits are kept. */
	readonly keep?: boolean;
};

/** The tab an address asks for, else the first. */
export function chosen_tab(
	tabs: readonly ItemTab[],
	asked: string | null,
) {
	return (
		tabs.find((tab) => tab.value === asked)?.value ??
		tabs[0]?.value ??
		''
	);
}

/** The address of a tab; the first needs no `?tab=`. */
export function tab_address(
	tabs: readonly ItemTab[],
	address: string,
	value: string,
) {
	const next = new URL(address);

	if (value === tabs[0]?.value) next.searchParams.delete('tab');
	else next.searchParams.set('tab', value);

	return next;
}
