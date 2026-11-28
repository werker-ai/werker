import * as v from 'valibot';
import type { GitAccessStore } from '../git-access.ts';
import type { Request } from './api.ts';
import { failure, parsed } from './wire.ts';

// Docker keeps a run's GitHub token as a `github` service secret; it
// refuses a custom secret for github.com ("served by a managed
// integration"). Its proxy sets GH_TOKEN to a placeholder
// (`gho_sbxproxymanaged…`) and adds the token on the way out.

const stored_schema = v.object({
	name: v.pipe(v.string(), v.regex(/^secrets\/[^/]+$/)),
	etag: v.optional(v.string()),
});

const listed_schema = v.object({
	secrets: v.optional(v.array(stored_schema), []),
});

/**
 * Docker's secrets API as `run_git_access` uses it. A secret is named
 * by its resource name (`secrets/<id>`), which is also what a sandbox
 * lists in `features.storedSecrets`.
 */
export function docker_git_store(call: Request): GitAccessStore {
	return {
		async find(label) {
			const filter = encodeURIComponent(`display_name=${label}`);
			const reply = await call('GET', `/v1/secrets?filter=${filter}`);

			if (reply.status !== 200)
				throw failure('GitHub secret list', reply);

			const found = parsed(listed_schema, reply.text)?.secrets[0];

			return found ? { id: found.name, name: found.name } : null;
		},

		async create(label, token) {
			const reply = await call('POST', '/v1/secrets', {
				body: {
					displayName: label,
					serviceType: 'github',
					token: { value: token },
				},
			});

			const made = parsed(stored_schema, reply.text);

			if (reply.status >= 300 || !made)
				throw failure('GitHub secret create', reply);

			return { id: made.name, name: made.name };
		},

		async replace(ref, token) {
			const current = await call('GET', `/v1/${ref.id}`);
			const etag = parsed(stored_schema, current.text)?.etag;

			if (current.status !== 200 || !etag)
				throw failure('GitHub secret read', current);

			const reply = await call('PUT', `/v1/${ref.id}`, {
				body: { serviceType: 'github', token: { value: token } },
				if_match: etag,
			});

			if (reply.status >= 300)
				throw failure('GitHub secret update', reply);
		},

		async remove(ref) {
			const reply = await call('DELETE', `/v1/${ref.id}`);

			if (reply.status >= 300 && reply.status !== 404)
				throw failure('GitHub secret delete', reply);
		},
	};
}
