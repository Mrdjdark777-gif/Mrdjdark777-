> Historical note: for the former WebRTC path. Since 0.9 the live stream runs
> over HLS on HTTPS and needs no TURN. The app's code has no WebRTC left at
> all: the `/api/ice` handler and SDP parsing were removed as dead code. Setting
> up coturn from this note only makes sense together with bringing WebRTC back
> into the app.

# TURN: preparation on the existing Oracle VPS

A configuration for an administrator to review, not a confirmed installation.
It uses the existing VPS; no new paid server is needed. Real traffic and
Oracle's limits must be watched separately.

Install the `coturn` package from Ubuntu. Before changing anything, save the
existing `/etc/turnserver.conf`. The server clock must be synchronised.
Generate a random secret locally on the VPS (`openssl rand -hex 32`); never
publish it.

Example `/etc/turnserver.conf` (replace PUBLIC_IPV4, PRIVATE_IPV4 and SECRET;
do not put these placeholders into a working configuration):

```ini
listening-port=3478
listening-ip=PRIVATE_IPV4
relay-ip=PRIVATE_IPV4
external-ip=PUBLIC_IPV4/PRIVATE_IPV4
min-port=49160
max-port=49200
fingerprint
use-auth-secret
static-auth-secret=SECRET
realm=truethrills.com
server-name=truethrills.com
stale-nonce=600
total-quota=32
user-quota=4
bps-capacity=1000000
max-bps=128000
no-cli
no-tls
no-dtls
no-multicast-peers
denied-peer-ip=0.0.0.0-0.255.255.255
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=127.0.0.0-127.255.255.255
denied-peer-ip=169.254.0.0-169.254.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.168.0.0-192.168.255.255
denied-peer-ip=::1
denied-peer-ip=fc00::-fdff:ffff:ffff:ffff:ffff:ffff:ffff:ffff
denied-peer-ip=fe80::-febf:ffff:ffff:ffff:ffff:ffff:ffff:ffff
```

This is a limited starting profile for a pilot: IPv4, UDP/TCP 3478, relay UDP
49160–49200, no TLS. It does not get through networks that allow only TLS on
443. The app's HTTPS is still served by nginx on 443; do not give that port to
coturn without a separate networking project. `bps-capacity`/`max-bps` are in
bytes per second and do not replace the monthly traffic limit.

Close the configuration's permissions to others and give read access to the
coturn service user. Open 3478 TCP+UDP and 49160–49200 UDP both in the local
firewall and in the Oracle Security List/NSG. `truethrills.com` must point
directly at the VPS for TURN; an HTTP proxy does not carry TURN automatically.

In `/opt/truethrills/.env`:

```dotenv
TURN_URLS=turn:truethrills.com:3478?transport=udp,turn:truethrills.com:3478?transport=tcp
TURN_SECRET=SECRET
```

Restart coturn and True Thrills outside a live stream. Check the journal for
errors. During an active stream, `/api/ice` should return TURN parameters with
a temporary username and credential, without the shared secret. Force
`iceTransportPolicy: relay` in a test client, check the actual pair of relay
candidates in WebRTC stats, then run a stream between two networks.

Credentials last an hour. They are available to an anonymous listener during a
stream, so limits on coturn itself are mandatory. The random username suffix
separates allocations but does not identify a person and does not protect
against issuing many anonymous credentials. Before the audience grows, issue
them per listener session and add rate limits.

Basis for the parameters: [the official coturn example](https://github.com/coturn/coturn/blob/master/examples/etc/turnserver.conf).
Check that they apply to the installed package version before starting.
