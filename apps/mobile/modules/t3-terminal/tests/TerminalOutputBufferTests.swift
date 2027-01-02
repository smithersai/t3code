// From the module root:
// d=$(mktemp -d) && swiftc ios/TerminalOutputBuffer.swift tests/TerminalOutputBufferTests.swift \
//   -o "$d/replay" && "$d/replay"
import Foundation

@main
enum TerminalOutputBufferTests {
  private static let limit = 512 * 1024

  private static func check(_ writes: [(data: Data, reset: Bool)], _ scenario: String) {
    let buffer = TerminalOutputBuffer()
    var history = Data()
    for (index, write) in writes.enumerated() {
      buffer.write(write.data, reset: write.reset)
      if write.reset { history = Data() }
      history.append(write.data)

      // Find the longest decodable suffix of the full history, including previously evicted bytes.
      var expected = history.suffix(limit)
      while String(data: expected, encoding: .utf8) == nil {
        expected = expected.dropFirst()
      }
      let actual = buffer.data
      if actual != expected {
        let offset = zip(actual, expected).prefix(while: ==).count
        print("\(scenario), write \(index + 1): replay differs at byte \(offset)")
        print("Expected \(expected.count) bytes, got \(actual.count)")
        exit(EXIT_FAILURE)
      }
    }
  }

  static func main() {
    let seed = Data("old".utf8)
    let marker = "e\u{301}界🚀"
    for excess in -1...marker.utf8.count {
      let padding = Data(repeating: 0x78, count: limit + excess - marker.utf8.count)
      let payload = Data(marker.utf8) + padding
      for reset in [false, true] {
        let scenario = "excess \(excess), reset \(reset)"
        check([(seed, false), (payload, reset)], scenario)

        var split = 0
        for scalar in marker.unicodeScalars {
          split += scalar.utf8.count
          let start = payload.prefix(split)
          let rest = Data(payload.dropFirst(split))
          check(
            [(seed, false), (start, reset), (rest, false)],
            "\(scenario), split at \(split)"
          )
        }
      }
    }

    let full = Data(marker.utf8) + Data(repeating: 0x2E, count: limit - marker.utf8.count)
    let appends = "0123456789".utf8.map { (Data([$0]), false) }
    check([(full, false)] + appends, "single-byte appends across scalar boundaries")

    // Cutting inside the rocket advances the retained start to the compaction boundary.
    let window = Data(repeating: 0x61, count: limit - 4) + Data("🚀".utf8)
    check(
      [
        (window, false),
        (Data(repeating: 0x62, count: limit - 3), false),
        (Data("\u{1B}[0m".utf8), false),
        (Data(), true),
        (Data("fresh\0prompt".utf8), false),
      ],
      "compaction and empty reset"
    )
  }
}
