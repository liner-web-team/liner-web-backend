CREATE TABLE account.signup_networks (
    network_hash TEXT PRIMARY KEY,
    blocked_until TIMESTAMPTZ NOT NULL
);