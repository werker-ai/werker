import { json } from '@sveltejs/kit';

function get_health() {
	return json({ status: 'ok' });
}

export { get_health as GET };
