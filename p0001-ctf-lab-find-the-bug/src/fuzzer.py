"""CTF Lab: Fuzzer for discovering crashes in toy programs.

This module implements a simple random-input fuzzer that feeds
synthetic data to a target function until it finds an input that
causes a crash (exception). Used to discover the off-by-one bug
in the vulnerable toy program.
"""

import random


def fuzz(target, max_iterations=1000):
    """Fuzz the target function with random inputs to find a crash.

    Generates random lists of integers and feeds them to the target
    function, catching any exceptions. Returns the first input that
    causes a crash, or None if no crash is found within the iteration
    limit.

    Args:
        target: callable that takes a list of integers as input
        max_iterations: maximum number of random inputs to try

    Returns:
        dict with keys:
            'crashed': bool - whether a crash was found
            'input': list - the input that caused the crash (or None)
            'iteration': int - which iteration found the crash (or 0)
    """
    for iteration in range(1, max_iterations + 1):
        # Generate random input: list of 0-10 integers in range -100 to 100
        length = random.randint(0, 10)
        data = [random.randint(-100, 100) for _ in range(length)]

        try:
            target(data)
        except Exception:
            # Found a crash - return the input that caused it
            return {
                'crashed': True,
                'input': data,
                'iteration': iteration
            }

    # No crash found within iteration limit
    return {
        'crashed': False,
        'input': None,
        'iteration': 0
    }
