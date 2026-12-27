#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Run the real bridge with small stand-ins for Expo and the native lexer.
{
  sed '/^import ExpoModulesCore$/d' ios/T3HighlightsModule.swift
  cat tests/ios/main.swift
} | swift -swift-version 5 -
