"""Write a deterministic Linux newc initramfs without privileged extraction."""
import gzip
import posixpath
import stat
import sys
import tarfile
from pathlib import Path

def write_entry(out, ino, name, mode, uid, gid, data):
    name = name.encode("utf-8") + b"\0"
    fields = (ino, mode, uid, gid, 1, 0, len(data), 0, 0, 0, 0, len(name), 0)
    header = b"070701" + b"".join(f"{n:08x}".encode("ascii") for n in fields)
    out.write(header + name + b"\0" * (-(len(header) + len(name)) % 4))
    out.write(data + b"\0" * (-len(data) % 4))

def build(source, init, target):
    temporary = target.with_suffix(".tmp")
    try:
        with tarfile.open(source) as tar, temporary.open("wb") as raw, gzip.GzipFile(
            filename="", fileobj=raw, mode="wb", compresslevel=9, mtime=0
        ) as out:
            seen = set()
            ino = 1
            for member in sorted(tar.getmembers(), key=lambda m: m.name):
                name = posixpath.normpath(member.name)
                if name == ".":
                    continue
                if name.startswith(("/", "../")) or name == ".." or name in seen or name == "init":
                    raise ValueError(f"Unexpected archive path: {name}")
                seen.add(name)
                if member.isdir():
                    mode, data = stat.S_IFDIR, b""
                elif member.isfile():
                    mode, data = stat.S_IFREG, tar.extractfile(member).read()
                elif member.issym():
                    mode, data = stat.S_IFLNK, member.linkname.encode("utf-8")
                else:
                    raise ValueError(f"Unsupported member type: {name}")
                write_entry(out, ino, name, mode | member.mode, member.uid, member.gid, data)
                ino += 1
            write_entry(out, ino, "init", stat.S_IFREG | 0o755, 0, 0, init.read_bytes())
            write_entry(out, ino + 1, "TRAILER!!!", 0, 0, 0, b"")
        temporary.replace(target)
    finally:
        temporary.unlink(missing_ok=True)

if __name__ == "__main__":
    build(*(Path(p) for p in sys.argv[1:]))
