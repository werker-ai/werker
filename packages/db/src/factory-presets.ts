import {
	factory_presets,
	type FactoryPreset,
} from '@werkerai/domain';
import type { Db } from './client.ts';

type Role = FactoryPreset['role'];

const builtin = {
	lead: factory_presets['preset:lead'],
	member: factory_presets['preset:member'],
} as const;

/** Both role presets, lead first: the tenant's version or the built-in. */
export function list_factory_presets(
	db: Db,
	tenant_id: string,
): Promise<FactoryPreset[]> {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<
			Omit<FactoryPreset, 'customised'>
		>(
			`SELECT role, name, instructions, responsibilities, model_id, allowed_tools
			 FROM factory_presets`,
		);

		return (['lead', 'member'] as const).map((role) => {
			const saved = rows.find((row) => row.role === role);

			return saved
				? { ...saved, customised: true }
				: {
						role,
						name: builtin[role].name,
						instructions: builtin[role].instructions,
						responsibilities: builtin[role].responsibilities,
						model_id: null,
						allowed_tools: null,
						customised: false,
					};
		});
	});
}

/** Saves the tenant's version of one role preset. */
export function upsert_factory_preset(
	db: Db,
	tenant_id: string,
	role: Role,
	input: {
		name: string;
		instructions: string;
		responsibilities: string;
		model_id: string;
		allowed_tools: readonly string[];
	},
) {
	return db.with_tenant(tenant_id, async (client) => {
		await client.query(
			`INSERT INTO factory_presets (tenant_id, role, name, instructions, responsibilities, model_id, allowed_tools)
			 VALUES ($1, $2, $3, $4, $5, $6, $7)
			 ON CONFLICT (tenant_id, role) DO UPDATE SET name = EXCLUDED.name,
			 instructions = EXCLUDED.instructions, responsibilities = EXCLUDED.responsibilities,
			 model_id = EXCLUDED.model_id, allowed_tools = EXCLUDED.allowed_tools, updated_at = now()`,
			[
				tenant_id,
				role,
				input.name,
				input.instructions,
				input.responsibilities,
				input.model_id,
				input.allowed_tools,
			],
		);
	});
}

/** Back to the built-in preset. Existing factory members are unchanged. */
export function delete_factory_preset(
	db: Db,
	tenant_id: string,
	role: Role,
) {
	return db.with_tenant(tenant_id, async (client) => {
		await client.query(
			'DELETE FROM factory_presets WHERE tenant_id = $1 AND role = $2',
			[tenant_id, role],
		);
	});
}
