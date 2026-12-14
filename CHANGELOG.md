# 2.1.1

* Fixed `--redact-body-fields` so that a redacted response can be replayed. The tape no longer keeps the `content-length` of the upstream body for a response whose body was redacted (#774).

# 2.1.0

* Added `--omit-empty-tapes` to skip writing tape files that hold no recorded interactions (#724).
* Fixed `--redact-body-fields` so that it redacts gzip and brotli bodies, redacts the tape without changing the response sent to the client, and leaves a body that holds none of the fields unchanged (#771).
* Development and releases now run on Node 24.22.1 (#770).
* Bumped many versions of third-party dependencies.

# 2.0.0

This version was tagged on GitHub but was not published to npm.

* Added `--redact-body-fields` to redact JSON fields in request and response bodies (#655).
* Raised the minimum Node version to 18.12 and migrated the project to pnpm (#688).
* Bumped many versions of third-party dependencies.

# 1.9.0

* Added support for ignoring additional headers during comparison (#604).
* Added support for dumping mismatch debugging information to the console (#604).
* Added support for forwarding the port of the proxy server on the `Host` header (#604).

# 1.8.0

* Removed support for unframing `application/grpc-web+json` requests (#567).
* Added full support for handling grpc-web and grpc-web-text requests during request matching (#548).
* Bumped many versions of third-party dependencies.

# 1.7.0

* Add new CLI option `--exact-request-matching` to force `replay` mode to only return tapes with a 100% match; best-effort matching is disabled (#556).
* Refactored the internal representation of HTTP requests and responses (#554).
* Refactored the implementation of, and libraries used, to handle compression (#555).
* Bumped many versions of third-party dependencies.

# 1.6.1

* Extend unframing support to allow a wildcard hostname `*` (#503).

# 1.6.0

* Optional support for unframing `application/grpc-web+json` requests to whitelisted hostnames (#501).

# 1.5.0

* Allow optional rewrite rules before computing similarity scores during replay (#499).

# 1.4.0

* Optionally support accepting incoming requests on HTTPS in addition to HTTP (#472).
* Drop `if-*` headers on incoming requests in `record` mode by default (#473).
* Bumped versions of third-party dependencies
