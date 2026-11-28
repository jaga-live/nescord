# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem.

Report it privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**. Include what is affected, how to reproduce it and what an attacker could do.

You will get a reply within a few days. Once a fix is released, the report is published as a security advisory and you are credited unless you ask not to be.

## Supported versions

nescord is pre-1.0. Only the latest published version receives security fixes.

## Running nescord safely

- Treat the bot token and `NESCORD_SECRET` as passwords; keep them out of source control.
- The `gateway`, `worker` and `rest` roles need the same `split.secret` and refuse to start without it.
- The worker's event port and the REST proxy's port are for your own services. Keep them on a private network and do not expose them to the internet.
- The calls between services are plain HTTP. If they cross an untrusted network, put them behind TLS (a service mesh or a reverse proxy).
