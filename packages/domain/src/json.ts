/** A value that survives JSON.stringify and JSON.parse unchanged. */
export type JsonValue =
	| null
	| boolean
	| number
	| string
	| JsonValue[]
	| { [key: string]: JsonValue };
