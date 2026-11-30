-- The email settings join the instance's other settings.

-- The instance's SMTP connection: all set, or all null while email is
-- not set up. The password is sealed like `sandbox_key`.
ALTER TABLE instance_settings
	ADD COLUMN email_host text CHECK (btrim(email_host) <> ''),
	ADD COLUMN email_port integer CHECK (email_port BETWEEN 1 AND 65535),
	ADD COLUMN email_security text
		CHECK (email_security IN ('tls', 'starttls')),
	ADD COLUMN email_username text CHECK (btrim(email_username) <> ''),
	ADD COLUMN email_password text CHECK (btrim(email_password) <> ''),
	ADD COLUMN email_from_name text,
	ADD COLUMN email_from_address text
		CHECK (btrim(email_from_address) <> ''),
	ADD CHECK (num_nulls(
		email_host, email_port, email_security, email_username,
		email_password, email_from_name, email_from_address
	) IN (0, 7));

UPDATE instance_settings SET
	email_host = e.host, email_port = e.port,
	email_security = e.security, email_username = e.username,
	email_password = e.password, email_from_name = e.from_name,
	email_from_address = e.from_address
FROM email_settings e;

DROP TABLE email_settings;

-- As in 002, on `instance_settings`. A null password keeps the stored
-- one, only while the server and username stay the same: a stored
-- password is never sent to a server it was not entered for.
CREATE OR REPLACE FUNCTION save_email_settings(change jsonb)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
	UPDATE instance_settings SET
		email_host = change->>'host',
		email_port = (change->>'port')::integer,
		email_security = change->>'security',
		email_username = change->>'username',
		email_password = COALESCE(change->>'password', email_password),
		email_from_name = change->>'from_name',
		email_from_address = change->>'from_address'
	WHERE change->>'password' IS NOT NULL
	   OR (email_host = change->>'host'
	       AND email_username = change->>'username');
	RETURN FOUND;
END
$$;

CREATE OR REPLACE FUNCTION remove_email_settings() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
	UPDATE instance_settings SET
		email_host = NULL, email_port = NULL, email_security = NULL,
		email_username = NULL, email_password = NULL,
		email_from_name = NULL, email_from_address = NULL;
$$;
