"""Where the data files are: next to the packages in a clone, inside `plantsim` when installed with pip."""
import os

HERE = os.path.dirname(os.path.abspath(__file__))


def data(folder: str, *name: str) -> str:
    for base in (os.path.join(HERE, ".."), HERE):
        path = os.path.normpath(os.path.join(base, folder, *name))
        if os.path.exists(path):
            return path
    raise FileNotFoundError(os.path.join(folder, *name))
