import type { Scene } from '../../stage/types.ts';

export const scene: Scene = {
	start: '/new',
	handlers: {},
	script: async (director) => {
		await director.title('Describe it');
		await director.click('textarea');
		await director.zoom('textarea', 1.5);
		await director.type('Check my competitors’ prices');
		await director.wide();
	},
};
