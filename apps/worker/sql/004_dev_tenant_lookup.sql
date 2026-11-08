-- Spike stand-in for sign-in: resolve a tenant by name so the web app
-- can scope itself without the owner role. Remove once auth exists.
CREATE FUNCTION dev_tenant_id(tenant_name text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
	SELECT id FROM tenants WHERE name = tenant_name;
$$;

REVOKE ALL ON FUNCTION dev_tenant_id(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION dev_tenant_id(text) TO werker_app;
