"""Wildcard DNS detection and concurrent subdomain resolution."""

from concurrent.futures import ThreadPoolExecutor, as_completed
import socket
import uuid


def resolve_ipv4(hostname: str) -> list[str]:
    """Resolve a hostname to unique sorted IPv4 addresses."""
    try:
        infos = socket.getaddrinfo(hostname, None, socket.AF_INET, socket.SOCK_STREAM)
        return sorted({info[4][0] for info in infos})
    except socket.gaierror:
        return []


def detect_wildcard_ips(domain: str) -> set[str]:
    """Resolve a random non-existent subdomain to detect catch-all wildcard DNS IPs."""
    random_label = uuid.uuid4().hex[:12]
    probe_host = f"{random_label}.{domain}"
    return set(resolve_ipv4(probe_host))


def check_subdomain(word: str, domain: str, wildcard_ips: set[str]) -> tuple[str, list[str]] | None:
    """Resolve <word>.<domain> and filter out wildcard DNS IPs."""
    fqdn = f"{word}.{domain}"
    ips = [ip for ip in resolve_ipv4(fqdn) if ip not in wildcard_ips]
    if not ips:
        return None
    return fqdn, ips


def enumerate_subdomains(
    domain: str,
    wordlist: list[str],
    wildcard_ips: set[str],
    threads: int = 20,
) -> list[tuple[str, list[str]]]:
    """Enumerate active subdomains concurrently while filtering wildcard IPs."""
    discovered: list[tuple[str, list[str]]] = []
    with ThreadPoolExecutor(max_workers=max(1, threads)) as executor:
        futures = {
            executor.submit(check_subdomain, word, domain, wildcard_ips): word
            for word in wordlist
        }
        for future in as_completed(futures):
            result = future.result()
            if result is not None:
                discovered.append(result)
    discovered.sort(key=lambda item: item[0])
    return discovered
