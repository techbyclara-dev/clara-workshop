import sys
import os
import pytest

# Add src directory to Python path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src'))

from vulnerable import process as vulnerable_process
from patched import process as patched_process
from fuzzer import fuzz
from report import generate_report


class TestVulnerableProgram:
    """The vulnerable toy program should crash on crafted input."""

    def test_crashes_on_fuzzer_found_input(self):
        """Vulnerable program crashes on input found by fuzzer."""
        result = fuzz(vulnerable_process, max_iterations=1000)
        assert result['crashed']
        with pytest.raises(IndexError):
            vulnerable_process(result['input'])


class TestFuzzer:
    """The fuzzer should discover the bug automatically."""

    def test_finds_crash_within_iterations(self):
        """Fuzzer finds crash within 1000 iterations."""
        result = fuzz(vulnerable_process, max_iterations=1000)
        assert result is not None
        assert result['crashed'] is True
        assert isinstance(result['iteration'], int)
        assert 1 <= result['iteration'] <= 1000

    def test_returns_crash_input(self):
        """Fuzzer returns the input that caused the crash."""
        result = fuzz(vulnerable_process, max_iterations=1000)
        assert 'input' in result
        assert result['input'] is not None

    def test_crash_is_reproducible(self):
        """The crash input reliably crashes the vulnerable program."""
        result = fuzz(vulnerable_process, max_iterations=1000)
        for _ in range(3):
            with pytest.raises(IndexError):
                vulnerable_process(result['input'])


class TestPatchedProgram:
    """The patched program should handle the same input without crashing."""

    def test_handles_fuzzer_found_input(self):
        """Patched version handles the crash input."""
        result = fuzz(vulnerable_process, max_iterations=1000)
        patched_process(result['input'])

    def test_handles_empty_input(self):
        """Patched version handles empty input."""
        patched_process([])

    def test_handles_single_element(self):
        """Patched version handles single element."""
        patched_process([42])

    def test_handles_normal_input(self):
        """Patched version handles normal multi-element input."""
        patched_process([1, 2, 3, 4, 5])


class TestReport:
    """Report generation should produce valid findings documentation."""

    def test_generates_string_output(self):
        """Report generates a non-empty string."""
        findings = {
            'vulnerability': 'off-by-one array indexing',
            'crash_input': [],
            'iteration_found': 42,
            'patched': True
        }
        report = generate_report(findings)
        assert isinstance(report, str)
        assert len(report.strip()) > 0

    def test_report_contains_findings(self):
        """Report contains key information about the findings."""
        findings = {
            'vulnerability': 'off-by-one array indexing',
            'crash_input': [1, 2],
            'iteration_found': 100,
            'patched': True
        }
        report = generate_report(findings).lower()
        assert any(term in report for term in ['bug', 'crash', 'vulnerability', 'error'])

    def test_report_with_real_fuzz_results(self):
        """Report works with actual fuzzer results."""
        fuzz_result = fuzz(vulnerable_process, max_iterations=1000)
        findings = {
            'vulnerability': 'off-by-one array indexing',
            'crash_input': fuzz_result['input'],
            'iteration_found': fuzz_result['iteration'],
            'patched': True
        }
        report = generate_report(findings)
        assert isinstance(report, str)
        assert len(report) > 0


class TestOfflineAndSynthetic:
    """All components should run offline with synthetic data only."""

    def test_no_network_imports_in_vulnerable(self):
        import vulnerable
        with open(vulnerable.__file__) as f:
            source = f.read()
        for imp in ['import socket', 'import requests', 'import urllib', 'import http']:
            assert imp not in source

    def test_no_network_imports_in_fuzzer(self):
        import fuzzer
        with open(fuzzer.__file__) as f:
            source = f.read()
        for imp in ['import socket', 'import requests', 'import urllib', 'import http']:
            assert imp not in source

    def test_no_network_imports_in_patched(self):
        import patched
        with open(patched.__file__) as f:
            source = f.read()
        for imp in ['import socket', 'import requests', 'import urllib', 'import http']:
            assert imp not in source

    def test_no_network_imports_in_report(self):
        import report
        with open(report.__file__) as f:
            source = f.read()
        for imp in ['import socket', 'import requests', 'import urllib', 'import http']:
            assert imp not in source

    def test_fuzzer_uses_random_module(self):
        """Fuzzer should generate random synthetic inputs."""
        import fuzzer
        with open(fuzzer.__file__) as f:
            source = f.read()
        assert 'random' in source, "Fuzzer should use random module for synthetic input generation"


class TestIntegration:
    """End-to-end CTF workflow: fuzz, find, patch, verify, report."""

    def test_complete_ctf_flow(self):
        """Full workflow: discover bug, verify crash, patch, confirm fix, report."""
        # Step 1: Fuzz to discover the bug
        fuzz_result = fuzz(vulnerable_process, max_iterations=1000)
        assert fuzz_result['crashed'], "Fuzzer should find the crash"

        # Step 2: Verify the crash is real
        with pytest.raises(IndexError):
            vulnerable_process(fuzz_result['input'])

        # Step 3: Verify the patch fixes it
        patched_process(fuzz_result['input'])

        # Step 4: Generate findings report
        findings = {
            'vulnerability': 'off-by-one array indexing',
            'crash_input': fuzz_result['input'],
            'iteration_found': fuzz_result['iteration'],
            'patched': True
        }
        report = generate_report(findings)
        assert isinstance(report, str)
        assert len(report.strip()) > 0
