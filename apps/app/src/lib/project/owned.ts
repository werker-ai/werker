import type { Project, ProjectOwner } from '@werkerai/domain';

/** The project something works in; undefined until a run makes one. */
export function project_of(
	projects: readonly Project[],
	owner: Pick<ProjectOwner, 'kind' | 'id'>,
) {
	return projects.find(
		(project) =>
			project.owner?.kind === owner.kind &&
			project.owner.id === owner.id,
	);
}
