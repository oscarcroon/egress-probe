# egress-probe (node)

The node probe from branch main, at the repository root. GET / tries each HTTP client against Entra through the platform egress proxy and answers JSON.

Rotation proof 2026-12-22: a new version, so the running release picks up the rotated egress credential.
Second version 2026-12-22: the standing candidate then carries the new credential, so the old one retires.
