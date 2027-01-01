# Where the shared parts come from

## The kit

[kit.lock](../kit.lock) names the version of Auto Blood that the shared parts are copied from, its archive with the SHA-256,
and which of its files went where. From `automodel`, `tools/whole kit.lock --root . --archives DIR` compares every copy
with the archive in `DIR`. Don't change them here: a fix goes to the kit and comes back as a newer copy.

See the [Stage instructions](../pkg/stage/README.md), [Stage notices](../pkg/stage/THIRD_PARTY.md) and
[WebP sources](webp/SOURCE.md).

The Linux build tools in `linux` come with the kit's license. The package lock pins the Ubuntu 22.04 libraries
and headers used by Clang. Set `BLOOD_CC=$PWD/link-linux` when building from `automodel` on Linux.

For Windows, `build-window` takes the graphics library from `auto-device-win64-0.1.31-r2.tar.gz`, SHA-256
`e4d9c817b9e442433f3ab9fd0dacfa36702b8a50ce72b579a28bebcf698009c9`, when `AUTO_DEVICE_DIR` names it unpacked.

## The model helper

Verify the SHA-256 of the helper for your platform before extracting it. Keep `notices` beside it, plus
`win-notices` on Windows.

```text
aee789a9b34fe15c851f0bc59ac437859ef45d876d90a33fb692a15a0f30bd9c  small-linux-1a3f2d5.tar.zst
a499085de429be153d364b38d7c0cc5313d4855a000038b41058fec25ba3378f  small-win64-1a3f2d5.tar.zst
d5bc197b8854815d7f0e844b062864ebcecb36fbc1b02bfac5672d0ab4920434  small-mac-arm64-1a3f2d5.tar.zst
```

It is built from Flesh at `1a3f2d5c48f14702aefb2e75eb5af610e6481306` with the helper's own build kit, 0.4.23 at
`4a7cfe1`. To build it again you need these two archives:

```text
94cddf7b9f60b79dadb89733610783e4def1bb2925f879d1e660ed4a19c3daa7  model-helper-4a7cfe1.tar.gz
7ddcef69f1d10f73b1e61fa127362af0da94a5d8678060f8e15398483486fa25  flesh-1a3f2d5.tar.gz
```

The Flesh archive is the extracted git archive of that revision, repacked with GNU tar from its root using
`--transform='s,^\.,flesh,' --sort=name --owner=0 --group=0 --mtime=@0 -czf ../flesh-1a3f2d5.tar.gz .`. From
the extracted build kit, with the verified Flesh archive alongside it, run the following. Local builds may
differ in tools and timestamps.

```sh
just helper ../flesh-1a3f2d5.tar.gz 7ddcef69f1d10f73b1e61fa127362af0da94a5d8678060f8e15398483486fa25
pkg/models/helper/windows
pkg/models/helper/pack
```

That writes `build/small-linux-0.4.23.tar.zst` and `build/small-win64-0.4.23.tar.zst`. The archives above hold
the same programs and notices, packed again with neutral owners and times. The one for the Mac was built on
Apple silicon from the same revision of Flesh.

The Linux helper needs x86-64-v3, libseccomp and `/usr/bin/prlimit`
from util-linux. The launcher limits writable data to 8 GiB. Swap follows
the host policy. A systemd user session is optional.
The Windows helper uses a Job Object to limit resources.
