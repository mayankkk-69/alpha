"""Multithreaded TCP port scanning and banner grabbing."""

from concurrent.futures import ThreadPoolExecutor, as_completed
import socket

DEFAULT_PORTS = [21, 22, 25, 53, 80, 110, 143, 443, 445, 3306, 3389, 5432, 6379, 8000, 8080, 8443]


def scan_port(ip: str, port: int, timeout: float = 1.5) -> int | None:
    """Attempt a full TCP connection to ip:port; return port if open."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(timeout)
        if sock.connect_ex((ip, port)) == 0:
            return port
    return None


def grab_banner(ip: str, port: int, timeout: float = 1.5, num_bytes: int = 256) -> str | None:
    """Attempt to read an initial service banner from an open TCP port."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.settimeout(timeout)
            sock.connect((ip, port))
            data = sock.recv(num_bytes)
            banner = data.decode("utf-8", errors="replace").strip()
            return banner or None
    except OSError:
        return None


def scan_ports_concurrent(
    ip: str,
    ports: list[int],
    workers: int = 20,
    timeout: float = 1.5,
) -> list[int]:
    """Scan a list of TCP ports concurrently on a target IP."""
    if not ports:
        return []
    open_ports: list[int] = []
    with ThreadPoolExecutor(max_workers=min(max(1, workers), len(ports))) as executor:
        futures = {executor.submit(scan_port, ip, port, timeout): port for port in ports}
        for future in as_completed(futures):
            result = future.result()
            if result is not None:
                open_ports.append(result)
    return sorted(open_ports)
