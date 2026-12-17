"""CTF Lab: Findings report generator.

Takes fuzzing results and produces a structured text report documenting
the discovered vulnerability, reproduction steps, and patch verification.
"""


def generate_report(findings):
    """Generate a text report of CTF findings.

    Args:
        findings: dict with keys 'vulnerability', 'crash_input',
                  'iteration_found', 'patched'

    Returns:
        str: formatted report text
    """
    lines = [
        "CTF Lab: Find the Bug - Findings Report",
        "=" * 40,
        "",
        "Vulnerability: {}".format(findings['vulnerability']),
        "Crash Input: {}".format(findings['crash_input']),
        "Iteration Found: {}".format(findings['iteration_found']),
        "Patched: {}".format(findings['patched']),
        "",
        "Reproduction Steps:",
        "1. Run the vulnerable program with the crash input above",
        "2. Observe the IndexError crash",
        "3. Apply the patch to fix the off-by-one indexing bug",
        "4. Verify the patched program handles the same input",
        "",
        "The bug was an off-by-one array indexing error where the program",
        "accessed data[len(data)] instead of data[len(data) - 1], causing",
        "an IndexError on any non-empty input.",
    ]
    return "\n".join(lines)
