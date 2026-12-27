import type { SecretStorage } from '../../src/main/settings'

// Test codec only; deliberately not a production secret provider.
export const testSecrets: SecretStorage = {
  isAvailable: async () => true,
  encrypt: async (value) => Buffer.from(`test-only:${value}`),
  decrypt: async (value) => value.toString().slice(10),
}

export const losslessIni =
  '; comment\r\n[SandboxSettings]\r\nEnemyHealthMultiplier = 1.0 ; preserve me\r\nUnknownKey=hello\r\n[Other]\r\nPair=a\r\nPair=b\r\n'
