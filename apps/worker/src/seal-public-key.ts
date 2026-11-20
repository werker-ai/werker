import { master_key_seal_public_key } from '@werkerai/core';

// Prints the public key that belongs to the install's master key
// (WERKER_SECRET_KEY). The installer gives it to the web app as
// WERKER_SEAL_PUBLIC_KEY, so the web app can store connection
// credentials without being able to read them back.
console.log(
	master_key_seal_public_key(process.env.WERKER_SECRET_KEY),
);
