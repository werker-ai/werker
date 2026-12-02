import { resumes_schema } from '@werkerai/core';
import * as v from 'valibot';

/** A run's `resumes` from a hidden form field: digits only. */
export const resumes_field = v.pipe(
	v.string(),
	v.regex(/^\d+$/),
	v.transform(Number),
	resumes_schema,
);
