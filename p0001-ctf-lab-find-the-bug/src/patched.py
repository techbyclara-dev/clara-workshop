"""CTF Lab: Patched version of the vulnerable toy program.

This module contains the fixed version of the off-by-one indexing bug.
The original bug accessed data[len(data)] instead of data[len(data) - 1],
causing an IndexError on any non-empty input. This patch corrects the
index to use the last valid element.
"""


def process(data):
    """Process input data with the off-by-one bug fixed.

    Computes the sum of all elements plus the last element.
    Handles empty lists, single elements, and multi-element lists.

    Args:
        data: list of integers to process

    Returns:
        int: sum of all elements plus the last element (0 if empty)
    """
    if not data:
        return 0

    total = 0
    for i in range(len(data)):
        total += data[i]

    # Fixed: use len(data) - 1 to get the last valid index
    last = data[len(data) - 1]
    return total + last
