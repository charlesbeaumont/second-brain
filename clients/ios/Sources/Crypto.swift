import CryptoKit
import Foundation

enum OpCrypto {
  static let prefix = "enc:v1:"

  /// Derives a 256-bit SymmetricKey identically to `functions/crypto.ts`:
  /// 64 hex chars -> raw 32 bytes; otherwise SHA-256 of UTF-8 passphrase.
  static func deriveKey(_ secret: String) -> SymmetricKey {
    let trimmed = secret.trimmingCharacters(in: .whitespacesAndNewlines)
    if trimmed.count == 64, let raw = hexData(trimmed) {
      return SymmetricKey(data: raw)
    }
    let digest = SHA256.hash(data: Data(trimmed.utf8))
    return SymmetricKey(data: Data(digest))
  }

  /// Encrypts a JSONL op string with AES-256-GCM (`enc:v1:<base64(nonce||ct||tag)>`).
  static func encrypt(_ plaintext: String, secret: String) throws -> String {
    let key = deriveKey(secret)
    let sealed = try AES.GCM.seal(Data(plaintext.utf8), using: key)
    guard let combined = sealed.combined else {
      throw NSError(domain: "OpCrypto", code: 1, userInfo: [NSLocalizedDescriptionKey: "AES-GCM seal failed"])
    }
    return prefix + combined.base64EncodedString()
  }

  /// Decrypts `enc:v1:...` payloads and passes legacy plaintext JSONL through unchanged.
  static func decrypt(_ wire: String, secret: String?) throws -> String {
    guard wire.hasPrefix(prefix) else { return wire }
    guard let keySecret = secret?.trimmingCharacters(in: .whitespacesAndNewlines), !keySecret.isEmpty else {
      throw NSError(
        domain: "OpCrypto",
        code: 2,
        userInfo: [NSLocalizedDescriptionKey: "Encrypted op received — enter Encryption key in Settings"]
      )
    }
    let b64 = String(wire.dropFirst(prefix.count))
    guard let combined = Data(base64Encoded: b64) else {
      throw NSError(domain: "OpCrypto", code: 3, userInfo: [NSLocalizedDescriptionKey: "Invalid encrypted op"])
    }
    let box = try AES.GCM.SealedBox(combined: combined)
    let plain = try AES.GCM.open(box, using: deriveKey(keySecret))
    guard let text = String(data: plain, encoding: .utf8) else {
      throw NSError(domain: "OpCrypto", code: 4, userInfo: [NSLocalizedDescriptionKey: "Invalid UTF-8 plaintext"])
    }
    return text
  }

  private static func hexData(_ hex: String) -> Data? {
    var out = Data(capacity: hex.count / 2)
    var idx = hex.startIndex
    while idx < hex.endIndex {
      let next = hex.index(idx, offsetBy: 2)
      guard let byte = UInt8(hex[idx..<next], radix: 16) else { return nil }
      out.append(byte)
      idx = next
    }
    return out
  }
}
