"""Command-line interface and report formatting for net-recon."""

import argparse
import json
from pathlib import Path
import sys

from .dns import detect_wildcard_ips, enumerate_subdomains
from .http_probe import WEB_PORTS, probe_http
from .scanner import DEFAULT_PORTS, scan_ports_concurrent


def load_wordlist(path: Path) -> list[str]:
    """Load non-empty, non-comment subdomain entries from a wordlist file."""
    if not path.is_file():
        raise FileNotFoundError(f"Wordlist not found: {path}")
    words: list[str] = []
    seen: set[str] = set()
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        word = raw_line.strip().lower()
        if not word or word.startswith("#") or word in seen:
            continue
        seen.add(word)
        words.append(word)
    return words


def parse_ports(raw_ports: str | None) -> list[int]:
    """Parse comma-separated port numbers or fall back to DEFAULT_PORTS."""
    if not raw_ports:
        return list(DEFAULT_PORTS)
    ports = sorted({int(p.strip()) for p in raw_ports.split(",") if p.strip()})
    for port in ports:
        if not 1 <= port <= 65535:
            raise ValueError(f"Invalid TCP port: {port}")
    return ports


def run_recon(
    domain: str,
    wordlist: list[str],
    ports: list[int],
    threads: int = 20,
    timeout: float = 1.5,
) -> dict[str, object]:
    """Run wildcard detection, subdomain enumeration, port scanning, and HTTP probing."""
    wildcard_ips = detect_wildcard_ips(domain)
    if wildcard_ips:
        print(f"[!] Wildcard DNS detected: {', '.join(sorted(wildcard_ips))}")
    else:
        print("[*] No wildcard DNS detected.")

    discovered = enumerate_subdomains(domain, wordlist, wildcard_ips, threads=threads)
    print(f"[+] Active subdomains found: {len(discovered)}")

    hosts_report: list[dict[str, object]] = []
    for fqdn, ips in discovered:
        primary_ip = ips[0]
        open_ports = scan_ports_concurrent(primary_ip, ports, workers=threads, timeout=timeout)
        banners: list[dict[str, object]] = []
        for port in open_ports:
            if port in WEB_PORTS:
                banner = probe_http(fqdn, port, timeout=timeout)
                if banner is not None:
                    banners.append(banner)

        print(f"    - {fqdn} ({', '.join(ips)}) | open ports: {open_ports or 'none'}")
        for banner in banners:
            print(f"      -> {banner['url']} [{banner['status']}] Server: {banner['server']}")

        hosts_report.append(
            {
                "host": fqdn,
                "ips": ips,
                "open_ports": open_ports,
                "http_banners": banners,
            }
        )

    return {
        "domain": domain,
        "wildcard_ips": sorted(wildcard_ips),
        "hosts": hosts_report,
    }


def build_parser() -> argparse.ArgumentParser:
    default_wordlist = Path(__file__).resolve().parents[2] / "wordlist.txt"
    parser = argparse.ArgumentParser(
        prog="net-recon",
        description="Subdomain, port, and HTTP banner reconnaissance tool (authorized use only).",
    )
    parser.add_argument("domain", help="Target root domain (e.g. example.com)")
    parser.add_argument(
        "-w",
        "--wordlist",
        type=Path,
        default=default_wordlist,
        help=f"Path to subdomain wordlist (default: {default_wordlist.name})",
    )
    parser.add_argument(
        "-p",
        "--ports",
        help="Comma-separated TCP ports to scan (default: common service ports)",
    )
    parser.add_argument(
        "-t",
        "--threads",
        type=int,
        default=20,
        help="Number of concurrent worker threads (default: 20)",
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=1.5,
        help="Socket/HTTP timeout in seconds (default: 1.5)",
    )
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        help="Write structured JSON inventory to this file (e.g. report.json)",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    try:
        wordlist = load_wordlist(args.wordlist)
        ports = parse_ports(args.ports)
    except (FileNotFoundError, ValueError) as exc:
        print(f"[!] Error: {exc}", file=sys.stderr)
        return 1

    print(f"[*] Target: {args.domain} | Wordlist: {len(wordlist)} entries | Ports: {len(ports)}")
    report = run_recon(args.domain, wordlist, ports, max(1, args.threads), args.timeout)

    if args.output:
        args.output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        print(f"[+] Report saved to {args.output}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
