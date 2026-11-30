/** When every scene takes place; its data is dated around it. */
const opens_at = Date.parse('2026-11-30T09:00:01Z');

const real_date = Date;
const ahead = opens_at - real_date.now();

/** The time in the scene: it starts at `opens_at` and passes as usual. */
class SceneDate extends real_date {
	constructor(...given: [] | [number | string | Date]) {
		if (given.length) super(given[0]);
		else super(SceneDate.now());
	}

	static override now() {
		return real_date.now() + ahead;
	}
}

/** Without it a run started "at nine" has been going for hours. */
export const install_clock = () => {
	Object.assign(globalThis, { Date: SceneDate });
};
