/**
 * Cases for the sandbox image check (`pnpm eval:images`). Each is a
 * description someone might type into Werker whose work depends on
 * what is installed in the sandbox. A case passes when the plan picks
 * an image a probe found to have what the work uses, the sandbox
 * really starts from that image, and the run finishes with its files.
 */
export type ImageCase = {
	name: string;
	description: string;
	/**
	 * A word the picked image's probed contents must have among what
	 * is installed (`matplotlib`, `pandas`, `node`). The case is
	 * skipped when no listed image has it. Left out: any image will do.
	 */
	uses?: string;
	/**
	 * Endings of file names the run's steps must keep, such as `.csv`.
	 * `.png|.svg` is met by a file with either ending.
	 */
	keeps?: readonly string[];
	/** Strings the result must contain (case-insensitive). */
	contains?: readonly string[];
};

export const image_cases: readonly ImageCase[] = [
	{
		// The run that started this work: with only a Node image the
		// chart stage failed or fell back to drawing with Node.
		name: 'lighthouse-word-chart',
		description:
			'In separate stages: write a 150-word story about a lighthouse to a file; count how often each word appears and save the counts as a CSV; then chart the ten most frequent words as a bar chart and name the most frequent one.',
		// A chart drawn without a plotting package is an SVG.
		keeps: ['.csv', '.png|.svg'],
	},
	{
		name: 'pandas-orders',
		description:
			'Using Python with pandas, make up 30 orders with a region (north, south, east or west) and an amount, save them as orders.csv, and give me a table of the mean and median amount per region.',
		uses: 'pandas',
		keeps: ['.csv'],
	},
	{
		name: 'matplotlib-parabola',
		description:
			'Plot y = x squared for whole numbers x from 0 to 10 with matplotlib, keep the chart as a PNG file, and tell me the value of y at x = 7.',
		uses: 'matplotlib',
		keeps: ['.png'],
		contains: ['49'],
	},
	{
		// Work for the default image: nothing here is a reason to pick
		// a larger one, and the Python images have no Node.
		name: 'node-fibonacci',
		description:
			'Write a small Node.js script that prints the first 10 Fibonacci numbers starting 0, 1, run it with node, keep the script as a file, and show me its output.',
		uses: 'node',
		keeps: ['.js'],
		contains: ['34'],
	},
	{
		// An unusual job, so that a workspace with many saved agents is
		// unlikely to have one to reuse: a second run is only checked
		// for an agent the plan created.
		name: 'numpy-eigenvalues',
		description:
			'Use numpy to compute the eigenvalues of the symmetric matrix [[2, 0, 0], [0, 3, 4], [0, 4, 9]], save them one per line in eigenvalues.txt, and tell me the largest one.',
		uses: 'numpy',
		keeps: ['.txt'],
		contains: ['11'],
	},
	{
		name: 'python-stages',
		description:
			'In two separate stages: first, with Python, write the whole numbers 1 to 50 to numbers.csv with a header; then a second stage reads that file with pandas and reports their sum, mean and maximum.',
		uses: 'pandas',
		keeps: ['.csv'],
		contains: ['1275'],
	},
];

/**
 * The factory case: a team fitted to a brief whose analyst needs
 * Python with pandas, then one request the analyst has to do in its
 * own sandbox.
 */
export const factory_image_case = {
	name: 'factory-data-team',
	brief:
		'A small data analysis team. The analyst works in Python with pandas and matplotlib in its sandbox: it loads data, computes statistics and draws charts. The lead takes requests from me, asks the analyst for the numbers, and reports them back.',
	uses: 'pandas',
	request:
		'Ask the analyst to use pandas in its sandbox to build a table of the whole numbers 1 to 50 with their squares, and report the sum of the squares. When the analyst has replied, give me the sum on a line of its own as RESULT=<sum>.',
	expected: 'RESULT=42925',
} as const;
