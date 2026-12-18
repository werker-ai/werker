ALTER DOMAIN sandbox_adapter DROP CONSTRAINT sandbox_adapter_check;
ALTER DOMAIN sandbox_adapter ADD CONSTRAINT sandbox_adapter_check
	CHECK (VALUE IN ('docker-gvisor', 'daytona', 'docker-cloud', 'e2b'));
