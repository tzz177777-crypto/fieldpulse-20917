#!/bin/sh
set -eu
exec "${PYTHON:-python3}" "$(dirname "$0")/selftest_matrix.py" "$@"
