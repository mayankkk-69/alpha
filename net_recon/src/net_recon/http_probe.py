"""HTTP and TLS banner inspection for open web ports."""

import http.client
import ssl

WEB_PORTS = {80, 443, 8000, 8080, 8443}
HTTPS_PORTS = {443, 8443}


def probe_http(host: str, port: int, timeout: float = 1.5) -> dict[str, object] | None:
    """Send an HTTP/HTTPS GET request to capture status code and Server header."""
    use_https = port in HTTPS_PORTS
    scheme = "https" if use_https else "http"
    conn: http.client.HTTPConnection | None = None
    try:
        if use_https:
            ctx = ssl._create_unverified_context()
            conn = http.client.HTTPSConnection(host, port=port, timeout=timeout, context=ctx)
        else:
            conn = http.client.HTTPConnection(host, port=port, timeout=timeout)
        conn.request("GET", "/", headers={"Host": host, "User-Agent": "net-recon/1.0"})
        resp = conn.getresponse()
        return {
            "url": f"{scheme}://{host}:{port}/",
            "port": port,
            "status": resp.status,
            "server": resp.getheader("Server") or "unknown",
        }
    except (OSError, http.client.HTTPException, ssl.SSLError):
        return None
    finally:
        if conn is not None:
            conn.close()
