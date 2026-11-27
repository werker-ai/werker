import type { PreviewPlan } from '@werkerai/domain';

/** Werker's own folder in /work: never part of the project. */
const own = '/work/.werker';

/** Where the scripts and what they print are kept in the sandbox. */
export const preview_paths = {
	install_script: `${own}/preview-install.sh`,
	install_log: `${own}/preview-install.log`,
	start_script: `${own}/preview-start.sh`,
	start_log: `${own}/preview.log`,
	pid: `${own}/preview.pid`,
} as const;

/** The most of a log that is kept to show a person. */
export const output_tail_bytes = 4000;

/**
 * The project's start command as a script: it is told where to listen
 * through `HOST` and `PORT` as well, for a server that reads them.
 * `host` is the provider's address for the port: Vite answers only
 * host names it knows, and adds the ones in
 * `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS` to its own list.
 */
export function start_script(plan: PreviewPlan, host: string) {
	const allowed = /^[a-z0-9.-]+$/i.test(host)
		? ` __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=${host}`
		: '';

	return `export HOST=0.0.0.0 PORT=${plan.port}${allowed}\n${plan.start}\n`;
}

/** Runs the install script in /work with its output in a log; exits as it did. */
export const install_command = `cd /work && sh ${preview_paths.install_script} > ${preview_paths.install_log} 2>&1`;

/**
 * Starts the start script in /work and leaves it running, with its
 * output in a log and its process ID in a file.
 */
export const launch_command = `cd /work && { nohup sh ${preview_paths.start_script} > ${preview_paths.start_log} 2>&1 & echo $! > ${preview_paths.pid}; }`;

/** The last of a log, for a person to read. */
export const tail_command = (path: string) =>
	`tail -c ${output_tail_bytes} ${path} 2>/dev/null || true`;

/** What `wait_command` prints last. */
export type WaitOutcome = 'ready' | 'exited' | 'timeout';

/**
 * Waits until something accepts connections on `port` in the sandbox,
 * for at most `seconds`. Prints `ready`, `exited` (the process whose
 * ID is in `pid`, the project's by default, ended first) or
 * `timeout`. It connects with whichever of node, python3 and nc the
 * image has.
 */
export function wait_command(
	port: number,
	seconds: number,
	pid: string = preview_paths.pid,
) {
	return [
		'probe() {',
		`  if command -v node >/dev/null 2>&1; then node -e 'require("net").connect(${port},"127.0.0.1").on("connect",()=>process.exit(0)).on("error",()=>process.exit(1))'`,
		`  elif command -v python3 >/dev/null 2>&1; then python3 -c 'import socket,sys; s=socket.socket(); s.settimeout(2); sys.exit(0 if s.connect_ex(("127.0.0.1",${port}))==0 else 1)'`,
		`  else nc -z 127.0.0.1 ${port}`,
		'  fi',
		'}',
		'i=0',
		`while [ "$i" -lt ${seconds} ]; do`,
		'  if probe >/dev/null 2>&1; then echo ready; exit 0; fi',
		`  if ! kill -0 "$(cat ${pid} 2>/dev/null)" 2>/dev/null; then`,
		'    sleep 1',
		'    if probe >/dev/null 2>&1; then echo ready; exit 0; fi',
		'    echo exited; exit 0',
		'  fi',
		'  sleep 1; i=$((i+1))',
		'done',
		'echo timeout',
	].join('\n');
}

/** What `wait_command` printed last; a timeout when it printed nothing known. */
export function wait_outcome(stdout: string): WaitOutcome {
	const last = stdout.trim().split('\n').at(-1)?.trim();

	return last === 'ready' || last === 'exited' ? last : 'timeout';
}
