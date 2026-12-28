"""Unit tests for net_recon using unittest and unittest.mock."""

import http.client
import unittest
from unittest.mock import MagicMock, patch

from net_recon import cli, dns, http_probe, scanner


class TestDns(unittest.TestCase):
    @patch("net_recon.dns.resolve_ipv4", return_value=["203.0.113.50"])
    def test_detect_wildcard_ips_returns_resolved_set(self, mock_resolve: MagicMock) -> None:
        wildcards = dns.detect_wildcard_ips("example.com")
        self.assertEqual(wildcards, {"203.0.113.50"})
        mock_resolve.assert_called_once()
        self.assertTrue(mock_resolve.call_args[0][0].endswith(".example.com"))

    @patch("net_recon.dns.resolve_ipv4", return_value=["203.0.113.50"])
    def test_check_subdomain_filters_wildcard_ip(self, _mock_resolve: MagicMock) -> None:
        result = dns.check_subdomain("random", "example.com", {"203.0.113.50"})
        self.assertIsNone(result)

    @patch("net_recon.dns.resolve_ipv4", return_value=["198.51.100.10", "203.0.113.50"])
    def test_check_subdomain_keeps_non_wildcard_ips(self, _mock_resolve: MagicMock) -> None:
        result = dns.check_subdomain("api", "example.com", {"203.0.113.50"})
        self.assertEqual(result, ("api.example.com", ["198.51.100.10"]))


class TestScanner(unittest.TestCase):
    @patch("net_recon.scanner.socket.socket")
    def test_scan_ports_concurrent_returns_sorted_open_ports(self, mock_socket_cls: MagicMock) -> None:
        open_set = {22, 443}

        def make_sock(*_args, **_kwargs):
            sock = MagicMock()
            sock.__enter__.return_value = sock

            def connect_ex(addr):
                return 0 if addr[1] in open_set else 111

            sock.connect_ex.side_effect = connect_ex
            return sock

        mock_socket_cls.side_effect = make_sock
        result = scanner.scan_ports_concurrent("198.51.100.10", [443, 80, 22], workers=3, timeout=0.5)
        self.assertEqual(result, [22, 443])

    def test_scan_ports_concurrent_empty_list(self) -> None:
        self.assertEqual(scanner.scan_ports_concurrent("127.0.0.1", [], workers=2, timeout=0.1), [])


class TestHttpProbe(unittest.TestCase):
    @patch("net_recon.http_probe.http.client.HTTPConnection")
    def test_probe_http_extracts_status_and_server(self, mock_conn_cls: MagicMock) -> None:
        mock_conn = MagicMock()
        mock_resp = MagicMock()
        mock_resp.status = 200
        mock_resp.getheader.return_value = "nginx/1.24"
        mock_conn.getresponse.return_value = mock_resp
        mock_conn_cls.return_value = mock_conn

        banner = http_probe.probe_http("api.example.com", 80, timeout=1.0)
        self.assertEqual(
            banner,
            {
                "url": "http://api.example.com:80/",
                "port": 80,
                "status": 200,
                "server": "nginx/1.24",
            },
        )
        mock_conn.close.assert_called_once()

    @patch("net_recon.http_probe.http.client.HTTPSConnection")
    def test_probe_https_handles_connection_error(self, mock_conn_cls: MagicMock) -> None:
        mock_conn = MagicMock()
        mock_conn.request.side_effect = http.client.HTTPException("bad response")
        mock_conn_cls.return_value = mock_conn

        banner = http_probe.probe_http("api.example.com", 443, timeout=1.0)
        self.assertIsNone(banner)
        mock_conn.close.assert_called_once()


class TestCli(unittest.TestCase):
    def test_parse_ports_valid_and_invalid(self) -> None:
        self.assertEqual(cli.parse_ports("443, 80, 443"), [80, 443])
        with self.assertRaises(ValueError):
            cli.parse_ports("70000")

    @patch("net_recon.cli.probe_http", return_value={"url": "http://api.example.com:80/", "port": 80, "status": 200, "server": "nginx"})
    @patch("net_recon.cli.scan_ports_concurrent", return_value=[22, 80])
    @patch("net_recon.cli.enumerate_subdomains", return_value=[("api.example.com", ["198.51.100.10"])])
    @patch("net_recon.cli.detect_wildcard_ips", return_value=set())
    def test_run_recon_builds_report(
        self,
        _mock_wild: MagicMock,
        _mock_enum: MagicMock,
        _mock_scan: MagicMock,
        _mock_http: MagicMock,
    ) -> None:
        report = cli.run_recon("example.com", ["api"], [22, 80], threads=5, timeout=1.0)
        self.assertEqual(report["domain"], "example.com")
        self.assertEqual(report["wildcard_ips"], [])
        self.assertEqual(len(report["hosts"]), 1)
        self.assertEqual(report["hosts"][0]["open_ports"], [22, 80])
        self.assertEqual(report["hosts"][0]["http_banners"][0]["server"], "nginx")


if __name__ == "__main__":
    unittest.main()
