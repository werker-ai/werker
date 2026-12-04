-- The last send attempt can age out without removing the invitation.
ALTER TABLE auth.invitation ADD COLUMN email_id uuid REFERENCES public.emails (id) ON DELETE SET NULL;
CREATE INDEX invitation_email_id_idx ON auth.invitation (email_id) WHERE email_id IS NOT NULL;
CREATE UNIQUE INDEX invitation_pending_idx ON auth.invitation ("organizationId", lower(email)) WHERE status = 'pending';

-- Enqueue in the same transaction as the invitation; no access to SMTP credentials.
GRANT EXECUTE ON FUNCTION public.queue_email(text, text, text, integer), public.email_status(uuid) TO werker_auth;
