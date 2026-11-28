import { MemoryVaultRepository } from "@tencheck/shared";

/** Web cannot load expo-sqlite wasm through Metro. Memory repo is enough. */
export async function openVaultRepo() {
  return new MemoryVaultRepository();
}
