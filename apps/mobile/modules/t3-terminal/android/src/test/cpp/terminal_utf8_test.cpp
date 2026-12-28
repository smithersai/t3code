// From android/src: c++ -std=c++17 test/cpp/terminal_utf8_test.cpp -o utf8_test && ./utf8_test
#include "../../main/cpp/terminal_utf8.h"

#include <cstdio>

int main() {
  const struct {
    uint32_t codepoint;
    std::vector<uint8_t> bytes;
  } cases[] = {
      {0xD7FF, {0xED, 0x9F, 0xBF}},
      {0xE000, {0xEE, 0x80, 0x80}},
      {0xFFFF, {0xEF, 0xBF, 0xBF}},
      {0x10000, {0xF0, 0x90, 0x80, 0x80}},
      {0x10FFFF, {0xF4, 0x8F, 0xBF, 0xBF}},
      {0x110000, {}},
  };
  for (const auto& test : cases) {
    std::vector<uint8_t> output;
    t3terminal::AppendUtf8(&output, test.codepoint);
    if (output != test.bytes) {
      std::fprintf(stderr, "Incorrect encoding for U+%04X\n", test.codepoint);
      return 1;
    }
  }

  std::vector<uint8_t> output = {'A'};
  for (uint32_t surrogate = 0xD800; surrogate <= 0xDFFF; ++surrogate) {
    t3terminal::AppendUtf8(&output, surrogate);
    if (output.size() != 1 || output.front() != 'A') {
      std::fprintf(stderr, "Surrogate U+%04X changed the output\n", surrogate);
      return 1;
    }
  }
}
