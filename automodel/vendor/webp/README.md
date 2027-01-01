# auto.webp

Writes WebP pictures, with or without clear parts.

```blood
namespace red
// Writes red.webp, a red square.
pub fn main() -> u8 fails { std.sys.IoError } {
    provide { std.sys.Host, auto.webp.Encoder } {
        let dots: Vec<u8> = []
        for _ in 0..64*64u64 { for part in [220u8,50u8,40u8,255u8] { dots.push(part) } }
        let .Some(bytes) = auto.webp.encode(dots,64,64) else { return 1 }
        std.sys.Fs.write_atomic("red.webp",bytes)?
        0
    }
}
```

`just try red` builds it and runs it.

In your package: `Dep { name: "auto.webp", allow_ffi: true }`

## Good to know

- The pixels are RGBA, four bytes a dot, the top row first. There must be exactly `w * h * 4` of them.
- You get nothing back when the numbers don't fit, or when a side is longer than 16,383 dots.
- It writes at quality 90 and takes no other. Small flat pictures are better off as PNG, which Blood's own `image` package writes.
- It writes only. To read a WebP you need something else.

## On each system

The same everywhere. The code is Google's [libwebp](https://chromium.googlesource.com/webm/libwebp), built with your program, so there is nothing to
install and no file to ship. [SOURCE.md](SOURCE.md) says which files it came from.
