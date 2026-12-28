#pragma once

#include <cstdint>
#include <vector>

namespace t3terminal {

inline void AppendUtf8(std::vector<uint8_t>* output, uint32_t codepoint) {
  if (codepoint <= 0x7F) {
    output->push_back(static_cast<uint8_t>(codepoint));
  } else if (codepoint <= 0x7FF) {
    output->push_back(static_cast<uint8_t>(0xC0 | (codepoint >> 6)));
    output->push_back(static_cast<uint8_t>(0x80 | (codepoint & 0x3F)));
  } else if (codepoint <= 0xFFFF && !(codepoint >= 0xD800 && codepoint <= 0xDFFF)) {
    output->push_back(static_cast<uint8_t>(0xE0 | (codepoint >> 12)));
    output->push_back(static_cast<uint8_t>(0x80 | ((codepoint >> 6) & 0x3F)));
    output->push_back(static_cast<uint8_t>(0x80 | (codepoint & 0x3F)));
  } else if (codepoint >= 0x10000 && codepoint <= 0x10FFFF) {
    output->push_back(static_cast<uint8_t>(0xF0 | (codepoint >> 18)));
    output->push_back(static_cast<uint8_t>(0x80 | ((codepoint >> 12) & 0x3F)));
    output->push_back(static_cast<uint8_t>(0x80 | ((codepoint >> 6) & 0x3F)));
    output->push_back(static_cast<uint8_t>(0x80 | (codepoint & 0x3F)));
  }
}

}  // namespace t3terminal
