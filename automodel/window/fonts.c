#include <stdint.h>
#include <string.h>
// The type of the pack's page, made by fonts/fonts.py.
static const unsigned char reads[] = {
#embed "fonts/read.ttf"
};
static const unsigned char counts[] = {
#embed "fonts/count.ttf"
};
// How many bytes font `n` has. They are copied when there is room for them.
int32_t window_font(int32_t n, unsigned char *out, size_t cap) {
  static const struct { const unsigned char *at; size_t size; } all[] = {
      {reads, sizeof reads}, {counts, sizeof counts}};
  if (n < 0 || n > 1) return 0;
  if (all[n].size <= cap) memcpy(out, all[n].at, all[n].size);
  return (int32_t)all[n].size;
}
