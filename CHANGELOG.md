# Changelog

## [Unreleased]

### Security

- Require the admin tier for device status changes and route customer archiving exclusively through `openframe_customer_status`.
- Reject undeclared arguments and non-string, blank, or dot-segment path values before sending API requests.
- Refuse HTTP startup when `OPENFRAME_BASE_URL` is missing, blank, or set to the example placeholder.

### Added

- Regression test and HTTP smoke coverage proving gateway-mode per-request credentials reach the upstream request (mixed-case headers, no env fallback).
- OpenFrame External API MCP server with REST-backed read, write, and admin tools.
