# net-recon

Lightweight Python reconnaissance utility for **authorized** security testing and lab environments. Uses only the Python standard library.

## Project Structure

```text
net_recon/
├── src/
│   └── net_recon/
│       ├── __init__.py
│       ├── cli.py          # argparse & output formatting
│       ├── dns.py          # wildcard detection & resolution
│       ├── scanner.py      # TCP port scan & banner grabbing
│       └── http_probe.py   # HTTP/TLS inspection
├── tests/
│   └── test_scanner.py     # unittest suite using unittest.mock
├── .github/
│   └── workflows/
│       └── ci.yml          # automated linting & tests on push
├── pyproject.toml
├── wordlist.txt
└── README.md
```

## Usage

Run directly from source:

```bash
PYTHONPATH=src python3 -m net_recon.cli example.com -o report.json
```

Or install in editable mode and use the `net-recon` entrypoint:

```bash
pip install -e .
net-recon example.com -w wordlist.txt -t 30 -o report.json
net-recon example.com -p 22,80,443,8080 --timeout 1.0
```

## Running Tests

```bash
PYTHONPATH=src python3 -m unittest discover -s tests -v
```

> **Note:** Only run this tool against domains and systems you own or have explicit written authorization to test.
