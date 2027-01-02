// From android/src: c++ -std=c++17 test/cpp/terminal_utf8_test.cpp -o utf8_test && ./utf8_test
#include "../../main/cpp/terminal_utf8.h"

#include <cstdio>

// Decode in base 64 and reject overlong forms independently of the encoder's bit packing.
static bool DecodesToScalar(const std::vector<uint8_t>& bytes, uint32_t scalar) {
  constexpr struct {
    uint8_t first_lead;
    uint8_t last_lead;
    uint32_t minimum_scalar;
  } widths[] = {
      {0x00, 0x7F, 0},
      {0xC0, 0xDF, 0x80},
      {0xE0, 0xEF, 0x800},
      {0xF0, 0xF4, 0x10000},
  };
  if (bytes.empty() || bytes.size() > 4) return false;
  const auto& width = widths[bytes.size() - 1];
  if (bytes.front() < width.first_lead || bytes.front() > width.last_lead) return false;
  uint32_t decoded = bytes.front() - width.first_lead;
  for (std::size_t i = 1; i < bytes.size(); ++i) {
    if (bytes[i] < 0x80 || bytes[i] > 0xBF) return false;
    decoded = decoded * 64 + (bytes[i] - 0x80);
  }
  return decoded >= width.minimum_scalar && decoded == scalar;
}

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

  for (uint32_t scalar = 0; scalar <= 0x10FFFF; ++scalar) {
    if (scalar >= 0xD800 && scalar <= 0xDFFF) continue;
    output.clear();
    t3terminal::AppendUtf8(&output, scalar);
    if (!DecodesToScalar(output, scalar)) {
      std::fprintf(stderr, "Invalid UTF-8 round trip for U+%04X\n", scalar);
      return 1;
    }
  }

  output.clear();
  for (uint32_t codepoint : {0x65u, 0x0301u, 0xFFFFFFFFu, 0u, 0x1F680u}) {
    t3terminal::AppendUtf8(&output, codepoint);
  }
  if (output != std::vector<uint8_t>{'e', 0xCC, 0x81, 0, 0xF0, 0x9F, 0x9A, 0x80}) {
    std::fprintf(stderr, "Appending a sequence lost or changed existing bytes\n");
    return 1;
  }
}
