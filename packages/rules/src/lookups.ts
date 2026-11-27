import { service_offers, type PlanConnection } from './plan.ts';

/** Abilities whose requests only read: a search, or a page. */
const lookup_abilities: readonly string[] = ['web_search', 'web'];

/** The requests a connection's service offers for looking things up. */
function lookup_offers(connection: PlanConnection) {
	return service_offers(connection).filter((offer) =>
		lookup_abilities.includes(offer.ability),
	);
}

/** A connection creation may look something up through, and how. */
export type LookupSource = {
	readonly id: string;
	readonly name: string;
	readonly adapter: string;
	/** How to ask it, as the brief tells the generator. */
	readonly how: string;
};

/**
 * The connections creation may look something up through while it
 * shapes the work: a service known to search the web or read a page
 * (only those requests), and an MCP connection (only its tools that
 * say they read).
 */
export function lookup_sources(
	connections: readonly (PlanConnection & {
		readonly name: string;
	})[],
): LookupSource[] {
	return connections.flatMap((connection) => {
		const source = {
			id: connection.id,
			name: connection.name,
			adapter: connection.adapter,
		};

		if (connection.adapter === 'mcp')
			return [
				{
					...source,
					how: 'leave tool out to list its tools, then give tool and arguments to call one that only reads',
				},
			];

		const offers = lookup_offers(connection);

		return offers.length
			? [
					{
						...source,
						how: offers
							.map((offer) => `${offer.ability}: ${offer.how}`)
							.join('; '),
					},
				]
			: [];
	});
}

/**
 * Why a request is not one of the lookups the connection's service
 * offers, as a sentence the generator can act on; null when it is.
 * A request is a lookup when its method and the start of its path
 * are those of a search or page-reading request of the service.
 */
export function lookup_request_problem(
	connection: PlanConnection,
	method: string,
	path: string,
): string | null {
	const offers = lookup_offers(connection);

	const wanted = path.trim().split('?')[0] ?? '';

	const allowed = offers.some((offer) => {
		const [verb = '', route = ''] = offer.how.split(/[\s?]/);

		return (
			verb === method.trim().toUpperCase() &&
			route.length > 1 &&
			wanted === route
		);
	});

	if (allowed) return null;

	return offers.length
		? `Only these requests are lookups on this connection: ${offers.map((offer) => offer.how).join('; ')}.`
		: 'This connection is not a web search or page-reading service.';
}
