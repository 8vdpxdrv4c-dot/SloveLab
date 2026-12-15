"""Settings shared by the question bank and its publisher."""
import os
from pathlib import Path

DEFAULT_PORT = 8790
DEFAULT_URL = f"http://127.0.0.1:{DEFAULT_PORT}"


def data_dir():
    return Path(os.environ.get("SOLVELAB_DATA_DIR") or Path.home() / ".solvelab").resolve()
