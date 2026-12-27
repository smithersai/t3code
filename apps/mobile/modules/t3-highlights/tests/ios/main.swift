// Attempt a second call just before copying the first call's borrowed records.
// Model contention by returning nil instead of blocking this single test thread.
final class NSLock {
  private var held = false

  func withLock(_ body: () -> ArrayBuffer?) -> ArrayBuffer? {
    guard !held else { return nil }
    held = true
    defer { held = false }
    return body()
  }
}

public typealias ModuleDefinition = (String, Int) -> ArrayBuffer?
@resultBuilder public enum Builder {
  public static func buildBlock(_ name: String, _ tokenize: @escaping ModuleDefinition) -> ModuleDefinition {
    tokenize
  }
}
public protocol Module {
  @Builder func definition() -> ModuleDefinition
}
func Name(_ name: String) -> String { name }
func Function(_ name: String, _ tokenize: @escaping ModuleDefinition) -> ModuleDefinition { tokenize }

public final class ArrayBuffer {
  var values: [UInt32]
  init(size: Int, initializeToZero: Bool) {
    values = Array(repeating: 0, count: size / MemoryLayout<UInt32>.size)
  }
  func withUnsafeMutableBytes(_ copy: (UnsafeMutableRawBufferPointer) -> Void) {
    let attempt = beforeCopy
    beforeCopy = nil
    attempt?()
    values.withUnsafeMutableBytes(copy)
  }
}

// Like the C API, reuse the same record storage on every call.
let records = UnsafeMutablePointer<UInt32>.allocate(capacity: 2)
defer { records.deallocate() }

func t3_highlights_tokenize(
  _ source: UnsafePointer<UInt8>?, _ length: Int, _ language: UInt8, _ output: inout UnsafePointer<UInt32>?
) -> Int64 {
  records[0] = UInt32(length)
  records[1] = UInt32(language)
  output = UnsafePointer(records)
  return 2
}

let first = T3HighlightsModule().definition()
let second = T3HighlightsModule().definition()
var beforeCopy: (() -> Void)? = { _ = second("second", 2) }
let a = first("one", 1)
let b = second("second", 2)
precondition(beforeCopy == nil)
precondition(a?.values == [3, 1], "another module overwrote the first call's records before the copy")
precondition(b?.values == [6, 2], "the next call should proceed after the copy")
print("Passed cross-module record lifetime test")
