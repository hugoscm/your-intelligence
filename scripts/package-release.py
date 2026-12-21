import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
# This helper is build code as well as a release input. Reject a linked
# helper before Python imports it.
helper_info = (ROOT / "app_files.py").lstat()
if (not stat.S_ISREG(helper_info.st_mode)
        or getattr(helper_info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
    raise SystemExit("Expected a regular app_files.py in the project root.")
sys.path.insert(0, str(ROOT))
from app_files import check_entry, open_regular, public_assets

NAME = "your-intelligence"
FILES = (
    "README.md",
    "start.py",
    "app_files.py",
    "launcher/assets.txt",
    "package.json",
    "package-lock.json",
    "vite.config.js",
    "scripts/sdk.js",
    "scripts/licenses.js",
)
LAUNCHERS = (
    ("darwin", "arm64", "macOS-Apple-Silicon"),
    ("darwin", "amd64", "macOS-Intel"),
    ("windows", "amd64", "Windows-x64.exe"),
    ("windows", "arm64", "Windows-ARM64.exe"),
    ("linux", "amd64", "Linux-x64"),
    ("linux", "arm64", "Linux-ARM64"),
)


def license_files(directory):
    check_entry(directory, directory.lstat())
    for path in sorted(directory.iterdir()):
        info = path.lstat()
        check_entry(path, info)
        if path.name.startswith("."):
            continue
        if stat.S_ISDIR(info.st_mode):
            yield from license_files(path)
        elif stat.S_ISREG(info.st_mode):
            yield path.relative_to(ROOT).as_posix()
        else:
            raise OSError(f"Unexpected license file type: {path}")


def build_launchers(go, directory):
    # Compile only the checked inputs, including the embedded asset list.
    for name in ("main.go", "assets.txt"):
        with open_regular(ROOT, "launcher/" + name) as source:
            (directory / name).write_bytes(source.read())
    for system, arch, filename in LAUNCHERS:
        target = directory / filename
        print(f"Building {filename}", flush=True)
        subprocess.run(
            [go, "build", "-trimpath", "-ldflags=-s -w", "-o", target, "main.go"],
            cwd=directory, check=True,
            env={**os.environ, "CGO_ENABLED": "0", "GOOS": system, "GOARCH": arch,
                 "GO111MODULE": "off", "GOWORK": "off"},
        )
        yield target


def write_file(archive, name, source, mode):
    entry = ZipInfo(f"{NAME}/{name}")
    entry.create_system = 3
    entry.external_attr = (stat.S_IFREG | mode) << 16
    entry.compress_type = ZIP_DEFLATED
    with archive.open(entry, "w") as destination:
        shutil.copyfileobj(source, destination)


def main():
    licenses = list(license_files(ROOT / "licenses"))
    if not licenses:
        raise SystemExit("Release files are missing: licenses/")
    go = shutil.which("go")
    if not go:
        raise SystemExit("Install Go or add it to PATH to build the release launchers.")

    output = ROOT / "dist" / f"{NAME}.zip"
    output.parent.mkdir(exist_ok=True)
    check_entry(output.parent, output.parent.lstat())
    with TemporaryDirectory(dir=output.parent) as temp:
        temporary = Path(temp) / output.name
        with ZipFile(temporary, "w") as archive:
            for name in [*FILES, *public_assets(ROOT), *licenses]:
                with open_regular(ROOT, name) as source:
                    mode = os.fstat(source.fileno()).st_mode & 0o777
                    write_file(archive, name, source, mode)
            for launcher in build_launchers(go, Path(temp)):
                with launcher.open("rb") as source:
                    write_file(archive, "launchers/" + launcher.name, source, 0o755)
        with ZipFile(temporary) as archive:
            bad_file = archive.testzip()
            if bad_file:
                raise SystemExit(f"Release ZIP contains a corrupted file: {bad_file}")
        temporary.replace(output)
    print(output)


if __name__ == "__main__":
    main()
