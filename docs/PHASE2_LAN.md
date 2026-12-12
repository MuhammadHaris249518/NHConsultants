# LAN Notes

LAN access is not enabled in the current one-PC release.

Before Phase 2:

1. Set `host` to `0.0.0.0` in `config.json`.
2. Reserve the office PC address with DHCP.
3. Create a Windows Firewall rule allowing TCP port `4780` only from the office LAN subnet.
4. Do not expose port `4780` to the public internet.
5. Put the LAN deployment behind an office HTTPS setup such as a locally trusted certificate before broader browser use.
6. Clipboard copy must use the browser's secure fallback if HTTPS is unavailable.
