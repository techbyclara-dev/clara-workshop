"""CTF Lab: Vulnerable toy program with off-by-one indexing bug.

This module contains a deliberately buggy function that accesses an array
element one past the end. The fuzzer should discover this crash automatically.
"""


def process(data):
    """Process input data. Contains deliberate off-by-one indexing bug.

    Args:
        data: list of integers to process

    Returns:
        int: sum of all elements plus the last element

    Raises:
        IndexError: when data is non-empty (off-by-one bug)
    """
    if not data:
        return 0

    total = 0
    for i in range(len(data)):
        total += data[i]

    # Off-by-one error: should be data[len(data) - 1], not data[len(data)]
    last = data[len(data)]
    return total + last
