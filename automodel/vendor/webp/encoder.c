#include <stdint.h>
#include <string.h>
#include "src/webp/encode.h"

// This build of libwebp lazily installs shared dispatch tables. Exercise
// both RGB and compressed alpha once before allowing concurrent encodes.
static int ready;
static void prepare(void) {
    const uint8_t rgba[] = {0, 0, 0, 0, 255, 255, 255, 255};
    uint8_t *data = NULL;
    ready = WebPEncodeRGBA(rgba, 2, 1, 8, 90.0f, &data) != 0;
    WebPFree(data);
}

#ifdef _WIN32
#include <windows.h>
static BOOL CALLBACK init_encoder(PINIT_ONCE once, PVOID arg, PVOID *result) {
    prepare();
    return TRUE;
}
static int prepared(void) {
    static INIT_ONCE once = INIT_ONCE_STATIC_INIT;
    return InitOnceExecuteOnce(&once, init_encoder, NULL, NULL) && ready;
}
#else
#include <pthread.h>
static int prepared(void) {
    static pthread_once_t once = PTHREAD_ONCE_INIT;
    return pthread_once(&once, prepare) == 0 && ready;
}
#endif

uint64_t review_encode(const uint8_t *pixels, size_t len, uint32_t w, uint32_t h,
                       uint8_t *output, size_t capacity) {
    if (!w || !h || w > WEBP_MAX_DIMENSION || h > WEBP_MAX_DIMENSION ||
        len != (size_t)w * h * 4 || !prepared()) return 0;
    uint8_t *data = NULL;
    size_t size = WebPEncodeRGBA(pixels, w, h, w * 4, 90.0f, &data);
    if (size && size <= capacity) memcpy(output, data, size);
    WebPFree(data);
    return size;
}
