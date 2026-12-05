"""Read project files and prepare the pinned GPU guest image."""

import hashlib
import os
from pathlib import Path
import stat
from tempfile import TemporaryDirectory
from urllib.request import urlopen


DEBIAN_IMAGE = "runtime/vk-debian.erofs"
DEBIAN_URL = "https://github.com/pithings/unkernel/releases/download/v0.2.0-261128-df6d726/debian.erofs"
DEBIAN_SIZE = 77_783_040
DEBIAN_SHA256 = "220c005af53267f26ab23afe540ca1ae8416463012f9ed1b7de2d19f0e055ab9"
CHUNK_SIZE = 1024 * 1024


def check_entry(path, info):
    if stat.S_ISLNK(info.st_mode) or (
        getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
    ):
        raise OSError(f"Linked path is not a project input: {path}")


def _windows_handle_path(stream):
    import ctypes
    from ctypes import wintypes
    import msvcrt

    get_path = ctypes.WinDLL("kernel32", use_last_error=True).GetFinalPathNameByHandleW
    get_path.argtypes = [wintypes.HANDLE, wintypes.LPWSTR, wintypes.DWORD, wintypes.DWORD]
    get_path.restype = wintypes.DWORD
    buffer = ctypes.create_unicode_buffer(32768)
    length = get_path(msvcrt.get_osfhandle(stream.fileno()), buffer, len(buffer), 0)
    if not 0 < length < len(buffer):
        raise OSError("Could not verify the opened file's location")
    return Path(os.path.normpath(buffer.value))


def open_regular(root, name):
    """Return a verified open stream so callers never reopen a checked pathname."""
    relative = Path(name)
    if relative.anchor or not relative.parts or ".." in relative.parts:
        raise OSError(f"Expected a relative project path: {name}")
    if os.name == "nt":
        path = root
        for part in relative.parts:
            path = path / part
            check_entry(path, path.lstat())
        if not stat.S_ISREG(path.lstat().st_mode):
            raise OSError(f"Expected a regular file: {name}")
        stream = path.open("rb")
        try:
            # Compare the opened handle with the expected extended-length path.
            expected = str(path)
            if not expected.startswith("\\\\?\\"):
                expected = ("\\\\?\\UNC\\" + expected[2:] if expected.startswith("\\\\")
                            else "\\\\?\\" + expected)
            if _windows_handle_path(stream) != Path(expected):
                raise OSError(f"File location changed: {name}")
            return stream
        except BaseException:
            stream.close()
            raise

    directory_flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    directory = os.open(root, directory_flags)
    try:
        for part in relative.parts[:-1]:
            child = os.open(part, directory_flags, dir_fd=directory)
            os.close(directory)
            directory = child
        fd = os.open(relative.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory)
    finally:
        os.close(directory)
    if not stat.S_ISREG(os.fstat(fd).st_mode):
        os.close(fd)
        raise OSError(f"Expected a regular file: {name}")
    return os.fdopen(fd, "rb")


def public_assets(root):
    with open_regular(root, "launcher/assets.txt") as stream:
        return stream.read().decode("ascii").splitlines()


def prepare_debian_image(root):
    try:
        with open_regular(root, DEBIAN_IMAGE) as image:
            if os.fstat(image.fileno()).st_size == DEBIAN_SIZE:
                digest = hashlib.sha256()
                for chunk in iter(lambda: image.read(CHUNK_SIZE), b""):
                    digest.update(chunk)
                if digest.hexdigest() == DEBIAN_SHA256:
                    return
    except FileNotFoundError:
        pass

    target = root / DEBIAN_IMAGE
    check_entry(target.parent, target.parent.lstat())
    print("Downloading the 78 MB Debian image for GPU acceleration…", flush=True)
    with TemporaryDirectory(prefix=".vk-debian-", dir=target.parent) as directory:
        temporary = Path(directory) / target.name
        digest = hashlib.sha256()
        received = 0
        with urlopen(DEBIAN_URL, timeout=30) as response, temporary.open("wb") as image:
            for chunk in iter(lambda: response.read(CHUNK_SIZE), b""):
                received += len(chunk)
                if received > DEBIAN_SIZE:
                    raise OSError("Debian image exceeds the expected size")
                digest.update(chunk)
                image.write(chunk)
        if received != DEBIAN_SIZE or digest.hexdigest() != DEBIAN_SHA256:
            raise OSError("Debian image verification failed")
        temporary.replace(target)
