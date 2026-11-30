-- Email: the instance's SMTP connection, and the queue workers send
-- from. Neither belongs to a tenant: a waiting list has none.

-- One row once email is set up; none before. The web app reads the
-- settings and can never open the password.
CREATE TABLE email_settings (
	id boolean PRIMARY KEY DEFAULT true CHECK (id),
	host text NOT NULL CHECK (btrim(host) <> ''),
	port integer NOT NULL CHECK (port BETWEEN 1 AND 65535),
	-- `tls`: encrypted from the first byte. `starttls`: upgraded before
	-- signing in, and refused if the server cannot.
	security text NOT NULL CHECK (security IN ('tls', 'starttls')),
	username text NOT NULL CHECK (btrim(username) <> ''),
	-- Sealed to the install's public key: only a worker can open it.
	password text NOT NULL CHECK (btrim(password) <> ''),
	from_name text NOT NULL,
	from_address text NOT NULL CHECK (btrim(from_address) <> '')
);
GRANT SELECT ON email_settings TO werker_app;

-- Saves the settings. A null password keeps the stored one, only while
-- the server and username stay the same: a stored password is never
-- sent to a server it was not entered for.
CREATE FUNCTION save_email_settings(change jsonb)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
	kept text;
BEGIN
	SELECT s.password INTO kept FROM email_settings s
	WHERE s.host = change->>'host' AND s.username = change->>'username';

	IF COALESCE(change->>'password', kept) IS NULL THEN
		RETURN false;
	END IF;

	INSERT INTO email_settings
		(host, port, security, username, password, from_name, from_address)
	VALUES (
		change->>'host', (change->>'port')::integer, change->>'security',
		change->>'username', COALESCE(change->>'password', kept),
		change->>'from_name', change->>'from_address'
	)
	ON CONFLICT (id) DO UPDATE SET
		host = EXCLUDED.host, port = EXCLUDED.port,
		security = EXCLUDED.security, username = EXCLUDED.username,
		password = EXCLUDED.password, from_name = EXCLUDED.from_name,
		from_address = EXCLUDED.from_address;
	RETURN true;
END
$$;

CREATE FUNCTION remove_email_settings() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
	DELETE FROM email_settings;
$$;

-- Emails to send. The app role has no access to the table: it holds
-- every tenant's and visitor's addresses. The functions below are the
-- only way in.
CREATE TABLE emails (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	to_address text NOT NULL CHECK (btrim(to_address) <> ''),
	subject text NOT NULL,
	-- Emptied once the email is sent or given up on.
	body text NOT NULL,
	status text NOT NULL DEFAULT 'queued'
		CHECK (status IN ('queued', 'sending', 'sent', 'failed')),
	attempts integer NOT NULL DEFAULT 0,
	max_attempts integer NOT NULL CHECK (max_attempts > 0),
	send_after timestamptz NOT NULL DEFAULT now(),
	lease_until timestamptz,
	error text,
	created_at timestamptz NOT NULL DEFAULT now(),
	finished_at timestamptz
);
CREATE INDEX emails_open_idx ON emails (send_after)
	WHERE status IN ('queued', 'sending');

-- Queues one email and wakes the workers.
CREATE FUNCTION queue_email(
	recipient text, email_subject text, email_body text, most_attempts integer
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
	email_id uuid;
BEGIN
	INSERT INTO emails (to_address, subject, body, max_attempts)
	VALUES (recipient, email_subject, email_body, most_attempts)
	RETURNING emails.id INTO email_id;
	PERFORM pg_notify('email_queued', '');
	RETURN email_id;
END
$$;

-- Claims the next email due, or one whose worker died while sending it
-- and that has attempts left. One with none left is given up on.
CREATE FUNCTION claim_next_email(lease interval)
RETURNS TABLE (
	email_id uuid, recipient text, email_subject text, email_body text,
	attempt integer, most_attempts integer
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
	UPDATE emails e
	SET status = 'failed', body = '', finished_at = now(),
	    error = 'A worker stopped while sending this email.'
	WHERE e.status = 'sending' AND e.lease_until < now()
	  AND e.attempts >= e.max_attempts;

	RETURN QUERY
	UPDATE emails e
	SET status = 'sending', attempts = e.attempts + 1,
	    lease_until = now() + lease
	WHERE e.id = (
		SELECT q.id FROM emails q
		WHERE (q.status = 'queued' AND q.send_after <= now())
		   OR (q.status = 'sending' AND q.lease_until < now())
		ORDER BY q.send_after
		FOR UPDATE SKIP LOCKED
		LIMIT 1
	)
	RETURNING e.id, e.to_address, e.subject, e.body, e.attempts,
	          e.max_attempts;
END
$$;

-- Records how one attempt ended: sent (no problem), to be tried again
-- after a wait, or failed (a problem and no wait). Only the attempt
-- that holds the claim counts. Finished emails are kept 30 days.
CREATE FUNCTION finish_email(
	finished uuid, finished_attempt integer, problem text, retry_in interval
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
	UPDATE emails e SET
		status = CASE WHEN problem IS NULL THEN 'sent'
			WHEN retry_in IS NULL THEN 'failed' ELSE 'queued' END,
		body = CASE WHEN problem IS NULL OR retry_in IS NULL
			THEN '' ELSE e.body END,
		error = problem,
		lease_until = NULL,
		send_after = now() + COALESCE(retry_in, interval '0'),
		finished_at = CASE WHEN problem IS NULL OR retry_in IS NULL
			THEN now() END
	WHERE e.id = finished AND e.status = 'sending'
	  AND e.attempts = finished_attempt;

	DELETE FROM emails e WHERE e.finished_at < now() - interval '30 days';
END
$$;

-- How one email stands: never its address or words.
CREATE FUNCTION email_status(wanted uuid)
RETURNS TABLE (status text, error text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
	SELECT e.status, e.error FROM emails e WHERE e.id = wanted;
$$;

REVOKE ALL ON FUNCTION save_email_settings(jsonb), remove_email_settings(),
	queue_email(text, text, text, integer), claim_next_email(interval),
	finish_email(uuid, integer, text, interval), email_status(uuid)
	FROM PUBLIC;
GRANT EXECUTE ON FUNCTION save_email_settings(jsonb),
	remove_email_settings(), queue_email(text, text, text, integer),
	claim_next_email(interval),
	finish_email(uuid, integer, text, interval), email_status(uuid)
	TO werker_app;
