/**
 * A batch that Pi Durable's own checks refuse (ids, document actions,
 * copies), as distinct from the database failing. The batches before
 * it in a commit are kept.
 */
export class BatchRefused extends Error {}
